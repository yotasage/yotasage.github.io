// Step V5a of docs/inl-dnl/milestones-2.md: the annotations of plot/annotate.ts (D36, D37). Drawn at a zoom inside the
// panel's clip at the right pixels on linear and log axes (nothing for a note of another panel), hit on every handle
// and missed just outside, dragged and dragged back to the same note, a code marker following its trace when the
// values change and orphaned when its code or trace goes, and every kind through the session file with bad input dropped.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DisplayItem, DLClip, DLRoundRect, DLText } from '../../plotter/scene/list';
import { parseSession, sessionText, type SessionV1 } from '../export/session';
import { en } from '../../ui/i18n/inlNotes';
import { nb } from '../../ui/i18n/inlNotesNb';
import { LIGHT_THEME as TH } from '../chart/theme';
import {
  addNote, canAddNote, dragNote, markerAt, markerText, newNote, NOTE_HIT, noteHit, noteLayout, notesOf, nextNoteId, noteUndoLabel, onNote, putNote,
  readNote, removeNote, seriesSource, withNotes, type ArrowNote, type InlNote, type MarkerNote, type NoteBox, type NoteLayout, type TextNote,
} from './annotate';
import { linearPanel, panelX, panelY, type ChartPanel } from './frame';
import { goldenCases } from './goldenCases';
import { goldenCasesB } from './goldenCasesB';
import { EMPTY_PLOTS, PLOTS_LIMITS, type PlotsState } from './plotState';

const LIN = linearPanel('main', 50, 20, 400, 200, 0, 100, -1, 1);
/** The same panel zoomed to x 25 … 75, y −0.5 … 0.5. */
const ZOOM = linearPanel('main', 50, 20, 400, 200, 25, 75, -0.5, 0.5);
const LOG: ChartPanel = { id: 'main', x: 50, y: 20, w: 400, h: 200, x0: 1, x1: 1000, y0: 1e-3, y1: 1, xLog: true, yLog: true };
const RES = linearPanel('res', 50, 240, 400, 60, 0, 100, -0.2, 0.2, { xFrom: 'main' });

const text = (o: Partial<TextNote> = {}): TextNote => ({ id: 't1', kind: 'textbox', subplot: 'main', x: 50, y: 0, text: 'hi', color: '', yAxis: 'left', ...o });
const arrow = (o: Partial<ArrowNote> = {}): ArrowNote => ({ id: 'a1', kind: 'arrow', subplot: 'main', x: 60, y: 0.2, x2: 30, y2: -0.2, text: '', color: '', yAxis: 'left', ...o });
const marker = (o: Partial<MarkerNote> = {}): MarkerNote => ({ id: 'm1', kind: 'marker', subplot: 'main', trace: 'inl', code: 40, color: '', ...o });

const codes = Float64Array.from({ length: 101 }, (_, i) => i);
const inlValues = (f: (c: number) => number) => Float64Array.from(codes, f);
const SRC = seriesSource({ inl: { codes, y: inlValues((c) => Math.sin(c / 10) * 0.5), colour: '#0072B2' } });

const close = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const box = (L: NoteLayout, id: string): NoteBox => L.boxes.find((b) => b.id === id)!;
const flat = (items: readonly DisplayItem[]): DisplayItem[] => items.flatMap((it) => (it.k === 'clip' ? flat(it.items) : [it]));

