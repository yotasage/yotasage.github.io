// The bench core's ports (D38, D39, D47, D48, F4), moved out of core.ts in step X7: the port sources ("Connect
// all" arms them), a record per port, the scan that opens free ports and has links.ts bind them by serial, the
// retries after a loss, and how a link's end is settled (closed by the visitor, lost, not answering, unplugged or
// frozen). The core hands it its clock, its instruments and the few ways it has of telling the page (`ScanHost`);
// the drivers, logs and files stay in core.ts.

import type { Clock } from '../clock';
import type { ConnectOptions, Instrument } from '../drivers/identify';
import type { LinkRouter } from '../links';
import { SESSION, type EventLog } from '../log/events';
import type { CloseInfo } from '../transport/transport';
import type { DiagNote } from './diagnostics';
import { Metered, withTimeout, type PortHandle, type PortSource } from './ports';
import { errorText, type BusyView, type InstrumentStatus, type PortStatus, type PortView } from './protocol';
import { linkEnd, portView, type Inst, type PortRec, type Src } from './state';
import { RxErrors, type RxDetails } from './rxerrors';

/** Waits between looks for a lost instrument, ms; the last one repeats. */
export const RETRY_MS: readonly number[] = [300, 1000, 2000, 5000];
/** Looks without a port event before the worker waits for one (or for "Connect all"). */
export const RETRY_MAX = 60;
/** Opens in a row of a port that does not open, answer or bind, `RETRY_MS` apart, before the slow tries. */
export const PORT_TRIES = 5;
/** BL547 (owner, 2026-12-17): after `PORT_TRIES`, the port of a lost or not-answering instrument that is still there
 * is tried on, never given up: `SLOW_EACH` tries `SLOW_MS[0]` apart, `SLOW_EACH` tries `SLOW_MS[1]` apart, then
 * every `SLOW_MS[2]`, until it binds, the visitor connects or disconnects it, or its port goes. */
export const SLOW_MS: readonly number[] = [300_000, 600_000, 900_000];
export const SLOW_EACH = 5;
export const OPEN_TIMEOUT_MS = 5000;
/** How long the port list is given to say whether the port of a link that ended is still there. */
export const GONE_LIST_MS = 1000;
/** BL523: how long a scan gives the port list (`getPorts()`). One that never answers is raced as a link's close is
 * (D48): the scan goes on without that source's ports, says so in the problems, and the next scan asks again. */
export const LIST_TIMEOUT_MS = 5000;
export const LIST_LATE = 'The browser did not list its ports in time: the next look asks again.';
export const STUCK = 'Its USB port is stuck: switch the instrument off and on, then reload the page.';
const NOT_CLOSED = 'The port did not close: power-cycle the instrument, then reload the page.';

/** What the ports need of the core. */
export interface ScanHost {
  readonly clock: Clock;
  /** Every instrument since the worker started, by key (the core's own map). */
  readonly insts: ReadonlyMap<string, Inst>;
  ready(): boolean;
  router(): LinkRouter;
  events(): EventLog;
  note(key: string, n: DiagNote): void;
  setStatus(i: Inst, status: InstrumentStatus): void;
  problem(text: string): void;
  touch(): void;
  wall(t: number): number;
  begin(what: BusyView['what'], key: string | null, total: number): BusyView;
  end(b: BusyView): void;
  /** C6: the visitor removed (hid) this instrument. */
  hidden(key: string): boolean;
  /** C6: a hidden instrument was identified on `rec` (its session already ended); nothing is shown or logged. */
  seenHidden(rec: PortRec, identity: Instrument): Promise<void>;
  /** BL556: a receive error's debug log line (the core's `BenchDebug.rxError`). */
  rxDebug?(t: number, source: string, details: RxDetails): void;
}

/** What a link's end is judged by, taken when it ended (review 3, finding 10). */
interface Ending {
  leaving: boolean;
  faulted: boolean;
  raw: string;
  /** `i.gen` then: a later bind moves it on (`startDriver`), and the instrument is then another life's. */
  gen: number;
}

