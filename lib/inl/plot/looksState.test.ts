// Step P5a of docs/inl-dnl/milestones-4.md (D53): a trace's looks in the `plots` state: the setters, the looks' kind
// `*` merged under a kind's own, the session's `plots`, the kept looks with their caps, the link unchanged by them, a
// bad stored look losing only its bad fields, old sessions and kept records byte for byte, a log's colour as a palette
// index or a hex colour, and the undo labels in English and Norwegian.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linkHash, parseLinkHash, parseSession, sessionText, type SessionV1 } from '../export/session';
import { en } from '../../ui/i18n/inlLooks';
import { nb } from '../../ui/i18n/inlLooksNb';
import {
  ALL_KINDS, EMPTY_PLOTS, LOOKS_MAX_CHARS, looksText, parseLooksText, plotUndoLabel, readLooks, setColour, setHidden,
  setLegend, styleOf, type PlotChange, type PlotsState,
} from './plotState';
import { linkPlots, withLinkLooks } from './plotForms';
import { resetTrace, setDash, setLabel, setMarker, setMarkerSize, setOpacity, setWidth } from './lookSetters';

const STAGES = { limits: { inl: 0.5, dnl: 0.15 } } as unknown as SessionV1['edit']['stages'];
const EDIT = { edits: [], names: {}, colours: { 'log:A': 2 }, pairs: [], clocks: {}, dismissed: [], selections: {}, flagsIn: false, stages: STAGES, visitEdits: {} } as unknown as SessionV1['edit'];
const base = (): Omit<SessionV1, 'kind' | 'v'> => ({ saved: '2026-12-09T10:00:00.000Z', files: [{ name: 'A0.CSV', bytes: 100 }], logs: [{ id: 'log:A', name: 'A', parts: ['A0.CSV:100:5'] }], edit: EDIT, view: { source: 'log:A', pick: 3 } });
/** A session as a file holds it (read once, so the stages carry every default) and its text. */
function saved(s: Omit<SessionV1, 'kind' | 'v'>): string {
  const r = parseSession(sessionText(s));
  assert.ok(r.ok);
  return sessionText(r.value);
}

function looked(): PlotsState {
  let p: PlotsState = EMPTY_PLOTS;
  p = setHidden(p, 'inl', 'band', true);
  p = setColour(p, 'inl', 'inl', '#e11d48');
  p = setWidth(p, 'inl', 'inl', 2.5);
  p = setDash(p, 'inl', 'limit', 'dotted');
  p = setMarker(p, 'inl', 'inl', 'square');
  p = setMarkerSize(p, 'inl', 'inl', 4);
  p = setOpacity(p, 'dnl', 'dnl', 0.6);
  p = setLabel(p, 'dnl', 'dnl', '  My DNL ');
  p = setWidth(p, ALL_KINDS, 'log:log:A', 3);
  p = setMarker(p, ALL_KINDS, 'log:log:A', 'diamond');
  p = setLegend(p, 'inl', { corner: 'bl' });
  return p;
}

