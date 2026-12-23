// Step H1 of docs/inl-dnl/milestones-3.md (D40, D44, D45; notes-H0.md §1, §7): every headline tile is a view of its
// rail row (the one-home rule) on the owner-like synthetic pair, its two logs alone and the three synthetic ADC tests
// (sine, ramp, stepped): the value is the row's value text exactly (or in a second unit the part of its sub-line that
// unit names), "—" carries a reason in words, every preset resolves on every source kind, a limit flips exactly at its
// value, INL and DNL follow the verdict row, and a Δ is the two rows' `data-value` difference.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ownerPairSpec, synthPair } from '../synth';
import { InlCore } from '../worker/core';
import type { AnalysePayload, LogsPayload } from '../worker/protocol';
import type { LinearityResult, LinearityTable } from '../linearityTypes';
import type { Limits } from '../limits';
import { analyseHistogram } from '../adc/histogram';
import { analyseStepped } from '../adc/stepped';
import { adcLevels, rampCodes, sineCodes, steppedAdc } from '../adc/synth';
import { DEFAULT_ADC_SETTINGS, type AdcResult, type AdcSettings } from '../adc/types';
import { summaryTiles } from '../../../components/Inl/ResultTiles';
import { missingCodes, missingTile, type RailTile } from '../../../components/Inl/railRows';
import { adcTiles } from '../../../components/Inl/adcTiles';
import type { AdcShown } from '../../../components/Inl/adcView';
import type { ResultSource } from '../../../components/Inl/resultSources';
import { TRANSLATIONS, type Locale } from '../../ui/translations';
import { FIG_IDS, FIGS, PRESET_IDS, PRESETS, unitsOf, type FigId, type HeadDoc, type HeadTile, type HeadWords } from './config';
import { DASH, limitEdge, partOf, shownTiles, splitValue, stripView, tileView, unitsHere, type HeadRows } from './view';

const words = (loc: Locale): HeadWords => (k, v) => {
  const raw = (TRANSLATIONS[loc] as Record<string, string>)[k] ?? k;
  return v ? raw.replace(/\{(\w+)\}/g, (m, n: string) => (n in v ? String(v[n]) : m)) : raw;
};
const T = words('en');
/** Words, never a key or a placeholder. */
const isWords = (s: string | null): boolean => !!s && !/\binl\.|\{\w+\}/.test(s);

// ── The sources ────────────────────────────────────────────────────────────────────────────────────────────────

const LIMITS: Limits = { inl: 0.5, dnl: 0.5 };
const readingsOf = (table: LinearityTable): number => table.levels.reduce((n, q) => n + q.readings, 0);
const source = (id: string, table: LinearityTable, lin: LinearityResult | null, extra: Partial<ResultSource>): ResultSource => ({
  id, log: id, name: id, colour: '#000', table, lin, runsUsed: lin ? lin.runs.filter((r) => r.included).length : null, runsAll: lin ? lin.runs.length : null,
  readings: readingsOf(table), spread: new Map(), bw: null, arch: null, drift: null, driftShown: false, other: null, runList: [], aux: null, chip: null, ...extra,
});

/** The rail rows of a DAC source as ResultsRail builds them: the summary tiles and the missing-codes row. */
function dacRowsOf(src: ResultSource, reports: Parameters<typeof missingCodes>[1], limits: Limits, pick: number | null, t: HeadWords = T): RailTile[] {
  const tiles: RailTile[] = summaryTiles(t, src, '95', pick, limits);
  tiles.push(missingTile(t, missingCodes(src.table.steps, reports)));
  return tiles;
}