export class PortScan {
  readonly srcs: Src[] = [];
  readonly ports = new Map<PortHandle, PortRec>();
  readonly byId = new Map<string, PortRec>();
  /** The scans run one after the other; this resolves when the last one queued has run. */
  scans: Promise<void> = Promise.resolve();
  /** Looks since the last port event or "Connect all" (`RETRY_MS`, `RETRY_MAX`). */
  retryN = 0;
  private autoQueued = false;
  private cancelRetry: (() => void) | null = null;
  /** Clock ms of the next fast look (`planRetry`), while one is planned. */
  private retryAt = 0;
  private cancelSlow: (() => void) | null = null;
  /** Port objects that did not close (D48): never opened again, also when one leaves the list and comes back. */
  private readonly stuck = new WeakSet<PortHandle>();
  /** C6: port objects a hidden instrument was found on this visit (by its `*IDN?`, or hidden while on it), with its
   * key: not opened again while the key stays hidden. A reload forgets them (the port is then asked once more). */
  private readonly hiddenOn = new WeakMap<PortHandle, string>();
  /** G3, reconnect after a reload: only these instruments are bound by the scans without a key (this one and the
   * automatic ones after it), until "Connect all", Add instrument or the simulated bench clears it (null: all). An
   * instrument found that is not here is given its keys back and its port closed (`released`). */
  want: ReadonlySet<string> | null = null;

  /** BL556: every port's receive errors, folded into diagnostics, events lines and debug lines. */
  readonly rx: RxErrors;

  constructor(private readonly host: ScanHost) {
    this.rx = new RxErrors({
      clock: host.clock,
      events: () => (host.ready() ? host.events() : null),
      note: (key, n) => host.note(key, n),
      debug: (t, source, d) => host.rxDebug?.(t, source, d),
    });
  }

  /** Whether "Connect all" holds for any source. */
  get armed(): boolean {
    for (const s of this.srcs) if (s.armed) return true;
    return false;
  }

  add(source: PortSource, sim: boolean): Src {
    const src: Src = { source, armed: false, sim, unwatch: () => {}, seen: new WeakSet(), noted: false };
    src.unwatch = source.watch(() => {
      if (src.armed) {
        this.retryN = 0;
        this.autoScan();
      }
    });
    this.srcs.push(src);
    return src;
  }

  /** A source taken away (the simulated bench switched off): its watch, the source and its ports' records go. */
  remove(src: Src): void {
    src.unwatch();
    src.source.dispose?.();
    this.srcs.splice(this.srcs.indexOf(src), 1);
    for (const [h, rec] of this.ports) {
      if (rec.src !== src) continue;
      this.ports.delete(h);
      this.byId.delete(h.id);
    }
  }

  /** Stops looking: every source disarmed, the next look called off; resolves when the scan under way is done. */
  halt(): Promise<void> {
    for (const s of this.srcs) s.armed = false;
    if (this.cancelRetry !== null) this.cancelRetry();
    this.cancelRetry = null;
    if (this.cancelSlow !== null) this.cancelSlow();
    this.cancelSlow = null;
    return this.scans;
  }

  /** On shutdown, after `halt`: every source's watch and the sources go. */
  dispose(): void {
    this.rx.flush();
    for (const s of this.srcs) {
      s.unwatch();
      s.source.dispose?.();
    }
    this.srcs.length = 0;
  }

  views(): PortView[] {
    const out: PortView[] = [];
    for (const rec of this.ports.values()) if (!rec.hidden) out.push(portView(rec));
    return out;
  }

  /** C6: whether a hidden instrument is on the port (found this visit, or a simulated port's own); marks it so. */
  private isHidden(rec: PortRec): boolean {
    const h = rec.handle;
    const k = this.hiddenOn.get(h) ?? h.known;
    if (k === undefined || !this.host.hidden(k)) return false;
    if (!rec.hidden || rec.key !== k) {
      rec.hidden = true;
      rec.key = k;
      this.host.touch();
    }
    return true;
  }

  /** C6: the instrument on `rec` was just hidden (its link released): the port is not opened again this visit. */
  hideOn(rec: PortRec, key: string): void {
    this.hiddenOn.set(rec.handle, key);
    if (this.ports.get(rec.handle) !== rec) return;
    rec.hidden = true;
    rec.key = key;
    this.host.touch();
  }

