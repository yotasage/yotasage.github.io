// U4c-1 (P18, D37): each check's fix clears that check by the engine's own rule when applied and analysed again; a
// check with no fix offers none; the coherent N holds whole cycles; and a named action's undo label says what changed.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { analyzeDataset } from './metrics/analyze';
import { datasetFromColumns } from './data/signal';
import { generateBuiltinPreset } from './data/presetGen';
import type { BuiltinPresetId } from './data/presets';
import { defaultDoc, defaultSetupFor, defaultSignalFor, metaOf } from './state/doc';
import type { ParsedDataset, Setup, SignalDef } from './types';
import { checkFix, checkFixes, coherentN, snapN, type FixId } from './checkFixes';
import { isPendingWhat, resolveLabel, whatLabel } from './state/history';
import { fmtBandLabel } from './format';
import { en as checksEn } from '../ui/i18n/fftCheckText';
import { nb as checksNb } from '../ui/i18n/fftCheckTextNb';

/** A record of `n` samples with a little seeded noise (as the harness's fixtures). */
function file(name: string, n: number, f: (i: number) => number, noise = 1e-5): ParsedDataset {
  const v = new Float64Array(n);
  let s = 7;
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    v[i] = f(i) + noise * (s / 4294967296 - 0.5);
  }
  return datasetFromColumns(name, `${name}.npy`, 'npy', [{ name: 'y', values: v }], 1e6);
}

function analyse(ds: ParsedDataset, setupOver: Partial<Setup> = {}, signalOver: Partial<SignalDef> = {}) {
  const meta = metaOf(ds, 'file');
  const setup = { ...defaultSetupFor(meta), ...setupOver };
  const signal = { ...defaultSignalFor(meta), ...signalOver };
  return { setup, signal, result: analyzeDataset(ds, signal, setup), rows: ds.rows };
}

/** Applies the fix of check `id` and analyses again: the fix's id and the checks after. */
function fixAndRun(ds: ParsedDataset, id: string, setupOver: Partial<Setup> = {}, signalOver: Partial<SignalDef> = {}) {
  const a = analyse(ds, setupOver, signalOver);
  const chk = a.result.checks.find((c) => c.id === id);
  assert.ok(chk, `${id} fires on the fixture (got ${a.result.checks.map((c) => c.id).join(' ')})`);
  const fix = checkFix(chk, a);
  assert.ok(fix, `${id} has a fix`);
  const after = analyzeDataset(ds, { ...a.signal, ...fix.signal }, { ...a.setup, ...fix.setup });
  return { fix, before: a, after: after.checks.map((c) => c.id) };
}

const sine = (cycles: number, len: number, amp = 0.4, dc = 0) => (i: number) => dc + amp * Math.sin((2 * Math.PI * cycles * i) / len + 0.3);
const preset = (id: BuiltinPresetId) => generateBuiltinPreset(id);

