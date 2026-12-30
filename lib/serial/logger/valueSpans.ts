// Where each value of a line of values stands (BL628, D729): `readValues` (capture.ts) with positions, for the terminal's
// marks and the capture builder's sample (captureBuild.ts). A file of its own so that the logger, which makes no
// positions, does not load it: it loads with the builder.

import { NUMBER } from '../../logging/text';

const WIDE_SPACE = /\s/;
/** A character `SPLIT` splits at: a comma or white space (the rare ones beyond ASCII asked of the regex). */
const isSep = (c: number): boolean => c === 32 || c === 44 || (c >= 9 && c <= 13) || (c > 127 && WIDE_SPACE.test(String.fromCharCode(c)));

/**
 * BL628 (D729): `readValues` with where each value stands. Returns the number of values n (−1 for the lines
 * `readValues` gives −1), with their labels in `labels[0..n)` and a [start, end) pair each in `at[0..2n)`; what the
 * lists hold beyond that is left from before (they are not cut, which costs more than the reading of a short line).
 * The same reading token by token as `readValues`, which the logger's path keeps (it makes no positions). For the
 * terminal's marks and the builder's sample: it stops at the first token that is no value, so a line of words costs
 * one token.
 */
export function readValueSpans(text: string, labels: string[], at: number[]): number {
  const len = text.length;
  let p = 0;
  let n = 0;
  for (;;) {
    while (p < len && isSep(text.charCodeAt(p))) p++;
    if (p >= len) return n;
    const from = p;
    while (p < len && !isSep(text.charCodeAt(p))) p++;
    const t = text.slice(from, p);
    // a number starts with a digit, a sign or a point: the regex is asked only then
    const c0 = text.charCodeAt(from);
    if (((c0 >= 48 && c0 <= 57) || c0 === 43 || c0 === 45 || c0 === 46) && NUMBER.test(t)) {
      labels[n] = '';
      at[2 * n] = from;
      at[2 * n++ + 1] = p;
      continue;
    }
    const last = t.charCodeAt(t.length - 1);
    if ((last === 58 || last === 61) && t.length > 1) {
      // a label, then its number as the next token
      let q = p;
      while (q < len && isSep(text.charCodeAt(q))) q++;
      const nf = q;
      while (q < len && !isSep(text.charCodeAt(q))) q++;
      if (q > nf && NUMBER.test(text.slice(nf, q))) {
        labels[n] = t.slice(0, -1);
        at[2 * n] = nf;
        at[2 * n++ + 1] = q;
        p = q;
        continue;
      }
    }
    let k = t.indexOf(':');
    const e = t.indexOf('=');
    if (k < 0 || (e >= 0 && e < k)) k = e;
    if (k > 0 && NUMBER.test(t.slice(k + 1))) {
      labels[n] = t.slice(0, k);
      at[2 * n] = from + k + 1;
      at[2 * n++ + 1] = p;
      continue;
    }
    return -1;
  }
}
