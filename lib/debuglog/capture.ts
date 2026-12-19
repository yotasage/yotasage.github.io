// The debug log's capture windows (G7, docs/debug-log/retention.md "Capture windows" and "Details of the owner's
// brief"; plan.md "Keeping faults on long runs"): the SCPI trace's raw tuples are held in a ring in memory
// (captureRing.ts); an observation that the trigger table (captureTriggers.ts) passes opens a capture of the 30 s
// before it and the 30 s after it, a trigger while it is open extends it (its reasons grow), and Mark now writes the
// last 5 minutes. Each capture is a small file of its own, handed to a CaptureSink slice by slice, in format 2's
// every-exchange lines (trace2.ts with `fold: false`) between a `capture-begin` and a `capture-end` line. A budget
// keeps the captures' stored total under a cap: the first capture of each trigger kind and source is always kept,
// the rest go lowest severity first, oldest first; past `perHour` captures of a kind and source in an hour its
// triggers are only counted (a `captures-limited` events line per hour). Framework-free; wiring it to the probes and
// to OPFS is step G7b. G8: with episodes on (the default) every hit goes through episode.ts, which keeps a long
// fault to its opening, a folded middle and its closing, using `trigger` for the opening and `window` for the rest.
//
// Formatting runs in slices of `sliceLines` lines, one slice a task (`schedule`, a zero timer by default), so a slice
// holds the worker a few ms at most; an open capture is formatted as it goes (a pump every `pumpMs`), so the ring
// need only reach back to the window's start, and a crash keeps what was written. The shapes (sink, info, options,
// counts) are in captureTypes.ts.

import type { DebugClock } from './clock';
import { detailsText, type DetailValue } from './format';
import { CAPTURES_CAP_BYTES } from './sink';
import { Trace2Writer } from './trace2';
import type { TraceTuple } from './tuple';
import { TupleRing } from './captureRing';
import { SEVERITY_NAMES, TriggerTable, type Hit, type Observation, type Severity } from './captureTriggers';
import { reasonsText, type CaptureEvents, type CaptureFile, type CaptureInfo, type CaptureKind, type CaptureOptions, type CaptureSink, type CaptureStats, type ObserveResult, type Reason, type WindowRequest } from './captureTypes';
import { LOCAL_ZONE, TimeWriter } from '../serial/logger/format';
import { EpisodeKeeper, episodeSettings, type EpisodeSettings } from './episode';
import type { CaptureConfig } from './settings';

export { reasonsText, type CaptureEventKind, type CaptureEvents, type CaptureFile, type CaptureInfo, type CaptureKind, type CaptureOptions, type CaptureSink, type CaptureStats, type ObserveResult, type Reason, type WindowRequest } from './captureTypes';

interface Live {
  info: CaptureInfo;
  reasonMap: Map<string, Reason>;
  maxUntil: number;
  cursor: number;
  writer: Trace2Writer;
  buf: string[];
  file: CaptureFile | null;
  began: boolean;
  stopping: boolean;
  offset: number;
}

interface HourCount {
  trigger: string;
  source: string;
  captures: number;
  counted: number;
}

const HOUR = 3_600_000;
/** Start a window this much before its first tuple's place, for tuples a few ms out of order between instruments. */
const SLACK_MS = 2000;
const pairKey = (trigger: string, source: string): string => `${trigger}\u0000${source}`;
const pad4 = (n: number): string => String(n).padStart(4, '0');
const perfNow = (): number => globalThis.performance.now();
const s1 = (ms: number): number => Math.round(ms / 100) / 10;

export class CaptureEngine {
  readonly ring: TupleRing;
  readonly triggers: TriggerTable;
  /** G8: long faults as episodes (null when off). */
  private keeper: EpisodeKeeper | null;
  private readonly clock: DebugClock;
  private readonly sink: CaptureSink;
  private beforeMs: number;
  private afterMs: number;
  private markMs: number;
  private maxWindowMs: number;
  private readonly graceMs: number;
  private readonly pumpMs: number;
  private readonly sliceLines: number;
  private readonly slowSliceMs: number;
  private readonly perHour: number;
  private readonly timeText: ((t: number) => string) | null;
  private readonly times: TimeWriter;
  private readonly schedule: (fn: () => void) => void;
  private readonly events: CaptureEvents | null;
  private readonly header: ((info: Readonly<CaptureInfo>) => string) | null;
  capBytes: number;
  private on = false;
  private seq = 0;
  private readonly active: Live[] = [];
  private auto: Live | null = null;
  private readonly keptList: CaptureInfo[] = [];
  private readonly seenPairs = new Set<string>();
  private hourStart = 0;
  private readonly hourCounts = new Map<string, HourCount>();
  private counted = 0;
  private dropped = 0;
  private droppedBytes = 0;
  private slices = 0;
  private sliceMsMax = 0;
  private sliceMsSum = 0;
  private holdMsMax = 0;
  private slowSlices = 0;
  private scheduled = false;
  private running: Promise<boolean> | null = null;
  private needEvict = false;
  private cancelPump: (() => void) | null = null;
  private cancelHour: (() => void) | null = null;
  private readonly scratch: TraceTuple = { t: 0, key: '', kind: 'send', cmd: '', text: '', ms: NaN };

