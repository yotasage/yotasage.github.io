// U3a: cursors and pinned markers in the store (ux.md §3, §5): any sequence of mark edits, drags, setup changes and
// grid changes undoes to the first document and redoes to the last; each edit is one labelled entry and a drag one;
// a new grid keeps each mark's frequency (re-binned) or leaves it out with a note; the session and the link carry
// them; hostile records lose only the bad parts.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { sameData } from './history';
import { defaultDoc, sanitizeDoc, type BinGrid, type FftDoc } from './doc';
import { checkSetup } from './settings';
import { applyMarkAction, marksOn, nextMarkerId, rebin, type CursorId } from './marks';
import { createFftState, reduceFft, selectUndoLabel, type FftAction, type FftState } from './store';
import { parseSession, serializeSession } from './session';
import { decodeLink, docFromLink } from './link';
import { encodeLink } from './linkEncode';

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Grids of 1 MS/s records of 4096, 8192 and 1024 points, and a 48 kS/s one. */
const GRIDS: BinGrid[] = [
  { df: 1e6 / 4096, bins: 2049 },
  { df: 1e6 / 8192, bins: 4097 },
  { df: 1e6 / 1024, bins: 513 },
  { df: 48000 / 4096, bins: 2049 },
];

function randomMarkAction(r: () => number, doc: FftDoc): FftAction {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const grid = r() < 0.7 && doc.binGrid ? doc.binGrid : pick(GRIDS);
  const bin = Math.floor(r() * grid.bins);
  const which: CursorId = r() < 0.5 ? 'a' : 'b';
  switch (Math.floor(r() * 9)) {
    case 0:
    case 1:
      return { type: 'cursor', which, bin: r() < 0.1 ? null : bin, grid };
    case 2:
      return { type: 'activeCursor', which };
    case 3:
    case 4:
      return { type: 'pinMarker', bin, grid, name: r() < 0.3 ? 'spur' : undefined };
    case 5:
      return doc.markers.length ? { type: 'renameMarker', id: pick(doc.markers).id, name: r() < 0.5 ? `n${Math.floor(r() * 9)}` : null } : { type: 'activeCursor', which };
    case 6:
      return doc.markers.length ? { type: 'removeMarker', id: pick(doc.markers).id } : { type: 'pinMarker', bin, grid };
    case 7:
      return { type: 'setup', patch: { n: pick([1024, 4096, 8192]) } };
    default:
      return { type: 'cursors', cursors: { a: bin, b: Math.floor(r() * grid.bins), active: which }, grid };
  }
}

function randomSession(seed: number, steps: number): { first: FftState; last: FftState; entries: number } {
  const r = rng(seed);
  let s = createFftState();
  const first = s;
  for (let i = 0; i < steps; i++) {
    if (r() < 0.25) {
      // A cursor drag: begin, a few moves, then commit (one entry) or Escape (none).
      const before = s.history.past.length;
      s = reduceFft(s, { type: 'begin' });
      const grid = s.history.present.binGrid ?? GRIDS[0];
      const moves = Math.floor(r() * 5);
      for (let m = 0; m < moves; m++) s = reduceFft(s, { type: 'cursor', which: 'a', bin: Math.floor(r() * grid.bins), grid });
      const cancel = r() < 0.3;
      s = reduceFft(s, cancel ? { type: 'cancel' } : { type: 'commit' });
      assert.ok(s.history.past.length - before <= 1, 'a drag adds at most one entry');
      if (cancel) assert.equal(s.history.past.length, before);
    } else {
      const doc = s.history.present;
      const before = s.history.past.length;
      s = reduceFft(s, randomMarkAction(r, doc));
      if (sameData(doc, s.history.present)) assert.equal(s.history.past.length, before, 'a no-op adds no entry');
      else assert.equal(s.history.past.length, before + 1, 'an edit is one entry');
    }
    const d = s.history.present;
    if (d.binGrid) {
      for (const m of d.markers) assert.ok(m.bin >= 0 && m.bin < d.binGrid.bins);
      for (const w of ['a', 'b'] as const) if (d.cursors[w] !== undefined) assert.ok((d.cursors[w] as number) < d.binGrid.bins);
    } else assert.deepEqual([d.markers, d.cursors.a, d.cursors.b], [[], undefined, undefined]);
  }
  return { first, last: s, entries: s.history.past.length };
}