  /** C6: the instrument was shown again (or forgotten): its ports are free for the next "Connect all" or port event. */
  shown(key: string): void {
    for (const rec of this.ports.values()) {
      if (!rec.hidden || rec.key !== key) continue;
      rec.hidden = false;
      rec.tries = 0;
      this.hiddenOn.delete(rec.handle);
      if (rec.status !== 'frozen') this.set(rec, 'free', '');
    }
    this.host.touch();
  }

  /** C6: the port the instrument was last identified on in this visit and is still listed, if any. */
  recOf(key: string): PortRec | undefined {
    let found: PortRec | undefined;
    for (const rec of this.ports.values()) {
      if (rec.key !== key) continue;
      if (rec.hidden || rec.status === 'bound') return rec;
      found ??= rec;
    }
    return found;
  }

  /** C6: a port whose permission was given up: it leaves the list now (the browser's `getPorts()` drops it too). */
  drop(rec: PortRec): void {
    if (this.ports.get(rec.handle) !== rec) return;
    this.ports.delete(rec.handle);
    this.byId.delete(rec.handle.id);
    this.host.touch();
  }

  /** C6 (the owner after R4): lists every source's granted ports without opening any (at the worker's start), so a
   * port granted later through Add instrument is known as new. */
  async note(): Promise<void> {
    for (const src of this.srcs) {
      if (src.sim) continue;
      try {
        for (const h of await withTimeout(this.host.clock, src.source.list(), LIST_TIMEOUT_MS, LIST_LATE)) src.seen.add(h);
        src.noted = true;
      } catch {
        // Not listed now: no port is taken as granted just now.
      }
    }
  }

  /** `added`: right after the visitor granted a port through Add instrument (the browser's list). */
  scan(auto: boolean, only: Src | null, key: string | null = null, added = false): Promise<void> {
    const run = this.scans.then(() => this.scanOnce(auto, only, key, added));
    this.scans = run.catch((e) => this.host.problem(`Looking for instruments failed: ${errorText(e)}`));
    return run;
  }

  autoScan(): void {
    if (this.autoQueued || !this.host.ready()) return;
    this.autoQueued = true;
    void this.scan(true, null).catch(() => {});
  }

  private async scanOnce(auto: boolean, only: Src | null, key: string | null, added = false): Promise<void> {
    if (auto) this.autoQueued = false;
    const host = this.host;
    if (!host.ready()) return;
    const todo: PortRec[] = [];
    for (const src of this.srcs) {
      if (!src.armed || (only !== null && src !== only)) continue;
      let handles: PortHandle[];
      try {
        handles = await withTimeout(host.clock, src.source.list(), LIST_TIMEOUT_MS, LIST_LATE);
      } catch (e) {
        host.problem(`The ports could not be listed: ${errorText(e)}`);
        continue;
      }
      for (const [h, rec] of this.ports) {
        if (rec.src !== src || rec.busy || rec.status === 'bound' || handles.includes(h)) continue;
        const i = rec.key === null ? undefined : host.insts.get(rec.key);
        if (i !== undefined && i.rec === rec) {
          if (i.status === 'frozen') {
            // Review 3, finding 9: found stuck while the list hung or failed (taken as still there), its port has
            // left since: unplugged after all, so plugging it in again brings it back. The stuck port object
            // itself is never opened again (D48, `stuck`).
            i.reason = 'unplugged';
            i.suspect = true;
            i.losses++;
            host.note(i.key, { t: host.clock.now(), kind: 'portGone', message: 'Its USB port went away (a cable, the hub or its power): waiting for it to come back.' });
            host.setStatus(i, 'lost');
          } else if (i.status === 'notAnswering' || (i.status === 'lost' && i.reason !== 'unplugged')) {
            // Its link ended (or it stopped answering, R1's supplies) and then its port went away: unplugged (F4).
            i.reason = 'unplugged';
            host.note(i.key, { t: host.clock.now(), kind: 'portGone', message: 'Its USB port went away (a cable, the hub or its power): waiting for it to come back.' });
            host.setStatus(i, 'lost');
          }
        }
        this.ports.delete(h);
        this.byId.delete(h.id);
        host.touch();
      }
      const noted = src.noted;
      src.noted = true;
      for (const h of handles) {
        // Never listed in this visit before, right after Add instrument: the visitor granted it just now.
        const granted = added && noted && !src.seen.has(h);
        src.seen.add(h);
        let rec = this.ports.get(h);
        if (rec === undefined) {
          rec = { handle: h, src, status: 'free', message: '', key: null, since: host.wall(host.clock.now()), tries: 0, at: 0, busy: false, metered: null, hidden: false };
          this.ports.set(h, rec);
          this.byId.set(h.id, rec);
          const r = rec;
          h.rxErrors = (e) => this.rx.add(r.status === 'bound' ? r.key : null, h.label, e);
          host.touch();
        }
        if (granted) rec.granted = true;
        if (this.isHidden(rec)) continue;
        if (key !== null && rec.key !== key && rec.key !== null) continue;
        if (key === null && this.want !== null && rec.key !== null && !this.want.has(rec.key)) continue;
        if (!auto) rec.tries = 0;
        if (this.eligible(rec, auto)) todo.push(rec);
      }
    }
    if (todo.length > 0) {
      const b = host.begin('connecting', null, todo.length);
      await Promise.all(
        todo.map(async (rec) => {
          try {
            await this.tryPort(rec, undefined, key === null ? this.want : null);
          } catch (e) {
            this.set(rec, 'failed', errorText(e));
          }
          rec.busy = false;
          b.done++;
          host.touch();
        }),
      );
      host.end(b);
    }
    this.planRetry();
  }