  constructor(opts: CaptureOptions) {
    this.clock = opts.clock;
    this.sink = opts.sink;
    this.triggers = opts.triggers ?? new TriggerTable();
    this.beforeMs = opts.beforeMs ?? 30_000;
    this.afterMs = opts.afterMs ?? 30_000;
    this.markMs = opts.markMs ?? 300_000;
    const ep = opts.episodes === false ? null : episodeSettings(opts.episodes ?? {});
    this.maxWindowMs = opts.maxWindowMs ?? ep?.openingMs ?? 600_000;
    this.graceMs = opts.closeGraceMs ?? 1000;
    this.pumpMs = opts.pumpMs ?? 1000;
    this.sliceLines = opts.sliceLines ?? 2000;
    this.slowSliceMs = opts.slowSliceMs ?? 20;
    this.capBytes = opts.capBytes ?? CAPTURES_CAP_BYTES;
    this.perHour = opts.perHour ?? 4;
    this.timeText = opts.timeText ?? null;
    this.times = new TimeWriter('iso', opts.zone ?? LOCAL_ZONE);
    this.schedule = opts.schedule ?? ((fn) => void this.clock.timer(0, fn));
    this.events = opts.events ?? null;
    this.header = opts.header ?? null;
    this.ring = new TupleRing({ keepMs: this.keepMs(ep), ...opts.ring });
    this.keeper = ep === null || !ep.on ? null : this.makeKeeper(ep);
  }

  /** G8's episodes (null when off). */
  get episodes(): EpisodeKeeper | null {
    return this.keeper;
  }

  /** G9a: the settings changed while on (lib/debuglog/settings.ts `captureConfig`): the windows from the next one that
   * opens (an open window keeps its end), the trigger table (back to its defaults, then these changes), the cap (a
   * lower one evicts now), and episodes (turned off: an open long episode ends now, still going; their timings from
   * now, an open fold written first when its period changes). */
  configure(o: CaptureConfig): void {
    if (o.beforeMs !== undefined) this.beforeMs = o.beforeMs;
    if (o.afterMs !== undefined) this.afterMs = o.afterMs;
    if (o.markMs !== undefined) this.markMs = o.markMs;
    if (o.triggers !== undefined) {
      this.triggers.reset();
      this.triggers.set(o.triggers);
    }
    if (o.capBytes !== undefined) this.setCap(o.capBytes);
    if (o.episodes !== undefined) {
      const ep = o.episodes === false ? null : episodeSettings(o.episodes);
      if (ep === null || !ep.on) {
        this.keeper?.stop();
        this.keeper = null;
      } else if (this.keeper === null) this.keeper = this.makeKeeper(ep);
      else this.keeper.configure(ep);
      this.maxWindowMs = ep !== null && ep.on ? ep.openingMs : this.maxWindowMs;
    }
    if (o.maxWindowMs !== undefined) this.maxWindowMs = o.maxWindowMs;
    this.ring.keepMs = this.keepMs(this.keeper?.settings ?? null);
  }

  /** The captures' cap (the quota guard's, G10, and the settings'): a lower one evicts at once. */
  setCap(bytes: number): void {
    if (!(bytes >= 0) || bytes === this.capBytes) return;
    const lower = bytes < this.capBytes;
    this.capBytes = bytes;
    if (lower && this.keptList.length > 0) {
      this.needEvict = true;
      this.kick();
    }
  }

  /** The time windows read back from the ring, and a margin (G8b: a part's recovery is read up to `closingMs −
   * quietMs` after its end, so from `2 closingMs − quietMs` back). */
  private keepMs(ep: Readonly<EpisodeSettings> | null): number {
    return Math.max(this.markMs, this.beforeMs, 120_000, ep?.closingMs ?? 0, ep?.changeMs ?? 0, ep === null ? 0 : 2 * ep.closingMs - ep.quietMs) + 10_000;
  }

