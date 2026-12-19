// Step V4a of docs/inl-dnl/milestones-2.md: the `plots` state of plot/plotState.ts (D37) and its three forms. The
// session file, the settings link and the kept settings read back exactly what they wrote; old files and links read
// as before; bad entries are dropped, never thrown; undo labels in the page's words.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linkHash, LINK_MAX_CHARS, parseLinkHash, parseSession, sessionText, type SessionV1 } from '../export/session';
import { INL_PLOTS_KEY, keptLooks, setKeptLooks } from '../memory/prefs';
import { en } from '../../ui/i18n/inlPage';
import { nb } from '../../ui/i18n/inlPageNb';
import {
  EMPTY_PLOTS, LINK_PLOTS_MAX, looksText, parseLooksText, plotUndoLabel, readLooks, resetLook, setColour, setHidden,
  setLegend, styleOf, type KindLook, type PlotsState,
} from './plotState';
import { legendOf, setNotes, setPlotView } from './plotEdit';
import { linkPlots, readLinkPlots, readPlots, withLinkLooks } from './plotForms';

const STAGES = { limits: { inl: 0.5, dnl: 0.15 } } as unknown as SessionV1['edit']['stages'];
const EDIT = { edits: [], names: {}, colours: {}, pairs: [], clocks: {}, dismissed: [], selections: {}, flagsIn: false, stages: STAGES, visitEdits: {} } as unknown as SessionV1['edit'];
const base = (): Omit<SessionV1, 'kind' | 'v'> => ({ saved: '2026-12-08T10:00:00.000Z', files: [{ name: 'A0.CSV', bytes: 100 }], logs: [{ id: 'log:A', name: 'A', parts: ['A0.CSV:100:5'] }], edit: EDIT, view: { source: 'log:A', pick: 3 } });

function sample(): PlotsState {
  let p: PlotsState = EMPTY_PLOTS;
  p = setHidden(p, 'inl', 'band', true);
  p = setColour(p, 'inl', 'inl', '#E11D48');
  p = setColour(p, 'compare', 'log:log:B', 'rgb(10, 20, 30)');
  p = setHidden(p, 'compare', 'run:2', true);
  p = setLegend(p, 'inl', { corner: 'bl' });
  p = setLegend(p, 'adc-hist', { fx: 0.25, fy: 1 });
  p = setPlotView(p, 'inl:log:A', { panels: { main: { x: [10, 20] }, res: { y: [-1, 1] } } });
  p = setPlotView(p, 'overview:pair', { panels: { time: { x: [1.7e12, 1.7e12 + 3600e3] } } });
  p = setNotes(p, 'inl:log:A', [{ id: 'n1', kind: 'textbox', x: 12, y: 0.1, text: 'look here', subplot: 'main', color: '', yAxis: 'left' }]);
  return p;
}

test('state changes: hide, colour, legend, reset; empty looks removed', () => {
  const p = sample();
  assert.deepEqual(styleOf(p, 'inl'), { traces: { band: { hidden: true }, inl: { colour: '#E11D48' } } });
  assert.deepEqual(legendOf(p, 'inl'), { corner: 'bl' });
  assert.deepEqual(styleOf(p, 'dnl'), { traces: {} });
  const shown = setHidden(p, 'inl', 'band', false);
  assert.deepEqual(styleOf(shown, 'inl').traces, { inl: { colour: '#E11D48' } });
  const own = setColour(shown, 'inl', 'inl', null);
  assert.deepEqual(own.looks.inl, { traces: {}, legend: { corner: 'bl' } });
  assert.equal(setLegend(own, 'inl', null).looks.inl, undefined, 'nothing left: the kind is removed');
  assert.equal(setColour(p, 'inl', 'inl', 'url(javascript:x)'), p, 'a colour not allowed changes nothing');
  assert.equal(setColour(p, 'inl', 'inl', '"/><script>'), p);
  assert.equal(resetLook(p, 'compare').looks.compare, undefined);
  assert.deepEqual(setLegend(p, 'dnl', { fx: 2, fy: 0 }).looks.dnl, undefined, 'a bad place is not kept');
  assert.equal(setPlotView(p, 'inl:log:A', { panels: {} }).views['inl:log:A'], undefined);
  assert.equal(setNotes(p, 'inl:log:A', []).notes['inl:log:A'], undefined);
});

