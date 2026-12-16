// Step E1 of docs/inl-dnl/milestones-7.md (D82, D85): the Export doc's pure edits, each with its undo label, what each
// refuses (an unchanged doc, the same object), the limits (64 figures, 32 presets, names of 160 characters) and the
// look's choice becoming Custom after an edit.
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup } from '../../plotter/exportPresets';
import {
  applyEdit, batchOf, editLabel, emptyDoc, EXPORT_LIMITS, figureLike, figureOf, NOT_UNDONE, UNDO_KEYS,
  type ExportDoc, type ExportEdit, type ExportFigure, type SourceRef,
} from './doc';

const t = (key: string, vars?: Record<string, string | number>): string => (vars ? `${key}${JSON.stringify(vars)}` : key);
const srcA: SourceRef = { kind: 'dac', id: 'A', name: 'A0.CSV', sha256: 'a'.repeat(64) };
const srcP: SourceRef = { kind: 'dac', id: 'pair', name: 'A − B', sha256: null };
const fig = (name: string, kind = 'inl', source = srcA): Omit<ExportFigure, 'id'> => ({
  name, kind, source, options: {}, code: null, view: { panels: {} }, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true,
});

function withFigures(n: number): ExportDoc {
  let d = emptyDoc();
  for (let i = 0; i < n; i++) d = applyEdit(d, { kind: 'add', figure: fig(`F${i}`) });
  return d;
}

/** Applies `e`, checks it changed the doc and returns the doc and its label. */
function ok(d: ExportDoc, e: ExportEdit): { doc: ExportDoc; label: string } {
  const next = applyEdit(d, e);
  assert.notEqual(next, d, `${e.kind} changes the doc`);
  const label = editLabel(e, d, t);
  assert.ok(label.length > 0 && !label.includes('undefined'), `${e.kind}: ${label}`);
  return { doc: next, label };
}
const same = (d: ExportDoc, e: ExportEdit, why: string) => assert.equal(applyEdit(d, e), d, why);

test('doc: an empty doc is As on screen with the Default page, no figures and the default files', () => {
  const d = emptyDoc();
  assert.equal(d.look.choice, 'screen');
  assert.equal(d.look.setup.preset, 'screen');
  assert.deepEqual(d.figures, []);
  assert.equal(d.selected, null);
  assert.deepEqual(d.files.formats, ['pdf', 'png']);
  assert.equal(d.files.namePattern, '{session}_{source}_{chart}');
  const ieee = emptyDoc(presetSetup('ieee-single'));
  assert.equal(ieee.look.setup.preset, 'ieee-single');
  assert.equal(ieee.look.choice, 'custom', 'an IEEE page with the screen look fields is no preset');
});

test('doc: add, duplicate, remove and move figures, with ids, selection and labels', () => {
  let d = emptyDoc();
  let r = ok(d, { kind: 'add', figure: fig('A · INL') });
  assert.equal(r.label, 'inl.exp.undo.add{"name":"A · INL"}');
  d = r.doc;
  assert.equal(d.figures[0].id, 'f1');
  assert.equal(d.selected, 'f1');
  d = ok(d, { kind: 'add', figure: fig('A · DNL', 'dnl') }).doc;
  d = ok(d, { kind: 'add', figure: fig('first', 'transfer'), at: 0 }).doc;
  assert.deepEqual(d.figures.map((f) => f.id), ['f3', 'f1', 'f2']);
  r = ok(d, { kind: 'duplicate', id: 'f1' });
  assert.equal(r.label, 'inl.exp.undo.duplicate{"name":"A · INL"}');
  d = r.doc;
  assert.deepEqual(d.figures.map((f) => f.name), ['first', 'A · INL', 'A · INL (copy)', 'A · DNL']);
  assert.equal(d.selected, 'f4');
  d = ok(d, { kind: 'duplicate', id: 'f1' }).doc;
  assert.equal(d.figures[2].name, 'A · INL (copy 2)');
  r = ok(d, { kind: 'move', id: 'f3', to: 3 });
  assert.equal(r.label, 'inl.exp.undo.move{"name":"first","to":4}');
  d = r.doc;
  assert.equal(d.figures[3].id, 'f3');
  same(d, { kind: 'move', id: 'f3', to: 3 }, 'a move to where it is');
  same(d, { kind: 'move', id: 'nope', to: 0 }, 'an unknown figure');
  d = applyEdit(d, { kind: 'select', id: 'f3' });
  r = ok(d, { kind: 'remove', id: 'f3' });
  assert.equal(r.label, 'inl.exp.undo.remove{"name":"first"}');
  assert.equal(r.doc.selected, r.doc.figures[3].id, 'the selection moves to the figure now in its place');
  const last = r.doc.figures[r.doc.figures.length - 1].id;
  const d2 = applyEdit(applyEdit(r.doc, { kind: 'select', id: last }), { kind: 'remove', id: last });
  assert.equal(d2.selected, d2.figures[d2.figures.length - 1].id);
  same(d, { kind: 'remove', id: 'nope' }, 'removing an unknown figure');
  // Ids are never reused while a larger one exists.
  assert.equal(applyEdit(r.doc, { kind: 'add', figure: fig('new') }).figures.at(-1)!.id, 'f6');
});

