// The `clocks` command (M4, D74, D75, D78): each instrument's clock measured once after its connect and on request,
// and set from this computer's clock on the visitor's request, through lib/bench/drivers/clock.ts. Every
// measurement is a `clock` line in the events file and the instrument's `clock` view; every instrument a set was
// asked for (but an unticked supply) gets a `clock-set` line with before and after. The wait is a `clocks` busy
// counted in instruments.
//
// Safety: measuring is queries only (`SYST:TIME?`, `SYST:DATE?`, on both drivers' allow-lists). Setting is the only
// write, sent through the action gate with `clock-set` opened on each session for this command only; a meter whose
// own log runs is refused (asked again right before, D58), a supply only when `supplies` names it (its own log is
// not read, D36, D61 d), an instrument paused for its front panel or not connected is never touched, and two sets
// never overlap. X9 (D81): an instrument that is not simulated is refused before anything is sent to it until
// `REAL_ACTIONS_ALLOWED` lists `clock-set` (measuring stays).

import { measureClock, setClocks, Stop, type ClockEnv, type ClockReading, type SetOutcome, type SetTarget } from '../drivers/clock';
import { realRefusal } from '../scpi/policy';
import type { Inst } from './state';
import type { BusyView, ClockResult, ClocksReply, ClockView } from './protocol';
import type { ToolHost } from './tools';

/** After a set, the clocks are measured again this long later (set-clocks.ps1 waited 300 ms). */
const SETTLE_MS = 300;

const text = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const seconds = (v: ClockView | null): string => (v === null ? 'unknown' : v.offsetS.toFixed(3));

function result(key: string, r: ClockResult['result'], reason: string, before: ClockView | null = null, after: ClockView | null = null): ClockResult {
  return { key, result: r, reason, before, after, date: '', time: '', lateMs: null, tries: 0, errors: [] };
}

export class Clocks {
  private readonly views = new Map<string, ClockView>();
  /** The measurement running on each instrument: a second request joins it. */
  private readonly running = new Map<string, Promise<ClockView>>();
  private readonly stop = new Stop();
  private setting = false;
  private auto: BusyView | null = null;
  private autoLeft = 0;

  /** M5: why an instrument's clock is not read now for another reason ('' none): its files are being read. */
  blocked: (key: string) => string = () => '';

  constructor(private readonly host: ToolHost) {}

  /** M5: a set runs (nothing else is sent to the instruments' files then). */
  get busy(): boolean {
    return this.setting;
  }

  /** M5: resolves when no measurement runs on the instrument. */
  idle(key: string): Promise<void> {
    const r = this.running.get(key);
    return r === undefined ? Promise.resolve() : r.then(() => undefined, () => undefined);
  }

  /** The clock as last measured, for the instrument's view. */
  of(key: string): ClockView | null {
    return this.views.get(key) ?? null;
  }

  /** At shutdown: every wait ends and nothing more is sent. */
  end(): void {
    this.stop.stop();
  }

  /** After an instrument's connect (its driver has read its state): its clock is measured once, in one `clocks`
   * busy with any others connecting at the same time. */
  connected(key: string): void {
    if (this.stop.stopped) return;
    const host = this.host;
    const busy = this.auto ?? (this.auto = host.begin('clocks', null, 0));
    busy.total++;
    this.autoLeft++;
    host.touch();
    void this.measureOne(key, 'connect').then(() => {
      busy.done++;
      if (--this.autoLeft === 0) {
        this.auto = null;
        host.end(busy);
      } else host.touch();
    });
  }

  /** `clocks { action: 'measure' }`: the instruments named, or every connected one with a clock this version reads. */
  async measure(keys: readonly string[] | undefined): Promise<ClocksReply> {
    if (this.setting) throw new Error('The clocks are being set: measure them when that is done.');
    const host = this.host;
    const list = keys !== undefined ? Array.from(new Set(keys)) : Array.from(host.insts.values()).filter((i) => this.usable(i) === '').map((i) => i.key);
    const busy = host.begin('clocks', null, list.length);
    try {
      const results = await Promise.all(
        list.map(async (key) => {
          const r = await this.measureOne(key, 'request');
          busy.done++;
          host.touch();
          return r;
        }),
      );
      return { results };
    } finally {
      host.end(busy);
    }
  }