  private makeKeeper(ep: EpisodeSettings): EpisodeKeeper {
    return new EpisodeKeeper({
      clock: this.clock,
      trigger: (hit) => this.trigger(hit),
      openId: () => (this.auto === null ? null : this.auto.info.id),
      window: (req) => this.window(req),
      extendWindow: (id, until) => this.extendWindow(id, until),
      find: (id) => this.find(id),
      events: this.events,
      time: (t) => this.plainTime(t),
    }, ep);
  }

  get isOn(): boolean {
    return this.on;
  }

  start(): void {
    if (this.on) return;
    this.on = true;
    this.hourStart = this.clock.now();
    this.armHour();
  }

  /** One tuple from a tap (cheap: a copy into the ring). Kept only while on. */
  push(u: TraceTuple): void {
    if (this.on) this.ring.push(u);
  }

  /** What a probe saw: checked against the trigger table, and a capture opened, extended or counted; with episodes
   * (G8) a hit of a long fault's middle is folded. */
  observe(o: Observation): ObserveResult {
    if (!this.on) return null;
    const hit = this.triggers.check(o);
    if (hit === null) return null;
    return this.keeper !== null ? this.keeper.hit(hit) : this.trigger(hit);
  }

  /** A hit already checked (G8 calls the table itself and hands on what it does not fold). */
  trigger(hit: Hit): ObserveResult {
    if (!this.on) return null;
    this.roll(this.clock.now());
    const pair = pairKey(hit.trigger, hit.source);
    const w = this.auto;
    if (w !== null && !w.stopping && hit.t <= w.info.until) {
      const r = w.reasonMap.get(pair);
      if (r !== undefined) {
        r.count++;
        if (hit.t > r.last) r.last = hit.t;
        this.extend(w, hit.t + this.afterMs);
        return 'extended';
      }
      if (this.limited(pair)) return 'counted';
      this.addReason(w, hit.trigger, hit.source, hit.t, hit.severity, pair);
      this.extend(w, hit.t + this.afterMs);
      return 'joined';
    }
    if (this.limited(pair)) return 'counted';
    this.auto = this.open('trigger', hit.trigger, hit.source, hit.t, hit.severity, hit.t - this.beforeMs, hit.t + this.afterMs, hit.t + this.maxWindowMs);
    return 'opened';
  }

  /** Mark now: the last `markMs` as a capture of its own (severity 4), whatever else is open. */
  mark(): number | null {
    if (!this.on) return null;
    const now = this.clock.now();
    return this.open('mark', 'mark', 'visitor', now, 4, now - this.markMs, now, now).info.id;
  }

  /** A window asked for directly (G8): no hourly limit, the budget as any capture. Returns its id. */
  window(req: WindowRequest): number | null {
    if (!this.on) return null;
    return this.open('window', req.trigger, req.source, this.clock.now(), req.severity, req.from, req.until, req.until).info.id;
  }

  /** Moves a window's end on (G8: an episode's opening while triggers keep coming). False once it is closed. */
  extendWindow(id: number, until: number): boolean {
    const c = this.active.find((x) => x.info.id === id);
    if (c === undefined || c.stopping || this.clock.now() >= c.info.until + this.graceMs) return false;
    c.maxUntil = Math.max(c.maxUntil, until);
    this.extend(c, until);
    return true;
  }

  /** A capture's stored size now (G7b, after compressing it): the budget counts it from now. */
  stored(name: string, bytes: number): void {
    const c = this.keptList.find((x) => x.name === name);
    if (c === undefined || !(bytes >= 0)) return;
    c.stored = bytes;
    this.needEvict = true;
    this.kick();
  }

  /** A capture by id: being written or kept (null once dropped, failed or unknown). */
  find(id: number): Readonly<CaptureInfo> | null {
    for (const c of this.active) if (c.info.id === id) return c.info;
    for (const c of this.keptList) if (c.id === id) return c;
    return null;
  }

  /** The captures kept, oldest first. */
  list(): readonly Readonly<CaptureInfo>[] {
    return this.keptList;
  }