interface Dac {
  pair: ResultSource;
  a: ResultSource;
  b: ResultSource;
  reports: { pair: Parameters<typeof missingCodes>[1]; a: Parameters<typeof missingCodes>[1]; b: Parameters<typeof missingCodes>[1] };
}
let dacMemo: Promise<Dac> | null = null;
function dac(): Promise<Dac> {
  dacMemo ??= (async () => {
    const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
    const files = [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
    const core = new InlCore({ budgetMs: Infinity });
    const logs: LogsPayload = await core.open(files);
    const [la, lb] = logs.logs;
    const r: AnalysePayload = await core.analyse({ v: 1, pairs: [{ p: la.id, n: lb.id }] });
    const single = (id: string) => {
      const x = r.logs.find((q) => q.log === id)!;
      const v = x.linearity.value!;
      return source(id, v.linearity.table, v.linearity, { bw: v.bitWeights, arch: v.arch });
    };
    const pa = r.pairs[0];
    const pv = pa.linearity.value!;
    const pl = pv.linearity;
    const lin = pl.settings.differential === 'matched' ? pl.matched : null;
    const pair = source('pair', pl.differential!, lin, { cm: pl.commonMode?.median, pairLin: pl, bw: pv.bitWeights, arch: pv.arch, matched: true, pn: ['A', 'B'] });
    const rep = (id: string) => r.logs.find((q) => q.log === id)?.levels.value?.missing ?? [];
    return { pair, a: single(la.id), b: single(lb.id), reports: { pair: [...rep(la.id), ...rep(lb.id)], a: rep(la.id), b: rep(lb.id) } };
  })();
  return dacMemo;
}

const S = (o: Partial<AdcSettings> = {}): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, ...o });
const shown = (result: AdcResult, unit: string): AdcShown => ({ id: 'adc', name: 'ADC', colour: '#000', state: {} as AdcShown['state'], result, unit, line: 'terminal', k: 1.96, limits: LIMITS });
let adcMemo: Record<'sine' | 'ramp' | 'stepped', AdcShown> | null = null;
function adc(): Record<'sine' | 'ramp' | 'stepped', AdcShown> {
  if (adcMemo) return adcMemo;
  const t = adcLevels({ bits: 6, seed: 5, dnlSigma: 0.05, missing: [20, 41] });
  const st = steppedAdc(t, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 30, noiseLsb: 0.3, seed: 8, lsbV: 0.01, zeroV: 0 });
  adcMemo = {
    sine: shown(analyseHistogram(sineCodes(t, { n: 200_000, amplitudeLsb: 33, centreLsb: 31.5, seed: 7 }), null, S({ input: 'sine' })), 'LSB'),
    ramp: shown(analyseHistogram(rampCodes(t, { n: 100_000, fromLsb: -1, toLsb: 64, seed: 6 }), null, S({ input: 'ramp' })), 'LSB'),
    stepped: shown(analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped' })), 'V'),
  };
  return adcMemo;
}

/** Every source: [name, rows in EN, rows in NB]. */
async function sources(): Promise<[string, HeadRows, HeadRows][]> {
  const d = await dac();
  const out: [string, HeadRows, HeadRows][] = [];
  const pick = d.pair.table.levels[5].code;
  for (const [name, src, rep] of [['pair', d.pair, d.reports.pair], ['A', d.a, d.reports.a], ['B', d.b, d.reports.b]] as const) {
    const rows = (t: HeadWords): HeadRows => {
      const tiles = dacRowsOf(src, rep, LIMITS, pick, t);
      return { kind: 'dac', tiles, limits: LIMITS, name };
    };
    out.push([name, rows(T), rows(words('nb'))]);
  }
  for (const [name, a] of Object.entries(adc())) out.push([name, { kind: 'adc', tiles: adcTiles(T, a), limits: LIMITS, name }, { kind: 'adc', tiles: adcTiles(words('nb'), a), limits: LIMITS, name }]);
  return out;
}

const rowOf = (rows: HeadRows, fig: FigId): RailTile | undefined => {
  const k = FIGS[fig][rows.kind];
  return k === null ? undefined : rows.tiles.find((q) => q.k === k);
};
const computed = (rows: HeadRows): FigId[] => FIG_IDS.filter((f) => {
  const r = rowOf(rows, f);
  return !!r && r.value !== '–';
});

// ── The one-home rule ──────────────────────────────────────────────────────────────────────────────────────────

