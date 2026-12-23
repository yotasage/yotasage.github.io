// K23 (BL407), part of check-py.mjs: the ADC test's numpy script (lib/inl/export/adcScript.ts) run on the CSV the Export
// tab saves beside it (adcTables.ts), for a ramp, a sine and stepped tests with and without typed settings, a missing
// code, an input that falls short, sweeps both ways and two columns of one file. Every number it prints with --json and
// every level, DNL and INL it writes with --out, on both lines, is compared with the engine's result (`TOL`, relative
// to the largest level for levels and to the value's own size or one LSB otherwise); the words it prints are read too.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ok, pool, runPy } from './py-util.mjs';

/** Worst difference allowed. */
export const TOL = 1e-9;

const rows = (text) => text.replace(/^﻿/, '').trim().split(/\r?\n/).map((l) => l.split(','));
/** |a − b| over the larger of |b| and `unit`; a value one side lacks: Infinity. */
const rel = (a, b, unit) => (Number.isFinite(a) !== Number.isFinite(b) ? Infinity : Number.isFinite(b) ? Math.abs(a - b) / Math.max(Math.abs(b), unit) : 0);

/** The fixtures: a name, the result, and what the script is told beyond it. */
async function fixtures(lib) {
  const Y = lib('lib/inl/adc/synth.js');
  const H = lib('lib/inl/adc/histogram.js');
  const St = lib('lib/inl/adc/stepped.js');
  const W = lib('lib/inl/adc/synthSweep.js');
  const D = lib('lib/inl/adc/types.js').DEFAULT_ADC_SETTINGS;
  const S = (o) => ({ ...D, ...o });
  const out = [];
  const t8 = Y.adcLevels({ bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] });
  const sine = Y.sineCodes(t8, { n: 200_000, amplitudeLsb: 131, centreLsb: 127.9, seed: 12 });
  const ramp = Y.rampCodes(t8, { n: 200_000, fromLsb: -2, toLsb: 257.5, seed: 13 });
  const hist = (name, codes, o, opt = {}) => out.push({ name, unit: 'V', k: 1.96, result: H.analyseHistogram(codes, null, S({ mode: 'histogram', ...o })), ...opt });
  hist('sine', sine, {});
  hist('sine typed', sine, { fullScale: 2.5, rangeLow: 0, sine: { amplitude: 1.29, centre: 1.2496, u: 0.004 } });
  hist('sine typed, no centre, full scale assumed', sine, { rangeLow: 0, sine: { amplitude: 1.281, centre: null, u: null } });
  hist('ramp', ramp, {}, { k: 1 });
  hist('ramp typed, codes from −128', ramp.map((c) => c - 128), { input: 'ramp', codeMin: -128, fullScale: 2.5, rangeLow: -1.25, ramp: { from: -1.27, to: 1.2643, u: 0.002 } });
  hist('ramp typed as 9 bits, not filling them', ramp, { input: 'ramp', bits: 9, ramp: { from: 0, to: 2.5, u: null } });
  hist('ramp read as a sine', ramp, { input: 'sine' });
  const t6 = Y.adcLevels({ bits: 6, seed: 61, dnlSigma: 0.1, bowLsb: 0.3, missing: [33] });
  const st = (o, set, name, opt = {}) => {
    const q = Y.steppedAdc(t6, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 30, noiseLsb: 0.3, seed: 62, lsbV: 0.01, zeroV: 0.005, ...o });
    out.push({ name, unit: 'V', k: 1.96, result: St.analyseStepped(q.input, (i) => q.codes[i] + (set.codeMin ?? 0), null, S({ mode: 'stepped', ...set })), ...opt });
  };
  st({}, {}, 'stepped');
  st({ lsbV: 0.0102 }, { fullScale: 0.64, rangeLow: 0, correlated: true }, 'stepped typed, shared readings');
  st({ lsbV: -0.0102, zeroV: 0.64 }, { fullScale: 0.64, rangeLow: 0.64, codeMin: -32, bits: 6 }, 'stepped inverting, codes from −32');
  st({ fromLsb: 5, toLsb: 50, stepLsb: 0.7 }, { bits: 6, fullScale: 0.64, rangeLow: 0 }, 'stepped, ends not reached, coarse steps');
  st({ meterNoiseV: 2e-5 }, { level: 'half', groupTol: 5e-4 }, 'stepped, ½ crossing, typed step');
  st({ stepLsb: 0.45, noiseLsb: 0.25 }, { level: 'half', correlated: true }, 'stepped, ½ crossing, few steps');
  const h = (s) => t6.map((v, k) => v + s * (0.15 + 0.1 * Math.sin(k / 9)));
  for (const [level, correlated] of [['mean', false], ['half', true]]) {
    const q = W.sweptAdc(h(1), h(-1), { fromLsb: -2, toLsb: 65, stepLsb: 0.1, perStep: 20, sweeps: [1, -1, 1, -1], noise: W.skewed(0.5), seed: 92, lsbV: 0.01, zeroV: 0.005 });
    out.push({ name: `sweeps both ways, ${level === 'half' ? '½ crossing' : 'mean'}`, unit: 'V', k: 1.96, result: St.analyseStepped(q.input, (i) => q.codes[i], null, S({ mode: 'stepped', level, correlated, rangeLow: 0 })) });
  }
  {
    // Two columns of one file, through the worker's core as the page asks (BL401), with a hostile name and unit.
    const q = Y.steppedAdc(t6, { fromLsb: -1, toLsb: 64, stepLsb: 0.2, perStep: 12, noiseLsb: 0.3, seed: 64, lsbV: 0.01, zeroV: 0.005 });
    const text = `Time,Vin (mV),Code\n${Array.from(q.input, (v, i) => `${i},${(v * 1000).toFixed(6)},${q.codes[i]}`).join('\n')}\n`;
    const core = new (lib('lib/inl/worker/core.js').InlCore)();
    const logs = await core.open([{ name: 'adc.csv', data: new TextEncoder().encode(text), lastModified: 1 }]);
    const p = core.adc({ log: logs.logs[0].id, settings: { mode: 'stepped', columns: { input: logs.parts[0].channel === 'Code' ? 'Vin (mV)' : logs.parts[0].channel, codes: 'Code' }, fullScale: 640, rangeLow: 0 } });
    out.push({ name: 'two columns "$x$" \\n # of one file', unit: p.columns.inputUnit, k: 1.96, result: p.result });
  }
  return out;
}

