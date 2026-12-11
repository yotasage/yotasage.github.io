// Repeating macros (S4c, D110; D103's schedule): a macro sent every N ms, N times or until stopped, timed where the port
// is (the worker; a page's timers are throttled to ≥ 1 s in a background tab). Each repeat keeps its grid (start +
// k·every, no drift), waits for its last send to be written before the next (the port's pacing, D24, applies to every
// send), and skips a send that would be more than one interval late (counted, never a burst). At most one repeat per
// id (the page's macro): a second start replaces the first. A repeat ends when its count is reached, when the page
// stops it, or when its source closes, is lost or fails; it never resumes by itself. Framework-free: the clock, the
// wait and the send are the host's, so the tests run it under a virtual clock.

/** ms between sends, at least and at most. */
export const MIN_REPEAT_MS = 10;
export const MAX_REPEAT_MS = 86_400_000;
export const MAX_REPEAT_COUNT = 1_000_000;
/** Repeats running at once (all sources), and the bytes of one send. */
export const MAX_REPEATS = 64;
export const MAX_REPEAT_BYTES = 65_536;

export interface Repeat {
  /** ms between sends (MIN_REPEAT_MS … MAX_REPEAT_MS). */
  every: number;
  /** Sends in all, counting the first; 0: until stopped. */
  count: number;
}

/**
 * The schedule of a repeating macro: sends at start, start + every, start + 2·every … (no drift from late timers). When
 * a send is due more than one interval late (a sleeping tab, a busy port), the missed ones are skipped, counted in
 * `skipped` (not counted against `count`), and the next is the first one still ahead: a repeat never sends a burst to
 * catch up.
 */
export class RepeatSchedule {
  /** Sends made. */
  sent = 0;
  skipped = 0;
  /** When the next send is due (ms, the caller's clock); Infinity when done. */
  next: number;
  private k = 0;

  constructor(readonly repeat: Repeat, readonly start: number) {
    this.next = start;
  }

  get done(): boolean {
    return this.next === Infinity;
  }

  /** Is a send due at `now`? When true, the caller sends once and the schedule moves on. */
  take(now: number): boolean {
    if (now < this.next) return false;
    const every = this.repeat.every;
    const late = Math.floor((now - this.next) / every);
    if (late > 0) {
      this.k += late;
      this.skipped += late;
    }
    this.sent++;
    this.k++;
    const left = this.repeat.count === 0 ? Infinity : this.repeat.count - this.sent;
    this.next = left <= 0 ? Infinity : this.start + this.k * every;
    return true;
  }

  /** What the macro's button shows: sends made, and of how many (0: until stopped). */
  get label(): { sent: number; of: number } {
    return { sent: this.sent, of: this.repeat.count };
  }
}

/** Why a repeat ended. `restart` is the client's: the worker it ran in was restarted (D65). */
export type RepeatEnd = 'done' | 'stopped' | 'closed' | 'lost' | 'failed' | 'replaced' | 'restart';

/** A repeat as the page lists it (the visible list of running repeats with Stop). */
export interface RepeatInfo {
  id: string;
  source: string;
  every: number;
  count: number;
  sent: number;
  skipped: number;
  /** The host clock's time of the last send (0 before the first). */
  last: number;
  /** null while running. */
  end: RepeatEnd | null;
  /** The send's error when `end` is `failed`. */
  error?: string;
}

export interface RepeatSpec {
  id: string;
  source: string;
  data: Uint8Array;
  every: number;
  count: number;
  echo: boolean;
}

export interface RepeatHost {
  now(): number;
  /** Resolves at `deadline` (host clock), or earlier once `alive()` turns false. */
  wait(deadline: number, alive: () => boolean): Promise<void>;
  /** Queues one send on the source (its pacing applies); resolves when written. */
  send(source: string, data: Uint8Array, echo: boolean): Promise<void>;
  /** A repeat's sends or end changed (the core posts it in the next batch). */
  changed(info: RepeatInfo): void;
  /** Why a send to this source failed, from its state (lost, closed), or null for the send's own error. */
  why(source: string): RepeatEnd | null;
}

