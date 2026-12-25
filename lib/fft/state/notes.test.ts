// U8d-1 (D43): the notes in the document. Hostile session input loses only its bad notes, each named, and costs a
// short loop; the async restore and its sync twin agree; add, edit, move (body, tip, tail) and delete are one undo
// entry each with their words in English and Norwegian, none for a no-op, and placing and typing is one gesture; the
// unit rule hides a spectrum note in another unit or scale and counts it; the session keeps notes, the link holds none;
// the moved callouts still work through the store's `edit` since their reducer left the first load.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDoc, type FftDoc, type FftNote } from './doc';
import {
  NOTES_MAX,
  NOTE_TEXT_MAX,
  addNote,
  movedNote,
  noteAdd,
  noteDelete,
  noteEdit,
  noteMove,
  noteShown,
  notesDelete,
  notesHidden,
  notesShown,
  noteWhere,
  type NotePlot,
} from './notes';
import { sanitizeNotes, withNotes } from './notesCheck';
import { createFftState, reduceFft, selectUndoLabel, type FftState } from './store';
import { MAX_SESSION_CHARS, parseSession, serializeSession } from './session';
import { restoreSession } from './autosave';
import { decodeLink, docFromLink } from './link';
import { encodeLink } from './linkEncode';
import { labelEdit } from './labelEdits';
import { en } from '../../ui/i18n/fftFigure';
import { nb } from '../../ui/i18n/fftFigureNb';

