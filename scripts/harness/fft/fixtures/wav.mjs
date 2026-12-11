// A fixture of families.mjs as a mono WAV for the browser checks (`npm run ui`): 32-bit float samples at the
// fixture's rate, written once to fixtures/out/<name>.wav (git-ignored) and reused while the samples are the same.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from '../lib.mjs';
import { fixture, forget } from './families.mjs';

/** Path of `<name>.wav` in fixtures/out/, made from the fixture when missing. Returns `{ file, n, fs }`. */
export function wavFixture(name) {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${name}.wav`);
  const meta = join(OUT, `${name}.wav.json`);
  if (existsSync(file) && existsSync(meta)) return { file, ...JSON.parse(readFileSync(meta, 'utf8')) };
  const f = fixture(name);
  const n = f.samples.length;
  const fs = Math.round(f.setup.fs);
  const b = Buffer.alloc(44 + 4 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 4 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(fs, 24); b.writeUInt32LE(4 * fs, 28);
  b.writeUInt16LE(4, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(4 * n, 40);
  for (let i = 0; i < n; i++) b.writeFloatLE(f.samples[i], 44 + 4 * i);
  writeFileSync(file, b);
  writeFileSync(meta, JSON.stringify({ n, fs }));
  forget(name);
  return { file, n, fs };
}
