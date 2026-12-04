// Child process of check-security.mjs: opens one .npz with the plotter's reader behind allocation guards, so a
// reader that would allocate what an archive claims is caught before it allocates. Run as
// `node --max-old-space-size=256 --import tsx bomb-child.mjs <file>`; prints one JSON line, with `grewBytes`: how much
// the peak resident memory grew while reading (security.md §7 I2: under 100 MB).

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import * as importedLoaders from '../../../lib/waveforms/loaders.ts';

const loaders = importedLoaders.default ?? importedLoaders;
const CAP = 256 * 2 ** 20;
const attempts = [];

function guarded(Base, bytesPer) {
  const G = class extends Base {
    constructor(a, ...rest) {
      if (typeof a === 'number' && a * bytesPer > CAP) {
        attempts.push(a * bytesPer);
        throw new Error(`GUARD: ${Base.name}(${a}) would allocate ${a * bytesPer} bytes`);
      }
      super(a, ...rest);
    }
    static [Symbol.hasInstance](v) { return v instanceof Base; }
  };
  Object.defineProperty(G, 'name', { value: Base.name });
  return G;
}

const file = process.argv[2];
const bytes = readFileSync(file);
const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
globalThis.Uint8Array = guarded(Uint8Array, 1);
globalThis.Float64Array = guarded(Float64Array, 8);
globalThis.Float32Array = guarded(Float32Array, 4);
globalThis.ArrayBuffer = guarded(ArrayBuffer, 1);

// Peak resident memory (maxRSS, KiB) before and after reading: what the reader added at its worst moment.
const rssBefore = process.resourceUsage().maxRSS;
let result;
try {
  const ds = await loaders.parseNpzBufferAsync(ab, basename(file), {});
  result = { outcome: 'loaded', message: `${ds.channels.length} channels × ${ds.x.length}: ${ds.channels.map((c) => c.name).join(', ')}` };
} catch (e) {
  result = attempts.length
    ? { outcome: 'guard', message: String(e?.message ?? e).slice(0, 200), attempted: Math.max(...attempts) }
    : { outcome: 'refused', message: String(e?.message ?? e).slice(0, 200) };
}
result.grewBytes = (process.resourceUsage().maxRSS - rssBefore) * 1024;
process.stdout.write(`${JSON.stringify(result)}\n`);
