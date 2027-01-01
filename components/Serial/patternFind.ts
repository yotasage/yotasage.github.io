// A find's pattern that could run away, marked in the rows by a worker (BL856): loaded, and its worker made, on the first
// such find. The Monitor's and the Logs view's finds have one each (useReading.ts, useLogReading.ts).
import type { Matcher } from '../../lib/serial/find';
import type { MarksTap, PatternMarks } from '../../lib/logging/worker/patternMarks';
import type * as Spawn from '../../lib/logging/worker/spawnTrial';

/** The code that searches lines for patterns in a worker. */
export const loadPatternMarks = (): Promise<PatternMarks> =>
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  (import('../../lib/logging/worker/spawnTrial') as Promise<typeof Spawn>).then((m) => m.patternMarks());

export class PatternFind {
  private pm: PatternMarks | null = null;
  private loading: Promise<PatternMarks> | null = null;
  private tap: MarksTap | null = null;
  /** Counts the finds: what comes for an earlier one is dropped. */
  private n = 0;
  private gone = false;

  /** The marks there are for the running find (null: a plain one, or not loaded yet). */
  get marks(): MarksTap | null {
    return this.tap;
  }

  /** Marks `m` from now on; `ready` is called when `marks` is there, `stuck` when the pattern ran away on a line. */
  start(m: Matcher, ready: () => void, stuck: (s: { line: string; ms: number }) => void): void {
    const n = ++this.n;
    this.gone = false;
    const go = (pm: PatternMarks): void => {
      pm.onstuck = (_, line, ms) => stuck({ line, ms });
      pm.set([{ source: m.global.source, flags: m.global.flags }]);
      this.tap ??= pm.tap();
      ready();
    };
    if (this.pm) return go(this.pm);
    this.loading ??= loadPatternMarks();
    void this.loading.then((pm) => {
      if (this.gone) return pm.dispose();
      this.pm = pm;
      if (n === this.n) go(pm);
    }, () => undefined);
  }

  /** No find, or a plain one: the worker ends. */
  end(): void {
    this.n++;
    this.tap?.end();
    this.tap = null;
    this.pm?.set([]);
  }

  dispose(): void {
    this.end();
    this.gone = true;
    this.pm?.dispose();
    this.pm = this.loading = null;
  }
}
