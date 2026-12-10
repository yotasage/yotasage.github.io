// Step E1 of docs/inl-dnl/milestones-7.md (D82): the Export doc's session field and kept settings: the round trip,
// refusal of damaged input (fields too long, unknown kinds, 65 figures, bad presets, not JSON), the figure list
// matched by kind and source name on a later visit, and the kept text's cap.
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdit, emptyDoc, type ExportDoc, type ExportFigure, type SourceRef } from './doc';
import { exportJson, keptDoc, KEPT_KEY, KEPT_MAX_CHARS, keptText, loadKept, matchFigures, parseKept, readExport, saveKept } from './forms';

const A: SourceRef = { kind: 'dac', id: 'log-1', name: 'A0.CSV', sha256: '1'.repeat(64) };
const B: SourceRef = { kind: 'dac', id: 'log-2', name: 'B0.CSV', sha256: '2'.repeat(64) };
const P: SourceRef = { kind: 'dac', id: 'pair', name: 'A0 − B0', sha256: null };
const fig = (name: string, kind: string, source: SourceRef): Omit<ExportFigure, 'id'> => ({
  name, kind, source, options: {}, code: null, view: { panels: {} }, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true,
});

/** A doc with every field set to something not default. */
function fullDoc(): ExportDoc {
  let d = applyEdit(emptyDoc(), { kind: 'lookPreset', preset: 'publication' });
  d = applyEdit(d, { kind: 'add', figure: { ...fig('A · INL', 'inl', A), notes: [{ kind: 'text', x: 1, text: 'peak' }] } });
  d = applyEdit(d, { kind: 'add', figure: fig('Pair · DNL', 'dnl', P) });
  d = applyEdit(d, { kind: 'add', figure: fig('B · drift', 'drift', B) });
  d = applyEdit(d, { kind: 'options', id: 'f2', options: { layout: 'stacked' } });
  d = applyEdit(d, { kind: 'code', id: 'f3', code: 'spread' });
  d = applyEdit(d, { kind: 'view', id: 'f1', view: { panels: { main: { x: [0, 63], y: [-0.5, 0.5] } } } });
  d = applyEdit(d, { kind: 'trace', id: 'f1', trace: 'inl', look: { colour: '#0072b2', width: 1.5, dash: 'dotted', marker: 'square', markerSize: 4, opacity: 0.5, label: 'INL A' } });
  d = applyEdit(d, { kind: 'title', id: 'f1', title: 'INL of A0' });
  d = applyEdit(d, { kind: 'label', id: 'f1', axis: 'main.y', text: 'INL (LSB)' });
  d = applyEdit(d, { kind: 'legend', id: 'f2', legend: { place: 'below', columns: 3, frame: false } });
  d = applyEdit(d, { kind: 'size', id: 'f3', size: { widthPt: 300, heightPt: null } });
  d = applyEdit(d, { kind: 'inBatch', id: 'f3', on: false });
  d = applyEdit(d, { kind: 'look', patch: { palette: 'tol-bright', markerScale: 1.25 } });
  d = applyEdit(d, { kind: 'files', patch: { formats: ['svg', 'jpg', 'tikz'], dpi: 450, jpgQuality: 0.85, embedPoints: 5000, namePattern: '{chart}_{date}', zip: 'flat', csv: 'long' } });
  d = applyEdit(d, { kind: 'savePreset', name: 'Paper' });
  d = applyEdit(d, { kind: 'select', id: 'f2' });
  return d;
}

test('forms: the session field reads back exactly what was written, through JSON', () => {
  const d = fullDoc();
  const j = exportJson(d);
  const back = readExport(JSON.parse(JSON.stringify(j)))!;
  assert.deepEqual(back.dropped, []);
  assert.deepEqual(back.doc, d);
  assert.equal(back.doc.look.choice, 'saved:p1');
  assert.deepEqual(readExport(JSON.parse(JSON.stringify(exportJson(emptyDoc()))))!.doc, emptyDoc());
  assert.equal(readExport(null), null);
  assert.equal(readExport({ v: 2, figures: [] }), null, 'another version');
  assert.equal(readExport([]), null);
});

