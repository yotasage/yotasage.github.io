// X2a (research notes-X2-research.md §3.3): a short, stable fingerprint of a dataset's samples, so a settings link can
// tell "the same data" from a file of the same name that was edited, cut or read another way. It hashes the rows, the
// column count and up to 1 024 evenly spaced samples of each of the first 16 columns (the first and the last
// included) with two FNV-1a 32 lanes, written in base36 (at most 14 characters). It is not a hash of the file and
// never carries a sample: only "is this the same data". The worker computes it on its read result
// (lib/fft/worker/dspWorker.ts), so it is not on the page's first load.

/** Samples read per column. */
export const FP_SAMPLES = 1024;
/** Columns read. */
export const FP_COLUMNS = 16;

const scratch = new Float64Array(1);
const words = new Uint32Array(scratch.buffer);

/** The fingerprint of `rows` rows of `columns` (the dataset's `data`). */
export function fingerprint(columns: readonly ArrayLike<number>[], rows: number): string {
  let a = 0x811c9dc5;
  let b = 0x050c5d1f;
  const mix = (w: number) => {
    for (let s = 0; s < 32; s += 8) {
      const byte = (w >>> s) & 0xff;
      a = Math.imul(a ^ byte, 0x01000193);
      b = Math.imul(b ^ byte ^ 0x5b, 0x01000193);
    }
  };
  mix(rows);
  mix(columns.length);
  const k = Math.min(FP_SAMPLES, rows);
  const cols = Math.min(FP_COLUMNS, columns.length);
  for (let c = 0; c < cols; c++) {
    const col = columns[c];
    for (let j = 0; j < k; j++) {
      const i = k === 1 ? 0 : Math.floor((j * (rows - 1)) / (k - 1));
      const v = col[i];
      // Every NaN is one value (a NaN's payload says nothing of the data).
      scratch[0] = v === v ? v : NaN;
      mix(words[0]);
      mix(words[1]);
    }
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36).padStart(7, '0');
}