test('doc: adding refuses bad names, kinds and sources, and the 65th figure', () => {
  const d = emptyDoc();
  same(d, { kind: 'add', figure: fig('') }, 'empty name');
  same(d, { kind: 'add', figure: fig('   ') }, 'only spaces');
  same(d, { kind: 'add', figure: fig('x'.repeat(EXPORT_LIMITS.name + 1)) }, 'name of 161 characters');
  same(d, { kind: 'add', figure: fig('a\u0007b') }, 'control character');
  same(d, { kind: 'add', figure: fig('ok', 'Not A Kind') }, 'bad kind');
  same(d, { kind: 'add', figure: fig('ok', 'inl', { kind: 'nope' as 'dac', id: 'A', name: 'A', sha256: null }) }, 'bad source kind');
  same(d, { kind: 'add', figure: fig('ok', 'inl', { kind: 'dac', id: '', name: 'A', sha256: null }) }, 'empty source id');
  assert.equal(applyEdit(d, { kind: 'add', figure: fig('x'.repeat(160)) }).figures[0].name.length, 160, '160 characters are fine');
  assert.equal(applyEdit(d, { kind: 'add', figure: fig('ok', 'inl', { ...srcA, sha256: 'XYZ' }) }).figures[0].source.sha256, null, 'a bad hash is dropped');
  const full = withFigures(64);
  assert.equal(full.figures.length, 64);
  same(full, { kind: 'add', figure: fig('65th') }, 'the 65th figure');
  same(full, { kind: 'duplicate', id: 'f1' }, 'a duplicate past 64');
});

