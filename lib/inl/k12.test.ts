// K12 (BL276, BL277, BL427, BL435): the session's view, the link's per-log choices, log-named traces and shown traces;
// old files and old links read as before.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linkHash, linkLooksOn, LINK_MAX_CHARS, logKey, logsFromLink, parseLinkHash, parseSession, sessionText, withLinkLooks, type LinkSettings, type SessionV1 } from './export/session';
import { linkPlots, readLinkPlots } from './plot/plotForms';
import { EMPTY_PLOTS, setColour, setHidden, type KindLook } from './plot/plotState';
import { EMPTY_STAGES } from '../../components/Inl/stageEdit';
import type { InlEditState } from '../../components/Inl/useInlSession';

const EDIT = { edits: [], names: {}, colours: {}, pairs: [], clocks: {}, dismissed: [], selections: {}, flagsIn: false, stages: EMPTY_STAGES, visitEdits: {} } as InlEditState;
const base = (view: SessionV1['view']): Omit<SessionV1, 'kind' | 'v'> => ({ saved: '2026-12-19T10:00:00.000Z', files: [{ name: 'A0.CSV', bytes: 100 }], logs: [{ id: 'log:A0', name: 'A0', parts: ['A0.CSV:100:5'] }], edit: EDIT, view });
const enc = (o: unknown) => '#inl=' + Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (h: string) => JSON.parse(Buffer.from(h.slice(5).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));

test('BL276: the session keeps the chart tab, its switches and the dock tab; only switches that are on are written', () => {
  const view = { source: 'pair', pick: 31, chart: 'runs', half: true, one: false, diff: true, side: false, dock: 'levels' };
  const text = sessionText(base(view));
  assert.deepEqual(JSON.parse(text).view, { source: 'pair', pick: 31, chart: 'runs', half: true, diff: true, dock: 'levels' });
  const r = parseSession(text);
  assert.ok(r.ok);
  assert.deepEqual(r.value.view, { source: 'pair', pick: 31, chart: 'runs', half: true, diff: true, dock: 'levels' });
  assert.equal(sessionText(r.value), text, 'written again byte for byte');
  const sweep = parseSession(sessionText(base({ source: null, pick: null, chart: 'sweep' })));
  assert.ok(sweep.ok && sweep.value.view.chart === 'sweep');
});

test('BL276: an older file (source and pick only) reads as before; a bad tab or switch is left out, never refused', () => {
  const old = JSON.stringify({ kind: 'inl-dnl-session', v: 1, saved: '', files: [], logs: [], edit: {}, view: { source: 'log:A0', pick: 3 } });
  const r = parseSession(old);
  assert.ok(r.ok);
  assert.deepEqual(r.value.view, { source: 'log:A0', pick: 3 });
  const bad = parseSession(JSON.stringify({ kind: 'inl-dnl-session', v: 1, edit: {}, view: { source: null, pick: null, chart: 'INL<script>', half: 'yes', one: true, dock: 7 } }));
  assert.ok(bad.ok);
  assert.deepEqual(bad.value.view, { source: null, pick: null, one: true });
});

test('BL435: the link carries the traces shown that the page hides until asked (the Sweep\'s P, N, common mode)', () => {
  let p = setHidden(EMPTY_PLOTS, 'sweep', 'p', false, true);
  p = setHidden(p, 'sweep', 'cm', false, true);
  p = setHidden(p, 'inl', 'band', true);
  const h = linkHash({ stages: EMPTY_STAGES, flagsIn: false, looks: p.looks as Record<string, KindLook> })!;
  assert.deepEqual(dec(h).p, { sweep: { s: ['p', 'cm'] }, inl: { h: ['band'] } });
  const r = parseLinkHash(h);
  assert.ok(r && r.ok);
  assert.deepEqual(r.value.looks, { sweep: { traces: { p: { shown: true }, cm: { shown: true } } }, inl: { traces: { band: { hidden: true } } } });
  // Put over the visitor's: their own shown/hidden of the kind replaced.
  const own = setHidden(EMPTY_PLOTS, 'sweep', 'n', false, true).looks;
  assert.deepEqual(withLinkLooks(own, r.value.looks).sweep.traces, { p: { shown: true }, cm: { shown: true } });
  // A trace both hidden and listed shown in a hand-made link stays hidden.
  assert.deepEqual(readLinkPlots({ sweep: { h: ['p'], s: ['p'] } }), { sweep: { traces: { p: { hidden: true } } } });
});

test('BL427: a log\'s trace goes in the link by its log\'s key (no name) and comes back on the opened log of that key', () => {
  let p = setHidden(EMPTY_PLOTS, '*', 'log:log:B0', true);
  p = setColour(p, 'compare', 'log:log:A0', '#FF0000');
  p = setHidden(p, 'sweep', 'log:log:A0', true);
  const lp = linkPlots(p.looks)!;
  const ka = `log:${logKey('log:A0')}`;
  const kb = `log:${logKey('log:B0')}`;
  assert.deepEqual(lp, { '*': { h: [kb] }, compare: { c: { [ka]: 'ff0000' } }, sweep: { h: [ka] } });
  const h = linkHash({ stages: EMPTY_STAGES, flagsIn: false, looks: p.looks as Record<string, KindLook> })!;
  assert.equal(/A0|B0/.test(JSON.stringify(dec(h))), false, 'the link names no log');
  const r = parseLinkHash(h);
  assert.ok(r && r.ok);
  // Only A0 opened: B0's key matches nothing and is left out, with its kind.
  assert.deepEqual(linkLooksOn(r.value.looks, ['log:A0', 'log:C0']), { compare: { traces: { 'log:log:A0': { colour: '#ff0000' } } }, sweep: { traces: { 'log:log:A0': { hidden: true } } } });
  assert.deepEqual(linkLooksOn(r.value.looks, ['log:A0', 'log:B0'])!['*'], { traces: { 'log:log:B0': { hidden: true } } });
  // A link made before K12 (no log traces, no `s`) reads exactly as it did.
  const old = enc({ v: 1, stages: {}, flagsIn: false, p: { inl: { h: ['band'], c: { inl: 'e11d48' } } } });
  const ro = parseLinkHash(old);
  assert.ok(ro && ro.ok);
  assert.deepEqual(ro.value.looks, { inl: { traces: { band: { hidden: true }, inl: { colour: '#e11d48' } } } });
  assert.deepEqual(linkLooksOn(ro.value.looks, []), ro.value.looks);
});