  /** `clocks { action: 'set' }` (D75): the instruments named, a supply only when `supplies` names it too. */
  async set(keys: readonly string[] | undefined, supplies: readonly string[] | undefined): Promise<ClocksReply> {
    if (keys === undefined || keys.length === 0) throw new Error('Name the instruments whose clocks are to be set.');
    if (this.setting) throw new Error('The clocks are being set already.');
    const host = this.host;
    const ticked = new Set(supplies ?? []);
    const list = Array.from(new Set(keys));
    const out = new Map<string, ClockResult>();
    this.setting = true;
    const busy = host.begin('clocks', null, list.length);
    const done = (r: ClockResult, line: boolean): void => {
      out.set(r.key, r);
      busy.done++;
      if (line) this.setLine(r);
      host.touch();
    };
    try {
      // Who may be set at all; nothing is sent to the others.
      const candidates: Inst[] = [];
      for (const key of list) {
        const i = host.insts.get(key);
        const why = this.usable(i);
        if (why !== '') done(result(key, 'refused', why), i !== undefined);
        else if (i!.identity.driver === 'hmc8042' && !ticked.has(key)) {
          // D36, D61 d: an unticked supply gets nothing at all, not even a line in the events file.
          done(result(key, 'refused', 'A supply is set only when it is ticked: the tool cannot tell whether it logs on its own (its Log is not read).'), false);
        } else {
          // X9 (D81): not on a real instrument until the owner's first test; nothing is sent to it, not even a query.
          const locked = realRefusal('clock-set', i!.simulated, host.realAllowed);
          if (locked !== null) done(result(key, 'refused', locked), true);
          else candidates.push(i!);
        }
      }
      // Measured just before (also for the midnight check); one that cannot be read is not set.
      const targets: SetTarget[] = [];
      const befores = new Map<string, ClockView>();
      await Promise.all(
        candidates.map(async (i) => {
          try {
            const before = await this.measured(i, 'set');
            befores.set(i.key, before);
            targets.push({ key: i.key, session: i.session!, meter: i.identity.driver === 'hmc8012', offsetMs: before.offsetS * 1000 });
          } catch (e) {
            done(result(i.key, 'refused', `Its clock could not be read, so it was not set: ${text(e)}`), true);
          }
        }),
      );
      targets.sort((a, b) => list.indexOf(a.key) - list.indexOf(b.key));
      const afters: Promise<void>[] = [];
      await setClocks(targets, this.env(), (o: SetOutcome) => {
        const before = befores.get(o.key) ?? null;
        const r: ClockResult = { ...result(o.key, o.result, o.reason, before), date: o.date, time: o.time, lateMs: o.lateMs, tries: o.tries, errors: o.errors.slice() };
        if (o.result !== 'set' || o.time === '') {
          done(r, true);
          return;
        }
        // Measured again a moment later: where it landed.
        afters.push(
          (async () => {
            const i = host.insts.get(o.key);
            try {
              await this.stop.wait(host.clock, SETTLE_MS);
              if (i === undefined) throw new Error('It is gone.');
              r.after = await this.measured(i, 'set');
            } catch (e) {
              r.reason = r.reason === '' ? `Set, but not measured after: ${text(e)}` : r.reason;
            }
            done(r, true);
          })(),
        );
      });
      await Promise.all(afters);
      return { results: list.map((k) => out.get(k) ?? result(k, 'failed', 'Stopped.')) };
    } finally {
      this.setting = false;
      host.end(busy);
    }
  }

  // --- inside ---------------------------------------------------------------------------------------------------

  private env(): ClockEnv {
    const h = this.host;
    return { clock: h.clock, wallOffset: h.wallOffset(), zone: h.zone, stop: this.stop };
  }

  /** Why its clock is not read now ('' when it can be). */
  private usable(i: Inst | undefined): string {
    if (i === undefined) return 'No such instrument.';
    if (i.identity.driver !== 'hmc8012' && i.identity.driver !== 'hmc8042') return 'This version reads the clock of an HMC8012 or HMC8042 only.';
    if (i.status === 'paused' || i.paused) return 'It is paused for its front panel: let the tool read it again first.';
    if (i.status !== 'connected' || i.session === null || !i.session.open) return 'It is not connected.';
    return this.blocked(i.key);
  }

  private async measureOne(key: string, why: ClockView['why']): Promise<ClockResult> {
    const i = this.host.insts.get(key);
    const reason = this.usable(i);
    if (reason !== '') return result(key, 'refused', reason);
    try {
      return result(key, 'measured', '', null, await this.measured(i!, why));
    } catch (e) {
      return result(key, 'failed', text(e));
    }
  }

  /** Measures it, or joins the measurement running on it; each measurement is written once. */
  private measured(i: Inst, why: ClockView['why']): Promise<ClockView> {
    const key = i.key;
    const running = this.running.get(key);
    if (running !== undefined) return running;
    const host = this.host;
    const p = measureClock(i.session!, this.env()).then(
      (r: ClockReading) => {
        const v: ClockView = { offsetS: Math.round(r.offsetMs) / 1000, uncMs: Math.round(r.uncMs * 10) / 10, t: host.wall(r.t), why };
        this.views.set(key, v);
        host.events().line(r.t, key, 'clock', `offset_s=${v.offsetS.toFixed(3)}; unc_ms=${v.uncMs.toFixed(1)}; why=${why}; queries=${r.queries}`);
        host.touch();
        return v;
      },
      (e: unknown) => {
        if (!this.stop.stopped) host.events().line(host.clock.now(), key, 'clock', `failed=yes; why=${why}; reason=${text(e)}`);
        throw e;
      },
    );
    this.running.set(key, p);
    const drop = (): void => {
      if (this.running.get(key) === p) this.running.delete(key);
    };
    p.then(drop, drop);
    return p;
  }

  private setLine(r: ClockResult): void {
    const parts = [`result=${r.result}`, `before_s=${seconds(r.before)}`, `after_s=${seconds(r.after)}`];
    if (r.after !== null) parts.push(`unc_ms=${r.after.uncMs.toFixed(1)}`);
    if (r.date !== '') parts.push(`date=${r.date}`);
    if (r.time !== '') parts.push(`time=${r.time}`, `late_ms=${r.lateMs === null ? 'unknown' : r.lateMs.toFixed(1)}`, `tries=${r.tries}`);
    if (r.errors.length > 0) parts.push(`errors=${r.errors.join(' | ')}`);
    if (r.reason !== '') parts.push(`reason=${r.reason}`);
    this.host.events().line(this.host.clock.now(), r.key, 'clock-set', parts.join('; '));
  }
}