  stats(): CaptureStats {
    let stored = 0;
    for (const c of this.keptList) stored += c.stored;
    const ep = this.keeper?.stats();
    return {
      captures: this.keptList.length,
      open: this.active.length,
      dropped: this.dropped,
      storedBytes: stored,
      droppedBytes: this.droppedBytes,
      counted: this.counted,
      ringTuples: this.ring.size,
      ringBytes: this.ring.arrayBytes(),
      overwritten: this.ring.overwritten,
      slices: this.slices,
      sliceMsMax: this.sliceMsMax,
      sliceMsMean: this.slices === 0 ? 0 : this.sliceMsSum / this.slices,
      sliceHoldMsMax: this.holdMsMax,
      slowSlices: this.slowSlices,
      episodes: ep?.episodes ?? 0,
      episodeOpen: ep?.long ?? false,
      folded: ep?.folded ?? 0,
    };
  }

  /** Ends the open windows now (marked stopped), writes them out, and the hour's counts. */
  async stop(): Promise<void> {
    if (!this.on) return;
    // G8: an open long episode ends here, its closing ring written, still going.
    this.keeper?.stop();
    this.on = false;
    const now = this.clock.now();
    for (const c of this.active) {
      if (c.info.until > now) {
        c.info.until = now;
        c.info.stopped = true;
      }
      c.stopping = true;
    }
    this.auto = null;
    this.cancelHour?.();
    this.cancelHour = null;
    let guard = 0;
    while ((this.active.length > 0 || this.needEvict) && guard++ < 1_000_000) await this.runNow();
    this.report(this.hourStart, now);
    this.cancelPump?.();
    this.cancelPump = null;
  }

  /** Waits until every capture due by now is written (tests; G7b before reading the files). */
  async settle(): Promise<void> {
    for (let guard = 0; guard < 1_000_000; guard++) {
      if (this.running !== null) await this.running;
      if (!(await this.runNow())) return;
    }
  }

  // --- windows ---------------------------------------------------------------------------------------------------

  private open(kind: CaptureKind, trigger: string, source: string, t: number, severity: Severity, from: number, until: number, maxUntil: number): Live {
    const id = ++this.seq;
    const info: CaptureInfo = {
      id, name: `capture-${pad4(id)}-${trigger}`, kind, from, until, severity, reasons: [], tuples: 0, lines: 0, chars: 0, lost: 0, stored: 0, first: false, stopped: false,
    };
    const buf: string[] = [];
    const live: Live = {
      info, reasonMap: new Map(), maxUntil, cursor: Math.max(this.ring.first, this.ring.seqAt(from - SLACK_MS)),
      writer: new Trace2Writer((tl, key, k, d) => { buf.push(`${this.time(tl, live)}\t${key}\t${k}\t${d}\n`); }, { fold: false }),
      buf, file: null, began: false, stopping: false, offset: this.clock.wall() - this.clock.now(),
    };
    this.addReason(live, trigger, source, t, severity, pairKey(trigger, source));
    this.active.push(live);
    this.hold();
    this.events?.(this.clock.now(), 'capture-begin', {
      name: info.name, reason: trigger, source, severity: SEVERITY_NAMES[severity], from: this.time(from, live), to: this.time(until, live),
    });
    this.armPump();
    this.kick();
    return live;
  }

  private addReason(c: Live, trigger: string, source: string, t: number, severity: Severity, pair: string): void {
    const r: Reason = { trigger, source, t, last: t, count: 1, severity };
    c.reasonMap.set(pair, r);
    c.info.reasons.push(r);
    if (severity > c.info.severity) c.info.severity = severity;
    if (c.info.kind === 'trigger') this.hourCount(pair, trigger, source).captures++;
  }

  private extend(c: Live, until: number): void {
    const u = Math.min(until, c.maxUntil);
    if (u > c.info.until) c.info.until = u;
  }

  private time(t: number, c: Live): string {
    return this.timeText !== null ? this.timeText(t) : this.times.write(t + c.offset, 0);
  }

  // --- the hourly limit ------------------------------------------------------------------------------------------

  private hourCount(pair: string, trigger: string, source: string): HourCount {
    let h = this.hourCounts.get(pair);
    if (h === undefined) this.hourCounts.set(pair, (h = { trigger, source, captures: 0, counted: 0 }));
    return h;
  }

  /** True (and counted) when the pair has had `perHour` captures this hour. */
  private limited(pair: string): boolean {
    const h = this.hourCounts.get(pair);
    if (h === undefined || h.captures < this.perHour) return false;
    h.counted++;
    this.counted++;
    return true;
  }