/** The script's numbers and per-code table against the engine's result on `line`: [what, difference]. */
function compare(r, line, J, table) {
  const tr = r.transitions;
  const h = r.histogram;
  const l = line === 'terminal' ? tr.terminal : tr.bestFit;
  const g = line === 'terminal' ? tr.gain.terminal : tr.gain.bestFit;
  const o = line === 'terminal' ? tr.offset.terminal : tr.offset.bestFit;
  const levels = Array.from(tr.t).filter(Number.isFinite);
  const top = Math.max(...levels.map(Math.abs));
  // DNL and INL are differences of levels: their digits end at the levels' own.
  const lsb = Math.max(1, top / Math.abs(l.lsb));
  const d = [];
  const pair = (what, a, v, u, unit) => d.push([what, a ? rel(a[0], v, unit) : Infinity], [`${what} u`, a ? rel(a[1], u, 1e-12) : Infinity]);
  const none = (what, v) => d.push([what, v === null ? 0 : Infinity]);
  pair('max DNL', J.max_dnl, l.maxDnl.value, l.maxDnl.u, lsb);
  pair('max INL', J.max_inl, l.maxInl.value, l.maxInl.u, lsb);
  d.push(['codes of the extremes', J.max_dnl[2] === l.maxDnl.code && J.max_inl[2] === l.maxInl.code ? 0 : Infinity]);
  d.push(['RMS DNL', rel(J.rms_dnl, l.rmsDnl, lsb)], ['missing codes', JSON.stringify(J.missing) === JSON.stringify(tr.missing) ? 0 : Infinity]);
  const volts = h?.known ?? null;
  const q = volts ? (line === 'terminal' ? volts.terminal : volts.bestFit) : h ? null : l;
  if (q) pair('LSB', J.lsb, q.lsb, q.lsbU, Math.abs(q.lsb));
  if (tr.gain.kind === 'gain') {
    pair('gain', J.gain?.lsb, g.gainLsb, g.gainU, tr.m);
    pair('gain % FS', J.gain?.pct, g.pctFs, g.pctFsU, 100);
  } else none('gain', J.gain ?? null);
  if (tr.offset.kind === 'offset') {
    const fs = tr.gain.fullScale;
    pair('offset', J.offset?.value, o.offset, o.offsetU, fs);
    pair('offset LSB', J.offset?.lsb, o.offsetLsb, o.offsetLsbU, tr.m);
    pair('offset % FS', J.offset?.pct, o.pctFs, o.pctFsU, 100);
    pair('G', J.offset?.G, o.g, o.gU, 1);
    pair('V_os', J.offset?.V_os, o.vos, o.vosU, fs);
  } else none('offset', J.offset ?? null);
  if (h) {
    if (h.sine) {
      pair('amplitude', J.amplitude, h.sine.amplitudeLsb, h.sine.amplitudeU, 1);
      pair('sine offset', J.sine_offset, h.sine.offsetLsb, h.sine.offsetU, tr.m);
      d.push(['overdrive', Math.max(rel(J.overdrive[0], h.sine.overdriveLowLsb, tr.m), rel(J.overdrive[1], h.sine.overdriveHighLsb, tr.m))]);
    } else d.push(['range', Math.max(rel(J.range[0], h.ramp.fromLsb, tr.m), rel(J.range[1], h.ramp.toLsb, tr.m))]);
    d.push(['known to', rel(J.known_to, h.beta99Lsb, 1e-12)], ['samples', J.samples === h.total ? 0 : Infinity], ['both ends', J.both_ends === (h.clipped.low && h.clipped.high) ? 0 : Infinity]);
  } else {
    const s = r.stepped;
    d.push(['steps', J.steps === s.steps ? 0 : Infinity], ['input range', Math.max(rel(J.range[0], s.inputFrom, top), rel(J.range[1], s.inputTo, top))], ['not reached', JSON.stringify(J.not_reached) === JSON.stringify(tr.notFound) ? 0 : Infinity]);
    const y = s.hysteresis;
    if (y.kind === 'hysteresis') {
      pair('hysteresis', J.hysteresis?.max, y.max.value / y.lsb, y.max.u / y.lsb, lsb);
      pair('mean hysteresis', J.hysteresis?.mean, y.mean / y.lsb, y.meanU / y.lsb, lsb);
      d.push(['hysteresis code', J.hysteresis?.max[2] === y.max.code ? 0 : Infinity]);
    } else none('hysteresis', J.hysteresis);
  }
  const [head, ...body] = table;
  const col = (name) => body.map((c) => (c[head.indexOf(name)] === '' ? NaN : Number(c[head.indexOf(name)])));
  const worst = (what, a, b, unit) => d.push([what, a.length === b.length ? Math.max(...a.map((v, i) => rel(v, b[i], unit))) : Infinity]);
  worst('levels', body.map((c) => (c[1] === '' ? NaN : Number(c[1]))), Array.from(tr.t), top);
  if (volts) worst('levels in the input\'s unit', col(head[2]), Array.from(volts.t), Math.max(...Array.from(volts.t).filter(Number.isFinite).map(Math.abs)));
  worst('DNL', col('DNL (LSB)'), Array.from(l.dnl), lsb);
  worst('INL', col('INL (LSB)'), Array.from(l.inl), lsb);
  return d;
}