test('every figure on every source: the row\'s value text exactly, or "—" with a reason in words (EN and NB)', async () => {
  const counts: Record<string, number> = {};
  for (const [name, en, nb] of await sources()) {
    counts[name] = computed(en).length;
    for (const [rows, t] of [[en, T], [nb, words('nb')]] as const) {
      for (const fig of FIG_IDS) {
        const v = tileView(t, rows, { fig });
        const row = rowOf(rows, fig);
        assert.ok(isWords(v.label), `${name} ${fig}: label "${v.label}"`);
        if (row && row.value !== '–') {
          assert.equal(v.value, row.value, `${name} ${fig}: the row's value`);
          assert.equal(v.big + v.rest, v.value, `${name} ${fig}: large part and rest read as the value`);
          assert.equal(v.home, row.k);
          assert.equal(v.find, 'value');
          assert.equal(v.reason, null);
          assert.ok(isWords(v.sub), `${name} ${fig}: sub-line "${v.sub}"`);
          assert.equal(v.number, row.data?.value !== undefined && row.data.value !== '' && Number.isFinite(Number(row.data.value)) ? Number(row.data.value) : null, `${name} ${fig}: the row's data-value`);
        } else {
          assert.equal(v.value, null, `${name} ${fig}: not computed`);
          assert.equal(v.big, DASH);
          assert.ok(isWords(v.reason), `${name} ${fig}: reason "${v.reason}"`);
        }
      }
    }
  }
  // notes-H0.md §1: 16 figures on the pair, 15 on one log (no common mode), 10, 9 and 8 on the sine, ramp and stepped
  // tests (H1b: a stepped test's gain error; a histogram's gain row says why it has none).
  assert.deepEqual(counts, { pair: 16, A: 15, B: 15, sine: 11, ramp: 10, stepped: 9 });
});

test('the reasons a figure is "—" name what is missing', async () => {
  const all = await sources();
  const by = Object.fromEntries(all.map(([n, en]) => [n, en]));
  const why = (src: string, fig: FigId) => tileView(T, by[src], { fig }).reason;
  assert.equal(why('A', 'cm'), 'Only for a P/N pair');
  assert.equal(why('sine', 'mono'), 'Only for DAC sources');
  assert.equal(why('sine', 'gain'), 'A histogram sees a gain error only when its input’s amplitude or range is typed (the Inspector’s Test section); a stepped test sees it by itself');
  assert.equal(tileView(words('nb'), all.find(([n]) => n === 'ramp')![2], { fig: 'gain' }).reason, 'Et histogram ser en forsterkningsfeil bare når inngangens amplitude eller område er skrevet inn (Test i inspektøren); en trinnvis test ser den av seg selv');
  assert.equal(why('ramp', 'offset'), 'Needs a sine, or the range typed in the Inspector');
  assert.equal(why('sine', 'lsb'), 'Needs a stepped test, or the input typed in the Inspector');
  assert.equal(why('stepped', 'samples'), 'Only for a histogram test');
  assert.equal(why('pair', 'input'), 'Only for a histogram test');
  // A DAC source without limits typed, without a pick and without a line.
  const d = await dac();
  const bare: HeadRows = { kind: 'dac', tiles: dacRowsOf(d.a, d.reports.a, { inl: null, dnl: null }, null), limits: { inl: null, dnl: null } };
  assert.equal(tileView(T, bare, { fig: 'limits' }).reason, 'Type an INL or DNL limit in the Inspector');
  assert.equal(tileView(T, bare, { fig: 'pick' }).reason, 'Pick a code on a chart');
  const noLine: HeadRows = { kind: 'dac', tiles: [{ k: 'inl', label: 'x', value: '–' }, { k: 'lsb', label: 'x', value: '–' }], limits: LIMITS };
  assert.equal(tileView(T, noLine, { fig: 'inl' }).reason, 'Needs a fitted line');
  assert.equal(tileView(T, noLine, { fig: 'lsb' }).reason, 'Needs a fitted line');
  assert.equal(tileView(T, noLine, { fig: 'gain' }).reason, 'Needs the ideal line');
  assert.equal(tileView(words('nb'), noLine, { fig: 'gain' }).reason, 'Trenger den ideelle linjen');
});