describe('check fixes (U4c-1, P18)', () => {
  it('C1: a coherent N, found near N, clears it', () => {
    const ds = file('c1', 8192, sine(1013, 7919));
    const { fix, after } = fixAndRun(ds, 'C1');
    assert.equal(fix.id satisfies FixId, 'coherent');
    assert.equal(fix.setup?.n, 7919);
    assert.ok(!after.includes('C1'), after.join(' '));
  });
  it('C10 with a typed window: Auto clears it; with Auto: the coherent N', () => {
    const r = fixAndRun(preset('non-coherent'), 'C10', { window: 'rectangular' });
    assert.equal(r.fix.id, 'window-auto');
    assert.ok(!r.after.includes('C10'), r.after.join(' '));
    const c = fixAndRun(file('c1', 8192, sine(1013, 7919)), 'C10', { window: 'rectangular' });
    assert.ok(!c.after.includes('C10'));
  });
  it('C5: counting up to the harmonic before the first overlap clears it', () => {
    const ds = file('c5', 7168, (i) => {
      const s = Math.sin((2 * Math.PI * i) / 7 + 0.2);
      return 0.4 * s + 0.004 * s * s + 0.002 * s * s * s;
    });
    const { fix, after } = fixAndRun(ds, 'C5');
    assert.equal(fix.setup?.conventions?.harmonicsCount, 3);
    assert.ok(!after.includes('C5'), after.join(' '));
  });
  it('C6: Offset takes the DC off', () => {
    const { fix, after } = fixAndRun(file('c6', 4096, sine(101, 4096, 0.1, 1)), 'C6');
    assert.equal(fix.signal?.offset, -1);
    assert.ok(!after.includes('C6'), after.join(' '));
  });
  it('C8 with two tones: two-tone mode clears it', () => {
    const { fix, after } = fixAndRun(preset('two-tone'), 'C8', { twoToneMode: false });
    assert.equal(fix.id, 'two-tone');
    assert.ok(!after.includes('C8'), after.join(' '));
  });
  it('C13: the zoom kept under fs/2 clears it', () => {
    const { fix, after } = fixAndRun(preset('adc-12bit'), 'C13', { estimator: 'czt', cztF1: 20e6, cztF2: 60e6 });
    assert.equal(fix.setup?.cztF2, 50e6);
    assert.ok(!after.includes('C13'), after.join(' '));
  });
  it('no fix where no single setting clears the check (C3, C4, C9, and C1 without a coherent N near N)', () => {
    for (const [id, over] of [['delta-sigma', {}], ['variable-step', {}], ['non-coherent', {}]] as const) {
      const a = analyse(preset(id), over);
      for (const c of a.result.checks) if (['C3', 'C4', 'C9', 'C1'].includes(c.id)) assert.equal(checkFix(c, a), null, `${id} ${c.id}`);
    }
  });
  it('the coherent N holds whole cycles; Snap falls back to the nearest whole number of cycles', () => {
    const a = analyse(file('c1', 8192, sine(1013, 7919)));
    assert.equal(coherentN(a), 7919);
    assert.equal(snapN(a), 7919);
    const b = analyse(preset('non-coherent'));
    assert.equal(coherentN(b), null);
    const n = snapN(b);
    assert.ok(n !== null && Math.abs((b.result.tone.cycles / 4096) * n - Math.round((b.result.tone.cycles / 4096) * n)) < 0.06, String(n));
  });
  it('C16: a band that leaves out the strongest tone; no band, or the band widened to it, clears it (U7e)', () => {
    const owner: [number, number] = [0, 100.77e3];
    for (const [id, f0] of [['adc-12bit', 21.4e6], ['variable-step', 317e3], ['two-tone', 11.8e6], ['interleaved-4ch', 29.93e6]] as const) {
      const ds = preset(id);
      const meta = metaOf(ds, 'preset', id);
      const a = analyse(ds, { ...defaultSetupFor(meta), band: owner });
      const chk = a.result.checks.find((c) => c.id === 'C16');
      assert.ok(chk, `${id}: ${a.result.checks.map((c) => c.id).join(' ')}`);
      assert.equal(a.result.checks[0].id, 'C16', `${id} first`);
      const fixes = checkFixes(chk, a);
      assert.deepEqual(fixes.map((f) => f.id), ['band-clear', 'band-widen']);
      assert.equal(fixes[0].setup?.band, null);
      for (const fix of fixes) {
        const r = analyzeDataset(ds, a.signal, { ...a.setup, ...fix.setup });
        assert.ok(!r.checks.some((c) => c.id === 'C16'), `${id} ${fix.id}: ${r.checks.map((c) => c.id).join(' ')}`);
        assert.ok(Math.abs(r.tone.refinedFreqHz / f0 - 1) < 0.01, `${id} ${fix.id}: f0 ${r.tone.refinedFreqHz}`);
      }
    }
    // A band holding the tone (the ΔΣ example's own, a file's) says nothing.
    const ds = preset('delta-sigma');
    assert.ok(!analyse(ds, defaultSetupFor(metaOf(ds, 'preset', 'delta-sigma'))).result.checks.some((c) => c.id === 'C16'));
    assert.ok(!analyse(file('band', 8192, sine(1013, 8192)), { band: [100e3, 200e3] }).result.checks.some((c) => c.id === 'C16'));
  });
  it('every fix and every check has its words in English and Norwegian', () => {
    for (const id of ['coherent', 'window-auto', 'harmonics', 'offset', 'two-tone', 'zoom', 'band-clear', 'band-widen']) assert.ok(`fft.fix.${id}` in checksEn && `fft.fix.${id}` in checksNb, id);
    assert.ok('fft.checks.C16' in checksEn && 'fft.checks.C16' in checksNb);
    for (let i = 1; i <= 15; i++) assert.ok(`fft.look.C${i}` in checksEn, `C${i}`);
  });
});

describe('named undo labels (U4c-1, P2)', () => {
  it('a pending label is worded with its change, N first', () => {
    const before = defaultDoc();
    const after = { ...before, setup: { ...before.setup, n: 4093, window: 'auto' as const, estimator: 'dft' as const } };
    const pending = { key: 'fft.undo.what', params: { what: 'fft.setup.snapCycles' } };
    assert.ok(isPendingWhat(pending));
    const l = resolveLabel(pending, { ...before, setup: { ...before.setup, n: 4096, window: 'hann' } }, after);
    assert.equal(l.params?.field, 'n');
    assert.equal(l.params?.from, 4096);
    assert.equal(l.params?.to, 4093);
    assert.equal(l.key, 'fft.undo.whatMore');
    const one = whatLabel('fft.fix.offset', before, { ...before, signal: { ...before.signal, offset: -1 } });
    assert.deepEqual(one, { key: 'fft.undo.what', params: { what: 'fft.fix.offset', field: 'offset', from: 0, to: -1 } });
  });
  it('C16: its fix and undo words give the band edges in the page frequency format (U7g, BL326)', () => {
    const before = defaultDoc();
    const owner = { ...before, setup: { ...before.setup, band: [0, 100.77e3] as [number, number] } };
    const label = (to: [number, number] | null) => whatLabel('fft.fix.band-widen', owner, { ...owner, setup: { ...owner.setup, band: to } });
    const w = label([0, 320e3]).params!;
    assert.equal(`${fmtBandLabel(String(w.from))} → ${fmtBandLabel(String(w.to))}`, '0–100.77 kHz → 0–320 kHz');
    assert.equal(fmtBandLabel(String(label([10e3, 80e3]).params!.to)), '10–80 kHz');
    assert.equal(fmtBandLabel(String(label([500, 2e3]).params!.to)), '500 Hz–2 kHz');
    assert.equal(fmtBandLabel(String(label([0, 22e6]).params!.to)), '0–22 MHz');
    assert.equal(label(null).params!.to, '—');
    assert.equal(fmtBandLabel('—'), '—');
  });
  it('C1 on a Welch estimate says "segment", in English and Norwegian (U7g, BL323)', () => {
    const ds = file('welch', 8192, sine(1013.37, 8192));
    const dft = analyse(ds).result.checks.find((c) => c.id === 'C1');
    const welch = analyse(ds, { estimator: 'welch' }).result.checks.find((c) => c.id === 'C1');
    assert.ok(dft && welch, 'C1 on both');
    assert.equal(dft.words, undefined);
    assert.equal(welch.words, 'fft.checks.C1seg');
    assert.match(checksEn['fft.checks.C1seg'], /each Welch segment/);
    assert.match(checksNb['fft.checks.C1seg'], /hvert Welch-segment/);
  });
});
