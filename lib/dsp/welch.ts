// Welch's segment layout (E4, E5). Framework-free.

import { prevSmooth } from './fft';
import { WELCH_MIN_SEGMENT, WELCH_OVERLAP, WELCH_SEGMENTS, clampTo } from './limits';

/** Segments of a Welch average: length, hop between starts and how many are used (starts 0, hop, 2·hop, ...). */
export interface WelchLayout {
  segLen: number;
  hop: number;
  count: number;
}

/**
 * The segments Welch uses on `nTotal` samples for `segments` segments overlapping by `overlap`: the longest segment
 * that lets that many cover the record, rounded down to a smooth length (2^a 3^b 5^c, so every segment runs the
 * mixed-radix FFT and never Bluestein, E4; at most a few per cent shorter), and exactly the segments asked for (or
 * fewer when the record is shorter than one segment's worth), never more (E5). Segments and overlap are clamped to
 * the shared limits.
 */
export function welchLayout(nTotal: number, segments: number, overlap: number): WelchLayout {
  const segCount = Math.floor(clampTo(Math.floor(segments), WELCH_SEGMENTS));
  const r = clampTo(overlap, WELCH_OVERLAP);
  // The longest L with L + (segCount − 1)·L·(1 − r) ≤ nTotal.
  const raw = Math.floor(nTotal / (1 + (segCount - 1) * (1 - r)));
  let segLen = Math.max(WELCH_MIN_SEGMENT, prevSmooth(Math.min(nTotal, raw)));
  const layout = (len: number) => {
    const hop = Math.max(1, Math.round(len * (1 - r)));
    return { segLen: len, hop, count: nTotal >= len ? Math.floor((nTotal - len) / hop) + 1 : 0 };
  };
  let out = layout(segLen);
  // A hop rounded up can leave room for one segment fewer: the next shorter smooth length fits them all.
  while (out.count < segCount && segLen > WELCH_MIN_SEGMENT && nTotal >= segLen) {
    segLen = Math.max(WELCH_MIN_SEGMENT, prevSmooth(segLen - 1));
    out = layout(segLen);
  }
  return { ...out, count: Math.min(out.count, segCount) };
}
