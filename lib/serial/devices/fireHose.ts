// Example 7, the fire hose: 15 000 lines a second (1.005 MB/s), each `<10-digit sequence number> <55 characters>`
// and LF, 67 bytes; written every 10 ms as one chunk of the lines due, so a late timer catches up and no number is
// ever skipped. It reads nothing.

import type { DeviceProgram } from './contract';
import { idleUntil } from './weatherStation';

export const FIRE_HOSE_RATE = 15_000; // lines/s
export const FIRE_HOSE_LINE = 67; // bytes with the LF
const TICK = 0.01;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const RING = ALPHABET + ALPHABET;
const ZEROS = '0000000000';

/** Line `seq` without its line end. */
export function fireHoseLine(seq: number): string {
  const s = String(seq);
  return `${ZEROS.slice(s.length)}${s} ${RING.slice(seq % ALPHABET.length, (seq % ALPHABET.length) + 55)}`;
}

export const fireHose: DeviceProgram = async (d) => {
  const end = d.lineEnd;
  let seq = 0;
  for (let k = 1; ; k++) {
    await idleUntil(d, k * TICK);
    const due = Math.floor(d.time() * FIRE_HOSE_RATE + 1e-6);
    if (due <= seq) continue;
    let chunk = '';
    for (; seq < due; seq++) chunk += fireHoseLine(seq) + end;
    d.write(chunk);
    const late = Math.floor(d.time() / TICK);
    if (late > k) k = late;
  }
};