const SPEC: NotePlot = { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone', windowView: 'shape' };
const box = (x: number, y: number, text = 'hi', plot: NotePlot = SPEC): Omit<FftNote, 'id'> => ({ kind: 'textbox', tab: plot.tab, x, y, text, ...noteWhere(plot) });
const arrow = (x: number, y: number, x2: number, y2: number, plot: NotePlot = SPEC): Omit<FftNote, 'id'> => ({ kind: 'arrow', tab: plot.tab, x, y, x2, y2, text: 'a', ...noteWhere(plot) });
const good = (i: number) => ({ id: `n${i}`, kind: 'textbox', tab: 'time', x: i, y: 0, text: `t${i}` });
const labelOf = (s: FftState) => selectUndoLabel(s);
const notesOf = (s: FftState) => s.history.present.notes;

describe('sanitizeNotes (U8d-1)', () => {
  // The loop is short in entries read, counted here; its time is in notes.timing.test.ts (`npm run test:timing`; T2).
  it('100 000 notes: the first NOTES_MAX kept, the rest named once, in a short loop', () => {
    /** `list` as an array that counts the entries read from it. */
    const counting = (list: unknown[]): { raw: unknown[]; read: () => number } => {
      let n = 0;
      const raw = new Proxy(list, {
        get: (t, key, r) => {
          if (typeof key === 'string' && key !== 'length') n++;
          return Reflect.get(t, key, r);
        },
      });
      return { raw, read: () => n };
    };
    const all = counting(Array.from({ length: 100_000 }, (_, i) => good(i + 1)));
    const problems: string[] = [];
    const out = sanitizeNotes(all.raw, problems)!;
    assert.equal(all.read(), NOTES_MAX, 'the entries read: no more than are kept');
    assert.equal(out.length, NOTES_MAX);
    assert.deepEqual(problems, ['notes.…']);
    // 100 000 bad ones: 4 × NOTES_MAX read, 16 named, then one "notes.…".
    const p2: string[] = [];
    const bad = counting(Array.from({ length: 100_000 }, () => ({ id: 'x' })));
    assert.equal(sanitizeNotes(bad.raw, p2), undefined);
    assert.equal(bad.read(), 4 * NOTES_MAX, 'the entries read of 100 000 bad ones');
    assert.equal(p2.length, 17);
    assert.equal(p2[16], 'notes.…');
  });

  it('__proto__ is never copied; a non-array is named', () => {
    const raw = JSON.parse('[{"__proto__":{"p":1},"id":"n1","kind":"textbox","tab":"time","x":1,"y":2,"text":"a","constructor":{"x":1}}]');
    const out = sanitizeNotes(raw)!;
    assert.deepEqual(out, [{ id: 'n1', kind: 'textbox', tab: 'time', x: 1, y: 2, text: 'a' }]);
    assert.equal(Object.getPrototypeOf(out[0]), Object.prototype);
    assert.equal(({} as Record<string, unknown>).p, undefined);
    for (const bad of [JSON.parse('{"__proto__":[]}'), {}, 'notes', 7, null]) {
      const problems: string[] = [];
      assert.equal(sanitizeNotes(bad, problems), undefined);
      assert.deepEqual(problems, ['notes'], JSON.stringify(bad));
    }
    assert.equal(sanitizeNotes(undefined), undefined);
  });

  it('1 MB of text is cut to NOTE_TEXT_MAX and named; control characters go, line breaks and tabs stay', () => {
    const problems: string[] = [];
    const out = sanitizeNotes([{ ...good(1), text: 'x'.repeat(1 << 20) }, { ...good(2), text: 'a\u0000b\r\nc\td\u007f' }], problems)!;
    assert.equal(out[0].text.length, NOTE_TEXT_MAX);
    assert.equal(out[1].text, 'ab\nc\td');
    assert.deepEqual(problems, ['notes.0.text', 'notes.1.text']);
  });

  it('NaN, infinities, 1e301, unknown tabs, kinds and units, missing fields and duplicate ids are dropped and named', () => {
    const bad = [
      { ...good(1), x: NaN },
      { ...good(2), y: Infinity },
      { ...good(3), x: 1e301 },
      { ...good(4), tab: 'scope' },
      { ...good(5), kind: 'circle' },
      { ...good(6), id: '__proto__' },
      { ...good(7), text: 7 },
      { ...good(8), kind: 'arrow' },
      { ...good(9), tab: 'spectrum', unit: 'dBuV', scale: 'tone' },
      { ...good(10), tab: 'spectrum', unit: 'dBV' },
      { ...good(11), tab: 'window' },
      good(12),
      good(12),
      { ...good(13), kind: 'arrow', x2: 1, y2: -1e300 },
      { ...good(14), tab: 'spectrum', unit: 'asd', scale: 'noise' },
      { ...good(15), tab: 'window', view: 'response' },
    ];
    const problems: string[] = [];
    const out = sanitizeNotes(bad, problems)!;
    assert.deepEqual(out.map((n) => n.id), ['n12', 'n13', 'n14', 'n15']);
    assert.deepEqual(problems, ['notes.0', 'notes.1', 'notes.2', 'notes.3', 'notes.4', 'notes.5', 'notes.6', 'notes.7', 'notes.8', 'notes.9', 'notes.10', 'notes.12']);
    assert.deepEqual(out[1], { id: 'n13', kind: 'arrow', tab: 'time', x: 13, y: 0, x2: 1, y2: -1e300, text: 't13' });
  });

  it('a session over MAX_SESSION_CHARS is refused whole; NOTES_MAX notes of NOTE_TEXT_MAX fit one', () => {
    assert.ok(NOTES_MAX * NOTE_TEXT_MAX <= 100_000);
    const s = createFftState({ doc: { ...defaultDoc(), notes: Array.from({ length: 300 }, (_, i) => ({ ...good(i + 1), text: 'x'.repeat(1000) }) as FftNote) } });
    const text = serializeSession(s);
    assert.ok(text.length > MAX_SESSION_CHARS);
    assert.deepEqual(parseSession(text), { ok: false, reason: 'size' });
  });
});

describe('the session and the link (U8d-1)', () => {
  const doc: FftDoc = { ...defaultDoc(), notes: [{ id: 'n1', kind: 'textbox', tab: 'spectrum', x: 1e3, y: -20, text: 'peak\nhere', unit: 'dBFS', scale: 'tone' }, { id: 'n2', kind: 'arrow', tab: 'intnoise', x: 5e3, y: 1e-6, x2: 2e4, y2: 2e-6, text: '' }] };

  it('the session keeps the notes (read through withNotes); without notes there is no rawNotes and no notes key', () => {
    const checked = parseSession(serializeSession(createFftState({ doc })));
    assert.ok(checked.ok);
    assert.ok('rawNotes' in checked && !('notes' in checked.doc), 'checkSession leaves the notes unread');
    const back = withNotes(checked);
    assert.deepEqual(back.doc.notes, doc.notes);
    assert.deepEqual(back.problems, []);
    assert.ok(!('rawNotes' in back));
    const plain = parseSession(serializeSession(createFftState()));
    assert.ok(plain.ok && !('rawNotes' in plain) && withNotes(plain) === plain && !('notes' in plain.doc));
  });

  it('the async restore and its sync twin give the same document and problems', async () => {
    const hostile = JSON.parse(serializeSession(createFftState({ doc })));
    hostile.doc.notes.push({ id: 'n1', kind: 'textbox', tab: 'time', x: 0, y: 0, text: 'dup' }, { id: 'n9', kind: 'textbox', tab: 'nowhere', x: 0, y: 0, text: '' }, { ...good(3), text: 'z'.repeat(5000) });
    const text = JSON.stringify(hostile);
    const map = new Map<string, string>([['ys.fft.session.v1', text]]);
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
    const r = await restoreSession(storage, null);
    assert.ok(r.ok);
    const sync = withNotes(parseSession(text) as Extract<ReturnType<typeof parseSession>, { ok: true }>);
    assert.deepEqual(r.restored.state.history.present, sync.doc);
    assert.deepEqual(r.restored.problems, sync.problems);
    assert.deepEqual(sync.problems, ['notes.2', 'notes.3', 'notes.4.text']);
    assert.equal(sync.doc.notes!.length, 3);
  });

  it('the link holds no notes: a document with notes encodes to the same link, and opening a link keeps the notes', () => {
    const with_ = encodeLink(doc).hash;
    assert.equal(with_, encodeLink({ ...doc, notes: undefined }).hash);
    assert.ok(!with_.includes('peak'));
    const link = decodeLink(with_)!;
    assert.ok(!('notes' in link));
    // A link applied over the document (an `apply` of this patch) leaves its notes as they are.
    const patch = docFromLink(doc, link);
    assert.ok(!('notes' in patch));
    assert.deepEqual(reduceFft(createFftState({ doc }), { type: 'apply', doc: patch, label: { key: 'fft.undo.edit' } }).history.present.notes, doc.notes);
  });
});

describe('the notes actions (U8d-1)', () => {
  it('add: one entry each, worded by kind; ids n1, n2; none past NOTES_MAX or with a bad coordinate; undo and redo', () => {
    let s = createFftState();
    const first = s.history.present;
    s = reduceFft(s, noteAdd(box(1e3, -20)));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.noteAdd' });
    s = reduceFft(s, noteAdd(arrow(1e3, -20, 2e3, -10)));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.arrowAdd' });
    assert.deepEqual(notesOf(s)!.map((n) => n.id), ['n1', 'n2']);
    assert.deepEqual(notesOf(s)![0], { id: 'n1', kind: 'textbox', tab: 'spectrum', x: 1e3, y: -20, text: 'hi', unit: 'dBFS', scale: 'tone' });
    assert.equal(s.history.past.length, 2);
    for (const bad of [box(NaN, 0), arrow(1, 1, 2, Infinity), { ...box(1, 1), unit: undefined }]) assert.equal(reduceFft(s, noteAdd(bad)), s, JSON.stringify(bad));
    let full = s.history.present.notes!;
    for (let i = 0; i < 70; i++) full = addNote(full, box(i, i)) as FftNote[];
    assert.equal(full.length, NOTES_MAX);
    s = reduceFft(s, { type: 'undo' });
    s = reduceFft(s, { type: 'undo' });
    assert.deepEqual(s.history.present, first);
    assert.ok(!('notes' in s.history.present));
    s = reduceFft(s, { type: 'redo' });
    assert.deepEqual(notesOf(s)!.map((n) => n.id), ['n1']);
  });

  it('edit: one entry, none for the same text; the text is cleaned and cut', () => {
    let s = reduceFft(createFftState(), noteAdd(box(1, 1)));
    s = reduceFft(s, noteEdit('n1', 'two\nlines\u0007'));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.noteEdit' });
    assert.equal(notesOf(s)![0].text, 'two\nlines');
    assert.equal(reduceFft(s, noteEdit('n1', 'two\nlines')), s, 'no entry for the same text');
    assert.equal(reduceFft(s, noteEdit('n7', 'x')), s, 'no entry for an unknown id');
    s = reduceFft(s, noteEdit('n1', 'y'.repeat(5000), 'arrow'));
    assert.equal(notesOf(s)![0].text.length, NOTE_TEXT_MAX);
    assert.deepEqual(labelOf(s), { key: 'fft.undo.arrowEdit' });
  });

  it('move: the body moves an arrow\'s both ends, the tip and the tail one each; a drag\'s place; one entry each', () => {
    let s = reduceFft(createFftState(), noteAdd(arrow(10, 20, 30, 40)));
    s = reduceFft(s, noteMove('n1', 'arrow', { handle: 'body', dx: 1, dy: 2 }));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.arrowMove' });
    assert.deepEqual(notesOf(s)![0], { ...notesOf(s)![0], x: 11, y: 22, x2: 31, y2: 42 });
    s = reduceFft(s, noteMove('n1', 'arrow', { handle: 'tip', dx: -1, dy: 0 }));
    assert.deepEqual([notesOf(s)![0].x, notesOf(s)![0].x2], [10, 31]);
    s = reduceFft(s, noteMove('n1', 'arrow', { handle: 'tail', dx: 0, dy: -2 }));
    assert.deepEqual([notesOf(s)![0].y, notesOf(s)![0].y2], [22, 40]);
    s = reduceFft(s, noteMove('n1', 'arrow', { at: { x: 5, y: 6, x2: 7, y2: 8 } }));
    assert.deepEqual([notesOf(s)![0].x, notesOf(s)![0].y, notesOf(s)![0].x2, notesOf(s)![0].y2], [5, 6, 7, 8]);
    assert.equal(s.history.past.length, 5);
    assert.equal(reduceFft(s, noteMove('n1', 'arrow', { handle: 'body', dx: 0, dy: 0 })), s, 'no entry for no move');
    assert.equal(reduceFft(s, noteMove('n1', 'arrow', { at: { x: NaN, y: 0 } })), s, 'no entry for a bad place');
    // A textbox moves as a whole whatever the handle; its words are "Move note".
    s = reduceFft(s, noteAdd(box(0, 0)));
    s = reduceFft(s, noteMove('n2', 'textbox', { handle: 'tail', dx: 3, dy: 4 }));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.noteMove' });
    assert.deepEqual([notesOf(s)![1].x, notesOf(s)![1].y, 'x2' in notesOf(s)![1]], [3, 4, false]);
    assert.deepEqual(movedNote({ id: 'n1', kind: 'textbox', tab: 'time', x: 1, y: 1, text: '' }, 'body', 1, 1), { id: 'n1', kind: 'textbox', tab: 'time', x: 2, y: 2, text: '' });
  });

  it('delete one, or all: one entry each; the last one gone leaves no notes key; undo brings them back', () => {
    let s = createFftState();
    for (const n of [box(1, 1), arrow(1, 1, 2, 2), box(3, 3)]) s = reduceFft(s, noteAdd(n));
    const three = s.history.present;
    s = reduceFft(s, noteDelete('n2', 'arrow'));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.arrowDelete' });
    assert.deepEqual(notesOf(s)!.map((n) => n.id), ['n1', 'n3']);
    assert.equal(reduceFft(s, noteDelete('n2')), s, 'no entry for a note not there');
    s = reduceFft(s, notesDelete(['n3'], notesOf(s)));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.noteDelete' });
    s = reduceFft(s, noteAdd(box(5, 5)));
    s = reduceFft(s, notesDelete());
    assert.deepEqual(labelOf(s), { key: 'fft.undo.notesDelete' });
    assert.ok(!('notes' in s.history.present));
    assert.equal(reduceFft(s, notesDelete()), s, 'nothing to delete: no entry');
    for (let i = 0; i < 4; i++) s = reduceFft(s, { type: 'undo' });
    assert.deepEqual(s.history.present, three);
  });

  it('placing and typing is one entry as a gesture; a cancelled one leaves none', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'begin', label: { key: 'fft.undo.noteAdd' } });
    s = reduceFft(s, noteAdd(box(1, 1, '')));
    s = reduceFft(s, noteEdit('n1', 'N'));
    s = reduceFft(s, noteEdit('n1', 'Note'));
    s = reduceFft(s, { type: 'commit' });
    assert.equal(s.history.past.length, 1);
    assert.deepEqual(labelOf(s), { key: 'fft.undo.noteAdd' });
    assert.equal(notesOf(s)![0].text, 'Note');
    let c = reduceFft(s, { type: 'begin', label: { key: 'fft.undo.noteAdd' } });
    c = reduceFft(c, noteAdd(box(2, 2, '')));
    c = reduceFft(c, { type: 'cancel' });
    assert.equal(c.history.past.length, 1);
    assert.deepEqual(c.history.present, s.history.present);
  });

  it('the undo words, in English and Norwegian', () => {
    const want: Record<string, [string, string]> = {
      noteAdd: ['Add note', 'Legg til notat'],
      arrowAdd: ['Add arrow', 'Legg til pil'],
      noteEdit: ['Edit note', 'Rediger notat'],
      arrowEdit: ['Edit arrow', 'Rediger pil'],
      noteMove: ['Move note', 'Flytt notat'],
      arrowMove: ['Move arrow', 'Flytt pil'],
      noteDelete: ['Delete note', 'Slett notat'],
      arrowDelete: ['Delete arrow', 'Slett pil'],
      notesDelete: ['Delete all notes', 'Slett alle notater'],
    };
    for (const [k, [e, n]] of Object.entries(want)) {
      assert.equal(en[`fft.undo.${k}` as keyof typeof en], e);
      assert.equal(nb[`fft.undo.${k}` as keyof typeof nb], n);
    }
  });
});