test('drawing at a zoom: items in the panel clip at the panel\'s pixels, linear and log10; nothing for another panel', () => {
  for (const p of [LIN, ZOOM]) {
    const L = noteLayout([text({ x: 60, y: 0.25 })], [p, RES], TH);
    assert.equal(L.items.length, 1, 'one clip for the one panel with notes');
    const clip = L.items[0] as DLClip;
    assert.deepEqual([clip.k, clip.x, clip.y, clip.w, clip.h], ['clip', p.x, p.y, p.w, p.h]);
    const b = box(L, 't1');
    assert.ok(close(b.ax, p.x + ((60 - p.x0) / (p.x1 - p.x0)) * p.w));
    assert.ok(close(b.ay, p.y + p.h - ((0.25 - p.y0) / (p.y1 - p.y0)) * p.h));
    // The plotter's text box: left edge at x, centred on y, 36 px of text at least, padding 8, line round(11.5 × 1.35).
    assert.deepEqual(b.rect, { x: b.ax, y: b.ay - 14, w: 52, h: 28 });
    const rr = clip.items.filter((it): it is DLRoundRect => it.k === 'rrect');
    assert.equal(rr.length, 2, 'background and border');
    const t = clip.items.find((it): it is DLText => it.k === 'text')!;
    assert.deepEqual([t.text, t.x, t.y, t.font.family, t.font.size, t.color], ['hi', b.ax + 8, b.ay, TH.sans, 11.5, TH.ink]);
  }
  assert.equal(box(noteLayout([text({ x: 60 })], [LIN], TH), 't1').ax, 50 + 0.6 * 400);
  assert.equal(box(noteLayout([text({ x: 60 })], [ZOOM], TH), 't1').ax, 50 + 0.7 * 400);
  // Log10 on both axes: x 10 is a third of 1 … 1000, y 0.01 two thirds of the way down from 1 to 0.001.
  const G = noteLayout([text({ x: 10, y: 0.01 }), arrow({ x: 100, y: 0.1, x2: 1, y2: 0.001 })], [LOG], TH);
  assert.ok(close(box(G, 't1').ax, 50 + 400 / 3) && close(box(G, 't1').ay, 20 + 200 - 200 / 3));
  const a = box(G, 'a1');
  assert.ok(close(a.ax, 50 + 800 / 3) && close(a.ay, 20 + 200 / 3) && close(a.bx, 50) && close(a.by, 220));
  // An arrow: the shaft from tail to tip and a filled head with its point on the tip.
  const items = flat(G.items).filter((it) => it.k === 'path');
  const head = items.find((it) => it.k === 'path' && it.close)!;
  assert.ok(head.k === 'path' && close(head.xy[0], a.ax) && close(head.xy[1], a.ay) && head.fill === TH.ink);
  // A note of another panel (or of a chart key's panel not drawn) draws nothing.
  const other = noteLayout([text({ subplot: 'res' }), text({ id: 't2', subplot: 'gone' })], [LIN], TH);
  assert.deepEqual([other.items.length, other.boxes.length, other.orphans.length], [0, 0, 0]);
  const both = noteLayout([text(), text({ id: 't2', subplot: 'res' })], [LIN, RES], TH);
  assert.deepEqual(both.items.map((c) => [(c as DLClip).y, (c as DLClip).h]), [[20, 200], [240, 60]]);
  // A value a log axis cannot draw (≤ 0) is left out, not drawn at NaN.
  assert.equal(noteLayout([text({ x: -1, y: 0.1 })], [LOG], TH).boxes.length, 0);
  // Colours from the note, else the theme's.
  const coloured = flat(noteLayout([text({ color: '#ff0000', bgColor: '#00ff00' })], [LIN], TH).items);
  assert.ok(coloured.some((it) => it.k === 'rrect' && it.fill === '#00ff00') && coloured.some((it) => it.k === 'text' && it.color === '#ff0000'));
  // The text is measured with the charts' face.
  const fonts: string[] = [];
  noteLayout([text({ text: 'one\ntwo' })], [LIN], TH, { measure: (s, f) => (fonts.push(`${f.family}|${f.weight}|${s}`), 100) });
  assert.deepEqual(fonts, [`${TH.sans}|600|one`, `${TH.sans}|600|two`]);
});

test('no notes, no items: every golden chart\'s list unchanged; a note on each one\'s first panel stays in its clip', () => {
  for (const c of [...goldenCases(), ...goldenCasesB()]) {
    const g = c.build() as { list: { width: number; height: number; items: DisplayItem[] }; panels?: ChartPanel[] };
    if (!g.panels?.length) continue;
    const L = noteLayout([], g.panels, TH);
    assert.equal(withNotes(g.list, L), g.list, c.name);
    const p = g.panels[0];
    const mid = (lo: number, hi: number, log: boolean) => (log ? Math.sqrt(lo * hi) : (lo + hi) / 2);
    const N = noteLayout([text({ subplot: p.id, x: mid(p.x0, p.x1, p.xLog), y: mid(p.y0, p.y1, p.yLog) })], g.panels, TH);
    const out = withNotes(g.list, N);
    assert.equal(out.items.length, g.list.items.length + 1, c.name);
    const clip = out.items[out.items.length - 1] as DLClip;
    assert.deepEqual([clip.x, clip.y, clip.w, clip.h], [p.x, p.y, p.w, p.h], c.name);
    assert.ok(close(box(N, 't1').ax, p.x + p.w / 2, 1e-9) && close(box(N, 't1').ay, p.y + p.h / 2, 1e-9), c.name);
  }
});