test('doc: every figure field edit, with its label; a no-op or bad value leaves the doc as it is', () => {
  let d = withFigures(2);
  const id = 'f1';
  let r = ok(d, { kind: 'rename', id, name: '  Fig 1 ' });
  assert.equal(r.label, 'inl.exp.undo.rename{"name":"F0","to":"Fig 1"}');
  assert.equal(r.doc.figures[0].name, 'Fig 1');
  same(r.doc, { kind: 'rename', id, name: 'Fig 1' }, 'the same name');
  same(d, { kind: 'rename', id, name: '' }, 'an empty name');
  same(d, { kind: 'rename', id, name: 'y'.repeat(161) }, 'a long name');
  d = r.doc;

  r = ok(d, { kind: 'options', id, options: { layout: 'side', bad_key: 1, n: Number.NaN, s: 'x'.repeat(161) } as never });
  assert.deepEqual(r.doc.figures[0].options, { layout: 'side' });
  assert.equal(r.label, 'inl.exp.undo.options{"name":"Fig 1"}');
  d = r.doc;

  r = ok(d, { kind: 'code', id, code: 12 });
  assert.equal(r.label, 'inl.exp.undo.code{"name":"Fig 1","code":12}');
  assert.equal(r.doc.figures[0].code, 12);
  assert.equal(ok(r.doc, { kind: 'code', id, code: 'spread' }).label, 'inl.exp.undo.codeSpread{"name":"Fig 1"}');
  same(r.doc, { kind: 'code', id, code: 1.5 }, 'a code that is no integer');
  assert.equal(ok(r.doc, { kind: 'code', id, code: null }).doc.figures[0].code, null);
  d = r.doc;

  r = ok(d, { kind: 'view', id, view: { panels: { main: { x: [0, 10], y: [5, 1] }, bad: {} } } });
  assert.deepEqual(r.doc.figures[0].view, { panels: { main: { x: [0, 10] } } }, 'a reversed range and an empty panel dropped');
  assert.equal(r.label, 'inl.exp.undo.view{"name":"Fig 1"}');
  assert.deepEqual(ok(r.doc, { kind: 'view', id, view: { panels: {} } }).doc.figures[0].view, { panels: {} }, 'back to Fit');
  d = r.doc;

  r = ok(d, { kind: 'trace', id, trace: 'inl', look: { colour: '#ff0000', width: 2, dash: 'dashed', marker: 'circle', label: 'INL', opacity: 7 as number } });
  assert.deepEqual(r.doc.figures[0].looks.inl, { colour: '#ff0000', width: 2, dash: 'dashed', marker: 'circle', label: 'INL' });
  assert.equal(r.label, 'inl.exp.undo.trace{"name":"Fig 1","trace":"INL"}');
  same(r.doc, { kind: 'trace', id, trace: 'inl', look: { colour: 'javascript:alert(1)' } }, 'a look with nothing good in it');
  assert.equal(applyEdit(r.doc, { kind: 'trace', id, trace: 'inl', look: null }).figures[0].looks.inl, undefined, 'null removes the look');
  same(d, { kind: 'trace', id, trace: '', look: { hidden: true } }, 'an empty trace id');
  d = r.doc;

  r = ok(d, { kind: 'title', id, title: 'The INL of A' });
  assert.equal(r.label, 'inl.exp.undo.title{"name":"Fig 1"}');
  same(d, { kind: 'title', id, title: 't'.repeat(301) }, 'a title of 301 characters');
  assert.equal(ok(r.doc, { kind: 'title', id, title: '' }).doc.figures[0].title, '');
  d = r.doc;

  r = ok(d, { kind: 'label', id, axis: 'main.y', text: 'INL (LSB)' });
  assert.deepEqual(r.doc.figures[0].labels, { 'main.y': 'INL (LSB)' });
  assert.equal(r.label, 'inl.exp.undo.label{"name":"Fig 1","axis":"main.y"}');
  same(d, { kind: 'label', id, axis: 'main.z', text: 'x' }, 'a bad axis');
  same(d, { kind: 'label', id, axis: 'main.x', text: 'x'.repeat(301) }, 'a long label');
  assert.deepEqual(ok(r.doc, { kind: 'label', id, axis: 'main.y', text: null }).doc.figures[0].labels, {});
  d = r.doc;

  r = ok(d, { kind: 'legend', id, legend: { place: 'outside-right', columns: 2, frame: false } });
  assert.deepEqual(r.doc.figures[0].legend, { place: 'outside-right', columns: 2, frame: false });
  assert.equal(r.label, 'inl.exp.undo.legend{"name":"Fig 1"}');
  same(d, { kind: 'legend', id, legend: { place: 'middle' as never, columns: 1, frame: true } }, 'a bad place');
  assert.deepEqual(ok(r.doc, { kind: 'legend', id, legend: { place: { fx: 0.2, fy: 0.9 }, columns: 9, frame: true } }).doc.figures[0].legend, { place: { fx: 0.2, fy: 0.9 }, columns: 1, frame: true });
  d = r.doc;

  r = ok(d, { kind: 'size', id, size: { widthPt: 5000, heightPt: 100 } });
  assert.deepEqual(r.doc.figures[0].size, { widthPt: 2000, heightPt: 100 }, 'clamped to the setup limits');
  assert.equal(r.label, 'inl.exp.undo.size{"name":"Fig 1"}');
  same(d, { kind: 'size', id, size: { widthPt: Number.NaN, heightPt: null } }, 'a size that is no number');
  d = r.doc;

  r = ok(d, { kind: 'inBatch', id, on: false });
  assert.equal(r.label, 'inl.exp.undo.batchOff{"name":"Fig 1"}');
  assert.equal(ok(r.doc, { kind: 'inBatch', id, on: true }).label, 'inl.exp.undo.batchOn{"name":"Fig 1"}');
  same(d, { kind: 'inBatch', id, on: true }, 'already in the batch');
  assert.deepEqual(batchOf(r.doc).map((f) => f.id), ['f2']);
  d = r.doc;
  r = ok(d, { kind: 'batchAll', on: true });
  assert.equal(r.label, 'inl.exp.undo.batchAllOn');
  same(r.doc, { kind: 'batchAll', on: true }, 'all in already');
  assert.equal(ok(r.doc, { kind: 'batchAll', on: false }).label, 'inl.exp.undo.batchAllOff');
  same(d, { kind: 'title', id: 'nope', title: 'x' }, 'an unknown figure');
});

