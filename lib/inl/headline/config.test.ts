// Step H1 of docs/inl-dnl/milestones-3.md (D41, D43): the headline's presets and `presetOf`, the edits with one undo
// entry each (none when nothing changes), and the stored forms: the kept record `inl.headline.v1`, the session's
// optional `headline` (older files read and written byte for byte) and bad input dropped part by part, named.
import assert from 'node:assert/strict';
import test from 'node:test';
import { TRANSLATIONS, type Locale } from '../../ui/translations';
import { parseSession, sessionHead, sessionText, type SessionV1 } from '../export/session';
import { keptHeadline, setKeptHeadline } from '../memory/prefs';
import type { InlEditState } from '../../../components/Inl/useInlSession';
import { EMPTY_STAGES } from '../../../components/Inl/stageEdit';
import {
  autoHead, DEFAULT_HEAD, FIG_IDS, FIGS, HEAD_LIMITS, headKeptText, INL_HEADLINE_KEY, limitText, parseHeadKept, plainHead, presetOf, PRESETS,
  sanitize, unitsOf, type HeadDoc, type HeadEdit, type HeadWords,
} from './config';
import { headlineJson, readHeadline, withSources } from './headSession';
import { editHead, figOf, headUndoLabel, shownTiles } from './edit';

const words = (loc: Locale): HeadWords => (k, v) => {
  const raw = (TRANSLATIONS[loc] as Record<string, string>)[k] ?? k;
  return v ? raw.replace(/\{(\w+)\}/g, (m, n: string) => (n in v ? String(v[n]) : m)) : raw;
};
const isWords = (s: string | null): boolean => !!s && !/\binl\.|\{\w+\}/.test(s);
const doc = (figs: readonly string[], more: Partial<HeadDoc> = {}): HeadDoc => ({ v: 1, tiles: figs.map((fig) => ({ fig: fig as HeadDoc['tiles'][number]['fig'] })), ...more });

test('the three presets hold exactly D41\'s figures and presetOf names them; an edit gives Custom, an edit back the preset', () => {
  assert.deepEqual(PRESETS.dac, ['inl', 'dnl', 'mono', 'missing', 'offset', 'gain']);
  // D47 (H1b): ADC static gains the gain error as its sixth tile.
  assert.deepEqual(PRESETS.adc, ['dnl', 'inl', 'missing', 'rms', 'offset', 'gain']);
  assert.deepEqual(PRESETS.production, ['limits', 'inl', 'dnl', 'missing', 'mono']);
  assert.equal(FIG_IDS.length, 23);
  assert.equal(FIG_IDS.filter((f) => FIGS[f].dac).length, 16);
  assert.equal(FIG_IDS.filter((f) => FIGS[f].adc).length, 14);
  for (const p of ['dac', 'adc', 'production'] as const) assert.equal(presetOf(doc(PRESETS[p]).tiles), p);
  assert.equal(presetOf(DEFAULT_HEAD.tiles), 'dac');
  let d = editHead(DEFAULT_HEAD, { kind: 'remove', fig: 'offset' });
  assert.equal(presetOf(d.tiles), 'custom');
  d = editHead(d, { kind: 'add', fig: 'offset', at: 4 });
  assert.equal(presetOf(d.tiles), 'dac');
  d = editHead(d, { kind: 'move', fig: 'gain', to: 0 });
  assert.equal(presetOf(d.tiles), 'custom');
  d = editHead(d, { kind: 'move', fig: 'gain', to: 5 });
  assert.equal(presetOf(d.tiles), 'dac');
  d = editHead(d, { kind: 'unit', fig: 'offset', unit: 'pctfs' });
  assert.equal(presetOf(d.tiles), 'custom', 'a unit counts');
  d = editHead(d, { kind: 'unit', fig: 'offset', unit: 'lsb' });
  assert.equal(presetOf(d.tiles), 'dac');
  assert.equal(d.tiles[4].unit, undefined, 'the row\'s own unit is not stored');
  d = editHead(d, { kind: 'limit', fig: 'gain', limit: { hi: 0.5, unit: 'lsb' } });
  assert.equal(presetOf(d.tiles), 'dac', 'limits do not count');
  // A preset keeps the limits of the figures it keeps.
  const prod = editHead(d, { kind: 'preset', preset: 'production' });
  assert.equal(presetOf(prod.tiles), 'production');
  assert.equal(editHead(prod, { kind: 'preset', preset: 'dac' }).tiles[5].limit, undefined);
  const back = editHead(editHead(d, { kind: 'preset', preset: 'adc' }), { kind: 'preset', preset: 'dac' });
  assert.deepEqual(back.tiles.map((q) => q.fig), PRESETS.dac);
});