interface Run {
  readonly spec: RepeatSpec;
  readonly sched: RepeatSchedule;
  readonly info: RepeatInfo;
}

const bad = (message: string) => new RangeError(message);

/** Checks a repeat's numbers (the page's macro editor keeps them in range; a message may not). */
export function checkRepeat(every: number, count: number, bytes: number): void {
  if (!Number.isFinite(every) || every < MIN_REPEAT_MS || every > MAX_REPEAT_MS) throw bad(`A repeat's interval must be ${MIN_REPEAT_MS} ms to ${MAX_REPEAT_MS / 3_600_000} h.`);
  if (!Number.isInteger(count) || count < 0 || count > MAX_REPEAT_COUNT) throw bad(`A repeat's count must be 0 (until stopped) to ${MAX_REPEAT_COUNT}.`);
  if (bytes < 1 || bytes > MAX_REPEAT_BYTES) throw bad(`A repeat sends 1 to ${MAX_REPEAT_BYTES} bytes.`);
}

export class Repeats {
  private readonly runs = new Map<string, Run>();

  constructor(private readonly host: RepeatHost) {}

  get size(): number {
    return this.runs.size;
  }

  /** The running repeats. */
  list(): RepeatInfo[] {
    return [...this.runs.values()].map((r) => ({ ...r.info }));
  }

  /** Starts a repeat (its first send now); an earlier one with the same id ends as `replaced`. */
  start(spec: RepeatSpec): void {
    checkRepeat(spec.every, spec.count, spec.data.byteLength);
    this.stop(spec.id, 'replaced');
    if (this.runs.size >= MAX_REPEATS) throw bad(`At most ${MAX_REPEATS} repeats run at once.`);
    const info: RepeatInfo = { id: spec.id, source: spec.source, every: spec.every, count: spec.count, sent: 0, skipped: 0, last: 0, end: null };
    const run: Run = { spec, sched: new RepeatSchedule({ every: spec.every, count: spec.count }, this.host.now()), info };
    this.runs.set(spec.id, run);
    void this.loop(run);
  }

  /** Ends a repeat; false when there is none of that id. */
  stop(id: string, end: RepeatEnd = 'stopped'): boolean {
    const r = this.runs.get(id);
    if (!r) return false;
    this.end(r, end);
    return true;
  }

  /** Ends every repeat of a source (it closed, was lost or failed). */
  endSource(source: string, end: RepeatEnd): void {
    for (const r of [...this.runs.values()]) if (r.spec.source === source) this.end(r, end);
  }

  stopAll(end: RepeatEnd = 'stopped'): void {
    for (const r of [...this.runs.values()]) this.end(r, end);
  }

  private end(r: Run, end: RepeatEnd, error?: string): void {
    if (r.info.end !== null) return;
    r.info.end = end;
    if (error !== undefined) r.info.error = error;
    if (this.runs.get(r.spec.id) === r) this.runs.delete(r.spec.id);
    this.host.changed({ ...r.info });
  }

  private async loop(r: Run): Promise<void> {
    const h = this.host, s = r.sched, info = r.info;
    const alive = (): boolean => info.end === null;
    while (alive()) {
      if (s.next > h.now()) await h.wait(s.next, alive);
      if (!alive()) return;
      const t = h.now();
      if (!s.take(t)) continue;
      info.sent = s.sent;
      info.skipped = s.skipped;
      info.last = t;
      if (!s.done) h.changed({ ...info });
      try {
        await h.send(r.spec.source, r.spec.data, r.spec.echo);
      } catch (e) {
        if (alive()) this.end(r, h.why(r.spec.source) ?? 'failed', e instanceof Error ? e.message : String(e));
        return;
      }
      if (s.done) return this.end(r, 'done');
    }
  }
}