  private eligible(rec: PortRec, auto: boolean): boolean {
    if (rec.busy || rec.hidden) return false;
    // A stuck port object back in the list (a new record) is marked again; one still marked keeps its message.
    if (rec.handle.frozen || (rec.status !== 'frozen' && this.stuck.has(rec.handle))) {
      this.set(rec, 'frozen', NOT_CLOSED);
      return false;
    }
    if (!auto) return rec.status !== 'bound' && rec.status !== 'frozen' && rec.status !== 'opening' && rec.status !== 'identifying';
    if (this.fast(rec)) return true;
    const due = this.slowDue(rec);
    if (due !== null && due <= this.host.clock.now()) return true;
    switch (rec.status) {
      case 'free':
      case 'silent':
      case 'failed':
        return false;
      case 'bound':
      case 'frozen':
      case 'opening':
      case 'identifying':
        return false;
      default:
        return !auto;
    }
  }

  set(rec: PortRec, status: PortStatus, message: string): void {
    if (status === 'frozen') this.stuck.add(rec.handle);
    if (rec.status === status && rec.message === message) return;
    const said = rec.status !== status;
    rec.status = status;
    rec.message = message;
    const host = this.host;
    rec.since = host.wall(host.clock.now());
    if (said && (status === 'streaming' || status === 'silent' || status === 'unknown' || status === 'failed' || status === 'frozen' || status === 'duplicate')) {
      host.events().line(host.clock.now(), SESSION, 'error', `port=${rec.handle.label}; status=${status}; ${message}`);
    }
    host.touch();
  }

  /** One life of a port: open, identify (its bytes go nowhere else, D47), bind by serial. */
  private async tryPort(rec: PortRec, before?: ConnectOptions['before'], want: ReadonlySet<string> | null = null): Promise<void> {
    const h = rec.handle;
    const clock = this.host.clock;
    rec.busy = true;
    rec.tries++;
    rec.at = clock.now();
    this.set(rec, 'opening', '');
    const opening = h.open();
    let metered: Metered;
    try {
      metered = new Metered(await withTimeout(clock, opening, OPEN_TIMEOUT_MS, 'The port did not open in time.'), clock);
    } catch (e) {
      // A port that opens after all is closed again.
      opening.then((t) => t.close('opened too late').catch(() => {}), () => {});
      this.set(rec, h.frozen ? 'frozen' : 'failed', errorText(e));
      return;
    }
    rec.metered = metered;
    this.set(rec, 'identifying', '');
    const skip = want === null ? undefined : (id: { key: string }) => !want.has(id.key);
    const adopted = await this.host.router().adopt(metered, h.id, before, skip).catch((e: unknown) => {
      void metered.close('not identified').catch(() => {});
      throw e;
    });
    if (adopted.kind === 'bound') return; // the core's onBound did the rest
    if (adopted.kind === 'hidden') {
      // C6: given `SYST:LOC` and closed by the router; this port is not opened again in this visit.
      const key = adopted.identity.key;
      this.hiddenOn.set(h, key);
      rec.hidden = true;
      rec.key = key;
      rec.metered = null;
      if (adopted.session.frozen) this.set(rec, 'frozen', NOT_CLOSED);
      else this.set(rec, 'released', '');
      await this.host.seenHidden(rec, adopted.identity);
      return;
    }
    if (adopted.kind === 'skipped') {
      // G3: not one asked for after the reload: its port as after a Disconnect ("Connect all" opens it again).
      rec.key = adopted.identity.key;
      rec.metered = null;
      this.set(rec, adopted.session.frozen ? 'frozen' : 'released', '');
      return;
    }
    if (adopted.kind === 'duplicate') {
      rec.key = adopted.identity.key;
      this.set(rec, 'duplicate', `${adopted.identity.key} already has a link.`);
      return;
    }
    const id = adopted.identity;
    // Nothing is sent to it (a streaming meter is left as it is); the port is closed, the close raced by the session.
    await adopted.session.close('not an instrument this tool knows');
    if (adopted.session.frozen) this.set(rec, 'frozen', NOT_CLOSED);
    else if (id.kind === 'streaming') this.set(rec, 'streaming', `A meter left streaming its readings (${id.sample.trim()}): switch it off and on, then connect again.`);
    else if (id.kind === 'silent') this.set(rec, 'silent', id.message);
    else this.set(rec, 'unknown', id.reply.slice(0, 80));
  }