test('doc: replace keeps the id, name and batch flag (D84); figureLike finds a figure of a kind and source', () => {
  let d = withFigures(1);
  d = applyEdit(d, { kind: 'inBatch', id: 'f1', on: false });
  const r = ok(d, { kind: 'replace', id: 'f1', figure: { ...fig('ignored', 'dnl', srcP), code: 4 } });
  assert.equal(r.label, 'inl.exp.undo.replace{"name":"F0"}');
  const f = r.doc.figures[0];
  assert.deepEqual([f.id, f.name, f.kind, f.source.id, f.code, f.inBatch], ['f1', 'F0', 'dnl', 'pair', 4, false]);
  assert.equal(figureLike(r.doc, 'dnl', { kind: 'dac', id: 'pair' })?.id, 'f1');
  assert.equal(figureLike(r.doc, 'inl', { kind: 'dac', id: 'pair' }), undefined);
  assert.equal(figureOf(r.doc, 'f1'), f);
  assert.equal(figureOf(r.doc, null), undefined);
});

test('doc: look, page, presets and files edits, with labels; a later edit makes the choice Custom', () => {
  let d = emptyDoc();
  let r = ok(d, { kind: 'lookPreset', preset: 'publication' });
  assert.equal(r.label, 'inl.exp.undo.lookPreset{"preset":"inl.exp.preset.publication"}');
  d = r.doc;
  assert.equal(d.look.choice, 'publication');
  assert.equal(d.look.setup.preset, 'ieee-single');
  assert.equal(d.look.grid, 'none');
  // A journal page keeps Publication.
  r = ok(d, { kind: 'pagePreset', preset: 'nature-double' });
  assert.equal(r.label, 'inl.exp.undo.pagePreset{"preset":"plotter.export.preset.nature-double"}');
  assert.equal(r.doc.look.choice, 'publication');
  // …and Publication chosen again keeps the Nature page.
  assert.equal(applyEdit(applyEdit(r.doc, { kind: 'look', patch: { grid: 'major' } }), { kind: 'lookPreset', preset: 'publication' }).look.setup.preset, 'nature-double');
  d = r.doc;
  r = ok(d, { kind: 'look', patch: { palette: 'grey' } });
  assert.equal(r.label, 'inl.exp.undo.palette{"palette":"inl.exp.palette.grey"}');
  assert.equal(r.doc.look.choice, 'greyscale', 'Publication with the greyscale palette is Print in greyscale');
  r = ok(r.doc, { kind: 'look', patch: { grid: 'major' } });
  assert.equal(r.label, 'inl.exp.undo.look{"field":"inl.exp.look.grid"}');
  assert.equal(r.doc.look.choice, 'custom');
  assert.equal(ok(r.doc, { kind: 'look', patch: { grid: 'none', ticks: 'out' } }).label, 'inl.exp.undo.look{"field":"inl.exp.look.grid, inl.exp.look.ticks"}');
  same(r.doc, { kind: 'look', patch: { grid: 'diagonal' as never } }, 'a bad grid');
  same(r.doc, { kind: 'look', patch: { markerScale: 99 } }, 'a marker scale out of range');
  same(r.doc, { kind: 'look', patch: { grid: 'major' } }, 'the same value');
  d = applyEdit(emptyDoc(), { kind: 'lookPreset', preset: 'slides' });
  assert.equal(d.look.setup.preset, 'slide-16x9');
  r = ok(d, { kind: 'setup', patch: { textPt: 20 } });
  assert.equal(r.label, 'inl.exp.undo.setup');
  assert.equal(r.doc.look.setup.preset, 'custom');
  assert.equal(r.doc.look.choice, 'custom');
  same(d, { kind: 'setup', patch: { textPt: 18 } }, 'the slide page\'s own text size');
  d = applyEdit(emptyDoc(), { kind: 'lookPreset', preset: 'poster' });
  assert.equal(d.look.choice, 'poster');
  assert.equal(d.look.setup.preset, 'custom');
  assert.equal(Math.round(d.look.setup.widthPt / 72 * 25.4), 250);
  assert.equal(d.look.setup.textPt, 24);
  assert.equal(d.look.setup.lineWidthPt, 3);
  assert.equal(d.look.setup.dpi, 300);
  assert.equal(applyEdit(d, { kind: 'setup', patch: { unit: 'in' } }).look.choice, 'poster', 'the unit is the visitor\'s own');
  assert.equal(ok(applyEdit(emptyDoc(), { kind: 'lookPreset', preset: 'slides' }), { kind: 'pagePreset', preset: 'custom' }).doc.look.setup.preset, 'custom');
  same(d, { kind: 'pagePreset', preset: 'custom' }, 'the poster page is Custom already');
  same(emptyDoc(), { kind: 'lookPreset', preset: 'screen' }, 'As on screen again');
  same(emptyDoc(), { kind: 'lookPreset', preset: 'nope' as never }, 'an unknown preset');

  r = ok(emptyDoc(), { kind: 'files', patch: { formats: ['svg', 'tikz', 'nope' as never], jpgQuality: 0.8, namePattern: '{chart}_{date}' } });
  assert.equal(r.label, 'inl.exp.undo.files');
  assert.deepEqual(r.doc.files.formats, ['svg', 'tikz']);
  assert.equal(r.doc.files.jpgQuality, 0.8);
  assert.equal(applyEdit(r.doc, { kind: 'files', patch: { formats: [] } }).files.formats.length, 2, 'never no format: the default');
  same(r.doc, { kind: 'files', patch: { jpgQuality: 0.8 } }, 'the same quality');
  assert.equal(applyEdit(r.doc, { kind: 'files', patch: { namePattern: 'x'.repeat(201) } }).files.namePattern, '{session}_{source}_{chart}', 'a long pattern: the default');
});