test('hit tests: every handle hit, and missed just outside', () => {
  const L = noteLayout([text({ x: 20, y: 0.5 }), arrow({ x: 80, y: 0, x2: 40, y2: 0 }), marker({ code: 50, labelDx: 20, labelDy: 30 })], [LIN], TH, { source: SRC });
  const t = box(L, 't1');
  const r = t.rect!;
  assert.deepEqual(noteHit(L, r.x + 5, r.y + 5), { id: 't1', handle: 'body' });
  assert.deepEqual(noteHit(L, r.x - NOTE_HIT.box, r.y + r.h / 2), { id: 't1', handle: 'body' });
  assert.equal(noteHit(L, r.x - NOTE_HIT.box - 0.5, r.y + r.h / 2), null);
  assert.equal(noteHit(L, r.x + r.w / 2, r.y + r.h + NOTE_HIT.box + 0.5), null);
  // The arrow runs left to right along y = 0 (py 120), tail at px 210, tip at px 370.
  const a = box(L, 'a1');
  assert.deepEqual([a.bx, a.ax, a.ay], [210, 370, 120]);
  assert.deepEqual(noteHit(L, a.ax + 11.9, a.ay), { id: 'a1', handle: 'tip' });
  assert.equal(noteHit(L, a.ax + 12.1, a.ay), null);
  assert.deepEqual(noteHit(L, a.bx - 11.9, a.by), { id: 'a1', handle: 'tail' });
  assert.equal(noteHit(L, a.bx - 12.1, a.by), null);
  assert.deepEqual(noteHit(L, 290, a.ay - 7.9), { id: 'a1', handle: 'body' });
  assert.equal(noteHit(L, 290, a.ay - 8.1), null);
  assert.deepEqual(noteHit(L, a.ax - 5, a.ay + 5), { id: 'a1', handle: 'tip' }, 'near the tip: the tip before the shaft');
  // The marker: its ring on code 50's value, its label at the dragged offset.
  const m = box(L, 'm1');
  assert.ok(close(m.ax, panelX(LIN, 50)) && close(m.ay, panelY(LIN, Math.sin(5) * 0.5)));
  assert.deepEqual(noteHit(L, m.ax, m.ay - 11.9), { id: 'm1', handle: 'body' });
  assert.equal(noteHit(L, m.ax, m.ay - 12.1), null);
  const lr = m.rect!;
  assert.deepEqual([lr.x, lr.y], [m.ax + 20, m.ay + 30]);
  assert.deepEqual(noteHit(L, lr.x + lr.w / 2, lr.y + lr.h / 2), { id: 'm1', handle: 'label' });
  assert.deepEqual(noteHit(L, lr.x + lr.w + NOTE_HIT.label, lr.y + 5), { id: 'm1', handle: 'label' });
  assert.equal(noteHit(L, lr.x + lr.w + NOTE_HIT.label + 0.5, lr.y + 5), null);
  assert.ok(onNote(L, m.ax, m.ay) && !onNote(L, 60, 210) && !onNote(null, m.ax, m.ay));
  // The last drawn is hit first; nothing outside the panel (the clip), even within a handle's radius.
  const over = noteLayout([text({ id: 'under' }), text({ id: 'over' })], [LIN], TH);
  assert.equal(noteHit(over, box(over, 'over').ax + 5, box(over, 'over').ay)!.id, 'over');
  const edge = noteLayout([arrow({ x: 100, y: 0, x2: 50, y2: 0 })], [LIN], TH);
  assert.deepEqual(noteHit(edge, 449, 120), { id: 'a1', handle: 'tip' });
  assert.equal(noteHit(edge, 451, 120), null);
});