  private roll(now: number): void {
    if (now < this.hourStart + HOUR) return;
    const end = this.hourStart + HOUR;
    this.report(this.hourStart, end);
    this.hourStart += HOUR * Math.floor((now - this.hourStart) / HOUR);
  }

  /** A `captures-limited` line per kind and source counted in the hour from `from`, then a new hour. */
  private report(from: number, to: number): void {
    for (const h of this.hourCounts.values()) {
      if (h.counted === 0) continue;
      this.events?.(to, 'captures-limited', {
        trigger: h.trigger, source: h.source, counted: h.counted, captures: h.captures, per_hour: this.perHour, from: this.plainTime(from), to: this.plainTime(to),
      });
    }
    this.hourCounts.clear();
  }

  private plainTime(t: number): string {
    return this.timeText !== null ? this.timeText(t) : this.times.write(t + this.clock.wall() - this.clock.now(), 0);
  }

  private armHour(): void {
    const due = this.hourStart + HOUR - this.clock.now();
    this.cancelHour = this.clock.timer(due, () => {
      this.cancelHour = null;
      if (!this.on) return;
      this.roll(this.clock.now());
      this.armHour();
    });
  }

  // --- formatting in slices --------------------------------------------------------------------------------------

  private armPump(): void {
    if (this.cancelPump !== null || this.active.length === 0) return;
    this.cancelPump = this.clock.timer(this.pumpMs, () => {
      this.cancelPump = null;
      this.kick();
      this.armPump();
    });
  }

  private kick(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    this.schedule(() => {
      this.scheduled = false;
      void this.runNow().then((more) => {
        if (more) this.kick();
      });
    });
  }

