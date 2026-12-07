/**
 * N4b: formulas whose result has an X of its own (math.ts: `xcorr` over the lag, `tfmag`, `tfphase`, `tfcoh` over the
 * frequency). They must be the whole formula; the page keeps the result as a dataset of its own (`store.axisDatasetId`)
 * and shows it in a lane of its own. Small and free of the formula reader, so the page's first load can use it.
 */

export type OwnAxisKind = 'lag' | 'freq';

const OWN = /^\s*(xcorr|tfmag|tfphase|tfcoh)\s*\(/i;

/** 'lag' for `xcorr(…)`, 'freq' for `tfmag(…)`, `tfphase(…)`, `tfcoh(…)`, else null. */
export function ownAxisKind(expression: string): OwnAxisKind | null {
  const m = OWN.exec(expression);
  if (!m) return null;
  return m[1].toLowerCase() === 'xcorr' ? 'lag' : 'freq';
}

/** The unit of an own-X result when the visitor gave none: dB for `tfmag`, degrees for `tfphase`, none otherwise. */
export function ownAxisUnit(expression: string): string {
  const m = OWN.exec(expression);
  const fn = m?.[1].toLowerCase();
  return fn === 'tfmag' ? 'dB' : fn === 'tfphase' ? '°' : '';
}

/**
 * The first argument of an own-X formula as a signal name (quotes taken off), or null when it is not a plain name or
 * quoted name: the page evaluates the formula on that signal's own samples.
 */
export function ownAxisFirstName(expression: string): string | null {
  const m = /^\s*[A-Za-z]+\s*\(\s*("([^"]*)"|'([^']*)'|([A-Za-z_][A-Za-z0-9_]*))\s*[,)]/.exec(expression);
  if (!m) return null;
  return m[2] ?? m[3] ?? m[4] ?? null;
}
