// Making the regex trial's worker, and the page's one trial (S4c, D45, D113; here since step L10 of
// docs/log-hub/engine-steps.md, D139), apart from trialClient.ts because `import.meta` cannot load in Node or in the
// harness's classic-script bundle. Whatever takes a regex from a visitor (the logger editor, the capture builder, an
// opened session file) loads this on first use and tries it here before it runs on the page or in the tool's worker. The
// capture builder's lines have a worker of their own kind (BL854, D143), and so have a find's and the colour rules' (BL856).

import { PatternMarks } from './patternMarks';
import { RegexTrial, type TrialOptions, type TrialResult } from './trialClient';

/** The regex trial's throwaway worker (D113). */
function spawnTrialWorker(): Worker {
  // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
  return new Worker(new URL('./trial.worker.ts', import.meta.url), { type: 'module' });
}

let trial: RegexTrial | null = null;
/** The page's one regex trial (made on first use; `warm()` it when an editor opens). */
export function regexTrial(): RegexTrial {
  return (trial ??= new RegexTrial(typeof Worker === 'function' ? spawnTrialWorker : null));
}

/**
 * D45, D113: tries `pattern` over `lines` (the editor's last 200) in the throwaway worker with a hard limit (1 s): `ok`
 * with each line's matches, `error` (does not compile), `timeout` with the line it stalled on ("This pattern takes too
 * long on these lines"), `superseded` by a later call, or `untried` without workers (accept with a warning).
 */
export function trialRegex(pattern: string, flags: string, lines: readonly string[], o?: TrialOptions): Promise<TrialResult> {
  return regexTrial().run(pattern, flags, lines, o);
}

/** The worker that runs a capture or patterns over lines (D143). */
export function spawnLineWorker(): Worker {
  // @ts-expect-error -- as above
  return new Worker(new URL('./lineTrial.worker.ts', import.meta.url), { type: 'module' });
}

/** The marks of a visitor's patterns on the lines a page shows (BL856). */
export function patternMarks(): PatternMarks {
  return new PatternMarks(typeof Worker === 'function' ? spawnLineWorker : null);
}