test('the home row and how the value is found there: folded rows are named, the pick block is its own', async () => {
  const [[, pair]] = await sources();
  assert.equal(tileView(T, pair, { fig: 'inl' }).folded, false);
  for (const fig of ['zero', 'rms', 'runs', 'readings', 'levels', 'cm'] as const) assert.equal(tileView(T, pair, { fig }).folded, true, fig);
  const pick = tileView(T, pair, { fig: 'pick' });
  assert.equal(pick.home, 'pick');
  assert.match(pick.label, /^Code \d+$/);
  const sine = (await sources()).find(([n]) => n === 'sine')![1];
  assert.equal(tileView(T, sine, { fig: 'samples' }).folded, true);
  assert.equal(tileView(T, sine, { fig: 'inl' }).home, 'max-inl');
});

test('units: % FS and V are the parts of the row\'s sub-line that name them, the number its data-pct or data-v', async () => {
  for (const [name, rows] of (await sources()).filter(([, r]) => r.kind === 'dac')) {
    for (const [fig, unit, key] of [['offset', 'pctfs', 'pct'], ['gain', 'pctfs', 'pct'], ['inl', 'v', 'v'], ['dnl', 'v', 'v'], ['offset', 'v', 'v']] as const) {
      const row = rowOf(rows, fig)!;
      const v = tileView(T, rows, { fig, unit });
      const i = partOf(row.sub, unit);
      assert.ok(i >= 0, `${name} ${fig} ${unit}`);
      assert.equal(v.value, row.sub!.split(' · ')[i], `${name} ${fig} in ${unit}: the named part`);
      assert.equal(v.find, 'sub');
      assert.equal(v.part, i);
      assert.equal(v.unit, unit);
      assert.equal(v.number, Number(row.data![key]));
      assert.equal(v.big + v.rest, v.value);
    }
    // The volt form is LSB times the line's LSB.
    const lsbV = Number(rowOf(rows, 'lsb')!.data!.value);
    const inl = rowOf(rows, 'inl')!;
    assert.equal(Number(inl.data!.v), Number(inl.data!.value) * lsbV);
  }
  // H2a: ResultTiles writes the volt forms; a row without one gives a V tile "—" with its reason; an ADC log has LSB
  // only (the tile falls back to it).
  const [[, pr]] = await sources();
  const plain: HeadRows = { ...pr, tiles: pr.tiles.map((q) => (q.k === 'inl' ? { ...q, sub: q.sub!.split(' · ')[0] } : q)) };
  assert.equal(tileView(T, plain, { fig: 'inl', unit: 'v' }).reason, 'This row has no value in V');
  const sine = (await sources()).find(([n]) => n === 'sine')![1];
  const v = tileView(T, sine, { fig: 'offset', unit: 'pctfs' });
  assert.equal(v.unit, 'lsb');
  assert.equal(v.value, rowOf(sine, 'offset')!.value);
  assert.deepEqual(unitsOf('offset', 'adc'), ['lsb', 'pctfs']);
  // K22: in % FS only as the error against a typed range.
  assert.deepEqual(unitsHere(sine, 'offset'), ['lsb']);
  // H1b: a stepped test's gain error in LSB and in % FS, the part of its row's sub-line and its data-pct.
  const stepped = (await sources()).find(([n]) => n === 'stepped')![1];
  const row = rowOf(stepped, 'gain')!;
  const g = tileView(T, stepped, { fig: 'gain', unit: 'pctfs' });
  assert.deepEqual(unitsOf('gain', 'adc'), ['lsb', 'pctfs']);
  assert.equal(g.value, row.sub!.split(' · ')[0]);
  assert.equal(g.number, Number(row.data!.pct));
  assert.equal(tileView(T, stepped, { fig: 'gain' }).number, Number(row.data!.value));
});

test('the value split: the leading number large, the rest as it is, words whole', () => {
  assert.deepEqual(splitValue('−0.065 ± 0.002 LSB'), { big: '−0.065', rest: ' ± 0.002 LSB' });
  assert.deepEqual(splitValue('± 0.123 LSB'), { big: '± 0.123', rest: ' LSB' });
  assert.deepEqual(splitValue('12 000'), { big: '12 000', rest: '' });
  assert.deepEqual(splitValue('3 of 3'), { big: '3', rest: ' of 3' });
  assert.deepEqual(splitValue('1.230 mV'), { big: '1.230', rest: ' mV' });
  assert.deepEqual(splitValue('Pass'), { big: 'Pass', rest: '' });
});