test('drag maths: every handle moves by the pixels dragged and back again, on linear and log10 axes', () => {
  const notes: InlNote[] = [text(), arrow()];
  for (const p of [LIN, ZOOM, LOG]) {
    const placed = p.xLog ? [text({ x: 10, y: 0.05 }), arrow({ x: 300, y: 0.3, x2: 3, y2: 0.002 })] : notes;
    for (const n of placed) {
      const handles = n.kind === 'arrow' ? (['body', 'tip', 'tail'] as const) : (['body'] as const);
      for (const h of handles) {
        const L0 = noteLayout([n], [p], TH);
        const b0 = box(L0, n.id);
        const moved = dragNote(n, h, b0, 37, -23);
        const b1 = box(noteLayout([moved], [p], TH), n.id);
        const tipMoves = h !== 'tail';
        const tailMoves = h !== 'tip';
        assert.ok(close(b1.ax, b0.ax + (tipMoves ? 37 : 0), 1e-9) && close(b1.ay, b0.ay + (tipMoves ? -23 : 0), 1e-9), `${p.xLog ? 'log' : p.x0} ${n.kind} ${h} anchor`);
        if (n.kind === 'arrow') assert.ok(close(b1.bx, b0.bx + (tailMoves ? 37 : 0), 1e-9) && close(b1.by, b0.by + (tailMoves ? -23 : 0), 1e-9), `${n.kind} ${h} tail`);
        const back = dragNote(moved, h, b1, -37, 23) as TextNote | ArrowNote;
        const o = n as TextNote | ArrowNote;
        assert.ok(close(back.x, o.x) && close(back.y, o.y), `${n.kind} ${h} back`);
        if (back.kind === 'arrow' && o.kind === 'arrow') assert.ok(close(back.x2!, o.x2!) && close(back.y2!, o.y2!));
      }
    }
  }
  // A marker's label: dragged from its place beside the ring to an offset, and back.
  const L = noteLayout([marker()], [LIN], TH, { source: SRC });
  const b = box(L, 'm1');
  const m1 = dragNote(marker(), 'label', b, 15, 40) as MarkerNote;
  assert.ok(close(m1.labelDx!, b.rect!.x - b.ax + 15) && close(m1.labelDy!, b.rect!.y - b.ay + 40));
  const b1 = box(noteLayout([m1], [LIN], TH, { source: SRC }), 'm1');
  assert.ok(close(b1.rect!.x, b.rect!.x + 15) && close(b1.rect!.y, b.rect!.y + 40));
  const m0 = dragNote(m1, 'label', b1, -15, -40) as MarkerNote;
  assert.ok(close(m0.labelDx!, b.rect!.x - b.ax) && close(m0.labelDy!, b.rect!.y - b.ay));
  // A marker's body moves along x only and snaps to the nearest code of its trace (4 px a code on LIN).
  assert.equal((dragNote(marker(), 'body', b, 9.5, 70, SRC) as MarkerNote).code, 42);
  assert.equal((dragNote(marker(), 'body', b, -8.1, 0, SRC) as MarkerNote).code, 38);
  assert.equal((dragNote(marker(), 'body', b, 1, 0, SRC) as MarkerNote).code, 40);
  assert.equal((dragNote(marker(), 'body', b, -1e5, 0, SRC) as MarkerNote).code, 0, 'past the end: the first code');
  const z = box(noteLayout([marker()], [ZOOM], TH, { source: SRC }), 'm1');
  assert.equal((dragNote(marker(), 'body', z, 16, 0, SRC) as MarkerNote).code, 42, 'zoomed: 8 px a code');
  const mk = marker();
  assert.equal(dragNote(mk, 'body', b, 10, 0), mk, 'no source: unchanged');
  // A move that leaves a log axis keeps the value.
  const lg = noteLayout([text({ x: 10, y: 0.05 })], [LOG], TH);
  const big = dragNote(text({ x: 10, y: 0.05 }), 'body', box(lg, 't1'), -1e6, 0) as TextNote;
  assert.ok(big.x > 0 && Number.isFinite(big.x));
});