test('every edit is one undo step with its words in EN and NB; none when nothing changes, none for collapse and meter', () => {
  const base: HeadDoc = { v: 1, tiles: [...DEFAULT_HEAD.tiles, { fig: 'rms', limit: { hi: 0.1, unit: 'lsb' } }] };
  const changes: [HeadEdit, string][] = [
    [{ kind: 'add', fig: 'lsb' }, 'Headline: add LSB'],
    [{ kind: 'remove', fig: 'offset' }, 'Headline: remove Offset'],
    [{ kind: 'move', fig: 'missing', to: 0 }, 'Headline: move Missing codes'],
    [{ kind: 'unit', fig: 'offset', unit: 'pctfs' }, 'Headline: Offset in % FS'],
    [{ kind: 'preset', preset: 'production' }, 'Headline: Production'],
    [{ kind: 'limit', fig: 'gain', limit: { hi: 0.5, unit: 'lsb' } }, 'Headline: limit Gain error ≤ 0.5 LSB'],
    [{ kind: 'limit', fig: 'offset', limit: { lo: -1, hi: 1, unit: 'pctfs' } }, 'Headline: limit Offset −1 … 1 % FS'],
    [{ kind: 'limit', fig: 'mono', limit: { mono: true } }, 'Headline: limit Monotonic must be monotonic'],
    [{ kind: 'limit', fig: 'rms', limit: null }, 'Headline: no limit on RMS DNL'],
    [{ kind: 'reference', ref: 'B' }, 'Headline: compare with B'],
  ];
  for (const [e, label] of changes) {
    const next = editHead(base, e);
    assert.notEqual(next, base, e.kind);
    assert.equal(headUndoLabel(e, words('en')), label);
    const nb = headUndoLabel(e, words('nb'))!;
    assert.ok(isWords(nb) && nb.startsWith('Nøkkeltall:'), nb);
  }
  const ref = editHead(base, { kind: 'reference', ref: 'B' });
  assert.equal(headUndoLabel({ kind: 'reference', ref: null }, words('en')), 'Headline: no comparison');
  assert.equal(editHead(ref, { kind: 'reference', ref: null }).reference, undefined);
  const same: HeadEdit[] = [
    { kind: 'add', fig: 'inl' }, { kind: 'remove', fig: 'lsb' }, { kind: 'move', fig: 'inl', to: 0 }, { kind: 'move', fig: 'lsb', to: 2 },
    { kind: 'unit', fig: 'offset', unit: 'lsb' }, { kind: 'unit', fig: 'mono', unit: 'lsb' }, { kind: 'unit', fig: 'gain', unit: 'v' },
    { kind: 'limit', fig: 'rms', limit: { hi: 0.1, unit: 'lsb' } }, { kind: 'limit', fig: 'gain', limit: null },
    // INL and DNL limits are the Inspector's (D44); a bound the figure cannot have; lo above hi; a unit it has not.
    { kind: 'limit', fig: 'inl', limit: { hi: 0.5, unit: 'lsb' } }, { kind: 'limit', fig: 'rms', limit: { lo: 0, unit: 'lsb' } },
    { kind: 'limit', fig: 'offset', limit: { lo: 2, hi: 1, unit: 'lsb' } }, { kind: 'limit', fig: 'gain', limit: { hi: 1, unit: 'v' } },
    { kind: 'limit', fig: 'gain', limit: { hi: Infinity, unit: 'lsb' } }, { kind: 'reference', ref: '' }, { kind: 'reference', ref: 'a\nb' },
    { kind: 'reference', ref: 'x'.repeat(161) }, { kind: 'reference', ref: null }, { kind: 'collapse', on: false }, { kind: 'meter', on: false },
  ];
  for (const e of same) assert.equal(editHead(base, e), base, JSON.stringify(e));
  assert.equal(editHead(DEFAULT_HEAD, { kind: 'preset', preset: 'auto' }), DEFAULT_HEAD, 'by source, as it already is');
  const chosen = editHead(DEFAULT_HEAD, { kind: 'preset', preset: 'dac' });
  assert.equal(editHead(chosen, { kind: 'preset', preset: 'dac' }), chosen, 'the preset it already is');
  // Collapse and the meter view are views: they change the doc but make no undo entry.
  for (const e of [{ kind: 'collapse', on: true }, { kind: 'meter', on: true }] as HeadEdit[]) {
    assert.notEqual(editHead(base, e), base);
    assert.equal(headUndoLabel(e, words('en')), null);
  }
  assert.deepEqual(editHead(editHead(base, { kind: 'collapse', on: true }), { kind: 'collapse', on: false }), base);
  // Every figure at most once: with all 23 shown, adding any is no change.
  const full: HeadDoc = { v: 1, tiles: FIG_IDS.map((fig) => ({ fig })) };
  for (const f of FIG_IDS) assert.equal(editHead(full, { kind: 'add', fig: f }), full);
  for (const f of FIG_IDS) assert.ok(isWords(words('nb')(`inl.head.fig.${f}`)));
});