test('V6a: a trace hidden by default kept as shown once shown, hidden again by removing it; kept and read back', () => {
  const on = setHidden(EMPTY_PLOTS, 'sweep', 'p', false, true);
  assert.deepEqual(styleOf(on, 'sweep').traces, { p: { shown: true } });
  const coloured = setColour(on, 'sweep', 'p', '#123456');
  assert.deepEqual(coloured.looks.sweep.traces.p, { shown: true, colour: '#123456' });
  assert.equal(setHidden(on, 'sweep', 'p', true, true).looks.sweep, undefined, 'hidden again: nothing left');
  assert.deepEqual(setHidden(on, 'sweep', 'p', true).looks.sweep.traces.p, { hidden: true }, 'an ordinary hide drops shown');
  assert.deepEqual(parseLooksText(looksText(coloured.looks)), coloured.looks);
  assert.deepEqual(readLooks({ sweep: { traces: { p: { shown: true, hidden: true }, n: { shown: 'yes' } } } }), { sweep: { traces: { p: { hidden: true } } } });
  // K12 (BL435): the link carries `shown` too (it read as hidden-by-default before).
  assert.deepEqual(linkPlots(on.looks), { sweep: { s: ['p'] } });
  assert.deepEqual(readLinkPlots(linkPlots(coloured.looks)), { sweep: { traces: { p: { shown: true, colour: '#123456' } } } });
});

test('session file: plots read back exactly; an old file reads as before; bad entries dropped, not refused', () => {
  const p = sample();
  const text = sessionText({ ...base(), plots: p });
  const r = parseSession(text);
  assert.ok(r.ok);
  assert.deepEqual(r.value.plots, p);
  // An old file (written without plots, as every file before V4a) reads exactly as before, with no plots key.
  const oldText = sessionText(base());
  assert.equal(JSON.parse(oldText).plots, undefined, 'nothing set: nothing written');
  assert.equal(sessionText({ ...base(), plots: EMPTY_PLOTS }), oldText);
  const old = parseSession(oldText);
  assert.ok(old.ok);
  assert.equal('plots' in old.value, false);
  const { plots: _p, ...rest } = r.value;
  void _p;
  assert.deepEqual(rest, old.value);
  // Bad entries are dropped one by one; the file is still read.
  const o = JSON.parse(text);
  o.plots.views['inl:log:A'].panels.main.x = [20, 10];
  o.plots.views['no kind'] = { panels: { main: { x: [0, 1] } } };
  o.plots.views['inl:log:Z'] = { panels: { main: { y: [0, 'x'] } } };
  o.plots.looks.inl.traces.inl.colour = 'red;}';
  o.plots.looks.inl.traces['bad\nid'] = { hidden: true };
  o.plots.looks.inl.legend = { corner: 'middle' };
  o.plots.looks.BAD = { traces: { a: { hidden: true } } };
  o.plots.notes['inl:log:A'].push('text', { kind: 3 }, { kind: 'arrow', huge: 'x'.repeat(5000) });
  o.plots.extra = 1;
  const b = parseSession(JSON.stringify(o));
  assert.ok(b.ok);
  assert.deepEqual(b.value.plots!.views, { 'inl:log:A': { panels: { res: { y: [-1, 1] } } }, 'overview:pair': p.views['overview:pair'] });
  assert.deepEqual(b.value.plots!.looks.inl, { traces: { band: { hidden: true } } });
  assert.equal(b.value.plots!.looks.BAD, undefined);
  assert.deepEqual(b.value.plots!.notes, p.notes);
  for (const junk of [null, 3, 'x', [], { views: 'x', looks: [], notes: 7 }]) {
    const j = JSON.parse(oldText);
    j.plots = junk;
    const rj = parseSession(JSON.stringify(j));
    assert.ok(rj.ok && !('plots' in rj.value), `plots ${JSON.stringify(junk)} dropped`);
  }
  // Bounded: at most 128 chart keys, 64 traces per kind.
  const many: Record<string, unknown> = {};
  for (let i = 0; i < 300; i++) many[`inl:log:${i}`] = { panels: { main: { x: [0, 1] } } };
  const traces: Record<string, unknown> = {};
  for (let i = 0; i < 300; i++) traces[`run:${i}`] = { hidden: true };
  const big = readPlots({ views: many, looks: { inl: { traces } } })!;
  assert.equal(Object.keys(big.views).length, 128);
  assert.equal(Object.keys(big.looks.inl.traces).length, 64);
});