test('a code marker follows its trace when the values change, and is orphaned when its code or trace goes', () => {
  const L1 = noteLayout([marker()], [LIN], TH, { source: SRC, unit: 'LSB' });
  const b1 = box(L1, 'm1');
  assert.ok(close(b1.ay, panelY(LIN, Math.sin(4) * 0.5)));
  const label = (L: NoteLayout) => flat(L.items).find((it): it is DLText => it.k === 'text')!.text;
  assert.equal(label(L1), markerText(40, Math.sin(4) * 0.5, 'LSB'));
  assert.equal(label(L1), '40: −0.3784 LSB');
  const ring = flat(L1.items).filter((it) => it.k === 'path' && it.close);
  assert.equal(ring.length, 2, 'halo and ring');
  assert.ok(ring[1].k === 'path' && ring[1].stroke!.color === '#0072B2', 'the trace\'s colour without one of its own');
  // New values (a changed setting): same note, new place and label.
  const src2 = seriesSource({ inl: { codes, y: inlValues((c) => c / 200) } });
  const L2 = noteLayout([marker()], [LIN], TH, { source: src2, label: (c, v) => `code ${c}: ${v.toFixed(2)} LSB` });
  assert.ok(close(box(L2, 'm1').ay, panelY(LIN, 0.2)) && close(box(L2, 'm1').ax, b1.ax));
  assert.equal(label(L2), 'code 40: 0.20 LSB');
  const withText = noteLayout([marker({ text: 'worst' })], [LIN], TH, { source: src2 });
  assert.equal(label(withText), 'worst · 40: 0.2');
  // The code gone (not measured now) or the trace gone: drawn nowhere, reported, kept.
  const gone = seriesSource({ inl: { codes, y: inlValues((c) => (c === 40 ? NaN : 0)) } });
  const L3 = noteLayout([marker(), text()], [LIN], TH, { source: gone });
  assert.deepEqual(L3.orphans, ['m1']);
  assert.deepEqual(L3.boxes.map((b) => b.id), ['t1']);
  assert.equal(flat(L3.items).filter((it) => it.k === 'path').length, 0);
  const fewer = seriesSource({ inl: { codes: codes.subarray(0, 30), y: inlValues(() => 0).subarray(0, 30) } });
  assert.deepEqual(noteLayout([marker()], [LIN], TH, { source: fewer }).orphans, ['m1']);
  assert.deepEqual(noteLayout([marker({ trace: 'dnl' })], [LIN], TH, { source: SRC }).orphans, ['m1']);
  assert.deepEqual(noteLayout([marker()], [LIN], TH).orphans, ['m1'], 'no source: nothing to pin to');
  // Snapping skips a code without a point; a pin outside the panel draws nothing.
  assert.equal(gone.nearest('inl', 40.2), 41);
  assert.equal(gone.nearest('inl', 39.8), 39);
  assert.equal(noteLayout([marker({ code: 10 })], [ZOOM], TH, { source: SRC }).boxes.length, 0);
  // A label beside the ring stays inside the panel near the right edge; hidden labels draw only the ring.
  const right = box(noteLayout([marker({ code: 99 })], [LIN], TH, { source: SRC }), 'm1');
  assert.ok(right.rect!.x + right.rect!.w <= right.ax);
  assert.equal(box(noteLayout([marker({ showLabel: false })], [LIN], TH, { source: SRC }), 'm1').rect, null);
});

test('a marker\'s leader: dashed while its label sits in its automatic place, solid once dragged (P7, as the FFT and the plotter)', () => {
  const leaders = (m: MarkerNote) => flat(noteLayout([m], [LIN], TH, { source: SRC }).items).filter((it) => it.k === 'path' && !it.close);
  const auto = leaders(marker());
  assert.equal(auto.length, 1);
  assert.ok(auto[0].k === 'path' && auto[0].stroke!.dash && auto[0].stroke!.dash.length === 2, 'automatic place: dashed');
  const dragged = leaders(marker({ labelDx: 40, labelDy: 30 }));
  assert.equal(dragged.length, 1);
  assert.ok(dragged[0].k === 'path' && dragged[0].stroke!.dash === undefined, 'dragged: solid');
  assert.equal(leaders(marker({ labelDx: -10, labelDy: -10 })).length, 0, 'a label over its ring: no leader');
});

