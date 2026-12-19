// Step L13b of docs/inl-dnl/milestones.md: the architecture charts (Bits, Averaging), the DNL chart's carry marks, the
// INL chart's polynomial overlay and the hints in words, on the owner-like synth of lib/inl/arch.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkItems } from '../../plotter/scene/list';
import { allanOf, allanPlan, allanResult, analyseArch } from '../arch';
import { analyseBitWeights } from '../bitweights';
import { hintTarget, hintText, secondsText } from '../hintWords';
import { findLevels } from '../levels';
import { analyseLinearity } from '../linearity';
import { defaultSelection, selectionMask } from '../selection';
import { detectSteps } from '../steps';
import { ownerPairSpec, synthPair, synthView } from '../synth';
import { en } from '../../ui/i18n/inlArch';
import { nb } from '../../ui/i18n/inlArchNb';
import { en as cmpEn } from '../../ui/i18n/inlCompare';
import { allanData, allanIndexAt, allanList, bitsCatAt, bitsData, bitsList, carryMarks, polyAt, polyOverlays } from './arch';
import { resultsLayout, resultsList, resultsSeries } from './results';
import { LIGHT_THEME } from './theme';

function owner() {
  const spec = ownerPairSpec({ codes: 64, dwell: 60, runs: 2, filesPerLog: 1 });
  spec.p.drift = undefined;
  const view = synthView(synthPair(spec).p.truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  const levels = findLevels(steps);
  const res = analyseLinearity(steps, levels);
  const bw = analyseBitWeights(res);
  const plan = allanPlan(view, mask, steps, levels);
  const allan = allanResult(plan.specs.map((s) => allanOf(view, s)), plan);
  const arch = analyseArch({ table: res.table, bitWeights: bw, steps, levels, allan });
  return { res, bw, arch };
}
const O = owner();

const words = (dict: Record<string, string>) => (key: string, vars: Record<string, string | number> = {}) => {
  const s = dict[key];
  assert.ok(s !== undefined, `missing word ${key}`);
  return s.replace(/\{(\w+)\}/g, (_, n) => String(vars[n]));
};
const names = { combined: 'All runs', run: (r: number) => `Run ${r + 1}`, change: (r: number, a: number) => `Run ${r + 1} − Run ${a + 1}` };
const bitWords = { y: 'Weight error (LSB)', cat: (c: { kind: string; index: number }) => `b${c.index}`, residual: 'Left (LSB)', code: 'Code' };

test('Bits: six bits with intervals, each run beside them, the residual strip; the change view puts bit 5 largest', () => {
  const d = bitsData(O.bw, 'error', '95', names)!;
  assert.deepEqual(d.cats.map((c) => c.index), [0, 1, 2, 3, 4, 5]);
  assert.equal(d.series[0].style, 'bar');
  assert.equal(d.series.filter((s) => s.style === 'dot').length, 2);
  const w5 = O.bw.combined!.weights.find((w) => w.kind === 'bit' && w.index === 5)!;
  assert.equal(d.series[0].values[5], w5.errorLsb);
  // K6c's run model gives each weight its own coverage factor (Student t on runs − 1); 1.96 only without it.
  assert.ok(Math.abs(d.series[0].bars[5] - (w5.k95 ?? 1.96) * w5.errorU) < 1e-15);
  assert.ok(Math.abs(bitsData(O.bw, 'error', 'u', names)!.series[0].bars[5] - w5.errorU) < 1e-15);
  const c = bitsList({ width: 640, height: 360, data: d, theme: LIGHT_THEME, colour: '#0072B2', words: bitWords, hover: 2 });
  assert.equal(c.bars, 6);
  assert.equal(c.intervals, 6);
  assert.equal(c.dots, 12);
  assert.equal(c.strip, O.bw.combined!.codes.length);
  assert.equal(bitsCatAt(c.layout, c.layout.plotX + c.layout.plotW * (5.5 / 6)), 5);
  assert.equal(bitsCatAt(c.layout, 2), -1);
  const ch = bitsData(O.bw, 'change', 'u', names)!;
  assert.equal(ch.unit, 'V');
  assert.equal(ch.series.length, 1);
  assert.equal(ch.cats[ch.largest!.cat].index, 5);
  assert.ok(Math.abs(ch.largest!.value - 0.85e-3) < 0.1e-3, String(ch.largest!.value));
  const cc = bitsList({ width: 640, height: 360, data: ch, theme: LIGHT_THEME, colour: '#0072B2', words: bitWords, hover: null });
  assert.equal(cc.bars, 6);
  assert.equal(cc.dots, 0);
  assert.equal(bitsData(null, 'error', '95', names), null);
});

test('Averaging: the picked code or mid-scale, log–log curves, the minimum marked, a grid point under the pointer', () => {
  const mid = O.arch.allan!.midCode!;
  const d = allanData(O.arch, 9999)!;
  assert.equal(d.code, mid);
  const some = O.arch.allan!.codes[0].code;
  assert.equal(allanData(O.arch, some)!.code, some);
  assert.ok(d.timed);
  const w = { x: 'τ (s)', y: 'Deviation (V)', adev: 'Allan', bm: 'batch', white: 'white', min: 'minimum' };
  const c = allanList({ width: 640, height: 360, data: d, theme: LIGHT_THEME, colour: '#0072B2', words: w, hover: 1 });
  assert.equal(c.points, d.curves[0].m.length);
  assert.equal(c.falling, d.curves[0].min.atEdge);
  let texts = 0;
  for (const it of walkItems(c.list.items)) if (it.k === 'text' && it.text === 'minimum') texts++;
  assert.equal(texts, 1);
  assert.equal(allanIndexAt(c.layout, d, c.layout.plotX + c.layout.plotW), d.curves[0].m.length - 1);
  assert.equal(allanIndexAt(c.layout, d, c.layout.plotX), 0);
  assert.equal(allanData(null, 3), null);
});

test('DNL chart: every major carry marked, the largest named with their bit; INL chart: the polynomial overlays', () => {
  const marks = carryMarks(O.arch.carries);
  assert.equal(marks.length, 1 + 2 + 4 + 8 + 16);
  const top = marks.find((m) => m.code === 32)!;
  assert.ok(top.label && top.kind === 'carry' && top.index === 5 && top.prevCode === 31);
  assert.equal(marks.filter((m) => m.label).length, 3);
  const s = resultsSeries(O.res.table, '95')!;
  const rw = { code: 'Code', level: 'Level', residual: 'Residual', inl: 'INL', dnl: 'DNL', dnlValue: 'DNL', count: 'Steps', line: 'line', majorCarry: 'major carry', carry: (m: { index: number }) => `bit ${m.index}` };
  const guides = { half: false, one: false };
  const dnl = resultsList({ width: 640, height: 320, kind: 'dnl', series: s, theme: LIGHT_THEME, colour: '#0072B2', guides, pick: null, hover: null, words: rw, carries: marks }, resultsLayout('dnl', 640, 320, s, guides));
  assert.equal(dnl.carries, 31);
  assert.ok(dnl.carryLabels.includes('32:bit 5'), dnl.carryLabels.join());
  let named = false;
  for (const it of walkItems(dnl.list.items)) if (it.k === 'text' && /major carry 31→32 \(bit 5\)/.test(it.text)) named = true;
  assert.ok(named);
  const plain = resultsList({ width: 640, height: 320, kind: 'dnl', series: s, theme: LIGHT_THEME, colour: '#0072B2', guides, pick: null, hover: null, words: rw });
  assert.equal(plain.carries, 0);
  const ov = polyOverlays(O.arch.poly, [2, 3], (n, e) => `${n}: ${(e * 100).toFixed(1)} %`);
  assert.equal(ov.length, 2);
  const f3 = O.arch.poly.fits.find((f) => f.degree === 3)!;
  const li = 10;
  const code = O.res.table.levels[li].code;
  assert.ok(Math.abs(polyAt(f3, code) - (O.res.table.chosen!.inl[li] - f3.residual[li])) < 1e-9);
  const inl = resultsList({ width: 640, height: 320, kind: 'inl', series: s, theme: LIGHT_THEME, colour: '#0072B2', guides, pick: null, hover: null, words: rw, poly: ov });
  assert.equal(inl.polys, 2);
});

test('hints in words: every key in English and Norwegian, no placeholder left, the carry with its bit and numbers', () => {
  const tEn = words({ ...en, ...cmpEn });
  const tNb = words(nb);
  assert.ok(O.arch.hints.length >= 3);
  for (const h of O.arch.hints) {
    for (const t of [tEn, tNb]) {
      const s = hintText(t, h);
      assert.ok(s.length > 20 && !/[{}]|undefined|NaN/.test(s), `${h.key}: ${s}`);
    }
    assert.ok(hintTarget(h).chart);
  }
  const cl = O.arch.hints.find((h) => h.key === 'carryLargest')!;
  const e = hintText(tEn, cl);
  assert.match(e, /bit 5's major carry 31→32: DNL −0\.\d{4} ± 0\.\d{4} LSB, where the bit weights predict −0\.\d{4} LSB \(the mid-scale step\)/);
  assert.match(hintText(tNb, cl), /største mente fra bit 5, 31→32: DNL −0\.\d{4}/);
  assert.deepEqual(hintTarget(cl), { chart: 'dnl', code: 32 });
  const mv = O.arch.hints.find((h) => h.key === 'bitMoved')!;
  assert.match(hintText(tEn, mv), /^bit 5's weight moved \+\d+(\.\d+)? µV .* from run \d+ to run \d+; it is the bit of the largest step error\.$/);
  // Every key's words exist in both languages, the same placeholders in each.
  for (const k of Object.keys(en) as (keyof typeof en)[]) {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    assert.equal(ph(nb[k]), ph(en[k]), k);
  }
  assert.equal(secondsText(256), '256 s');
  assert.equal(secondsText(91.2), '91.2 s');
  assert.equal(secondsText(0.5), '500 ms');
  assert.equal(secondsText(1800), '30.0 min');
});
