// M1 (D25, D69): "Stop after" and "Stop at". A time for the whole run, and one per instrument, each held as a timer
// on the worker's own clock: a page that the browser throttles, hides or freezes cannot delay it. At its time the
// run (or the instrument) stops exactly as the page's Stop does (`log { on: false }`, without the question), after a
// `scheduled-stop` line in the events file. A time ends with the run or the instrument's log (it is dropped when
// they no longer log, before any new start) and with the worker: after a reload there is none.

import { isoLocal } from '../../serial/logger/format';
import { SESSION } from '../log/events';
import { stopAtRefusal } from '../log/plan';
import type { ToolHost } from './tools';

interface Deadline {
  /** Unix ms on the PC's clock, as the page gave it. */
  at: number;
  cancel: () => void;
}

const LOOK_MS = 3_600_000;

export class StopTimes {
  private run: Deadline | null = null;
  private readonly each = new Map<string, Deadline>();

  constructor(private readonly host: ToolHost) {}

  /** The run's stop time (Unix ms), null for none. */
  at(): number | null {
    this.prune();
    return this.run === null ? null : this.run.at;
  }

  /** An instrument's own stop time, null for none (after `at()` or `prune()`). */
  of(key: string): number | null {
    const d = this.each.get(key);
    return d === undefined ? null : d.at;
  }

  /** `stopAfter`: sets the time (Unix ms) of the run (no `keys`) or of the instruments named, or takes it away
   * (null). Everything is checked before anything changes. */
  set(keys: string[] | undefined, at: number | null): void {
    const host = this.host;
    this.prune();
    if (keys !== undefined) {
      if (!Array.isArray(keys) || keys.length === 0) throw new Error('Name the instruments to stop.');
      for (const k of keys) {
        const i = host.insts.get(k);
        if (i === undefined) throw new Error(`No instrument ${k}.`);
        if (at !== null && !i.logging) throw new Error(`${k} is not logging: a stop time is set for a log that runs.`);
      }
    } else if (at !== null && !this.logging()) throw new Error('Nothing is logging: a stop time is set with Start or during a run.');
    const now = host.clock.now();
    if (at !== null) {
      const why = stopAtRefusal(at, host.wall(now));
      if (why !== '') throw new Error(why);
    }
    const events = host.events();
    const text = at === null ? 'at=none' : `at=${isoLocal(at, this.zone())}`;
    // Taking away a time that is not set changes nothing and writes nothing.
    if (keys === undefined) {
      if (at === null && this.run === null) return;
      if (this.run !== null) this.run.cancel();
      this.run = at === null ? null : this.arm(null, at, now);
      events.line(now, SESSION, 'stop-after', text);
    } else {
      for (const k of keys) {
        const d = this.each.get(k);
        if (at === null && d === undefined) continue;
        d?.cancel();
        if (at === null) this.each.delete(k);
        else this.each.set(k, this.arm(k, at, now));
        events.line(now, k, 'stop-after', text);
      }
    }
    host.touch();
  }

  /** Drops the times of a run that ended and of instruments that no longer log. */
  prune(): void {
    const insts = this.host.insts;
    if (this.run !== null && !this.logging()) {
      this.run.cancel();
      this.run = null;
    }
    for (const [k, d] of this.each) {
      if (insts.get(k)?.logging === true) continue;
      d.cancel();
      this.each.delete(k);
    }
  }

  /** At shutdown: no timer is left. */
  end(): void {
    this.run?.cancel();
    this.run = null;
    for (const d of this.each.values()) d.cancel();
    this.each.clear();
  }

  private logging(): boolean {
    for (const i of this.host.insts.values()) if (i.logging) return true;
    return false;
  }

  private zone() {
    const store = this.host.store();
    if (store === null) throw new Error('The worker has not started.');
    return store.time.zone;
  }

  private arm(key: string | null, at: number, now: number): Deadline {
    const d: Deadline = { at, cancel: () => {} };
    this.wait(key, d, now);
    return d;
  }

  /** Waits for `at` on the PC's clock, looked at again every hour: a timer's own clock is seconds off after days. */
  private wait(key: string | null, d: Deadline, now: number): void {
    d.cancel = this.host.clock.timer(Math.min(d.at - this.host.wall(now), LOOK_MS), () => this.fire(key, d));
  }

  private fire(key: string | null, d: Deadline): void {
    const host = this.host;
    if (key === null ? this.run !== d : this.each.get(key) !== d) return;
    const now = host.clock.now();
    if (host.wall(now) < d.at) {
      // An hour's look, or a real timer that fired a little early: wait for the rest.
      this.wait(key, d, now);
      return;
    }
    if (key === null) this.run = null;
    else this.each.delete(key);
    const stopped: string[] = [];
    for (const i of host.insts.values()) if (i.logging && (key === null || i.key === key)) stopped.push(i.key);
    if (stopped.length === 0) return;
    host.events().line(now, key ?? SESSION, 'scheduled-stop', `at=${isoLocal(d.at, this.zone())}; stopped=${stopped.join(' ')}`);
    try {
      host.stop(key === null ? undefined : [key]);
    } catch (e) {
      host.problem(`The stop at its time failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    this.prune();
  }
}