  /** K1: one port opened again now, in the queue of scans, with `before` run on its new session ahead of the
   * identity (Stop the stream, D67). Rejects with the reason the port's status then shows. */
  reopen(rec: PortRec, before: NonNullable<ConnectOptions['before']>): Promise<void> {
    const run = this.scans.then(async () => {
      if (rec.busy || rec.hidden || this.ports.get(rec.handle) !== rec) throw new Error('The port is busy or has gone.');
      rec.tries = 0;
      try {
        await this.tryPort(rec, before);
      } catch (e) {
        this.set(rec, 'failed', errorText(e));
        throw e;
      } finally {
        rec.busy = false;
        this.host.touch();
      }
    });
    this.scans = run.catch(() => {});
    return run;
  }

  /** Whether the automatic looks open it now: a free, silent or failed port short of `PORT_TRIES`. */
  private fast(rec: PortRec): boolean {
    return (rec.status === 'free' || rec.status === 'silent' || rec.status === 'failed') && rec.tries < PORT_TRIES;
  }

  /** BL547: the clock ms of a slow try of the port of a lost or not-answering instrument that the fast looks no longer
   * open (past `PORT_TRIES`, or one that answered something not an instrument), or null when it has none. */
  private slowDue(rec: PortRec): number | null {
    if (rec.key === null || rec.busy || rec.hidden || !rec.src.armed || this.fast(rec)) return null;
    if (rec.status !== 'free' && rec.status !== 'silent' && rec.status !== 'failed' && rec.status !== 'unknown') return null;
    if (this.ports.get(rec.handle) !== rec || (this.want !== null && !this.want.has(rec.key))) return null;
    const i = this.host.insts.get(rec.key);
    if (i === undefined || i.rec !== rec || i.session !== null || (i.status !== 'lost' && i.status !== 'notAnswering')) return null;
    const n = Math.floor(Math.max(0, rec.tries - PORT_TRIES) / SLOW_EACH);
    return rec.at + SLOW_MS[n < SLOW_MS.length ? n : SLOW_MS.length - 1];
  }

  /** BL547: one timer for the earliest slow try; planned again after every scan and every link's end. */
  private planSlow(): void {
    if (this.cancelSlow !== null) this.cancelSlow();
    this.cancelSlow = null;
    if (!this.host.ready()) return;
    let due = Infinity;
    for (const rec of this.ports.values()) {
      const d = this.slowDue(rec);
      if (d !== null && d < due) due = d;
    }
    if (due === Infinity) return;
    this.cancelSlow = this.host.clock.timer(Math.max(0, due - this.host.clock.now()), () => {
      this.cancelSlow = null;
      this.autoScan();
    });
  }

