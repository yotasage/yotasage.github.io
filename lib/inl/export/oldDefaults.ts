// K31: the defaults a saved session or settings link was made with. Two defaults changed on 2026-12-24: the drift model's
// change per run (none → automatic, BL734). A file made before names the choice only when it was not the default, so one
// without the stamp gets the old choice written out, and its results stay as they were saved. The settings a browser
// keeps are not a saved result: they take the new defaults. Works on the parsed JSON, before it is checked. Framework-free.

/** The stamp of a session (`defaults`) or a link (`d`) made with today's defaults. */
export const DEFAULTS = 2;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The `stages` of a parsed session or link, with the old defaults named when `stamp` is not today's. */
export function namedDefaults<T extends Record<string, unknown>>(o: T, stamp: unknown): T {
  if (typeof stamp === 'number' && stamp >= DEFAULTS) return o;
  const stages = o.stages ?? {};
  const drift = isObj(stages) ? stages.drift ?? {} : null;
  if (!isObj(stages) || !isObj(drift)) return o;
  return { ...o, stages: { ...stages, drift: { ...drift, runChange: drift.runChange ?? 'none' } } };
}