  private runNow(): Promise<boolean> {
    if (this.running === null) {
      this.running = this.step().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  /** One slice: the budget if it changed, else the first capture with lines due. True when it did something. */
  private async step(): Promise<boolean> {
    if (this.needEvict) {
      this.needEvict = false;
      await this.evict();
      return true;
    }
    const now = this.clock.now();
    for (const c of this.active) {
      try {
        if (c.file === null) c.file = await this.sink.begin(c.info.name, c.info);
        const closing = c.stopping || now >= c.info.until + this.graceMs;
        const t0 = perfNow();
        const all = this.formatSlice(c, closing);
        const finishing = closing && all;
        if (finishing) c.writer.flush();
        let text = '';
        if (!c.began) {
          c.began = true;
          text = this.headText(c);
        }
        const n = c.buf.length;
        if (n > 0) {
          text += c.buf.join('');
          c.buf.length = 0;
          c.info.lines += n;
        }
        if (finishing) text += this.endLine(c);
        const t1 = perfNow();
        if (n > 0) this.timed(t1 - t0);
        this.hold();
        if (text !== '') {
          c.info.chars += text.length;
          // The write is started in the same task (a sync access handle writes before it returns): what the slice
          // held the thread is the formatting and the start of its write.
          const w = c.file.write(text);
          this.held(c, n, t0, t1, perfNow());
          await w;
        }
        if (finishing) {
          const stored = await c.file.end();
          this.finish(c, typeof stored === 'number' ? stored : c.info.chars);
          await this.evict();
          return true;
        }
        if (text !== '') return true;
      } catch (e) {
        await this.fail(c, e);
        return true;
      }
    }
    return false;
  }

  /** Formats the window's tuples from the cursor, at most a slice of lines; true when every tuple pushed so far is
   * done. While open it waits at a tuple past the window's end (the window may still grow); closing, it skips it. */
  private formatSlice(c: Live, closing: boolean): boolean {
    const ring = this.ring;
    if (c.cursor < ring.first) {
      c.info.lost += ring.first - c.cursor;
      c.cursor = ring.first;
    }
    const end = ring.end;
    const from = c.info.from;
    const until = c.info.until;
    const max = this.sliceLines;
    const u = this.scratch;
    while (c.cursor < end && c.buf.length < max) {
      const t = ring.tAt(c.cursor);
      if (t > until) {
        if (!closing) return false;
        c.cursor++;
        continue;
      }
      c.cursor++;
      if (t < from) continue;
      c.writer.add(ring.read(c.cursor - 1, u));
      c.info.tuples++;
    }
    return c.cursor >= end;
  }

  /** G7b: a slice's hold of the thread (format and write); over `slowSliceMs` a `capture-slow` events line. */
  private held(c: Live, lines: number, t0: number, t1: number, t2: number): void {
    const ms = t2 - t0;
    if (ms > this.holdMsMax) this.holdMsMax = ms;
    if (ms <= this.slowSliceMs) return;
    this.slowSlices++;
    this.events?.(this.clock.now(), 'capture-slow', { name: c.info.name, ms: Math.round(ms * 10) / 10, format_ms: Math.round((t1 - t0) * 10) / 10, write_ms: Math.round((t2 - t1) * 10) / 10, lines, limit_ms: this.slowSliceMs });
  }

  private timed(ms: number): void {
    this.slices++;
    this.sliceMsSum += ms;
    if (ms > this.sliceMsMax) this.sliceMsMax = ms;
  }

  /** The lowest cursor an open capture still needs: the ring grows rather than overwrite it. */
  private hold(): void {
    let h = Infinity;
    for (const c of this.active) if (c.cursor < h) h = c.cursor;
    this.ring.hold = h;
  }

  private headText(c: Live): string {
    const i = c.info;
    const head = this.header !== null ? this.header(i) : '# debug capture, format 2\n# columns: time\tsource\tkind\tdetails\n';
    const r = i.reasons[0];
    return `${head}${this.time(i.from, c)}\tcapture\tcapture-begin\t${detailsText({
      id: i.id, reason: r.trigger, source: r.source, severity: SEVERITY_NAMES[i.severity], at: this.time(r.t, c),
      before_s: s1(r.t - i.from), after_s: s1(i.until - r.t),
    })}\n`;
  }

  private endLine(c: Live): string {
    const i = c.info;
    return `${this.time(i.until, c)}\tcapture\tcapture-end\t${detailsText(this.endDetails(i))}\n`;
  }

  private endDetails(i: CaptureInfo): Record<string, DetailValue> {
    let triggers = 0;
    for (const r of i.reasons) triggers += r.count;
    const d: Record<string, DetailValue> = {
      id: i.id, reasons: reasonsText(i.reasons), triggers, severity: SEVERITY_NAMES[i.severity], from: this.plainTime(i.from), span_s: s1(i.until - i.from), exchanges: i.tuples, lines: i.lines,
    };
    if (i.lost > 0) d.lost = i.lost;
    if (i.stopped) d.stopped = true;
    return d;
  }

  // --- the budget ------------------------------------------------------------------------------------------------

  private finish(c: Live, stored: number): void {
    const i = c.info;
    i.stored = stored;
    for (const k of c.reasonMap.keys()) {
      if (!this.seenPairs.has(k)) {
        this.seenPairs.add(k);
        i.first = true;
      }
    }
    this.remove(c);
    this.keptList.push(i);
    this.events?.(this.clock.now(), 'capture-end', { name: i.name, ...this.endDetails(i), stored_bytes: stored, first: i.first });
  }

  private remove(c: Live): void {
    const at = this.active.indexOf(c);
    if (at >= 0) this.active.splice(at, 1);
    if (this.auto === c) this.auto = null;
    this.hold();
  }

  private async fail(c: Live, e: unknown): Promise<void> {
    this.remove(c);
    this.events?.(this.clock.now(), 'capture-failed', { name: c.info.name, error: e instanceof Error ? e.message : String(e) });
    try {
      await this.sink.remove(c.info.name);
    } catch {
      // nothing more to do: the events line says it failed
    }
  }

  /** While the stored total is over the cap: drops the lowest severity, oldest first, never a first of its kind. */
  private async evict(): Promise<void> {
    let total = 0;
    for (const c of this.keptList) total += c.stored;
    while (total > this.capBytes) {
      let pick = -1;
      for (let k = 0; k < this.keptList.length; k++) {
        const c = this.keptList[k];
        if (c.first) continue;
        if (pick < 0 || c.severity < this.keptList[pick].severity) pick = k;
      }
      if (pick < 0) return;
      const [c] = this.keptList.splice(pick, 1);
      total -= c.stored;
      this.dropped++;
      this.droppedBytes += c.stored;
      this.events?.(this.clock.now(), 'capture-dropped', {
        name: c.name, reasons: reasonsText(c.reasons), severity: SEVERITY_NAMES[c.severity], stored_bytes: c.stored, total_bytes: total, cap_bytes: this.capBytes,
      });
      try {
        await this.sink.remove(c.name);
      } catch (e) {
        this.events?.(this.clock.now(), 'capture-failed', { name: c.name, error: e instanceof Error ? e.message : String(e) });
      }
    }
  }
}
