// K19b (BL494): the Export tab's figures in a link (`&inlx=`): the round trip through the compressed and the plain
// form for 1, 8 and 32 figures (sizes printed for notes-K19b.md), no log or file name in the link, figures whose
// source is not open left out and counted, log traces put back on the open log, damaged links refused.
import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultOptions } from '../exportTab/catalog';
import { applyEdit, emptyDoc, FIT_VIEW, PAIR_ID, type ExportDoc, type ExportFigure, type SourceRef } from '../exportTab/doc';
import { exportJson, readExport } from '../exportTab/forms';
import { linkHash, parseLinkHash, readStages } from './session';
import { figLinkPart, figLinkSizes, figLinkText, FIG_LINK_MAX_CHARS, packFigures, readFigLink, resolveFigLink, unpackFigures, type AutoName } from './figLink';

const A: SourceRef = { kind: 'dac', id: 'C:/logs/A0.CSV', name: 'A0.CSV', sha256: '1'.repeat(64) };
const B: SourceRef = { kind: 'dac', id: 'C:/logs/B0.CSV', name: 'B0.CSV', sha256: '2'.repeat(64) };
const P: SourceRef = { kind: 'dac', id: PAIR_ID, name: 'A0.CSV − B0.CSV', sha256: null };
const S: SourceRef = { kind: 'sweep', id: 'sweep', name: 'Sweep', sha256: null };
const T: SourceRef = { kind: 'settling', id: 'C:/logs/A0.CSV', name: 'A0.CSV', sha256: null };
const REFS = [A, B, P, S, T];
const autoName: AutoName = (ref, kind) => (ref.kind === 'sweep' ? 'Sweep' : `${ref.name} · ${kind}`);
const KINDS: [string, SourceRef][] = [['inl', A], ['dnl', B], ['inl-dnl', P], ['runs', A], ['drift', B], ['pair', P], ['sweep', S], ['settling', T], ['transfer', A], ['noise', P], ['hist', B]];

const fresh = (kind: string, source: SourceRef): Omit<ExportFigure, 'id'> => ({
  name: autoName(source, kind), kind, source, options: defaultOptions(kind, source.id === PAIR_ID), code: null, view: FIT_VIEW, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true,
});

/** `n` figures as a visitor makes them: every third zoomed, every fourth with a trace look, a note on every fifth,
 *  a title, a label, a legend place, an own size, one renamed, one out of the batch; the look a preset, files changed. */
function docOf(n: number): ExportDoc {
  let d = applyEdit(emptyDoc(), { kind: 'lookPreset', preset: 'publication' });
  for (let i = 0; i < n; i++) {
    const [kind, src] = KINDS[i % KINDS.length];
    const notes = i % 5 === 3 ? [{ kind: 'textbox', id: 'n1', panel: 'main', x: 12.5, y: 0.25, text: 'largest step' }] : [];
    d = applyEdit(d, { kind: 'add', figure: { ...fresh(kind, src), notes } });
    const id = `f${i + 1}`;
    if (i % 3 === 1) d = applyEdit(d, { kind: 'view', id, view: { panels: { main: { x: [10 + i, 50.5 + i], y: [-0.4321, 0.5678] } } } });
    if (i % 4 === 2) d = applyEdit(d, { kind: 'trace', id, trace: i % 8 === 2 ? `log:${A.id}` : 'inl', look: { colour: '#d55e00', width: 1.5, dash: 'dashed' } });
    if (i % 6 === 4) d = applyEdit(d, { kind: 'title', id, title: `Figure ${i + 1}` });
    if (i % 7 === 5) d = applyEdit(d, { kind: 'label', id, axis: 'main.y', text: 'INL (LSB)' });
    if (i % 9 === 6) d = applyEdit(d, { kind: 'legend', id, legend: { place: 'below', columns: 2, frame: false } });
    if (i % 10 === 7) d = applyEdit(d, { kind: 'size', id, size: { widthPt: 300, heightPt: 200 } });
  }
  if (n > 1) d = applyEdit(d, { kind: 'rename', id: 'f2', name: 'My own name' });
  if (n > 2) d = applyEdit(d, { kind: 'inBatch', id: 'f3', on: false });
  if (n > 1) d = applyEdit(d, { kind: 'select', id: `f${Math.min(n, 4)}` });
  d = applyEdit(d, { kind: 'files', patch: { formats: ['pdf', 'svg', 'tikz'], dpi: 450 } });
  return d;
}

/** What the link brings back: the doc without its saved presets (the look's choice found again). */
const expected = (d: ExportDoc) => readExport(JSON.parse(JSON.stringify({ ...exportJson(d), presets: [], look: { ...d.look, choice: d.look.choice.startsWith('saved:') ? 'custom' : d.look.choice } })))!.doc;

async function roundTrip(d: ExportDoc, compress: boolean): Promise<{ doc: ExportDoc; missed: number; text: string }> {
  const text = await figLinkText(d, autoName, compress);
  const r = await readFigLink(text);
  if (!r.ok) assert.fail((r as { why: string }).why);
  const { raw, missed } = resolveFigLink(r.value, REFS, autoName);
  const back = readExport(JSON.parse(JSON.stringify(raw)))!;
  assert.deepEqual(back.dropped, []);
  return { doc: back.doc, missed, text };
}

