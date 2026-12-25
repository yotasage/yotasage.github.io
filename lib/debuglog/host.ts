// What a probe records into, and the part of a recorder that starts and stops probes by category. Two recorders
// implement it: DebugLog (record.ts), which writes the file, and DebugRelay (relay.ts), which hands lines to the
// DebugLog in another thread (the page's probes to the worker's file). A probe is started only while the log is on
// and its category is ticked (G7b: or watched for the capture windows' triggers), and stopped when either goes; until
// then it holds references and nothing else (no listener, no timer).

import { CATEGORY_IDS, SELF, type CategoryId, type LineCategory } from './categories';
import type { DebugClock } from './clock';
import type { Details } from './format';

export interface DebugRecorder {
  readonly clock: DebugClock;
  /** Cheap: whether a line of this category is recorded now (false whenever the log is off). */
  isOn(category: LineCategory): boolean;
  /** G7b: whether a probe of this category runs now (ticked, or watched for the capture windows' triggers: its lines
   * are then seen by the triggers but not written). A probe that skips work while its category is off asks this. */
  wants(category: LineCategory): boolean;
  /** One line at monotonic time `t`. Nothing happens while the category is off. */
  line(t: number, source: string, category: LineCategory, kind: string, details?: Details): void;
  /** A heartbeat tick `lateMs` late at `t` (for the summary's worst lags; the lag probe writes the line). */
  lag(source: string, lateMs: number, t: number): void;
  /** A measured value for the summary: count and worst per category and key (a flush's ms, a clock jump). */
  track(category: LineCategory, key: string, value: number, t: number): void;
  /** After a jump of the PC's clock: a new clock pair, so later times are read against it. */
  clockPair(): void;
}

export interface DebugProbe {
  readonly category: CategoryId;
  /** Short name used in its lines (`probe=lag`). */
  readonly name: string;
  start(rec: DebugRecorder): void;
  /** Removes every listener and timer the probe has; may write last lines first. */
  stop(): void;
}

/** One line saying an API is not there (never a throw). */
export function unavailable(rec: DebugRecorder, category: CategoryId, source: string, probe: string, what: string): void {
  rec.line(rec.clock.now(), source, category, 'unavailable', { probe, what });
}

export function errorText(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  try {
    return String(e);
  } catch {
    return '?';
  }
}

export abstract class ProbeHost implements DebugRecorder {
  protected active = false;
  protected readonly cats = new Set<LineCategory>();
  /** G7b: categories whose probes run for the capture windows' triggers, ticked or not (their lines are not written
   * unless ticked). */
  protected readonly watch = new Set<LineCategory>();
  private readonly probes: DebugProbe[] = [];
  private readonly running = new Set<DebugProbe>();

  constructor(readonly clock: DebugClock) {}

  /** Registers probes; each starts when the log is on and its category ticked. Registering does nothing else. */
  add(...probes: DebugProbe[]): this {
    for (const p of probes) {
      this.probes.push(p);
      if (this.active && this.cats.has(p.category)) this.startProbe(p);
    }
    return this;
  }

  get on(): boolean {
    return this.active;
  }

  isOn(category: LineCategory): boolean {
    return this.active && this.cats.has(category);
  }

  wants(category: LineCategory): boolean {
    return this.active && (this.cats.has(category) || this.watch.has(category));
  }

  /** G7b: the categories whose probes run for the triggers of the capture windows besides the ticked ones (none: only
   * the ticked). No line says so: what is written follows the ticks alone. */
  setWatch(categories: Iterable<LineCategory>): void {
    const next = new Set(categories);
    if (next.size === this.watch.size && [...next].every((c) => this.watch.has(c))) return;
    this.watch.clear();
    for (const c of next) this.watch.add(c);
    if (this.active) this.syncProbes();
  }

  /** The ticked categories, in the order of CATEGORY_IDS. */
  categories(): CategoryId[] {
    return CATEGORY_IDS.filter((c) => this.cats.has(c));
  }

  /** Changes the ticked categories while on: probes start and stop to match, and a line says so. */
  setCategories(categories: Iterable<CategoryId>): void {
    if (!this.active) return;
    this.setCats(categories);
    this.line(this.clock.now(), 'debuglog', SELF, 'categories', { on: this.categories().join(',') });
    this.syncProbes();
  }

  protected setCats(categories: Iterable<CategoryId>): void {
    this.cats.clear();
    this.cats.add(SELF);
    for (const c of categories) this.cats.add(c);
  }

  protected syncProbes(): void {
    for (const p of this.probes) {
      const want = this.wants(p.category);
      if (want && !this.running.has(p)) this.startProbe(p);
      else if (!want && this.running.has(p)) this.stopProbe(p);
    }
  }

  protected stopProbes(): void {
    for (const p of [...this.running]) this.stopProbe(p);
  }

  private startProbe(p: DebugProbe): void {
    this.running.add(p);
    try {
      p.start(this);
    } catch (e) {
      this.line(this.clock.now(), 'debuglog', SELF, 'probe-failed', { probe: p.name, error: errorText(e) });
    }
  }

  private stopProbe(p: DebugProbe): void {
    this.running.delete(p);
    try {
      p.stop();
    } catch (e) {
      this.line(this.clock.now(), 'debuglog', SELF, 'probe-failed', { probe: p.name, at: 'stop', error: errorText(e) });
    }
  }

  abstract line(t: number, source: string, category: LineCategory, kind: string, details?: Details): void;
  abstract lag(source: string, lateMs: number, t: number): void;
  abstract track(category: LineCategory, key: string, value: number, t: number): void;
  abstract clockPair(): void;
}
