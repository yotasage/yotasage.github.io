// X1a: every built-in example's precomputed thumbnail (exampleThumbs.ts) equals the one the engine makes now:
// generator → its default signal and setup → analysis → `spectrumThumb`. A changed preset, analysis or thumbnail
// fails here; FFT_THUMBS=print prints the new table to paste into exampleThumbs.ts.
import assert from 'node:assert/strict';
import test from 'node:test';

import { BUILTIN_PRESETS } from './presets';
import { generateBuiltinPreset } from './presetGen';
import { EXAMPLE_THUMBS, exampleThumb } from './exampleThumbs';
import { analyzeDataset } from '../metrics/analyze';
import { defaultSetupFor, defaultSignalFor, metaOf } from '../state/doc';
import { THUMB_COLUMNS, spectrumThumb, thumbSeries } from '../recentThumb';

const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');

test('every example has a precomputed thumbnail equal to the engine\'s', () => {
  const made: Record<string, string> = {};
  for (const p of BUILTIN_PRESETS) {
    const ds = generateBuiltinPreset(p.id);
    const meta = metaOf(ds, 'preset', p.id);
    const res = analyzeDataset(ds, defaultSignalFor(meta), defaultSetupFor(meta));
    const thumb = spectrumThumb(thumbSeries(res.spectrum));
    assert.equal(thumb.length, THUMB_COLUMNS, p.id);
    made[p.id] = b64(thumb);
  }
  if (process.env.FFT_THUMBS === 'print') {
    console.log(Object.entries(made).map(([k, v]) => `  '${k}': '${v}',`).join('\n'));
    return;
  }
  assert.deepEqual(Object.keys(EXAMPLE_THUMBS).sort(), BUILTIN_PRESETS.map((p) => p.id).sort());
  for (const p of BUILTIN_PRESETS) {
    assert.equal(EXAMPLE_THUMBS[p.id], made[p.id], `${p.id}: regenerate exampleThumbs.ts (see its head)`);
    assert.equal(b64(exampleThumb(p.id)), made[p.id], p.id);
  }
});
