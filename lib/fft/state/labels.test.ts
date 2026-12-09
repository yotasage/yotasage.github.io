// U8c-1 (D42): the moved callouts in the document. Hostile session input loses only its bad entries, each named; the
// `label` and `labels` actions make one entry each (none for a no-op); removing a pinned marker drops its callout in the
// same entry; the undo words in English and Norwegian; the session keeps them and the link leaves them out.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { LABELS_MAX, LEGEND_OFFSET_MAX, sanitizeDoc, type FftDoc } from './doc';
import { sanitizeLabels } from './labelsCheck';
import { withNotes } from './notesCheck';
import { checkSetup } from './settings';
import { labelEdit, labelsLabel } from './labelEdits';
import { createFftState, reduceFft, selectUndoLabel, type FftState } from './store';
import { parseSession, serializeSession } from './session';
import { decodeLink, docFromLink } from './link';
import { encodeLink } from './linkEncode';
import { en } from '../../ui/i18n/fftUndo';
import { nb } from '../../ui/i18n/fftUndoNb';

const G = { df: 1e6 / 4096, bins: 2049 };

describe('sanitizeLabels (U8c-1)', () => {
  it('keeps good entries and names every bad one', () => {
    const raw = JSON.parse(
      '{"spectrum":{"f0":[12,-30],"H3":[-80.5,4],"__proto__":[1,2],"pin-m1":[0,0],"spur":[null,1],"H2":[1e9,0],"IM107":[3,"4"],"x":[1,2]},' +
        '"intnoise":{"pin-m2":[5,6]},"__proto__":{"f0":[1,1]},"time":{"f0":[1,1]},"window":7}',
    );
    const problems: string[] = [];
    const out = sanitizeLabels(raw, problems);
    assert.deepEqual(out, { spectrum: { f0: [12, -30], H3: [-80.5, 4], 'pin-m1': [0, 0] }, intnoise: { 'pin-m2': [5, 6] } });
    assert.equal(Object.getPrototypeOf(out!.spectrum), Object.prototype, 'no prototype was set by __proto__');
    assert.deepEqual(problems.sort(), [
      'labels.__proto__',
      'labels.spectrum.H2',
      'labels.spectrum.IM107',
      'labels.spectrum.__proto__',
      'labels.spectrum.spur',
      'labels.spectrum.x',
      'labels.time',
      'labels.window',
    ]);
  });

  it('NaN, Infinity and offsets past LEGEND_OFFSET_MAX are dropped; the limit is kept', () => {
    const problems: string[] = [];
    const out = sanitizeLabels({ spectrum: { f0: [NaN, 1], f1: [Infinity, 0], f2: [LEGEND_OFFSET_MAX, -LEGEND_OFFSET_MAX], H4: [LEGEND_OFFSET_MAX + 1, 0], H5: [1] } }, problems);
    assert.deepEqual(out, { spectrum: { f2: [LEGEND_OFFSET_MAX, -LEGEND_OFFSET_MAX] } });
    assert.deepEqual(problems, ['labels.spectrum.f0', 'labels.spectrum.f1', 'labels.spectrum.H4', 'labels.spectrum.H5']);
    assert.equal(sanitizeLabels(undefined, problems), undefined);
    assert.equal(sanitizeLabels([1, 2], problems), undefined);
    assert.equal(problems.at(-1), 'labels');
  });

  it('10 000 ids keep LABELS_MAX and name at most 17 problems', () => {
    const rec: Record<string, [number, number]> = {};
    for (let i = 0; i < 10000; i++) rec[`pin-m${i}`] = [i % 50, -(i % 40)];
    const problems: string[] = [];
    const out = sanitizeLabels({ spectrum: rec }, problems);
    assert.equal(Object.keys(out!.spectrum!).length, LABELS_MAX);
    assert.equal(problems.length, 17);
    assert.equal(problems.at(-1), 'labels.spectrum.…');
  });

  it('a session without labels has no labels key; pinned callouts without their marker go (U8d-2a: the late check)', () => {
    const plain = sanitizeDoc(JSON.parse(JSON.stringify(createFftState().history.present)), checkSetup);
    assert.ok(!('labels' in plain));
    const doc = { ...createFftState().history.present, binGrid: G, markers: [{ id: 'm1', bin: 10 }], labels: { spectrum: { 'pin-m1': [1, 2], 'pin-m9': [3, 4], f0: [5, 6] } } };
    // sanitizeDoc leaves the callouts to ./labelsCheck (off the first load); the session keeps them raw for it.
    assert.ok(!('labels' in sanitizeDoc(JSON.parse(JSON.stringify(doc)), checkSetup)));
    const checked = parseSession(serializeSession({ ...createFftState(), history: { ...createFftState().history, present: doc as unknown as FftDoc } }));
    assert.ok(checked.ok && 'rawLabels' in checked);
    const back = withNotes(checked);
    assert.ok(!('rawLabels' in back));
    assert.deepEqual(back.doc.labels, { spectrum: { 'pin-m1': [1, 2], f0: [5, 6] } });
    assert.deepEqual(back.problems, []);
  });
});