test('presets resolve on every source kind: DAC static\'s monotonic is "—" on an ADC log and gain on a histogram; ADC static has six tiles',async () => {
  for (const [name, rows] of await sources()) {
    for (const p of PRESET_IDS) {
      const doc: HeadDoc = { v: 1, tiles: PRESETS[p].map((fig) => ({ fig })) };
      const views = stripView(T, rows, doc);
      assert.equal(views.length, PRESETS[p].length);
      const dashes = views.filter((v) => v.value === null).map((v) => v.fig);
      const want: Record<string, Record<string, FigId[]>> = {
        dac: { pair: [], A: [], B: [], sine: ['mono', 'gain'], ramp: ['mono', 'offset', 'gain'], stepped: ['mono', 'offset'] },
        adc: { pair: [], A: [], B: [], sine: ['gain'], ramp: ['offset', 'gain'], stepped: ['offset'] },
        production: { pair: [], A: [], B: [], sine: ['mono'], ramp: ['mono'], stepped: ['mono'] },
      };
      assert.deepEqual(dashes, want[p][name], `${p} on ${name}`);
      for (const v of views) assert.ok(v.value !== null || isWords(v.reason));
    }
  }
});

// ── Limits ─────────────────────────────────────────────────────────────────────────────────────────────────────

const below = (x: number): number => x - Math.max(Math.abs(x), 1) * 1e-12;
const above = (x: number): number => x + Math.max(Math.abs(x), 1) * 1e-12;

test('each limit flips pass/fail exactly at its value, in the unit it was typed in', async () => {
  let checked = 0;
  for (const [name, rows] of await sources()) {
    for (const fig of FIG_IDS) {
      const kind = FIGS[fig].limit;
      if (kind !== 'lohi' && kind !== 'lo' && kind !== 'hi') continue;
      for (const unit of unitsHere(rows, fig)) {
        const base = tileView(T, rows, { fig, unit });
        if (base.number === null) continue;
        const x = base.number;
        const state = (limit: HeadTile['limit']) => tileView(T, rows, { fig, unit, limit }).state;
        if (kind !== 'lo') {
          assert.equal(state({ hi: x, unit }), 'pass', `${name} ${fig} ≤ itself`);
          assert.equal(state({ hi: below(x), unit }), 'fail', `${name} ${fig} ≤ just below`);
        }
        if (kind !== 'hi') {
          assert.equal(state({ lo: x, unit }), 'pass', `${name} ${fig} ≥ itself`);
          assert.equal(state({ lo: above(x), unit }), 'fail', `${name} ${fig} ≥ just above`);
        }
        checked++;
      }
    }
  }
  assert.ok(checked >= 30, `limits checked: ${checked}`);
  // A limit typed in % FS keeps comparing in % FS while the tile shows LSB, and its words say so.
  const [[, pair]] = await sources();
  const pct = Number(rowOf(pair, 'offset')!.data!.pct);
  const v = tileView(T, pair, { fig: 'offset', limit: { hi: pct, unit: 'pctfs' } });
  assert.equal(v.state, 'pass');
  assert.equal(v.limit, `Limit ≤ ${String(pct).replace('-', '−')} % FS`);
  // H2c: the strip's short form is the limit's own words, the whole in `limit`.
  assert.equal(v.limitShort, `≤ ${String(pct).replace('-', '−')} % FS`);
  assert.equal(tileView(T, pair, { fig: 'offset', limit: { hi: below(pct), unit: 'pctfs' } }).state, 'fail');
});