test('doc: saved presets: save, apply, rename, delete (at most 32), with labels', () => {
  let d = applyEdit(emptyDoc(), { kind: 'lookPreset', preset: 'slides' });
  d = applyEdit(d, { kind: 'look', patch: { palette: 'tol-muted' } });
  let r = ok(d, { kind: 'savePreset', name: ' My slides ' });
  assert.equal(r.label, 'inl.exp.undo.savePreset{"name":"My slides"}');
  d = r.doc;
  assert.equal(d.presets[0].id, 'p1');
  assert.equal(d.look.choice, 'saved:p1');
  d = applyEdit(d, { kind: 'lookPreset', preset: 'screen' });
  r = ok(d, { kind: 'lookPreset', preset: 'saved:p1' });
  assert.equal(r.label, 'inl.exp.undo.lookPreset{"preset":"My slides"}');
  assert.equal(r.doc.look.palette, 'tol-muted');
  assert.equal(r.doc.look.choice, 'saved:p1');
  assert.equal(applyEdit(r.doc, { kind: 'look', patch: { ticks: 'in' } }).look.choice, 'custom');
  same(d, { kind: 'lookPreset', preset: 'saved:p9' }, 'an unknown saved preset');
  d = r.doc;
  r = ok(d, { kind: 'renamePreset', id: 'p1', name: 'Talk' });
  assert.equal(r.label, 'inl.exp.undo.renamePreset{"name":"My slides","to":"Talk"}');
  same(r.doc, { kind: 'renamePreset', id: 'p1', name: 'Talk' }, 'the same name');
  same(r.doc, { kind: 'renamePreset', id: 'p1', name: '' }, 'an empty name');
  d = r.doc;
  r = ok(d, { kind: 'deletePreset', id: 'p1' });
  assert.equal(r.label, 'inl.exp.undo.deletePreset{"name":"Talk"}');
  assert.equal(r.doc.look.choice, 'custom', 'the look stays; its preset is gone');
  same(r.doc, { kind: 'deletePreset', id: 'p1' }, 'deleting it again');
  let full = emptyDoc();
  for (let i = 0; i < 32; i++) full = applyEdit(full, { kind: 'savePreset', name: `P${i}` });
  assert.equal(full.presets.length, 32);
  same(full, { kind: 'savePreset', name: 'P33' }, 'the 33rd preset');
  same(emptyDoc(), { kind: 'savePreset', name: 'z'.repeat(161) }, 'a long preset name');
});