test('setters: each look set, clamped, taken away with null, and a value that is not allowed changes nothing', () => {
  const p = looked();
  assert.deepEqual(p.looks.inl.traces, { band: { hidden: true }, inl: { colour: '#e11d48', width: 2.5, marker: 'square', markerSize: 4 }, limit: { dash: 'dotted' } });
  assert.deepEqual(p.looks.dnl.traces.dnl, { opacity: 0.6, label: 'My DNL' }, 'the name trimmed');
  assert.equal(setWidth(p, 'inl', 'inl', 99).looks.inl.traces.inl.width, 6);
  assert.equal(setWidth(p, 'inl', 'inl', 0).looks.inl.traces.inl.width, 0.5);
  assert.equal(setMarkerSize(p, 'inl', 'inl', 1).looks.inl.traces.inl.markerSize, 2);
  assert.equal(setOpacity(p, 'dnl', 'dnl', 0).looks.dnl.traces.dnl.opacity, 0.1);
  assert.equal(setOpacity(p, 'dnl', 'dnl', 1).looks.dnl.traces.dnl.opacity, undefined, 'fully opaque is its own look');
  assert.equal(setLabel(p, 'dnl', 'dnl', 'x'.repeat(200)).looks.dnl.traces.dnl.label, 'x'.repeat(80));
  assert.equal(setLabel(p, 'dnl', 'dnl', '   ').looks.dnl.traces.dnl.label, undefined);
  for (const same of [setWidth(p, 'inl', 'inl', NaN), setMarkerSize(p, 'inl', 'inl', Infinity), setOpacity(p, 'inl', 'inl', NaN), setDash(p, 'inl', 'inl', 'wavy' as never), setMarker(p, 'inl', 'inl', 'star' as never), setLabel(p, 'inl', 'inl', 'a\u0007b')]) assert.equal(same, p);
  const cleared = setMarkerSize(setMarker(setWidth(setColour(p, 'inl', 'inl', null), 'inl', 'inl', null), 'inl', 'inl', null), 'inl', 'inl', null);
  assert.equal(cleared.looks.inl.traces.inl, undefined, 'nothing left: the trace is gone from the look');
  const reset = resetTrace(setHidden(p, 'inl', 'inl', true), 'inl', 'inl');
  assert.deepEqual(reset.looks.inl.traces.inl, { hidden: true }, 'a reset keeps it hidden');
  assert.equal(resetTrace(p, 'dnl', 'dnl').looks.dnl, undefined);
  assert.deepEqual(setHidden(p, 'inl', 'inl', true).looks.inl.traces.inl, { hidden: true, colour: '#e11d48', width: 2.5, marker: 'square', markerSize: 4 }, 'hiding keeps the looks');
});

test('the looks\' kind *: a log\'s looks in every chart, a kind\'s own over them field by field', () => {
  let p = looked();
  assert.deepEqual(styleOf(p, 'dnl').traces['log:log:A'], { width: 3, marker: 'diamond' });
  p = setMarker(p, 'inl', 'log:log:A', 'cross');
  p = setColour(p, 'inl', 'log:log:A', '#00ff00');
  assert.deepEqual(styleOf(p, 'inl').traces['log:log:A'], { width: 3, marker: 'cross', colour: '#00ff00' }, 'only in this chart');
  assert.deepEqual(styleOf(p, 'dnl').traces['log:log:A'], { width: 3, marker: 'diamond' }, 'the others keep the log\'s look');
  assert.deepEqual(styleOf(p, ALL_KINDS).traces, { 'log:log:A': { width: 3, marker: 'diamond' } });
  assert.deepEqual(styleOf(EMPTY_PLOTS, 'inl'), { traces: {} });
});

test('forms: the session\'s plots and the kept looks keep the looks; the link is the same text without them', () => {
  const p = looked();
  const text = saved({ ...base(), plots: p });
  const r = parseSession(text);
  assert.ok(r.ok);
  assert.deepEqual(r.value.plots!.looks, p.looks);
  assert.equal(sessionText(r.value), text, 'written again byte for byte');
  const kept = looksText(p.looks);
  assert.deepEqual(parseLooksText(kept), p.looks);
  assert.equal(looksText(parseLooksText(kept)!), kept);
  assert.equal(parseLooksText('x'.repeat(LOOKS_MAX_CHARS + 1)), null, 'the kept text\'s cap');
  // The link: hidden and colours only, the same text with or without the new looks, and no `*`.
  let plain = EMPTY_PLOTS;
  plain = setHidden(plain, 'inl', 'band', true);
  plain = setColour(plain, 'inl', 'inl', '#e11d48');
  assert.deepEqual(linkPlots(p.looks), linkPlots(plain.looks));
  assert.equal(linkHash({ stages: STAGES, flagsIn: false, looks: p.looks }), linkHash({ stages: STAGES, flagsIn: false, looks: plain.looks }));
  const back = parseLinkHash(linkHash({ stages: STAGES, flagsIn: false, looks: p.looks })!);
  assert.ok(back && back.ok);
  // A link's looks put over the visitor's keep the looks a link does not carry.
  const over = withLinkLooks(p.looks, { inl: { traces: { inl: { colour: '#0000ff' } } } });
  assert.deepEqual(over.inl.traces, { inl: { colour: '#0000ff', width: 2.5, marker: 'square', markerSize: 4 }, limit: { dash: 'dotted' } });
  assert.deepEqual(over.inl.legend, { corner: 'bl' });
  assert.deepEqual(over[ALL_KINDS], p.looks[ALL_KINDS]);
});