test('limits in words; every figure\'s units start with the row\'s own', () => {
  const t = words('en');
  assert.equal(limitText({ hi: 0.5, unit: 'lsb' }, t), '≤ 0.5 LSB');
  assert.equal(limitText({ lo: 9, unit: 'bits' }, t), '≥ 9 bits');
  assert.equal(limitText({ hi: 0, unit: 'n' }, t), '≤ 0');
  assert.equal(limitText({ lo: -0.002, hi: 0.002, unit: 'v' }, t), '−0.002 … 0.002 V');
  assert.equal(limitText({ mono: true }, words('nb')), 'må være monoton');
  assert.deepEqual(unitsOf('inl', 'dac'), ['lsb', 'v']);
  assert.deepEqual(unitsOf('offset'), ['lsb', 'pctfs', 'v']);
  assert.deepEqual(unitsOf('mono'), []);
});

test('a stored doc loses only its bad parts, each named; no object or another version loses it all', () => {
  const r = sanitize({
    v: 1,
    tiles: [{ fig: 'inl', unit: 'v' }, { fig: 'nope' }, { fig: 'inl' }, 'x', { fig: 'gain', unit: 'bits', limit: { hi: 0.5, unit: 'lsb' } }, { fig: 'rms', limit: { lo: 3, unit: 'lsb' } },
      { fig: 'offset', unit: 'lsb', limit: { lo: 1, hi: 0, unit: 'lsb' } }, { fig: 'dnl', limit: { hi: 1, unit: 'lsb' } }, { fig: 'mono', limit: { mono: true } }],
    collapsed: 'yes', meter: true, reference: 'B\u0007', extra: 1,
  }, 'headline');
  assert.deepEqual(r.doc, { v: 1, tiles: [{ fig: 'inl', unit: 'v' }, { fig: 'gain', limit: { hi: 0.5, unit: 'lsb' } }, { fig: 'rms' }, { fig: 'offset' }, { fig: 'dnl' }, { fig: 'mono', limit: { mono: true } }], meter: true });
  assert.deepEqual(r.dropped, [
    'headline.tiles[1]', 'headline.tiles[2]', 'headline.tiles[3]', 'headline.tiles[4].unit', 'headline.tiles[5].limit', 'headline.tiles[6].limit', 'headline.tiles[7].limit',
    'headline.collapsed', 'headline.reference',
  ]);
  assert.deepEqual(sanitize({ v: 2, tiles: [] }, 'headline'), { doc: null, dropped: ['headline.v'] });
  assert.deepEqual(sanitize([1], 'headline'), { doc: null, dropped: ['headline'] });
  const noTiles = sanitize({ v: 1, tiles: 'x' }, 'h');
  assert.deepEqual(noTiles.doc!.tiles, DEFAULT_HEAD.tiles);
  assert.deepEqual(noTiles.dropped, ['h.tiles']);
  const many = sanitize({ v: 1, tiles: [...FIG_IDS, ...FIG_IDS].map((fig) => ({ fig })) }, 'h');
  assert.equal(many.doc!.tiles.length, 23, 'no repeats');
  assert.ok(HEAD_LIMITS.tiles >= FIG_IDS.length);
});