test('doc: select is not undone, and every undo key is used by some edit', () => {
  const d = withFigures(2);
  assert.equal(d.selected, 'f2', 'the last added is selected');
  const r = ok(d, { kind: 'select', id: 'f1' });
  assert.equal(r.label, 'inl.exp.undo.select{"name":"F0"}');
  same(r.doc, { kind: 'select', id: 'f1' }, 'already selected');
  same(r.doc, { kind: 'select', id: 'f9' }, 'an unknown figure');
  assert.equal(applyEdit(r.doc, { kind: 'select', id: null }).selected, null);
  assert.ok(NOT_UNDONE.has('select') && NOT_UNDONE.size === 1);
  // The labels of every edit kind and branch.
  let doc = applyEdit(withFigures(2), { kind: 'savePreset', name: 'S' });
  const edits: ExportEdit[] = [
    { kind: 'add', figure: fig('n') }, { kind: 'duplicate', id: 'f1' }, { kind: 'remove', id: 'f1' }, { kind: 'move', id: 'f1', to: 1 },
    { kind: 'rename', id: 'f1', name: 'm' }, { kind: 'options', id: 'f1', options: {} }, { kind: 'code', id: 'f1', code: 1 },
    { kind: 'code', id: 'f1', code: 'spread' }, { kind: 'view', id: 'f1', view: { panels: {} } }, { kind: 'trace', id: 'f1', trace: 'x', look: null },
    { kind: 'title', id: 'f1', title: '' }, { kind: 'label', id: 'f1', axis: 'main.x', text: null }, { kind: 'legend', id: 'f1', legend: null },
    { kind: 'size', id: 'f1', size: null }, { kind: 'inBatch', id: 'f1', on: true }, { kind: 'inBatch', id: 'f1', on: false },
    { kind: 'batchAll', on: true }, { kind: 'batchAll', on: false }, { kind: 'replace', id: 'f1', figure: fig('r') },
    { kind: 'look', patch: { palette: 'black' } }, { kind: 'look', patch: { grid: 'none' } }, { kind: 'setup', patch: {} },
    { kind: 'pagePreset', preset: 'ieee-double' }, { kind: 'lookPreset', preset: 'poster' }, { kind: 'files', patch: {} },
    { kind: 'savePreset', name: 'x' }, { kind: 'renamePreset', id: 'p1', name: 'y' }, { kind: 'deletePreset', id: 'p1' }, { kind: 'select', id: 'f1' },
  ];
  const seen = new Set<string>();
  for (const e of edits) seen.add(editLabel(e, doc, t).replace(/\{.*$/, ''));
  for (const key of Object.values(UNDO_KEYS)) assert.ok(seen.has(key), `${key} is used`);
  doc = applyEdit(doc, { kind: 'remove', id: 'f2' });
  assert.equal(editLabel({ kind: 'remove', id: 'f2' }, doc, t), 'inl.exp.undo.remove{"name":""}', 'an unknown figure still gives a label');
});
