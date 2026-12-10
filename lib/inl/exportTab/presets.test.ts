// Step E1 of docs/inl-dnl/milestones-7.md (D85, D95): the look presets as notes-E0.md §4 gives them, each a page
// setup of the plotter's (unchanged) plus a look, the choice they show after an edit; and the shell's isolation: no
// file of lib/inl/exportTab/ imports anything of the rest of lib/inl/.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { EXPORT_PRESETS, isPresetValues, normalizeSetup, presetSetup } from '../../plotter/exportPresets';
import { emptyDoc } from './doc';
import { chosenLook, JOURNAL_PAGES, LOOK_PRESET_IDS, lookPresetFields, lookPresetLook, lookPresetSetup, matchesLookPreset, POSTER_SETUP } from './presets';

test('presets: each look preset sets the page and the look as notes-E0 §4 says', () => {
  assert.deepEqual([...LOOK_PRESET_IDS], ['publication', 'greyscale', 'slides', 'poster', 'screen']);
  const pub = lookPresetLook('publication');
  assert.deepEqual([pub.setup.preset, pub.grid, pub.frame, pub.ticks, pub.palette], ['ieee-single', 'none', 'box', 'in', 'analyser']);
  assert.ok(pub.markerScale < 1, 'small markers');
  const grey = lookPresetLook('greyscale');
  assert.deepEqual({ ...grey, palette: 'analyser', choice: 'publication' }, pub, 'Publication with the greyscale palette');
  assert.equal(grey.palette, 'grey');
  const sl = lookPresetLook('slides');
  assert.deepEqual([sl.setup.preset, sl.setup.lineWidthPt, sl.grid], ['slide-16x9', 2.25, 'major']);
  assert.ok(sl.markerScale > 1);
  const po = lookPresetLook('poster');
  assert.deepEqual([po.setup.preset, Math.round(po.setup.widthPt * 25.4 / 72 * 1e6) / 1e6, Math.round(po.setup.heightPt! * 25.4 / 72 * 1e6) / 1e6, po.setup.textPt, po.setup.lineWidthPt, po.setup.dpi], ['custom', 250, 160, 24, 3, 300]);
  assert.deepEqual(normalizeSetup(POSTER_SETUP), POSTER_SETUP, 'the poster page is within the plotter\'s limits');
  const sc = lookPresetLook('screen');
  assert.deepEqual([sc.setup.preset, sc.grid, sc.frame, sc.ticks, sc.markerScale, sc.legend.place], ['screen', 'auto', 'auto', 'auto', 1, 'auto']);
  for (const id of LOOK_PRESET_IDS) {
    assert.equal(lookPresetFields(id).background, 'white');
    assert.ok(matchesLookPreset(lookPresetLook(id), id), id);
  }
});

test('presets: Publication keeps a journal page and takes IEEE one column for any other; the choice after edits', () => {
  assert.deepEqual([...JOURNAL_PAGES], EXPORT_PRESETS.map((p) => p.id).filter((id) => id !== 'screen' && id !== 'slide-16x9'));
  assert.equal(lookPresetSetup('publication', presetSetup('elsevier-double')).preset, 'elsevier-double');
  assert.equal(lookPresetSetup('greyscale', presetSetup('thesis-a4')).preset, 'thesis-a4');
  assert.equal(lookPresetSetup('publication', presetSetup('slide-16x9')).preset, 'ieee-single');
  assert.equal(lookPresetSetup('publication', { ...presetSetup('nature-single'), textPt: 9, preset: 'custom' }).preset, 'ieee-single', 'an edited page is no journal page');
  assert.ok(isPresetValues(lookPresetSetup('publication'), 'ieee-single'));
  const pub = lookPresetLook('publication', presetSetup('acs-single'));
  assert.equal(chosenLook(pub, []), 'publication');
  assert.equal(chosenLook({ ...pub, grid: 'major' }, [], 'publication'), 'custom');
  assert.equal(chosenLook({ ...pub, palette: 'grey' }, [], 'publication'), 'greyscale');
  assert.equal(chosenLook({ ...pub, setup: presetSetup('screen') }, [], 'publication'), 'custom');
  const saved = { id: 'p1', name: 'Mine', ...pub, grid: 'both' as const };
  assert.equal(chosenLook({ ...pub, grid: 'both' }, [saved]), 'saved:p1');
  assert.equal(chosenLook({ ...pub, grid: 'both' }, [saved], 'saved:p2'), 'saved:p1');
  assert.equal(emptyDoc().look.choice, 'screen');
});

// Static imports and re-exports (over several lines too), bare imports, dynamic imports and requires.
const IMPORT = /^\s*(?:import|export)\b[^'"]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]/gm;
/** The imports of `text` the shell may not have: anything but its own files, the plotter's and node: built-ins. */
const foreign = (text: string): string[] =>
  [...text.matchAll(IMPORT)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]).filter((p) => !(p.startsWith('node:') || (p.startsWith('./') && !p.includes('..')) || p.startsWith('../../plotter/') || p === 'fflate'));

test('presets: the shell imports nothing of the rest of lib/inl/ (D95)', () => {
  // The reader finds what it must (the samples' quotes built, so no import reader, this test's or check-repo's, sees them).
  const q = String.fromCharCode(39);
  const dq = String.fromCharCode(34);
  const sample = [
    `import { a } from ${q}../plot/frame${q};`, `import type { B } from ${dq}../../inl/types${dq};`, `const c = await import(${q}../../../components/Inl/x${q});`,
    `import ${q}./own${q};`, `import { d } from ${q}../../plotter/exportPresets${q};`, `import e from ${q}three${q};`, `import {\n  f,\n} from ${q}../linearity${q};`,
    `export { g } from ${q}../hints${q};`, `require(${q}../waits${q});`,
  ].join('\n');
  assert.deepEqual(foreign(sample), ['../plot/frame', '../../inl/types', '../../../components/Inl/x', 'three', '../linearity', '../hints', '../waits']);
  const dir = join(process.cwd(), 'lib', 'inl', 'exportTab');
  const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.length >= 14, files.join());
  for (const f of files) assert.deepEqual(foreign(readFileSync(join(dir, f), 'utf8')), [], f);
});