test('a marker source over arrays: x apart from the code, values for the label, unsorted series', () => {
  const s = seriesSource({ t: { codes: [5, 7, 9], x: [0.1, 0.2, 0.4], y: [1, 2, 3], value: [10, 20, 30] }, u: { codes: [9, 5, 7], y: [3, 1, 2] } });
  assert.deepEqual(s.at('t', 7), { x: 0.2, y: 2, value: 20 });
  assert.equal(s.at('t', 8), null);
  assert.equal(s.nearest('t', 0.33), 9);
  assert.equal(s.nearest('t', -5), 5);
  assert.deepEqual(s.at('u', 9), { x: 9, y: 3, value: 3 });
  assert.equal(s.nearest('u', 6.2), 7);
  assert.equal(s.at('toString', 1), null);
  assert.equal(s.nearest('t', NaN), null);
});

test('new notes from the pointer: a text box, an arrow with its tail inside the panel, a marker on the nearest trace', () => {
  const t = newNote('textbox', LIN, 250, 120, 'n1', { text: 'x' })!;
  assert.deepEqual([t.kind, t.subplot, t.x, t.y, t.text], ['textbox', 'main', 50, 0, 'x']);
  const a = newNote('arrow', LIN, 250, 120, 'n2') as ArrowNote;
  assert.ok(close(panelX(LIN, a.x2!), 202) && close(panelY(LIN, a.y2!), 84));
  const corner = newNote('arrow', LIN, 60, 30, 'n3') as ArrowNote;
  assert.ok(close(panelX(LIN, corner.x2!), 108) && close(panelY(LIN, corner.y2!), 66), 'turned back into the panel');
  const two = seriesSource({ inl: { codes, y: inlValues(() => 0.5) }, fit: { codes, y: inlValues(() => -0.5) } });
  assert.deepEqual(markerAt(LIN, panelX(LIN, 30.3), panelY(LIN, -0.4), ['inl', 'fit'], two, 'n4'), { id: 'n4', kind: 'marker', subplot: 'main', trace: 'fit', code: 30, color: '' });
  assert.equal(markerAt(LIN, 100, 100, ['none'], two, 'n5'), null);
});

test('state: add, put, remove, ids and the cap; undo labels in English and Norwegian', () => {
  const key = 'inl:log:A';
  let p: PlotsState = EMPTY_PLOTS;
  p = addNote(p, key, text({ id: nextNoteId(notesOf(p, key)) }));
  p = addNote(p, key, arrow({ id: nextNoteId(notesOf(p, key)) }));
  assert.deepEqual(notesOf(p, key).map((n) => n.id), ['n1', 'n2']);
  assert.equal(addNote(p, key, text({ id: 'n1' })), p, 'an id taken: unchanged');
  p = putNote(p, key, text({ id: 'n1', text: 'moved', x: 5 }));
  assert.equal((notesOf(p, key)[0] as TextNote).text, 'moved');
  assert.equal(putNote(p, key, text({ id: 'zz' })), p);
  p = removeNote(p, key, 'n1');
  assert.deepEqual(notesOf(p, key).map((n) => n.id), ['n2']);
  assert.equal(removeNote(removeNote(p, key, 'n2'), key, 'n2').notes[key], undefined, 'an empty key is removed');
  let full: PlotsState = EMPTY_PLOTS;
  for (let i = 0; i < PLOTS_LIMITS.notes + 3; i++) full = addNote(full, key, text({ id: `n${i + 1}` }));
  assert.equal(notesOf(full, key).length, PLOTS_LIMITS.notes);
  assert.equal(canAddNote(full, key), false);
  assert.equal(nextNoteId(notesOf(full, key)), `n${PLOTS_LIMITS.notes + 1}`);
  const words = (d: Record<string, string>) => (k: string, v?: Record<string, string | number>) => d[k].replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? ''));
  assert.equal(noteUndoLabel({ kind: 'add', note: 'textbox' }, words(en)), 'add text');
  assert.equal(noteUndoLabel({ kind: 'move', note: 'arrow' }, words(en)), 'move arrow');
  assert.equal(noteUndoLabel({ kind: 'edit', note: 'marker' }, words(en)), 'edit marker');
  assert.equal(noteUndoLabel({ kind: 'delete', note: 'textbox' }, words(en)), 'delete text');
  assert.equal(noteUndoLabel({ kind: 'delete', note: 'marker' }, words(nb)), 'slett markør');
});