test('the kept record inl.headline.v1: tiles, collapsed and meter, never the reference; damaged records are removed', () => {
  const d: HeadDoc = { v: 1, tiles: [{ fig: 'dnl' }, { fig: 'offset', unit: 'pctfs', limit: { lo: -1, hi: 1, unit: 'pctfs' } }], collapsed: true, reference: 'B' };
  const text = headKeptText(d);
  assert.equal(text, '{"v":1,"tiles":[{"fig":"dnl"},{"fig":"offset","unit":"pctfs","limit":{"lo":-1,"hi":1,"unit":"pctfs"}}],"collapsed":true}');
  assert.deepEqual(parseHeadKept(text), { doc: { v: 1, tiles: d.tiles, collapsed: true }, dropped: [], remove: false });
  assert.equal(parseHeadKept(JSON.stringify({ ...JSON.parse(text), reference: 'B' })).doc.reference, undefined);
  assert.deepEqual(parseHeadKept(null), { doc: DEFAULT_HEAD, dropped: [], remove: false });
  for (const bad of ['{', '[]', '{"v":2,"tiles":[]}', 'x'.repeat(HEAD_LIMITS.keptChars + 1)]) assert.equal(parseHeadKept(bad).remove, true, bad.slice(0, 20));
  assert.deepEqual(parseHeadKept('{"v":1,"tiles":[{"fig":"inl","unit":"pctfs"}]}').dropped, [`${INL_HEADLINE_KEY}.tiles[0].unit`]);

  // Through memory/prefs.ts on a stand-in localStorage.
  const store = new Map<string, string>();
  (globalThis as { window?: unknown }).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } };
  try {
    assert.deepEqual(keptHeadline(), { doc: DEFAULT_HEAD, dropped: [] });
    assert.equal(setKeptHeadline(d), 'ok');
    assert.equal(store.get(INL_HEADLINE_KEY), text);
    assert.deepEqual(keptHeadline().doc, { v: 1, tiles: d.tiles, collapsed: true });
    assert.equal(setKeptHeadline({ ...DEFAULT_HEAD, reference: 'B' }), 'ok');
    assert.equal(store.has(INL_HEADLINE_KEY), false, 'plain DAC static removes the record');
    store.set(INL_HEADLINE_KEY, '{"v":7}');
    assert.deepEqual(keptHeadline(), { doc: DEFAULT_HEAD, dropped: [`${INL_HEADLINE_KEY}.v`] });
    assert.equal(store.has(INL_HEADLINE_KEY), false, 'another version is removed');
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

const EDIT: InlEditState = {
  edits: [], names: {}, colours: {}, pairs: [{ p: 'log:A', n: 'log:B' }], clocks: {}, dismissed: [], selections: {}, flagsIn: true, stages: EMPTY_STAGES, visitEdits: {},
};
const session = (headline?: HeadDoc): Omit<SessionV1, 'kind' | 'v'> => ({
  saved: '2026-12-09T10:00:00.000Z', files: [{ name: 'A0.CSV', bytes: 100 }], logs: [{ id: 'log:A', name: 'A', parts: ['A0.CSV:100:5'] }], edit: EDIT, view: { source: 'pair', pick: null },
  ...(headline ? { headline } : {}),
});

test('the session\'s headline: written only when not plain DAC static, older files read and written byte for byte', () => {
  const old = sessionText(session());
  assert.equal(old.includes('headline'), false);
  for (const plain of [DEFAULT_HEAD, doc(PRESETS.dac)]) assert.equal(sessionText(session(plain)), old, 'plain DAC static is not written');
  const r = parseSession(old);
  assert.ok(r.ok);
  assert.equal('headline' in r.value, false);
  assert.equal(r.dropped, undefined);
  assert.equal(sessionText(r.value), old, 'an older file writes back byte for byte');

  for (const h of [doc(PRESETS.adc), { ...DEFAULT_HEAD, collapsed: true }, { ...DEFAULT_HEAD, reference: 'log:B' }, { v: 1, tiles: [{ fig: 'gain', limit: { hi: 0.5, unit: 'lsb' } }] } as HeadDoc]) {
    assert.equal(plainHead(h), false);
    const text = sessionText(session(h));
    const back = parseSession(text);
    assert.ok(back.ok);
    assert.deepEqual(back.value.headline, h);
    assert.equal(sessionText(back.value), text);
  }
  // A bad part is dropped and named; the file still opens.
  const bad = JSON.parse(sessionText(session(doc(PRESETS.adc))));
  bad.headline.tiles.push({ fig: 'zzz' });
  bad.headline.reference = 7;
  const b = parseSession(JSON.stringify(bad));
  assert.ok(b.ok);
  assert.deepEqual(b.value.headline, doc(PRESETS.adc));
  assert.deepEqual(b.dropped, [`headline.tiles[${PRESETS.adc.length}]`, 'headline.reference']);
  bad.headline = { v: 3 };
  const c = parseSession(JSON.stringify(bad));
  assert.ok(c.ok);
  assert.equal(c.value.headline, undefined);
  assert.deepEqual(c.dropped, ['headline.v']);
  assert.deepEqual(readHeadline(undefined), { dropped: [] });
  assert.equal(headlineJson(null), undefined);
  // A reference to a source that did not open is dropped and named.
  assert.deepEqual(withSources({ ...DEFAULT_HEAD, reference: 'log:C' }, ['pair', 'log:A']), { doc: DEFAULT_HEAD, dropped: ['headline.reference'] });
  const kept = { ...DEFAULT_HEAD, reference: 'log:A' };
  assert.equal(withSources(kept, ['log:A']).doc, kept);
});

test('H2b: DAC static chosen shows as it is on an ADC log; by source it is ADC static there; both kept and in the session', () => {
  assert.equal(autoHead(DEFAULT_HEAD), true);
  const chosen = editHead(DEFAULT_HEAD, { kind: 'preset', preset: 'dac' });
  assert.equal(chosen.chosen, true);
  assert.equal(presetOf(chosen.tiles), 'dac');
  assert.equal(autoHead(chosen), false);
  assert.equal(plainHead(chosen), false, 'a chosen DAC static is written to the session');
  assert.deepEqual(shownTiles(chosen, 'adc').tiles.map((q) => q.fig), [...PRESETS.dac]);
  assert.deepEqual(shownTiles(DEFAULT_HEAD, 'adc').tiles.map((q) => q.fig), [...PRESETS.adc]);
  assert.equal(headUndoLabel({ kind: 'preset', preset: 'auto' }, words('en')), 'Headline: By source');
  const back = editHead(chosen, { kind: 'preset', preset: 'auto' });
  assert.equal(autoHead(back), true);
  assert.equal(back.chosen, undefined);
  // An edit that lands on DAC static is the visitor's own too; one that leaves it drops the mark.
  const off = editHead(DEFAULT_HEAD, { kind: 'remove', fig: 'gain' });
  assert.equal(off.chosen, undefined);
  assert.equal(editHead(off, { kind: 'add', fig: 'gain' }).chosen, true);
  assert.deepEqual(parseHeadKept(headKeptText(chosen)).doc, chosen);
  assert.deepEqual(readHeadline(JSON.parse(JSON.stringify(headlineJson(chosen)))).doc, chosen);
  assert.equal(figOf('dac', 'inl'), 'inl');
  assert.equal(figOf('adc', 'max-inl'), 'inl');
  assert.equal(figOf('adc', 'nothing'), undefined);
});

test("H2b: a session's headline for the page: tiles without views, views apart, a reference to a source not opened dropped; the edit's own head is never written in the edit", () => {
  const h: HeadDoc = { v: 1, tiles: [{ fig: 'lsb' }, { fig: 'offset', unit: 'pctfs', limit: { hi: 1, unit: 'pctfs' } }], collapsed: true, reference: 'log:Z' };
  const s = session(h);
  const r = parseSession(sessionText({ ...s, edit: { ...s.edit, head: h } as InlEditState }));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal('head' in r.value.edit, false);
  const got = sessionHead(r.value, ['pair', 'log:A']);
  assert.deepEqual(got, { head: { v: 1, tiles: h.tiles }, collapsed: true, meter: false, dropped: ['headline.reference'] });
  assert.equal(sessionHead(r.value, ['log:Z'])?.head.reference, 'log:Z');
  assert.equal(sessionHead(session() as SessionV1, ['pair']), null);
});