test('H3: a value that rounds onto its limit is compared with the digits that decide it', async () => {
  // The bare rule: only when the shown rounding reads the other way than the verdict.
  assert.equal(limitEdge(0.477, undefined, 0.477, 3), null, 'equal passes and reads right');
  assert.deepEqual(limitEdge(0.47712, undefined, 0.477, 3), { x: '0.4771', op: '>', b: '0.477' });
  assert.deepEqual(limitEdge(0.47705, undefined, 0.477, 3), { x: '0.47705', op: '>', b: '0.477' });
  assert.deepEqual(limitEdge(0.4766, undefined, 0.4768, 3), { x: '0.4766', op: '≤', b: '0.4768' });
  assert.deepEqual(limitEdge(-0.4771, -0.477, undefined, 3), { x: '−0.4771', op: '<', b: '−0.477' });
  assert.equal(limitEdge(0.6, undefined, 0.477, 3), null, 'clearly over reads right');
  assert.equal(limitEdge(0.3, -1, 1, 3), null);
  // On the pair's offset: its number as the limit, the value's own text typed as the limit, and a hair under.
  const [[, pair]] = await sources();
  const x = Number(rowOf(pair, 'offset')!.data!.value);
  const shown = tileView(T, pair, { fig: 'offset' });
  const asShown = Number(shown.big.replace('−', '-'));
  const at = tileView(T, pair, { fig: 'offset', limit: { hi: x, unit: 'lsb' } });
  assert.equal(at.state, 'pass');
  // At its own number: the plain limit, or (a negative value shown rounded up past it) the two side by side, equal.
  const own = String(x).replace('-', '−');
  assert.ok(at.limitShort === `≤ ${own} LSB` || at.limitShort === `${own} ≤ ${own} LSB`, at.limitShort!);
  let edges = 0;
  let edgeAt = 0;
  for (const hi of [asShown, below(x), (x + asShown) / 2]) {
    const v = tileView(T, pair, { fig: 'offset', limit: { hi, unit: 'lsb' } });
    assert.equal(v.state, x <= hi ? 'pass' : 'fail');
    if ((asShown <= hi) === (x <= hi)) continue;
    edges++;
    edgeAt = hi;
    const m = /^(\S+) ([≤>]) (\S+) LSB$/.exec(v.limitShort ?? '');
    assert.ok(m, `edge words: ${v.limitShort}`);
    assert.notEqual(m![1], m![3], 'the value and the limit read apart');
    assert.equal(m![2], x <= hi ? '≤' : '>');
    assert.ok(Math.abs(Number(m![1].replace('−', '-')) - x) < Math.abs(Number(m![3].replace('−', '-')) - x) || m![2] === '≤', 'the digits shown are the value\'s');
    assert.ok(v.limit!.startsWith('Limit ≤ ') && v.limit!.includes('the value is'), v.limit!);
  }
  assert.ok(edges >= 1, 'the shown value just under its number is an edge');
  const nb = tileView(words('nb'), pair, { fig: 'offset', limit: { hi: edgeAt, unit: 'lsb' } });
  assert.ok(isWords(nb.limit) && /verdien er/.test(nb.limit!), nb.limit!);
});

test('INL and DNL take the Inspector\'s limits and the verdict row\'s per-code fails; the verdict its own Pass/Fail', async () => {
  const d = await dac();
  for (const lim of [{ inl: 100, dnl: 100 }, { inl: 1e-6, dnl: 1e-6 }, { inl: 1e-6, dnl: null }]) {
    const rows: HeadRows = { kind: 'dac', tiles: dacRowsOf(d.pair, d.reports.pair, lim, null), limits: lim };
    const verdict = rows.tiles.find((q) => q.k === 'limits')!;
    for (const fig of ['inl', 'dnl'] as const) {
      const v = tileView(T, rows, { fig });
      if (lim[fig] === null) {
        assert.equal(v.state, null);
        continue;
      }
      assert.equal(v.state, Number(verdict.data![`${fig}-fails`]) > 0 ? 'fail' : 'pass', `${fig} at ${lim[fig]}`);
      assert.ok(isWords(v.limit));
    }
    assert.equal(tileView(T, rows, { fig: 'limits' }).state, verdict.data!.state);
  }
  // Monotonic: "must be monotonic".
  const mono = (state: string): HeadRows => ({ kind: 'dac', tiles: [{ k: 'mono', label: 'm', value: 'x', data: { state, at: '7' } }], limits: LIMITS });
  assert.equal(tileView(T, mono('monotonic'), { fig: 'mono', limit: { mono: true } }).state, 'pass');
  assert.equal(tileView(T, mono('monotonic-inverting'), { fig: 'mono', limit: { mono: true } }).state, 'pass');
  const bad = tileView(T, mono('non-monotonic'), { fig: 'mono', limit: { mono: true } });
  assert.equal(bad.state, 'fail');
  assert.equal(bad.sub, 'First at code 7');
  assert.equal(bad.limit, 'Limit must be monotonic');
  assert.equal(bad.limitShort, 'must be monotonic');
});