const STAGES = { limits: { inl: 0.5, dnl: 0.15 } } as unknown as SessionV1['edit']['stages'];
const EDIT = { edits: [], names: {}, colours: {}, pairs: [], clocks: {}, dismissed: [], selections: {}, flagsIn: false, stages: STAGES, visitEdits: {} } as unknown as SessionV1['edit'];
const base = (): Omit<SessionV1, 'kind' | 'v'> => ({ saved: '2026-12-09T10:00:00.000Z', files: [{ name: 'A0.CSV', bytes: 100 }], logs: [{ id: 'log:A', name: 'A', parts: ['A0.CSV:100:5'] }], edit: EDIT, view: { source: 'log:A', pick: 3 } });

test('session file: every kind read back exactly; bad notes and fields dropped, the cap kept', () => {
  const full: InlNote[] = [
    text({ id: 'n1', text: 'two\nlines', color: '#E11D48', bgColor: 'rgb(1, 2, 3)', fontSize: 14, fontWeight: 'normal', textAlign: 'center', bgOpacity: 0.5, borderWidth: 2, padding: 4 }),
    arrow({ id: 'n2', text: 'here', fontSize: 9 }),
    arrow({ id: 'n3', x2: undefined, y2: undefined, yAxis: 'right' }),
    marker({ id: 'n4', color: '#123456', bgColor: '#fff', fontSize: 12, text: 'worst', labelDx: -30, labelDy: 12.5, showLabel: false }),
    marker({ id: 'n5', trace: 'log:log:B', code: -3 }),
  ];
  const clean = JSON.parse(JSON.stringify(full)) as InlNote[];
  const plots: PlotsState = { views: {}, looks: {}, notes: { 'inl:log:A': full, 'transfer:pair': [marker({ subplot: 'res' })] } };
  const r = parseSession(sessionText({ ...base(), plots }));
  assert.ok(r.ok);
  assert.deepEqual(r.value.plots!.notes['inl:log:A'], clean);
  assert.deepEqual(r.value.plots!.notes['transfer:pair'], [marker({ subplot: 'res' })]);
  for (const n of clean) assert.deepEqual(readNote(n), n);
  // Bad notes dropped one by one; bad optional fields dropped with the note kept.
  const o = JSON.parse(sessionText({ ...base(), plots }));
  const list = o.plots.notes['inl:log:A'] as unknown[];
  list.push(
    { ...text({ id: 'b1' }), x: null },
    { ...text({ id: 'b2' }), kind: 'circle' },
    { ...text(), id: 'bad id' },
    { ...text({ id: 'b3' }), subplot: '' },
    { ...text({ id: 'b4' }), text: 'bell\u0007' },
    { ...text({ id: 'b5' }), text: 'x'.repeat(1001) },
    { ...marker({ id: 'b6' }), code: 1.5 },
    { ...marker({ id: 'b7' }), trace: 7 },
    'note',
    null,
    { ...text({ id: 'k1' }), color: 'url(javascript:x)', bgColor: '"/><script>', fontSize: 500, fontWeight: 'heavy', padding: -1, extra: { deep: 1 } },
    { ...marker({ id: 'k2' }), labelDx: 5, labelDy: Infinity, showLabel: 'no' },
  );
  const b = parseSession(JSON.stringify(o));
  assert.ok(b.ok);
  const got = b.value.plots!.notes['inl:log:A'];
  assert.deepEqual(got.map((n) => n.id), ['n1', 'n2', 'n3', 'n4', 'n5', 'k1', 'k2']);
  assert.deepEqual(got[5], text({ id: 'k1' }));
  assert.deepEqual(got[6], marker({ id: 'k2' }));
  // Past the cap the rest of a key's list is dropped; a note over 4 kB as JSON is dropped.
  const many = Array.from({ length: PLOTS_LIMITS.notes + 10 }, (_, i) => text({ id: `n${i}` }));
  const c = parseSession(sessionText({ ...base(), plots: { views: {}, looks: {}, notes: { 'inl:log:A': many } } }));
  assert.ok(c.ok);
  assert.equal(c.value.plots!.notes['inl:log:A'].length, PLOTS_LIMITS.notes);
  // Every field at its cap still fits the 4 kB of a note, quotes escaped included.
  const long = { ...marker(), trace: '"'.repeat(160), subplot: '"'.repeat(160), text: '"'.repeat(1000), bgColor: '#ffffff' };
  assert.deepEqual(readNote(long), long);
});