describe('the unit rule (U8d-1)', () => {
  const list: FftNote[] = [
    { id: 'n1', kind: 'textbox', tab: 'spectrum', x: 1, y: 1, text: '', unit: 'dBFS', scale: 'tone' },
    { id: 'n2', kind: 'textbox', tab: 'spectrum', x: 1, y: 1, text: '', unit: 'dBFS', scale: 'noise' },
    { id: 'n3', kind: 'textbox', tab: 'spectrum', x: 1, y: 1, text: '', unit: 'dBV', scale: 'tone' },
    { id: 'n4', kind: 'textbox', tab: 'spectrum', x: 1, y: 1, text: '', unit: 'nsd', scale: 'tone' },
    { id: 'n5', kind: 'textbox', tab: 'window', x: 1, y: 1, text: '', view: 'response' },
    { id: 'n6', kind: 'textbox', tab: 'intnoise', x: 1, y: 1, text: '' },
    { id: 'n7', kind: 'textbox', tab: 'time', x: 1, y: 1, text: '' },
    { id: 'n8', kind: 'textbox', tab: 'spectrum', x: 1, y: 1, text: '', unit: 'dBV', scale: 'tone' },
  ];
  const ids = (plot: NotePlot) => notesShown(list, plot).map((n) => n.id);

  it('a spectrum note shows in its unit and scale only; nsd and asd have no scale; window notes in their view', () => {
    assert.deepEqual(ids(SPEC), ['n1']);
    assert.deepEqual(ids({ ...SPEC, scale: 'noise' }), ['n2']);
    assert.deepEqual(ids({ ...SPEC, yUnit: 'dBV' }), ['n3', 'n8']);
    assert.deepEqual(ids({ ...SPEC, yUnit: 'nsd', scale: 'noise' }), ['n4']);
    assert.deepEqual(ids({ ...SPEC, tab: 'window', windowView: 'shape' }), []);
    assert.deepEqual(ids({ ...SPEC, tab: 'window', windowView: 'response' }), ['n5']);
    assert.deepEqual(ids({ ...SPEC, tab: 'intnoise', yUnit: 'dBm' }), ['n6']);
    assert.deepEqual(ids({ ...SPEC, tab: 'time', yUnit: 'asd' }), ['n7']);
    assert.equal(noteShown(list[0], { ...SPEC, scale: undefined }), true, 'no scale is amplitude');
  });

  it('notesHidden counts the tab\'s hidden notes and names where each kind is shown, once', () => {
    assert.deepEqual(notesHidden(list, SPEC), { count: 4, places: [{ unit: 'dBFS', scale: 'noise' }, { unit: 'dBV', scale: 'tone' }, { unit: 'nsd', scale: undefined }] });
    assert.deepEqual(notesHidden(list, { ...SPEC, tab: 'window' }), { count: 1, places: [{ view: 'response' }] });
    assert.deepEqual(notesHidden(list, { ...SPEC, tab: 'time' }), { count: 0, places: [] });
    assert.deepEqual(notesHidden(undefined, SPEC), { count: 0, places: [] });
  });

  it('a unit switch keeps the notes in the document (nothing converted) and adds no entry of its own', () => {
    let s = reduceFft(createFftState(), noteAdd(box(1, 1)));
    s = reduceFft(s, { type: 'plot', patch: { yUnit: 'dBV' } });
    assert.deepEqual(labelOf(s)?.key, 'fft.undo.plot');
    assert.equal(notesOf(s)!.length, 1);
    assert.deepEqual(notesShown(notesOf(s), { ...SPEC, yUnit: 'dBV' }), []);
  });
});

describe('the moved callouts after their reducer left the first load (U8d-1)', () => {
  it('labelEdit moves and resets a callout as one entry each, and the notes and labels live side by side', () => {
    let s = reduceFft(createFftState(), noteAdd(box(1, 1)));
    s = reduceFft(s, labelEdit({ type: 'label', tab: 'spectrum', id: 'H3', at: [10, -40] }));
    assert.deepEqual(labelOf(s), { key: 'fft.undo.labelMove', params: { name: 'H3' } });
    assert.deepEqual(s.history.present.labels, { spectrum: { H3: [10, -40] } });
    assert.equal(notesOf(s)!.length, 1);
    s = reduceFft(s, labelEdit({ type: 'labels', label: { key: 'fft.undo.labelsReset' } }));
    assert.ok(!('labels' in s.history.present));
    assert.equal(s.history.past.length, 3);
  });
});