describe('cursors and markers in the store (U3a)', () => {
  it('any sequence of mark edits, drags and grid changes undoes to the first document and redoes to the last', () => {
    let total = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { first, last, entries } = randomSession(seed, 1 + (seed % 50));
      total += entries;
      let s = last;
      for (let i = 0; i < entries; i++) s = reduceFft(s, { type: 'undo' });
      assert.ok(sameData(s.history.present, first.history.present), `seed ${seed}: undo returns the first state`);
      for (let i = 0; i < entries; i++) s = reduceFft(s, { type: 'redo' });
      assert.ok(sameData(s.history.present, last.history.present), `seed ${seed}: redo returns the last state`);
    }
    assert.ok(total > 2500, `the sessions made ${total} entries`);
  });

  it('labels each edit, and a drag is one entry with its start and end', () => {
    const g = { df: 100, bins: 1001 };
    let s = createFftState();
    s = reduceFft(s, { type: 'cursor', which: 'a', bin: 123, grid: g });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.cursor', params: { cursor: 'A', from: '—', to: '12.3 kHz' } });
    s = reduceFft(s, { type: 'begin' });
    for (const k of [124, 126, 125]) s = reduceFft(s, { type: 'cursor', which: 'a', bin: k, grid: g });
    s = reduceFft(s, { type: 'commit' });
    assert.equal(s.history.past.length, 2, 'the drag is one entry');
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.cursor', params: { cursor: 'A', from: '12.3 kHz', to: '12.5 kHz' } });
    s = reduceFft(s, { type: 'cursor', which: 'b', bin: 300, grid: g });
    assert.deepEqual(s.history.present.cursors, { a: 125, b: 300, active: 'b' });
    s = reduceFft(s, { type: 'activeCursor', which: 'a' });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.cursorActive', params: { from: 'B', to: 'A' } });
    s = reduceFft(s, { type: 'pinMarker', bin: 246, grid: g });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.markerPin', params: { f: '24.6 kHz' } });
    const id = s.history.present.markers[0].id;
    assert.equal(id, 'm1');
    s = reduceFft(s, { type: 'renameMarker', id, name: 'spur' });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.markerRename', params: { f: '24.6 kHz', from: '—', to: 'spur' } });
    const n = s.history.past.length;
    assert.equal(reduceFft(s, { type: 'renameMarker', id, name: 'spur' }), s, 'the same name is no entry');
    assert.equal(reduceFft(s, { type: 'pinMarker', bin: 246, grid: g }), s, 'a second marker on the same bin is none');
    s = reduceFft(s, { type: 'removeMarker', id });
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.markerRemove', params: { f: '24.6 kHz', name: 'spur' } });
    assert.equal(s.history.past.length, n + 1);
    for (const bad of [
      { type: 'cursor', which: 'a', bin: 1001, grid: g },
      { type: 'cursor', which: 'a', bin: 2.5, grid: g },
      { type: 'cursor', which: 'a', bin: 3, grid: { df: -1, bins: 10 } },
      { type: 'pinMarker', bin: -1, grid: g },
      { type: 'removeMarker', id: 'nope' },
      { type: 'renameMarker', id: 'nope', name: 'x' },
    ] as FftAction[]) assert.equal(reduceFft(s, bad), s, JSON.stringify(bad));
  });

  it('a new grid keeps each mark at its frequency, or leaves it out with a note; undo gives the bins back exactly', () => {
    const g1 = { df: 1e6 / 4096, bins: 2049 };
    let s = createFftState();
    s = reduceFft(s, { type: 'cursor', which: 'a', bin: 1000, grid: g1 });
    s = reduceFft(s, { type: 'cursor', which: 'b', bin: 2000, grid: g1 });
    s = reduceFft(s, { type: 'pinMarker', bin: 1500, grid: g1 });
    s = reduceFft(s, { type: 'pinMarker', bin: 101, grid: g1 });
    const placed = s.history.present;
    // N doubled: twice the bins, the same frequencies.
    const g2 = { df: 1e6 / 8192, bins: 4097 };
    const on2 = marksOn(placed, g2);
    assert.deepEqual([on2.cursors.a, on2.cursors.b, on2.markers.map((m) => m.bin)], [2000, 4000, [3000, 202]]);
    assert.deepEqual(on2.dropped, { cursors: [], markers: [] });
    // fs halved: the upper half is past Nyquist.
    const g3 = { df: 5e5 / 4096, bins: 2049 };
    const on3 = marksOn(placed, g3);
    assert.deepEqual([on3.cursors.a, on3.cursors.b, on3.markers.map((m) => m.bin)], [2000, undefined, [202]]);
    assert.deepEqual(on3.dropped.cursors, ['b']);
    assert.deepEqual(on3.dropped.markers.map((m) => m.bin), [1500]);
    // A coarser grid: the nearest bin, halves up.
    assert.equal(rebin(101, g1, { df: 1e6 / 1024, bins: 513 }), 25);
    assert.equal(rebin(102, g1, { df: 1e6 / 1024, bins: 513 }), 26);
    // The next edit on the new grid re-bins the document in its own entry.
    const before = s.history.past.length;
    s = reduceFft(s, { type: 'setup', patch: { fs: 5e5 } });
    s = reduceFft(s, { type: 'cursor', which: 'a', bin: 2001, grid: g3 });
    assert.equal(s.history.past.length, before + 2);
    assert.deepEqual(s.history.present.binGrid, g3);
    assert.deepEqual(s.history.present.cursors, { a: 2001, active: 'a' });
    assert.deepEqual(s.history.present.markers.map((m) => m.bin), [202]);
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.cursor', params: { cursor: 'A', from: '244.14 kHz', to: '244.26 kHz' } });
    s = reduceFft(reduceFft(s, { type: 'undo' }), { type: 'undo' });
    assert.ok(sameData(s.history.present, placed), 'undo gives the marks back on their own grid');
  });

  it('marker ids count up from the highest', () => {
    assert.equal(nextMarkerId([]), 'm1');
    assert.equal(nextMarkerId([{ id: 'm7', bin: 1 }, { id: 'x', bin: 2 }, { id: 'm2', bin: 3 }]), 'm8');
    let d = defaultDoc();
    const g = { df: 1, bins: 200 };
    for (let k = 0; k < 70; k++) d = applyMarkAction(d, { type: 'pinMarker', bin: k, grid: g });
    assert.equal(d.markers.length, 64, 'at most 64 markers');
  });

  it('round trips through the session and the link', () => {
    const g = { df: 1e6 / 65536, bins: 32769 };
    let s = createFftState();
    s = reduceFft(s, { type: 'cursors', cursors: { a: 64, b: 32768, active: 'b' }, grid: g });
    s = reduceFft(s, { type: 'pinMarker', bin: 4099, grid: g, name: 'f0' });
    s = reduceFft(s, { type: 'pinMarker', bin: 8198, grid: g });
    const back = parseSession(serializeSession(s));
    assert.ok(back.ok);
    assert.deepEqual(back.problems, []);
    assert.deepEqual([back.doc.cursors, back.doc.markers, back.doc.binGrid], [s.history.present.cursors, s.history.present.markers, g]);
    const link = decodeLink(encodeLink(s.history.present).hash);
    assert.ok(link?.marks);
    const d = { ...createFftState().history.present, ...docFromLink(createFftState().history.present, link) };
    assert.deepEqual([d.cursors, d.markers, d.binGrid], [s.history.present.cursors, s.history.present.markers, g]);
    // No marks: none in the link.
    assert.equal(decodeLink(encodeLink(createFftState().history.present).hash)?.marks, undefined);
  });

  it('a hostile record keeps the good marks and names the rest', () => {
    const problems: string[] = [];
    const base = { ...defaultDoc() } as Record<string, unknown>;
    const d = sanitizeDoc(
      {
        ...base,
        binGrid: { df: 10, bins: 100 },
        markers: [{ id: 'ok', bin: 5, name: 'x'.repeat(500) }, { id: 'ok', bin: 6 }, { id: 'big', bin: 100 }, { id: '', bin: 1 }, { id: 'p', bin: 1, name: 7 }, 'm'],
        cursors: { a: 99, b: 100, active: 'b', extra: 1 },
      },
      checkSetup,
      problems,
    );
    assert.deepEqual(d.markers, [{ id: 'ok', bin: 5, name: 'x'.repeat(48) }]);
    assert.deepEqual(d.cursors, { a: 99, active: 'b' });
    for (const p of ['markers[1]', 'markers[2]', 'markers[3]', 'markers[4]', 'markers[5]', 'cursors.b']) assert.ok(problems.includes(p), `${p}: ${problems.join(', ')}`);
    const p2: string[] = [];
    const noGrid = sanitizeDoc({ ...base, binGrid: { df: 0, bins: 1e12 }, markers: [{ id: 'm', bin: 1 }], cursors: { a: 1, active: 'a' } }, checkSetup, p2);
    assert.deepEqual([noGrid.binGrid, noGrid.markers, noGrid.cursors], [null, [], { active: 'a' }]);
    for (const p of ['binGrid', 'markers', 'cursors.a']) assert.ok(p2.includes(p), `${p}: ${p2.join(', ')}`);
    const p3: string[] = [];
    const proto = sanitizeDoc(JSON.parse('{"binGrid":{"df":1,"bins":4},"cursors":{"__proto__":{"a":2}},"markers":{"length":1}}'), checkSetup, p3);
    assert.deepEqual([proto.cursors, proto.markers], [{ active: 'a' }, []]);
    assert.equal(({} as Record<string, unknown>).a, undefined);
  });
});