test('forms: damaged figures are dropped and named; the rest kept', () => {
  const j = JSON.parse(JSON.stringify(exportJson(fullDoc())));
  const good = j.figures[0];
  j.figures.push(
    { ...good, id: 'f10', name: 'x'.repeat(161) },
    { ...good, id: 'f11', kind: 'not-a-kind' },
    { ...good, id: 'f12', kind: 'BAD KIND' },
    { ...good, id: 'f13', source: { kind: 'dac', id: 'x', name: '' } },
    { ...good, id: 'x13' },
    { ...good, id: 'f1' },
    'not an object',
    { ...good, id: 'f14', title: 't'.repeat(301), legend: { place: 'nowhere' }, code: 1.5, looks: { inl: { colour: 'expression(x)' }, ['t'.repeat(161)]: { hidden: true } } },
  );
  const r = readExport(j)!;
  assert.deepEqual(r.doc.figures.map((f) => f.id), ['f1', 'f2', 'f3', 'f14']);
  assert.deepEqual(r.dropped, [
    'export.figures[3].name', 'export.figures[4].kind', 'export.figures[5].kind', 'export.figures[6].source', 'export.figures[7].id', 'export.figures[8].id',
    'export.figures[9]', 'export.figures[10].title', 'export.figures[10].legend', 'export.figures[10].code',
  ]);
  const f14 = r.doc.figures[3];
  assert.deepEqual([f14.title, f14.legend, f14.code, f14.looks], ['', null, null, {}]);
  // A provider's own kinds and note reader.
  const own = readExport(j, { isKind: (k) => k === 'inl', readNote: () => null })!;
  assert.deepEqual(own.doc.figures.map((f) => f.kind), ['inl', 'inl']);
  assert.deepEqual(own.doc.figures[0].notes, []);
});

test('forms: 65 figures read as 64; 33 presets as 32; bad presets dropped; a bad look and files fall back field by field', () => {
  const j = JSON.parse(JSON.stringify(exportJson(emptyDoc())));
  j.figures = Array.from({ length: 65 }, (_, i) => ({ ...fig(`F${i}`, 'inl', A), id: `f${i + 1}` }));
  const r = readExport(j)!;
  assert.equal(r.doc.figures.length, 64);
  assert.deepEqual(r.dropped, ['export.figures[64…]']);
  const p = JSON.parse(JSON.stringify(exportJson(fullDoc())));
  const one = p.presets[0];
  p.presets = [...Array.from({ length: 33 }, (_, i) => ({ ...one, id: `p${i + 1}` }))];
  const rp = readExport(p)!;
  assert.equal(rp.doc.presets.length, 32);
  assert.ok(rp.dropped.includes('export.presets[32…]'));
  const q = JSON.parse(JSON.stringify(exportJson(fullDoc())));
  q.presets = [{ ...one, id: 'zz' }, { ...one, name: 'n'.repeat(161) }, { ...one, setup: 'x' }, one, { ...one }];
  const rq = readExport(q)!;
  assert.equal(rq.doc.presets.length, 1);
  assert.deepEqual(rq.dropped, ['export.presets[0]', 'export.presets[1]', 'export.presets[2]', 'export.presets[4]']);
  const l = JSON.parse(JSON.stringify(exportJson(fullDoc())));
  l.look = { ...l.look, grid: 'plaid', palette: 'rainbow', markerScale: 1e9, setup: { ...l.look.setup, widthPt: 1e9 }, choice: 'saved:p999' };
  l.files = { formats: ['exe'], dpi: 1e9, jpgQuality: 2, namePattern: 'a\u0000b', zip: 'tar', csv: 'xml', embedPoints: -1 };
  const rl = readExport(l)!;
  assert.equal(rl.doc.look.grid, 'auto');
  assert.equal(rl.doc.look.palette, 'analyser');
  assert.equal(rl.doc.look.markerScale, 1);
  assert.equal(rl.doc.look.setup.widthPt, 2000, 'the plotter\'s normalizeSetup clamps');
  assert.equal(rl.doc.look.choice, 'custom');
  assert.deepEqual(rl.doc.files, emptyDoc().files);
  assert.equal(readExport({ v: 1, figures: 'nope', presets: 7 })!.dropped.join(), 'export.presets,export.figures');
});