test('a bad stored look loses only its bad fields', () => {
  const got = readLooks({
    inl: { traces: {
      inl: { width: 99, dash: 'wavy', marker: 'circle', markerSize: 1, opacity: 0.5, label: 'ok', colour: 'red;}' },
      band: { hidden: true, width: '2', opacity: 0, label: 'bad\nname' },
      limit: { width: 1.5, dash: 'dashdot', markerSize: 12, opacity: 1, label: '' },
      bars: { width: -1, marker: 7 },
    } },
    '*': { traces: { 'log:log:A': { width: 0.5, marker: 'none', label: 'x'.repeat(81) } } },
    '**': { traces: { a: { width: 2 } } },
  });
  assert.deepEqual(got, {
    inl: { traces: { inl: { marker: 'circle', opacity: 0.5, label: 'ok' }, band: { hidden: true }, limit: { width: 1.5, dash: 'dashdot', markerSize: 12 } } },
    '*': { traces: { 'log:log:A': { width: 0.5, marker: 'none' } } },
  });
  // In a session file the same: the file is read and the good fields kept.
  const o = JSON.parse(sessionText({ ...base(), plots: looked() }));
  o.plots.looks.inl.traces.inl.width = 'wide';
  o.plots.looks.inl.traces.inl.marker = 'star';
  const r = parseSession(JSON.stringify(o));
  assert.ok(r.ok);
  assert.deepEqual(r.value.plots!.looks.inl.traces.inl, { colour: '#e11d48', markerSize: 4 });
});

test('old files: a session and a kept record written before P5a read and write byte for byte', () => {
  const oldKept = '{"v":1,"looks":{"inl":{"traces":{"band":{"hidden":true},"inl":{"colour":"#E11D48"}},"legend":{"corner":"bl"}},"sweep":{"traces":{"p":{"shown":true}}}}}';
  assert.equal(looksText(parseLooksText(oldKept)!), oldKept);
  let old = EMPTY_PLOTS;
  old = setHidden(old, 'inl', 'band', true);
  old = setColour(old, 'compare', 'log:log:B', 'rgb(10, 20, 30)');
  old = setLegend(old, 'adc-hist', { fx: 0.25, fy: 1 });
  const text = saved({ ...base(), plots: old });
  assert.ok(!/width|dash|marker|opacity|label|"\*"/.test(text), 'no new field written for an old look');
  const r = parseSession(text);
  assert.ok(r.ok);
  assert.equal(sessionText(r.value), text);
  assert.equal(r.value.edit.colours['log:A'], 2, 'a palette index as before');
});

test('a log\'s colour: a palette index or a hex colour; anything else refuses the file as before', () => {
  const withColour = (c: unknown) => {
    const o = JSON.parse(sessionText(base()));
    o.edit.colours = { 'log:A': c };
    return parseSession(JSON.stringify(o));
  };
  for (const c of ['#a1B2c3', '#abc', '#11223344', 0, 63]) {
    const r = withColour(c);
    assert.ok(r.ok, `${c}`);
    assert.equal(r.value.edit.colours['log:A'], c);
    assert.equal(sessionText(r.value), saved({ ...base(), edit: { ...EDIT, colours: { 'log:A': c as string } } }));
  }
  for (const c of ['red', '#12345', 64, -1, 1.5, null]) assert.equal(withColour(c).ok, false, `${c}`);
});

test('undo labels of the looks in English and Norwegian', () => {
  const words = (dict: Record<string, string>) => (key: string, vars?: Record<string, string | number>) => {
    const s = dict[key];
    assert.ok(s, `${key} has words`);
    return s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k]));
  };
  const kinds: PlotChange['kind'][] = ['width', 'dash', 'marker', 'opacity', 'label', 'resetTrace'];
  const seen = new Set<string>();
  for (const k of kinds) {
    const e = plotUndoLabel({ kind: k, name: 'INL' } as PlotChange, words(en));
    const n = plotUndoLabel({ kind: k, name: 'INL' } as PlotChange, words(nb));
    assert.ok(e.includes('INL') && n.includes('INL') && e !== n, `${k}: ${e} / ${n}`);
    seen.add(e);
  }
  assert.equal(seen.size, kinds.length, 'one label per change');
});