const CHOICES: LinkSettings['logs'] = {
  'log:A0': { selection: { fromMs: 1_765_000_000_000, toMs: 1_765_000_900_000, exclusions: [[1_765_000_100_000, 1_765_000_120_000]] }, visits: [{ kind: 'exclude', atMs: 1_765_000_050_000 }, { kind: 'split', atMs: 1_765_000_060_500 }] },
  'log:B0': { selection: { fromMs: null, toMs: null, exclusions: [] }, visits: [] },
};

test('BL277: a link asked for with the logs\' choices carries each log\'s range, left-out stretches and visit edits by key', () => {
  const plain = linkHash({ stages: EMPTY_STAGES, flagsIn: false })!;
  assert.equal(linkHash({ stages: EMPTY_STAGES, flagsIn: false, logs: { 'log:B0': CHOICES!['log:B0'] } }), plain, 'a log with nothing chosen adds nothing');
  const h = linkHash({ stages: EMPTY_STAGES, flagsIn: false, logs: CHOICES })!;
  const j = dec(h);
  assert.deepEqual(Object.keys(j.g), [logKey('log:A0')]);
  assert.equal(/A0|B0/.test(JSON.stringify(j)), false, 'the link names no log');
  const r = parseLinkHash(h);
  assert.ok(r && r.ok);
  const e = { ...EDIT, selections: { 'log:C0': { fromMs: 5, toMs: null, exclusions: [] } }, visitEdits: { 'log:A0': [{ kind: 'merge' as const, atMs: 1 }] } };
  const on = logsFromLink(r.value.logs, ['log:A0', 'log:C0'], e);
  assert.deepEqual(on.selections, { 'log:C0': { fromMs: 5, toMs: null, exclusions: [] }, 'log:A0': CHOICES!['log:A0'].selection });
  assert.deepEqual(on.visitEdits, { 'log:A0': CHOICES!['log:A0'].visits });
  assert.equal(on.missed, 0);
  assert.equal(logsFromLink(r.value.logs, ['log:Z9'], e).missed, 1, 'a log of the link not opened is counted');
  // Checked as strictly as the session's: a bad visit edit refuses the link and says where.
  const bad = parseLinkHash(enc({ v: 1, stages: {}, flagsIn: false, g: { k1: { e: [{ kind: 'explode', atMs: 1 }] } } }));
  const why = bad && 'why' in bad ? bad.why : '';
  assert.ok(bad && !bad.ok && /link\.g/.test(why), why);
  // An old link (no `g`) reads as before.
  const ro = parseLinkHash(plain);
  assert.ok(ro && ro.ok && !('logs' in ro.value));
});

test('the link stays under 4 kB with every part: stages changed, ADC tests, looks and two logs\' choices', () => {
  const stages = {
    steps: { k: 6, settling: { mode: 'fixed', leadS: 0.5, trailS: 0.1 } }, levels: { firstCode: 0, direction: 'down' }, linearity: { line: 'best', runs: [0, 2] },
    ideal: { bits: 6, fullScaleV: 6.155, zeroV: null, divisor: 'codes', diffFullScaleV: null, diffZeroV: null }, interval: 'u', limits: { inl: 0.5, dnl: 0.15 },
  } as unknown as LinkSettings['stages'];
  let p = setHidden(EMPTY_PLOTS, 'inl', 'band', true);
  p = setHidden(p, 'sweep', 'p', false, true);
  p = setColour(p, 'compare', 'log:log:A0', '#123456');
  const many = { selection: { fromMs: 1_765_000_000_000.5, toMs: 1_765_090_000_000.25, exclusions: Array.from({ length: 6 }, (_, i) => [1_765_000_000_000 + i * 1e6, 1_765_000_000_000 + i * 1e6 + 5e5] as [number, number]) }, visits: Array.from({ length: 12 }, (_, i) => ({ kind: 'exclude' as const, atMs: 1_765_000_000_000 + i * 12345.678 })) };
  const h = linkHash({ stages, flagsIn: true, adc: { 'log:A0': { mode: 'adc-histogram', input: 'sine' } }, looks: p.looks as Record<string, KindLook>, logs: { 'log:A0': many, 'log:B0': many } })!;
  assert.ok(h && h.length <= LINK_MAX_CHARS, `${h?.length}`);
  const r = parseLinkHash(h);
  assert.ok(r && r.ok && r.value.looks && r.value.logs && Object.keys(r.value.logs).length === 2);
  // Too many choices for 4 kB: no link (the page says so), never a link without them.
  const huge = { selection: many.selection, visits: Array.from({ length: 200 }, (_, i) => ({ kind: 'split' as const, atMs: 1_765_000_000_000 + i * 1234.5 })) };
  assert.equal(linkHash({ stages, flagsIn: true, logs: { 'log:A0': huge } }), null);
});
