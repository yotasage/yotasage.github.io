/**
 * Writes the committed excerpts of the owner's R&S RTB2004 captures (N1r; test-files.md "Kept in the repo") into
 * fixtures/real/rtb2004/: WFMSS02.BXM/.BIN/.CSV unchanged, and the first EXCERPT samples of WFMSS01.FXM/.FLT and of
 * the 20M-sample WFMSS01.BXM/.BIN with only RecordLength and XStop rewritten. The originals are read by exact path
 * where they are (never searched); without that folder the script says so and writes nothing.
 *
 *   node fixtures/make-rtb-excerpts.mjs
 */

import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MEAS = 'E:/OneDrive - NTNU/MEAS';
export const EXCERPT = 10_000;
const here = dirname(fileURLToPath(import.meta.url));
export const RTB_DIR = join(here, 'real', 'rtb2004');

/** The scope's way of printing a number in the header (`3.9999992e-03`), with `digits` after the point. */
function headerNumber(v, digits) {
  const [m, e] = v.toExponential(digits).split('e');
  const ex = Number(e);
  return `${m}e${ex < 0 ? '-' : '+'}${String(Math.abs(ex)).padStart(2, '0')}`;
}

/** The header with RecordLength = n and XStop = XStart + (n − 1)·step of the original; nothing else changed. */
export function excerptHeader(text, n) {
  const prop = (name) => {
    const m = text.match(new RegExp(`<Prop Name="${name}" Value="([^"]*)"`));
    if (!m) throw new Error(`no ${name}`);
    return m[1];
  };
  const xStart = Number(prop('XStart'));
  const xStop = Number(prop('XStop'));
  const total = Number(prop('RecordLength'));
  const step = (xStop - xStart) / (total - 1);
  const stop = headerNumber(xStart + (n - 1) * step, 9);
  return text
    .replace(/(<Prop Name="RecordLength" Value=")[^"]*"/, `$1${n}"`)
    .replace(/(<Prop Name="XStop" Value=")[^"]*"/, `$1${stop}"`);
}

function head(path, bytes) {
  const fd = openSync(path, 'r');
  const b = Buffer.alloc(bytes);
  const got = readSync(fd, b, 0, bytes, 0);
  closeSync(fd);
  return b.subarray(0, got);
}

function main() {
  if (!existsSync(join(MEAS, 'WFMSS02.BXM'))) {
    console.log(`SKIP: ${MEAS} is not on this machine; the committed excerpts stay as they are.`);
    return;
  }
  mkdirSync(RTB_DIR, { recursive: true });
  for (const f of ['WFMSS02.BXM', 'WFMSS02.BIN', 'WFMSS02.CSV']) copyFileSync(join(MEAS, f), join(RTB_DIR, f));
  for (const [hdr, data, size] of [['WFMSS01.FXM', 'WFMSS01.FLT', 4], ['WFMSS01.BXM', 'WFMSS01.BIN', 2]]) {
    writeFileSync(join(RTB_DIR, hdr), excerptHeader(readFileSync(join(MEAS, hdr), 'latin1'), EXCERPT), 'latin1');
    writeFileSync(join(RTB_DIR, data), head(join(MEAS, data), EXCERPT * size));
  }
  console.log(`wrote the excerpts into ${RTB_DIR}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