  /** BL547: the clock ms of the next automatic try of a lost or not-answering instrument's port, or null (the page's
   * `nextTry`). */
  nextTry(i: Inst): number | null {
    const rec = i.rec;
    if (rec === null || rec.busy || i.session !== null || (i.status !== 'lost' && i.status !== 'notAnswering')) return null;
    if (this.ports.get(rec.handle) !== rec || rec.hidden || !rec.src.armed) return null;
    if (this.fast(rec)) return this.cancelRetry !== null ? this.retryAt : null;
    return this.slowDue(rec);
  }

  planRetry(): void {
    this.planSlow();
    if (this.cancelRetry !== null || !this.host.ready() || this.retryN >= RETRY_MAX) return;
    let need = false;
    for (const i of this.host.insts.values()) if ((i.status === 'lost' || i.status === 'notAnswering') && i.rec !== null && i.rec.src.armed) need = true;
    if (!need) {
      for (const rec of this.ports.values()) {
        if (rec.src.armed && !rec.busy && !rec.hidden && this.fast(rec) && rec.tries > 0) need = true;
      }
    }
    if (!need) return;
    const wait = RETRY_MS[this.retryN < RETRY_MS.length ? this.retryN : RETRY_MS.length - 1];
    this.retryN++;
    this.retryAt = this.host.clock.now() + wait;
    this.cancelRetry = this.host.clock.timer(wait, () => {
      this.cancelRetry = null;
      this.autoScan();
    });
  }

  private retrySoon(): void {
    this.retryN = 0;
    if (this.cancelRetry !== null) this.cancelRetry();
    this.cancelRetry = null;
    this.planRetry();
  }

  /** An instrument's link ended at `t` (the core has let go of its session and driver and moved `i.gen` on). F4:
   * whether the port is still there decides (`linkEnd`); the port stays `bound` while that is looked up. Finding
   * 10: what the end is judged by is taken now, as the instrument may be bound again before the list answers. */
  unbound(i: Inst, rec: PortRec | undefined, info: CloseInfo, frozen: boolean, t: number): void {
    const e: Ending = { leaving: i.leaving, faulted: i.faulted, raw: i.faulted && i.raw !== '' ? i.raw : info.message, gen: i.gen };
    if (!frozen && (e.leaving || (!e.faulted && !info.lost))) this.settle(i, rec, info, e, false, false, t);
    else void this.gone(rec).then((gone) => this.settle(i, rec, info, e, frozen, gone, t));
  }

  /** The browser said the port left, or it is not listed (a list that hangs or fails: still there, until a scan
   * finds it gone, finding 9). */
  private async gone(rec: PortRec | undefined): Promise<boolean> {
    if (rec === undefined || rec.handle.left === true) return true;
    try {
      return !(await withTimeout(this.host.clock, rec.src.source.list(), GONE_LIST_MS, 'list')).includes(rec.handle);
    } catch {
      return false;
    }
  }

  private settle(i: Inst, rec: PortRec | undefined, info: CloseInfo, e: Ending, frozen: boolean, gone: boolean, t: number): void {
    const host = this.host;
    const end = linkEnd(e.leaving, e.faulted, info.lost, frozen, gone);
    // Bound again (on another port object) while the list was asked: that life's status, reason and text stand.
    const same = i.gen === e.gen;
    host.events().disconnect(t, i.key, info, end.status === 'frozen', gone);
    if (same) {
      i.raw = e.raw;
      i.message = '';
      i.reason = end.reason;
    }
    host.note(i.key, { t, kind: end.kind, message: end.message, raw: e.raw });
    if (end.status === 'frozen') {
      if (rec !== undefined) this.set(rec, 'frozen', STUCK);
      if (same) {
        host.setStatus(i, 'frozen');
        // A list that hung or failed may have kept a port that has left: the next look turns it to unplugged.
        this.autoScan();
      }
      return;
    }
    if (end.status === 'disconnected') {
      if (rec !== undefined && rec.status === 'bound') this.set(rec, 'released', '');
      if (same) host.setStatus(i, 'disconnected');
      return;
    }
    // The old link was lost all the same: it counts, whichever life the instrument is on now.
    i.losses++;
    if (same) i.suspect = info.lost || gone;
    if (rec !== undefined && rec.status === 'bound') {
      if (info.lost || gone) rec.tries = 0;
      this.set(rec, 'free', '');
    }
    if (same) host.setStatus(i, end.status);
    this.retrySoon();
  }
}