test('figLink: 1, 8 and 32 figures read back the same, compressed and plain; sizes', async () => {
  const sizes: string[] = [];
  for (const n of [1, 8, 32]) {
    const d = docOf(n);
    for (const compress of [true, false]) {
      const { doc, missed } = await roundTrip(d, compress);
      assert.equal(missed, 0);
      assert.deepEqual(doc, expected(d), `${n} figures, ${compress ? 'compressed' : 'plain'}`);
    }
    const s = await figLinkSizes(d, autoName);
    sizes.push(`${n}: session form ${s.json}, short ${s.plain}, deflated ${s.deflated}`);
    assert.ok(s.deflated < s.plain && s.plain < s.json, `${n}: each form smaller`);
    assert.ok(s.deflated <= FIG_LINK_MAX_CHARS, `${n}: ${s.deflated} within the cap`);
  }
  console.log(`# figLink sizes (characters after inlx=): ${sizes.join('; ')}`);
});

test('figLink: the link names no log or file, nor its SHA-256', async () => {
  const d = docOf(12);
  const packed = JSON.stringify(packFigures(d, autoName));
  for (const s of ['A0', 'B0', 'logs', '1111', 'CSV']) assert.ok(!packed.includes(s), `${s} not in the link`);
  assert.ok(packed.includes('My own name'), 'a name the visitor typed is kept');
  const text = await figLinkText(d, autoName, false);
  assert.ok(!/A0|B0/.test(Buffer.from(text.slice(1), 'base64url').toString()));
});

test('figLink: defaults are left out; an empty doc is a few characters', async () => {
  const p = packFigures(emptyDoc(), autoName);
  assert.deepEqual(p, { v: 1, f: [] });
  let d = applyEdit(emptyDoc(), { kind: 'add', figure: fresh('inl', A) });
  assert.deepEqual(packFigures(d, autoName).f, [{ k: 'inl', s: (packFigures(d, autoName).f as { s: string }[])[0].s }]);
  d = applyEdit(d, { kind: 'add', figure: fresh('pair', P) });
  assert.equal(Object.keys((packFigures(d, autoName).f as object[])[1]).length, 2, 'the pair layout at its default is left out');
  assert.ok((await figLinkText(emptyDoc(), autoName)).length < 40);
});

test('figLink: a source not open is left out, counted and kept for later; log traces go back on the open log', async () => {
  const d = docOf(11);
  const r = await readFigLink(await figLinkText(d, autoName));
  if (!r.ok) return assert.fail((r as { why: string }).why);
  const only = resolveFigLink(r.value, [A, S], autoName);
  const doc = readExport(only.raw)!.doc;
  const open = (f: ExportFigure) => (f.source.kind === 'dac' && f.source.id === A.id) || f.source.kind === 'sweep';
  assert.equal(only.missed, d.figures.filter((f) => !open(f)).length);
  assert.deepEqual(doc.figures.map((f) => f.name), d.figures.filter(open).map((f) => f.name));
  assert.deepEqual(doc.figures.map((f) => f.id), doc.figures.map((_, i) => `f${i + 1}`));
  assert.equal(only.rest?.sources.length, only.missed, 'the others kept for later');
  const late = resolveFigLink(only.rest!, REFS, autoName);
  assert.equal(late.missed, 0);
  assert.equal(late.rest, null);
  assert.equal(readExport(late.raw)!.doc.figures.length, only.missed, 'they resolve once their sources open');
  const all = readExport(resolveFigLink(r.value, REFS, autoName).raw)!.doc;
  assert.ok(all.figures.some((f) => f.looks[`log:${A.id}`]), 'the log trace back on A');
  const other = readExport(resolveFigLink(r.value, [{ ...A, id: 'elsewhere/A0.CSV' }], autoName).raw)!.doc;
  assert.ok(other.figures.every((f) => !Object.keys(f.looks).some((k) => k.startsWith('log:C:'))));
});

test('figLink: damaged links are refused, never thrown', async () => {
  for (const bad of ['', 'z', 'z%%%', 'zAAAA', 'x' + 'A'.repeat(10), 'j' + Buffer.from('not json').toString('base64url'), 'j' + Buffer.from('{"v":2,"f":[]}').toString('base64url'), 'z' + 'A'.repeat(FIG_LINK_MAX_CHARS)]) {
    const r = await readFigLink(bad);
    assert.equal(r.ok, false, bad.slice(0, 20));
  }
  assert.equal(unpackFigures({ v: 1, f: [{ k: 'inl', s: 'q123' }, { k: 'inl', s: 'dk1' }, null] })?.sources.length, 1);
  // A deflate bomb: 1 MB of spaces stops at the cap.
  const bomb = new Uint8Array(await new Response(new Blob([' '.repeat(1 << 20)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const r = await readFigLink(`z${Buffer.from(bomb).toString('base64url')}`);
  assert.equal(r.ok, false);
  assert.equal(figLinkPart('#inl=abc&inlx=zQQ'), 'zQQ');
  assert.equal(figLinkPart('#inlx=jQQ'), 'jQQ');
  assert.equal(figLinkPart('#inl=abc'), null);
});

test('figLink: the settings link keeps its own 4 kB cap with the figures after it', () => {
  const hash = linkHash({ stages: readStages({}, 'stages'), flagsIn: true })!;
  const figs = `z${'A'.repeat(6000)}`;
  const r = parseLinkHash(`${hash}&inlx=${figs}`);
  assert.ok(r && r.ok, 'the settings read with a long figures part after them');
  assert.equal(figLinkPart(`${hash}&inlx=${figs}`), figs);
  const long = parseLinkHash(`#inl=${'A'.repeat(4100)}`);
  assert.ok(long && !long.ok, 'a settings part over 4 kB is still refused');
});