test('settings link: hidden and colours per kind read back; no log names, no legend; an old link reads as before', () => {
  const p = sample();
  const hash = linkHash({ stages: STAGES, flagsIn: true, looks: p.looks as Record<string, KindLook> })!;
  assert.ok(hash.length < LINK_MAX_CHARS);
  const json = Buffer.from(hash.slice(5).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.equal(/log:B|legend|bl/.test(json), false, json);
  const r = parseLinkHash(hash);
  assert.ok(r && r.ok);
  const want = { inl: { traces: { band: { hidden: true }, inl: { colour: '#e11d48' } } }, compare: { traces: { 'run:2': { hidden: true } } } };
  assert.deepEqual(r.value.looks, want);
  assert.deepEqual(readLinkPlots(linkPlots(want)), want, 'the short form reads back what it wrote');
  // An old link (no `p`) reads exactly as before.
  const old = linkHash({ stages: STAGES, flagsIn: true })!;
  assert.equal(linkHash({ stages: STAGES, flagsIn: true, looks: {} }), old);
  const ro = parseLinkHash(old);
  assert.ok(ro && ro.ok);
  assert.deepEqual(ro.value, { stages: (r.value as { stages: unknown }).stages, flagsIn: true });
  // Bad entries dropped, the settings still read.
  const enc = (o: unknown) => '#inl=' + Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const bad = parseLinkHash(enc({ v: 1, stages: {}, flagsIn: false, p: { inl: { h: ['band', 'log:x', 7], c: { inl: 'zzz', dnl: 'abc' } }, 'B A D': { h: ['x'] } } }));
  assert.ok(bad && bad.ok);
  assert.deepEqual(bad.value.looks, { inl: { traces: { band: { hidden: true }, dnl: { colour: '#abc' } } } });
  const junk = parseLinkHash(enc({ v: 1, stages: {}, flagsIn: false, p: 'x' }));
  assert.ok(junk && junk.ok && !('looks' in junk.value));
  // Too many looks for the short form: the link is today's without them.
  const huge: Record<string, KindLook> = {};
  for (let k = 0; k < 40; k++) huge[`kind${k}`] = { traces: { inl: { hidden: true }, band: { colour: '#123456' } } };
  assert.equal(linkPlots(huge), undefined);
  assert.ok(JSON.stringify(linkPlots(p.looks)).length <= LINK_PLOTS_MAX);
  assert.equal(linkHash({ stages: STAGES, flagsIn: true, looks: huge }), old);
});

test('kept settings: the looks per kind under inl.plots.v1 read back; a bad record is removed, bad entries dropped', () => {
  const store = new Map<string, string>();
  const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const g = globalThis as { window?: unknown };
  const had = 'window' in g;
  const prev = g.window;
  g.window = { localStorage: ls };
  try {
    const looks = sample().looks;
    assert.equal(setKeptLooks(looks), 'ok');
    assert.deepEqual(JSON.parse(store.get(INL_PLOTS_KEY)!).v, 1);
    assert.deepEqual(keptLooks(), looks);
    assert.deepEqual(parseLooksText(looksText(looks)), looks);
    store.set(INL_PLOTS_KEY, 'not json {');
    assert.deepEqual(keptLooks(), {});
    assert.equal(store.has(INL_PLOTS_KEY), false, 'a damaged record is removed');
    store.set(INL_PLOTS_KEY, JSON.stringify({ v: 1, looks: { inl: { traces: { inl: { colour: 'expression(x)' }, band: { hidden: true } } }, '9x': {} } }));
    assert.deepEqual(keptLooks(), { inl: { traces: { band: { hidden: true } } } });
    store.set(INL_PLOTS_KEY, JSON.stringify({ v: 2, looks: {} }));
    assert.deepEqual(keptLooks(), {});
    assert.equal(store.has(INL_PLOTS_KEY), false);
    assert.equal(setKeptLooks({}), 'ok');
    assert.equal(store.has(INL_PLOTS_KEY), false);
  } finally {
    if (had) g.window = prev;
    else delete g.window;
  }
  assert.deepEqual(readLooks('x'), {});
  // A link's looks over the visitor's: hidden and colours replaced per kind, legend places kept.
  const own = { inl: { traces: { dnl: { hidden: true } }, legend: { corner: 'tl' as const } }, dnl: { traces: { x: { hidden: true } } } };
  assert.deepEqual(withLinkLooks(own, { inl: { traces: { band: { hidden: true } } } }), { inl: { traces: { band: { hidden: true } }, legend: { corner: 'tl' } }, dnl: own.dnl });
});

test('undo labels in EN and NB', () => {
  const words = (dict: Record<string, string>) => (key: string, vars?: Record<string, string | number>) => dict[key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? ''));
  assert.equal(plotUndoLabel({ kind: 'hide', name: 'B' }, words(en)), 'hide B');
  assert.equal(plotUndoLabel({ kind: 'colour', name: 'B' }, words(en)), 'colour of B');
  assert.equal(plotUndoLabel({ kind: 'legend' }, words(en)), 'move legend');
  assert.equal(plotUndoLabel({ kind: 'hide', name: 'B' }, words(nb)), 'skjul B');
  for (const kind of ['hide', 'show', 'colour', 'ownColour'] as const) assert.ok(!plotUndoLabel({ kind, name: 'B' }, words(nb)).includes('{'));
  for (const kind of ['legend', 'legendAuto', 'reset'] as const) assert.ok(plotUndoLabel({ kind }, words(en)).length > 0);
});
