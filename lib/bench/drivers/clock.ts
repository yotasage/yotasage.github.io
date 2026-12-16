// The instruments' clocks (M4, D74, D75), on one session each, as the probe scripts did it on the owner's four
// instruments (docs/bench/lab-setup.md "Clocks", probe/set-clocks.ps1, probe/clock.mjs).
//
// Measuring (D74, queries only, both on the drivers' allow-lists): `SYST:TIME?` shows whole seconds, so the offset
// is found from when the seconds tick over. The instrument reads its clock somewhere between a query's send and its
// reply, so the tick lies after the send of the last query that showed the old second and before the reply of the
// first that shows the new one: the offset is taken at the middle of that window, ± half its width. A coarse pass
// (a query every 50 ms) finds the tick to ±25 ms; the queries then pause until just before the next tick and go
// back to back (each waits only for the poll in flight, so a logging meter's polls go on between them), which gives
// about ± one round trip. At most 2.5 s and about 35 queries; `SYST:DATE?` once, after the tick.
//
// Setting (D75): through the action gate only (`clock-set`, opened on the session by `grant` for this request and
// closed after). A meter's own log is asked about again right before (`DATA:LOG:STAT?`, D58) and a meter that logs
// is not set (its log's timestamps would jump). Then `SYST:DATE` of the target second and `*OPC?`, and `SYST:TIME
// h,m,s` handed to every link 2 ms before that whole second of the PC clock (setting the time restarts the
// instrument's sub-second count, measured to ±4 ms); a line that went more than 5 ms off its moment (a poll in
// flight, a late timer) is sent again for the next second, at most three times. Then `*OPC?`, `SYST:ERR?` until the
// queue is empty, and `SYST:LOC`. Nothing else is sent. Never across an instrument's or the PC's midnight: the
// date and time would belong to different days, so it waits until 2 s past midnight first.

import type { Clock } from '../clock';
import type { Reply, ScpiSession } from '../scpi/session';

/** Minutes east of UTC at an instant (lib/serial/logger/format.ts `TimeZone`). */
export interface Zone {
  offset(wall: number): number;
}

/** What the clock code needs of its surroundings: the stamp clock, the PC's Unix ms of a stamp (`stamp +
 * wallOffset`), the local zone, and a stop for its waits. */
export interface ClockEnv {
  clock: Clock;
  wallOffset: number;
  zone: Zone;
  stop: Stop;
}

/** Cancels every wait of the clock code (the worker's shutdown): they reject and nothing more is sent. */
export class Stop {
  stopped = false;
  private readonly cancels = new Set<() => void>();

  wait(clock: Clock, ms: number): Promise<void> {
    if (this.stopped) return Promise.reject(new Error('Stopped.'));
    return new Promise<void>((resolve, reject) => {
      const cancel = (): void => {
        off();
        reject(new Error('Stopped.'));
      };
      const off = clock.timer(ms, () => {
        this.cancels.delete(cancel);
        resolve();
      });
      this.cancels.add(cancel);
    });
  }

  stop(): void {
    this.stopped = true;
    for (const cancel of this.cancels) cancel();
    this.cancels.clear();
  }
}

/** A measured clock. */
export interface ClockReading {
  /** Instrument − PC, ms (positive: the instrument is ahead). */
  offsetMs: number;
  /** ± ms: half the window the tick was found in. */
  uncMs: number;
  /** The stamp of the tick (the window's middle). */
  t: number;
  /** `SYST:TIME?` and `SYST:DATE?` sent. */
  queries: number;
}