export async function adcScripts({ lib, python, outDir, workers }) {
  const T = lib('lib/inl/export/adcTables.js');
  const { adcScriptText } = lib('lib/inl/export/adcScript.js');
  const dir = join(outDir, 'adc');
  mkdirSync(dir, { recursive: true });
  const cases = await fixtures(lib);
  const jobs = [];
  cases.forEach((c, i) => {
    const r = c.result;
    const text = (sep) => (r.histogram ? T.adcHistText(T.adcRows(r, c.k), sep) : T.adcStepsText(r, c.unit, sep));
    const csv = `case${i}.csv`;
    writeFileSync(join(dir, csv), `﻿${text(',')}`);
    // The Codes table serves a histogram's script as well, and a TSV any.
    const other = `case${i}-other.tsv`;
    writeFileSync(join(dir, other), r.histogram ? T.adcCodesText(T.adcRows(r, c.k), 'LSB', true, c.k, '\t', T.adcExtraOf(r, 'V')) : text('\t'));
    const py = join(dir, `case${i}.py`);
    writeFileSync(py, adcScriptText({ name: c.name, unit: c.unit, result: r, line: 'terminal', k: c.k, file: csv, written: '2026-12-23T00:00:00Z', commit: 'abc1234', url: 'http://localhost/inl-dnl/main' }));
    for (const [line, args] of [['terminal', []], ['best-fit', [other]]]) jobs.push({ c, line, out: `case${i}-${line}.csv`, run: () => runPy(python, py, dir, {}, undefined, [...args, '--line', line, '--json', '--out', `case${i}-${line}.csv`]) });
    jobs.push({ c, line: null, run: () => runPy(python, py, dir) });
  });
  const runs = await pool(jobs.map((j) => j.run), workers);
  const worst = new Map();
  jobs.forEach((j, i) => {
    const r = runs[i];
    const at = `ADC script, ${j.c.name}${j.line ? `, ${j.line}` : ''}`;
    if (!ok(r.code === 0 && !r.err.trim(), `${at}: exit ${r.code}: ${r.err.trim().split('\n').slice(-3).join(' | ')}`)) return;
    if (j.line === null) {
      const l = j.c.result.transitions.terminal;
      const sign = (v) => `${v < 0 ? '' : '+'}${v.toFixed(3)} +- `;
      ok(r.out.includes(`Max |DNL|       ${sign(l.maxDnl.value)}${(j.c.k * l.maxDnl.u).toFixed(3)} LSB at code ${l.maxDnl.code}`) && r.out.includes(`Max |INL|       ${sign(l.maxInl.value)}`), `${at}: prints ${r.out.split('\n').slice(0, 3).join(' | ')}`);
      j.c.printed = r.out;
      return;
    }
    const d = compare(j.c.result, j.line, JSON.parse(r.out), rows(readFileSync(join(dir, j.out), 'utf8')));
    for (const [what, v] of d) ok(v <= TOL, `${at}: ${what} differs by ${v.toExponential(2)} (${TOL} allowed)`);
    const w = d.reduce((a, b) => (b[1] > a[1] ? b : a));
    if (!(worst.get(j.c)?.[1] >= w[1])) worst.set(j.c, w);
  });
  console.log(`  K23 (BL407): the numpy script of ${cases.length} ADC tests on both lines, from the CSV it is saved with, against the engine:`);
  for (const [c, [what, v]] of worst) console.log(`    ${c.name}: within ${v.toExponential(1)} (${what})`);
  writeFileSync(join(dir, 'printed.txt'), cases.map((c) => c.printed).join('\n'));
}
