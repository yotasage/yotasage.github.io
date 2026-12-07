/**
 * Which two signals make a differential pair, from their names (O1e): shared by the FFT tool's file import
 * (`detectDifferentialPair` in lib/fft/data/parsers.ts) and the plotter's Send to FFT dialog, which must not load the
 * FFT tool's parsers. Framework-free.
 */

/** A name's stem and polarity: V(outp) / V(out+) / out_p / outp / vop are P of `out` / `vo`; …n / …- / …neg are N. */
export function polarityOf(name: string): { stem: string; polarity: 'p' | 'n' | null } {
  const s = name.trim().toLowerCase();
  const inner = /^v\((.+)\)$/.exec(s)?.[1] ?? s;
  const plus = /^(.+?)(?:[_\-.]?(?:p|pos|plus|\+))$/.exec(inner);
  if (plus) return { stem: plus[1], polarity: 'p' };
  const minus = /^(.+?)(?:[_\-.]?(?:n|neg|minus|-))$/.exec(inner);
  if (minus) return { stem: minus[1], polarity: 'n' };
  return { stem: inner, polarity: null };
}

/** The first P and N with the same stem, as indices into `names` (the FFT tool's rule); null when there is none. */
export function pairByPolarity(names: readonly string[]): { p: number; n: number } | null {
  const pos = new Map<string, number>();
  const neg = new Map<string, number>();
  names.forEach((name, i) => {
    const { stem, polarity } = polarityOf(name);
    if (!stem) return;
    if (polarity === 'p' && !pos.has(stem)) pos.set(stem, i);
    if (polarity === 'n' && !neg.has(stem)) neg.set(stem, i);
  });
  for (const [stem, p] of pos) {
    const n = neg.get(stem);
    if (n !== undefined && n !== p) return { p, n };
  }
  return null;
}

/**
 * The plotter's guess of a pair among its traces' names: P/N by name (outp/outn, V(out+)/V(out-), …), else two
 * channels with consecutive numbers and the same prefix (CH1/CH2, C3/C4: the lower is P), else the first two; null
 * with fewer than two names.
 */
export function guessDiffPair(names: readonly string[]): { p: number; n: number } | null {
  if (names.length < 2) return null;
  const byName = pairByPolarity(names);
  if (byName) return byName;
  const num = names.map((s) => /^(.*?)(\d+)\s*$/.exec(s.trim()));
  for (let i = 0; i < names.length; i++) {
    const a = num[i];
    if (!a) continue;
    for (let j = 0; j < names.length; j++) {
      const b = num[j];
      if (j !== i && b && b[1].toLowerCase() === a[1].toLowerCase() && Number(b[2]) === Number(a[2]) + 1) return { p: i, n: j };
    }
  }
  return { p: 0, n: 1 };
}