/** The longest a measurement polls `SYST:TIME?` (D74). */
export const MEASURE_MAX_MS = 2500;
/** The coarse pass's step, ms. */
const COARSE_MS = 50;
/** The fine pass starts this long before the earliest the next tick can come. */
const FINE_EARLY_MS = 10;
/** A window this narrow (± ms) ends the measurement. */
const GOOD_UNC_MS = 5;
/** Each query's timeout. */
const QUERY_MS = 500;
/** `DATA:LOG:STAT?` took 0.8 s right after a log was stopped (hmc8012.md). */
const LOG_QUERY_MS = 1500;
const DAY_MS = 86_400_000;
const TIME = /^(\d{1,2}),(\d{1,2}),(\d{1,2})$/;
const DATE = /^(\d{4}),(\d{1,2}),(\d{1,2})$/;
const NO_ERROR = /^[+-]?0+\s*,/;

function secondOfDay(text: string): number {
  const m = TIME.exec(text.trim());
  if (m === null) throw new Error(`SYST:TIME? answered "${text}", not a time.`);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Local fields read with the UTC getters, back to Unix ms. */
export function localToUnix(local: number, zone: Zone): number {
  const u = local - zone.offset(local) * 60_000;
  return local - zone.offset(u) * 60_000;
}

export const unixToLocal = (unix: number, zone: Zone): number => unix + zone.offset(unix) * 60_000;

/** Measures one instrument's clock (D74). Rejects with the reason when its seconds did not tick over in 2.5 s or it
 * did not answer; the session's own error handling runs as for any query. */
export async function measureClock(session: ScpiSession, env: ClockEnv): Promise<ClockReading> {
  const { clock, stop } = env;
  const deadline = clock.now() + MEASURE_MAX_MS;
  let queries = 0;
  const ask = (line: string): Promise<Reply> => {
    queries++;
    return session.ask(line, { timeoutMs: QUERY_MS, priority: true });
  };
  let prev = await ask('SYST:TIME?');
  let prevSec = secondOfDay(prev.text);
  let best: { lo: number; hi: number; sec: number } | null = null;
  // After the first tick: the window it was found in, and the fine pass at the tick `ahead` seconds later (back to
  // back from just before the earliest it can come until just after the latest; the drift is below 0.1 ms a second).
  let anchor: { lo: number; hi: number } | null = null;
  let ahead = 0;
  let fineUntil = -Infinity;
  const fine = async (): Promise<boolean> => {
    const a = anchor!;
    ahead++;
    const until = a.hi + 1000 * ahead + FINE_EARLY_MS;
    if (until > deadline) return false;
    const wait = a.lo + 1000 * ahead - FINE_EARLY_MS - clock.now();
    if (wait > 0) await stop.wait(clock, wait);
    fineUntil = until;
    prev = await ask('SYST:TIME?');
    prevSec = secondOfDay(prev.text);
    return true;
  };
  for (;;) {
    if (stop.stopped) throw new Error('Stopped.');
    const now = clock.now();
    if (now >= deadline) break;
    if (fineUntil > -Infinity && now > fineUntil) {
      // No tick seen in this pass (a slow reply took its moment): the next second's, while it fits.
      if (await fine()) continue;
      break;
    }
    if (fineUntil === -Infinity) {
      const wait = prev.tSent + COARSE_MS - now;
      if (wait > 0) await stop.wait(clock, wait);
    }
    const cur = await ask('SYST:TIME?');
    const sec = secondOfDay(cur.text);
    if (sec !== prevSec) {
      if (sec === (prevSec + 1) % 86400) {
        const w = { lo: prev.tSent, hi: cur.t, sec };
        if (best === null || w.hi - w.lo < best.hi - best.lo) best = w;
        if ((best.hi - best.lo) / 2 <= GOOD_UNC_MS) break;
        if (anchor === null) anchor = w;
        if (await fine()) continue;
        break;
      }
      // Set at its panel, or a reply that took a second: start again.
      best = null;
      anchor = null;
      ahead = 0;
      fineUntil = -Infinity;
    }
    prev = cur;
    prevSec = sec;
  }
  if (best === null) throw new Error(`Its seconds did not tick over within ${MEASURE_MAX_MS / 1000} s.`);
  const mid = (best.lo + best.hi) / 2;
  const d = await ask('SYST:DATE?');
  const m = DATE.exec(d.text.trim());
  if (m === null) throw new Error(`SYST:DATE? answered "${d.text}", not a date.`);
  // The date is read after the tick: when the instrument's midnight came in between, it is the next day's.
  let date = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const sameDay = best.sec * 1000 + (d.t - best.lo) < DAY_MS;
  const nextDay = best.sec * 1000 + (d.tSent - best.hi) >= DAY_MS;
  if (!sameDay && !nextDay) throw new Error('Its date was read at its midnight: measure it again.');
  if (nextDay) date -= DAY_MS;
  const unix = localToUnix(date + best.sec * 1000, env.zone);
  return { offsetMs: unix - (mid + env.wallOffset), uncMs: (best.hi - best.lo) / 2, t: mid, queries };
}

// --- setting (D75) -------------------------------------------------------------------------------------------------

export interface SetTarget {
  key: string;
  session: ScpiSession;
  /** A meter: its own log is asked about right before. A supply's is never asked (D36): the visitor ticked it. */
  meter: boolean;
  /** Its offset as measured just before, ms: for the midnight check. */
  offsetMs: number;
}

export interface SetOutcome {
  key: string;
  /** `set`: the time line went within `TIME_TOLERANCE_MS` of its moment (or its last try did, `lateMs` says);
   * `refused`: nothing was written (`reason`); `failed`: a line got no answer or the link went (`reason`). */
  result: 'set' | 'refused' | 'failed';
  reason: string;
  /** The lines sent that set it ('' none). */
  date: string;
  time: string;
  /** When the time line was handed to the link, against the whole second it names, ms (−2 is on time). */
  lateMs: number | null;
  tries: number;
  /** The error queue after the set. */
  errors: string[];
}

/** How early the time line is sent: the VCP round trip is about 2 ms (set-clocks.ps1). */
export const LEAD_MS = 2;
/** A time line sent further than this from its moment is sent again for the next second. */
export const TIME_TOLERANCE_MS = 5;
const TRIES = 3;
/** The first whole second taken is at least this far ahead (the date lines go first). */
const PREP_MS = 600;
/** Within this long before a midnight (the PC's or an instrument's), the set waits until 2 s past it. */
const MIDNIGHT_MARGIN_MS = 6000;

/** Sets the clocks of `targets` from the PC's clock (D75). `onDone` is called once per target as it ends. */
export async function setClocks(targets: readonly SetTarget[], env: ClockEnv, onDone?: (o: SetOutcome) => void): Promise<SetOutcome[]> {
  const { clock, stop, zone, wallOffset } = env;
  const out = new Map<string, SetOutcome>();
  for (const t of targets) out.set(t.key, { key: t.key, result: 'set', reason: '', date: '', time: '', lateMs: null, tries: 0, errors: [] });
  const finish = (key: string, result: SetOutcome['result'], reason: string): void => {
    const o = out.get(key) as SetOutcome;
    o.result = result;
    o.reason = reason;
    onDone?.(o);
  };
  const failText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
  if (stop.stopped) throw new Error('Stopped.');
  const releases = targets.map((t) => t.session.grant('clock-set'));
  try {
    // A meter's own log, asked again right before (D58).
    let go = (
      await Promise.all(
        targets.map(async (t) => {
          if (!t.meter) return t;
          try {
            const on = await t.session.ask('DATA:LOG:STAT?', { timeoutMs: LOG_QUERY_MS, priority: true });
            if (on.text.trim() === '0') return t;
            finish(t.key, 'refused', on.text.trim() === '1' ? 'Its own log runs: setting its clock would make that log’s timestamps jump.' : `It answered "${on.text}" when asked whether its own log runs.`);
          } catch (e) {
            finish(t.key, 'refused', `It did not say whether its own log runs: ${failText(e)}`);
          }
          return null;
        }),
      )
    ).filter((t): t is SetTarget => t !== null);
    if (go.length === 0) return targets.map((t) => out.get(t.key) as SetOutcome);
    // Never across a midnight: wait until 2 s past the PC's or an instrument's next one when it is near.
    for (;;) {
      const wall = clock.now() + wallOffset;
      let wait = 0;
      for (const off of [0, ...go.map((t) => t.offsetMs)]) {
        const local = unixToLocal(wall + off, zone);
        const left = DAY_MS - (((local % DAY_MS) + DAY_MS) % DAY_MS);
        if (left < MIDNIGHT_MARGIN_MS) wait = Math.max(wait, left + 2000);
      }
      if (wait === 0) break;
      await stop.wait(clock, wait);
    }
    if (stop.stopped) throw new Error('Stopped.');
    let second = Math.ceil((clock.now() + wallOffset + PREP_MS) / 1000) * 1000;
    const local = new Date(unixToLocal(second, zone));
    const dateLine = `SYST:DATE ${local.getUTCFullYear()},${local.getUTCMonth() + 1},${local.getUTCDate()}`;
    go = (
      await Promise.all(
        go.map(async (t) => {
          try {
            await t.session.action('clock-set', dateLine, { priority: true });
            out.get(t.key)!.date = dateLine;
            await t.session.action('clock-set', '*OPC?', { expectReply: true, priority: true });
            return t;
          } catch (e) {
            finish(t.key, 'failed', failText(e));
            return null;
          }
        }),
      )
    ).filter((t): t is SetTarget => t !== null);
    for (let attempt = 1; attempt <= TRIES && go.length > 0; attempt++) {
      // The first whole second still far enough ahead to be timed.
      while (second - LEAD_MS - 50 < clock.now() + wallOffset) second += 1000;
      const l = new Date(unixToLocal(second, zone));
      const timeLine = `SYST:TIME ${l.getUTCHours()},${l.getUTCMinutes()},${l.getUTCSeconds()}`;
      await stop.wait(clock, second - LEAD_MS - wallOffset - clock.now());
      const sent = await Promise.all(
        go.map((t) =>
          t.session.action('clock-set', timeLine, { priority: true }).then(
            (r) => ({ t, late: r.tSent + wallOffset - second, error: null as string | null }),
            (e) => ({ t, late: NaN, error: failText(e) }),
          ),
        ),
      );
      const again: SetTarget[] = [];
      for (const s of sent) {
        const o = out.get(s.t.key)!;
        o.tries = attempt;
        if (s.error !== null) {
          finish(s.t.key, 'failed', s.error);
          continue;
        }
        o.time = timeLine;
        o.lateMs = Math.round(s.late * 10) / 10;
        if (Math.abs(s.late + LEAD_MS) > TIME_TOLERANCE_MS && attempt < TRIES) again.push(s.t);
      }
      // Those on time are done with the time; the rest try the next second.
      await Promise.all(go.filter((t) => !again.includes(t) && out.get(t.key)!.result === 'set').map((t) => close(t, out.get(t.key)!, finish)));
      go = again;
      second += 1000;
    }
  } finally {
    for (const release of releases) release();
  }
  return targets.map((t) => out.get(t.key) as SetOutcome);
}

/** After the time line: `*OPC?`, the error queue until empty, the panel back. */
async function close(t: SetTarget, o: SetOutcome, finish: (key: string, result: SetOutcome['result'], reason: string) => void): Promise<void> {
  try {
    await t.session.action('clock-set', '*OPC?', { expectReply: true, priority: true });
    for (let i = 0; i < 10; i++) {
      const r = await t.session.action('clock-set', 'SYST:ERR?', { expectReply: true, priority: true });
      if (NO_ERROR.test(r.text)) break;
      o.errors.push(r.text);
    }
    await t.session.action('clock-set', 'SYST:LOC', { priority: true });
    finish(t.key, 'set', o.errors.length > 0 ? `It reported: ${o.errors.join(' | ')}` : '');
  } catch (e) {
    finish(t.key, 'failed', e instanceof Error ? e.message : String(e));
  }
}