const labelOf = (s: FftState) => selectUndoLabel(s);

describe('the label actions (U8c-1)', () => {
  it('a move is one entry, a no-op none, a reset one; undo gives the document back', () => {
    let s = createFftState();
    const first = s.history.present;
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'H3', at: [10, -40] }));
    assert.equal(s.history.past.length, 1);
    assert.deepEqual(s.history.present.labels, { spectrum: { H3: [10, -40] } });
    assert.deepEqual(labelOf(s), { key: 'fft.undo.labelMove', params: { name: 'H3' } });
    const same = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'H3', at: [10, -40] }));
    assert.equal(same.history.past.length, 1, 'no entry for the same place');
    // A bad tab, id or offset changes nothing.
    for (const bad of [
      { type: 'label', tab: 'time', id: 'H3', at: [1, 1] },
      { type: 'label', tab: 'spectrum', id: '__proto__', at: [1, 1] },
      { type: 'label', tab: 'spectrum', id: 'H3', at: [NaN, 1] },
      { type: 'label', tab: 'spectrum', id: 'H2', at: null },
    ] as const) assert.equal(reduceFft(s, labelEdit(bad as never)).history.past.length, 1, JSON.stringify(bad));
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'intnoise', id: 'pin-m1', at: [4, 5] }));
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'H3', at: null }));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.labelReset', params: { name: 'H3' } });
    assert.deepEqual(s.history.present.labels, { intnoise: { 'pin-m1': [4, 5] } });
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'f0', at: [7, 8] }));
    s = reduceFft(s, labelEdit({ type: 'labels' }));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.labelsReset' });
    assert.ok(!('labels' in s.history.present), 'no labels key once every callout is back');
    assert.equal(reduceFft(s, labelEdit({ type: 'labels' })).history.past.length, s.history.past.length, 'nothing to reset: no entry');
    for (let i = 0; i < 5; i++) s = reduceFft(s, { type: 'undo' });
    assert.deepEqual(s.history.present, first);
  });

  it('labels with ids resets those ids on both tabs, or on one tab', () => {
    let s = createFftState();
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'pin-m1', at: [1, 2] }));
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'intnoise', id: 'pin-m1', at: [3, 4] }));
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'f0', at: [5, 6] }));
    const n = s.history.past.length;
    const one = reduceFft(s, labelEdit({ type: 'labels', tab: 'intnoise', ids: ['pin-m1'] }));
    assert.deepEqual(one.history.present.labels, { spectrum: { 'pin-m1': [1, 2], f0: [5, 6] } });
    s = reduceFft(s, labelEdit({ type: 'labels', ids: ['pin-m1'] }));
    assert.equal(s.history.past.length, n + 1);
    assert.deepEqual(s.history.present.labels, { spectrum: { f0: [5, 6] } });
    assert.deepEqual(labelOf(s), { key: 'fft.undo.labelReset', params: { name: 'M1' } });
  });

  it('removing a pinned marker drops its callout in the same entry; a new pin does not inherit it', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'pinMarker', bin: 100, grid: G });
    s = reduceFft(s, { type: 'pinMarker', bin: 200, grid: G });
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'pin-m2', at: [20, -30] }));
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'intnoise', id: 'pin-m2', at: [-20, 30] }));
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'pin-m1', at: [9, 9] }));
    const n = s.history.past.length;
    const before = s.history.present;
    s = reduceFft(s, { type: 'removeMarker', id: 'm2' });
    assert.equal(s.history.past.length, n + 1, 'one entry');
    assert.deepEqual(s.history.present.labels, { spectrum: { 'pin-m1': [9, 9] } });
    assert.equal(labelOf(s)?.key, 'fft.undo.markerRemove', 'worded as the marker\'s removal');
    s = reduceFft(s, { type: 'pinMarker', bin: 300, grid: G });
    assert.equal(s.history.present.markers.at(-1)?.id, 'm2');
    assert.deepEqual(s.history.present.labels, { spectrum: { 'pin-m1': [9, 9] } });
    s = reduceFft(s, { type: 'undo' });
    s = reduceFft(s, { type: 'undo' });
    assert.deepEqual(s.history.present, before, 'undo brings the marker and its callouts back');
    // A list edit (Remove all) drops every pinned callout and keeps the tones'.
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'f0', at: [1, 1] }));
    s = reduceFft(s, { type: 'markers', markers: [], grid: G });
    assert.deepEqual(s.history.present.labels, { spectrum: { f0: [1, 1] } });
  });

  it('the undo words, in English and Norwegian, and labelsLabel without a page label', () => {
    assert.equal(en['fft.undo.labelMove'], 'Move label {name}');
    assert.equal(en['fft.undo.labelReset'], 'Reset label {name}');
    assert.equal(en['fft.undo.labelsReset'], 'Reset label places');
    assert.equal(nb['fft.undo.labelMove'], 'Flytt etiketten {name}');
    assert.equal(nb['fft.undo.labelReset'], 'Tilbakestill etiketten {name}');
    assert.equal(nb['fft.undo.labelsReset'], 'Tilbakestill etikettenes plass');
    const d = createFftState().history.present;
    const a: FftDoc = { ...d, labels: { spectrum: { f0: [1, 2] } } };
    assert.equal(labelsLabel(d, d), null);
    assert.deepEqual(labelsLabel(d, a), { key: 'fft.undo.labelMove', params: { name: 'f0' } });
    // Without a page label the edit is worded by labelsLabel.
    assert.deepEqual(labelOf(reduceFft(createFftState(), labelEdit({ type: 'label', tab: 'intnoise', id: 'pin-m3', at: [1, 2] }))), { key: 'fft.undo.labelMove', params: { name: 'M3' } });
    // The page's own label wins.
    let s = createFftState();
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'IM3', at: [1, 2], label: { key: 'fft.undo.labelMove', params: { name: '2f1−f2' } } }));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.labelMove', params: { name: '2f1−f2' } });
  });

  it('the session keeps the callouts; the link leaves them out and drops the pinned ones with the markers it replaces', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'pinMarker', bin: 100, grid: G });
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'pin-m1', at: [20, -30] }));
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'intnoise', id: 'f0', at: [-12.5, 40] }));
    const checked = parseSession(serializeSession(s));
    assert.ok(checked.ok);
    const back = withNotes(checked);
    assert.deepEqual(back.problems, []);
    assert.deepEqual(back.doc.labels, s.history.present.labels);
    const hash = encodeLink(s.history.present).hash;
    const link = decodeLink(hash)!;
    assert.ok(!('labels' in link) && !JSON.stringify(link).includes('pin-m1'), 'no callouts in the link');
    assert.ok(link.marks);
    const over = docFromLink(s.history.present, link);
    assert.deepEqual(over.labels, { intnoise: { f0: [-12.5, 40] } });
  });
});