test('forms: kept settings round trip, survive bad text, and are matched by source kind and name on a later visit', () => {
  const d = fullDoc();
  const text = keptText(d);
  const k = parseKept(text)!;
  assert.deepEqual(k.dropped, []);
  assert.deepEqual(k.look, d.look);
  assert.deepEqual(k.files, d.files);
  assert.deepEqual(k.presets, d.presets);
  assert.deepEqual(k.figures, d.figures);
  for (const bad of [null, '', 'not json', '{"v":2}', '[]', 'x'.repeat(KEPT_MAX_CHARS + 1)]) assert.equal(parseKept(bad), null, String(bad).slice(0, 20));
  // A later visit: the same logs opened again under new ids (and B with other content); the pair gone.
  const A2: SourceRef = { ...A, id: 'log-7' };
  const B2: SourceRef = { ...B, id: 'log-8', sha256: '9'.repeat(64) };
  const { doc, unmatched } = keptDoc(k, [A2, B2, { ...A, kind: 'adc', id: 'adc-1' }]);
  assert.deepEqual(unmatched, ['f2']);
  assert.equal(doc.figures[0].source.id, 'log-7');
  assert.equal(doc.figures[2].source.id, 'log-8');
  assert.equal(doc.figures[2].source.sha256, '9'.repeat(64), 'matched by name, the new hash taken');
  assert.equal(doc.figures[1], k.figures[1], 'an unmatched figure is kept as it was');
  assert.equal(doc.selected, 'f1');
  // Two sources with the same name: the hash decides, then the id.
  const twin: SourceRef = { ...A, id: 'log-9', sha256: '3'.repeat(64) };
  assert.equal(matchFigures([k.figures[0]], [twin, { ...A, id: 'log-10' }]).figures[0].source.id, 'log-10');
  assert.equal(matchFigures([k.figures[0]], [twin, { ...A, id: 'log-1', sha256: null }]).figures[0].source.id, 'log-1');
  const unchanged = matchFigures(k.figures, [A, B, P]);
  assert.deepEqual(unchanged.unmatched, []);
  assert.ok(unchanged.figures.every((f, i) => f === k.figures[i]), 'figures already matched are the same objects');
});

test('forms: the kept text stays under its cap by leaving figures out from the end', () => {
  let d = emptyDoc();
  const notes = Array.from({ length: 60 }, (_, i) => ({ kind: 'text', text: 'n'.repeat(60), i }));
  for (let i = 0; i < 64; i++) d = applyEdit(d, { kind: 'add', figure: { ...fig(`F${i}`, 'inl', A), notes } });
  const text = keptText(d);
  assert.ok(text.length <= KEPT_MAX_CHARS, `${text.length}`);
  const k = parseKept(text)!;
  assert.ok(k.figures.length > 0 && k.figures.length < 64, `${k.figures.length}`);
  assert.deepEqual(k.figures.map((f) => f.id), d.figures.slice(0, k.figures.length).map((f) => f.id));
});

test('forms: loadKept and saveKept through localStorage, and quietly without it or when it refuses', () => {
  const g = globalThis as { localStorage?: unknown };
  const had = Object.prototype.hasOwnProperty.call(g, 'localStorage');
  const old = g.localStorage;
  try {
    const map = new Map<string, string>();
    g.localStorage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
    assert.equal(loadKept(), null);
    assert.equal(saveKept(fullDoc()), true);
    assert.ok(map.has(KEPT_KEY));
    assert.deepEqual(loadKept()!.figures, fullDoc().figures);
    g.localStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    assert.equal(loadKept(), null);
    assert.equal(saveKept(fullDoc()), false);
    g.localStorage = undefined;
    assert.equal(loadKept(), null);
    assert.equal(saveKept(fullDoc()), false);
  } finally {
    if (had) g.localStorage = old;
    else delete g.localStorage;
  }
});
