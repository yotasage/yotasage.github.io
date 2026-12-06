// N1b-1: recognition by content on the public test files (fixtures/public-manifest.json, downloaded by
// `npm run public` into the git-ignored fixtures/out/public/). Each file present with its manifest hash is detected
// with `detectFormat` and must give the format its folder (or its own entry) names; a refused file must give the
// expected refusal. A missing file, or one whose hash differs, is a SKIP with its URL.

import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as importedDetect from '../../../lib/waveforms/detect.ts';
import { publicFiles } from './fixtures/public.mjs';
import { expect, OUT, REAL, section, skip } from './lib.mjs';

const detect = importedDetect.default ?? importedDetect;

function outcome(d) {
  if (d.kind === 'format') return d.format;
  if (d.kind === 'refused') return `refused:${d.key}`;
  return d.kind;
}

export async function runFormatChecks() {
  section('Formats (N1b-1)');
  const files = publicFiles();
  const byExpect = new Map();
  const missing = [];
  for (const e of files) {
    if (e.state !== 'ok') {
      missing.push(`${e.url} (${e.state})`);
      continue;
    }
    const b = readFileSync(e.path);
    const u8 = new Uint8Array(b.buffer, b.byteOffset, b.length);
    const d = detect.detectFormat(u8.subarray(0, detect.DETECT_HEAD_BYTES), u8.length >= 8 ? u8.subarray(u8.length - 8) : null, u8.length, e.f.path.split('/').pop());
    const got = outcome(d);
    const list = byExpect.get(e.expect) ?? { n: 0, p: [] };
    list.n++;
    if (got !== e.expect) list.p.push(`${e.f.path}: ${got} (${d.reason}), expected ${e.expect}`);
    byExpect.set(e.expect, list);
  }
  for (const [want, { n, p }] of byExpect) expect(`public files detected as ${want}`, p, `${n} file(s)`);
  if (missing.length > 0) skip(`public files not downloaded (npm run public): ${missing.length}`, missing.slice(0, 3).join('; ') + (missing.length > 3 ? '; …' : ''));
  ownFixtures();
}

/** Only the first 4 KiB and the last 8 bytes, as the page's detection reads them. */
function detectPath(path, name) {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const head = Buffer.alloc(Math.min(size, detect.DETECT_HEAD_BYTES));
    readSync(fd, head, 0, head.length, 0);
    const tail = Buffer.alloc(8);
    if (size >= 8) readSync(fd, tail, 0, 8, size - 8);
    return detect.detectFormat(new Uint8Array(head), size >= 8 ? new Uint8Array(tail) : null, size, name);
  } finally {
    closeSync(fd);
  }
}

/** By extension: the formats without a reader yet are recognised; every other fixture still reaches its reader. */
const OWN_EXPECT = [
  [/_v73\.mat$/i, ['mat73']],
  [/\.mat$/i, ['mat5']],
  [/\.(h5|hdf5)$/i, ['hdf5']],
  [/\.parquet$/i, ['parquet']],
  [/\.tdms$/i, ['tdms']],
  [/\.(bxm|fxm)$/i, ['rs-rtb']],
  // An RTB data file has no header of its own (bare samples): the RTB pairing reads it.
  [/\.(bin|flt)$/i, ['unknown']],
  [/\.wav$/i, ['wav']],
  [/\.npy$/i, ['npy']],
  [/\.npz$/i, ['npz']],
  [/\.raw$/i, ['spice-raw', 'text']],
  [/\.vcd$/i, ['vcd', 'text']],
  [/\.(csv|tsv|txt|json|log|s\dp)$/i, ['text']],
];

function ownFixtures() {
  const dirs = [OUT, REAL];
  const by = new Map();
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (!statSync(path).isFile()) continue;
      const want = OWN_EXPECT.find(([re]) => re.test(name))?.[1];
      if (!want) continue;
      const d = detectPath(path, name);
      const got = outcome(d);
      const key = want.join('|');
      const e = by.get(key) ?? { n: 0, p: [] };
      e.n++;
      if (!want.includes(got)) e.p.push(`${name}: ${got} (${d.reason})`);
      by.set(key, e);
    }
  }
  if (by.size === 0) return skip('own fixtures detected by content', 'run npm run fixtures and npm run real first');
  for (const [want, { n, p }] of by) expect(`own fixtures detected as ${want}`, p, `${n} file(s)`);
}