// ── Compare ────────────────────────────────────────────────────────────────────────────────────────────────────

test('Δ to a reference is the two rows\' data-value difference (of magnitudes for max |INL| and |DNL|)', async () => {
  const all = await sources();
  const by = Object.fromEntries(all.map(([n, en]) => [n, en]));
  let n = 0;
  for (const [shownName, refName] of [['A', 'B'], ['B', 'A'], ['pair', 'A'], ['sine', 'ramp'], ['ramp', 'stepped']] as const) {
    const a = by[shownName];
    const b = by[refName];
    for (const fig of FIG_IDS) {
      for (const unit of unitsOf(fig, a.kind)) {
        const v = tileView(T, a, { fig, unit }, b);
        if (!FIGS[fig].delta || v.value === null) {
          assert.equal(v.delta, null, `${fig}: no Δ`);
          continue;
        }
        const x = tileView(T, b, { fig, unit }).number;
        if (x === null) {
          assert.equal(v.delta, `${refName} has none`);
          assert.equal(v.deltaShort, 'Δ none');
          continue;
        }
        const mag = fig === 'inl' || fig === 'dnl';
        assert.equal(v.deltaValue, mag ? Math.abs(v.number!) - Math.abs(x) : v.number! - x, `${shownName} − ${refName} ${fig} ${unit}`);
        assert.ok(isWords(v.delta) && v.delta!.includes(refName), v.delta!);
        // H2c: the short Δ is the whole one's number and unit.
        assert.ok(v.deltaShort!.startsWith('Δ ') && v.delta!.endsWith(v.deltaShort!.slice(2)), `${v.deltaShort} in ${v.delta}`);
        n++;
      }
    }
  }
  assert.ok(n >= 25, `differences checked: ${n}`);
  const t = tileView(T, by.A, { fig: 'inl' }, by.B);
  assert.match(t.delta!, /^Δ \|INL\| to B: [+−]?\d+\.\d{3} LSB$/);
  const nb = tileView(words('nb'), by.A, { fig: 'missing' }, by.B);
  assert.match(nb.delta!, /^Δ til B: [+−]?\d+$/);
  assert.match(t.deltaShort!, /^Δ [+−]?\d+\.\d{3} LSB$/);
  assert.equal(nb.deltaShort, `Δ ${nb.delta!.slice('Δ til B: '.length)}`);
});

test('H2a: the default strip shows ADC static on an ADC log; an edited strip shows as it is on every kind', () => {
  const dacStatic: HeadDoc = { v: 1, tiles: PRESETS.dac.map((fig) => ({ fig })) };
  assert.equal(shownTiles(dacStatic, 'dac'), dacStatic);
  assert.deepEqual(shownTiles(dacStatic, 'adc').tiles.map((q) => q.fig), [...PRESETS.adc]);
  const custom: HeadDoc = { v: 1, tiles: [{ fig: 'inl' }, { fig: 'lsb' }] };
  assert.equal(shownTiles(custom, 'adc'), custom);
  const limited: HeadDoc = { v: 1, tiles: PRESETS.dac.map((fig) => (fig === 'gain' ? { fig, limit: { hi: 1, unit: 'lsb' as const } } : { fig })) };
  assert.equal(shownTiles(limited, 'adc'), limited);
  const collapsed: HeadDoc = { ...dacStatic, collapsed: true };
  assert.equal(shownTiles(collapsed, 'adc').collapsed, true);
});
