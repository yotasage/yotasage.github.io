// The tone budgets: A-SNR-C, A-SNR-NC, A-SNR-W, A-HARM, A-NOSPUR, A-F0, A-SINE, A-LEVEL, A-IMD, A-TWO (D45: the
// two-tone noise account), A-MATLAB, A-PLOTTER and the interleaving spurs, through runAnalysis (the worker's entry), against each fixture's truth; the REF rows
// check the numpy reference itself against the truth.

import * as importedAnalyze from '../../../lib/fft/metrics/analyze.ts';
import * as importedWindows from '../../../lib/dsp/windows.ts';
import * as importedFacts from '../../../lib/dsp/windowFacts.ts';
import * as importedHarmonics from '../../../lib/plotter/harmonics.ts';
import * as importedSliced from '../../../lib/plotter/worker/sliced.ts';
import * as importedPresets from '../../../lib/fft/data/presetGen.ts';
import { FIXTURES, HARM_NOISE, fixture, makeToneHarmNoise, makeTwoToneNoise, stamp, FS_PP } from './fixtures/families.mjs';
import { guard, loadRef, rel, row, unwrap } from './lib.mjs';

const A = unwrap(importedAnalyze);
const WIN = unwrap(importedWindows);
const FACTS = unwrap(importedFacts);
const HARM = unwrap(importedHarmonics);
const SL = unwrap(importedSliced);
const PRESETS = unwrap(importedPresets);

export function analyse(fx, over = {}) {
  const setup = A.createDefaultSetup({ ...fx.setup, ...over, conventions: { ...A.DEFAULT_CONVENTIONS, ...(over.conventions ?? {}) } });
  return A.runAnalysis({ datasetName: fx.name, signalLabel: fx.name, unit: fx.unit ?? 'V', time: fx.time ?? null, samples: fx.samples, cmMonitor: null, setup });
}
export const mv = (r, id) => r.metrics.find((m) => m.id === id)?.value ?? null;
const WINDOWS = WIN.WINDOW_OPTIONS;
const names = (fam) => FIXTURES.filter((d) => d.family === fam && d.tier === 'fast').map((d) => d.name);

/** Peak-bin SFDR of a result (D11): the tone's peak bin against the largest bin outside the tone's and DC's leakage,
 * the leakage from the window's exact DTFT at the true offset, cut at the true noise floor − 10 dB. */
function peakBinSfdr(r, fx, noisePower) {
  const P = r.spectrum.power;
  const n = r.setup.n;
  const w = WIN.generateWindow(r.resolvedWindow, n, r.setup.windowParams);
  const u = fx.truth.f0Bins;
  const k0 = Math.round(u);
  const thr = noisePower / (n / 2) / 10;
  const ref = FACTS.dtftMag(w, k0 - u);
  const w0 = FACTS.dtftMag(w, 0);
  let peak = 0;
  for (let k = 1; k < P.length; k++) {
    if (Math.abs(k - u) < 1) continue;
    if (Math.abs(k - u) < 40 && P[k0] * (FACTS.dtftMag(w, k - u) / ref) ** 2 > thr) continue;
    if (k < 40 && P[0] * 2 * (FACTS.dtftMag(w, k) / w0) ** 2 > thr) continue;
    if (P[k] > peak) peak = P[k];
  }
  let top = 0;
  for (let k = k0 - 2; k <= k0 + 2; k++) top = Math.max(top, P[k]);
  return 10 * Math.log10(top / peak);
}

export async function runToneChecks() {
  const mref = loadRef('metrics.json')?.fixtures ?? {};
  const matlab = loadRef('matlab.json');

  // --- references against the truth (they must agree, or the reference is wrong) and fresh -----------------------
  for (const [name, r] of Object.entries(mref)) {
    await guard('REF', name, () => {
      const fx = fixture(name);
      const s = stamp(fx.samples);
      if ((rel(s.sum, r.stamp.sum) > 1e-9 && Math.abs(s.sum - r.stamp.sum) > 1e-9) || rel(s.sumsq, r.stamp.sumsq) > 1e-12) {
        row({ budget: 'REF', fixture: name, ok: false, detail: 'the fixture differs from the one the reference read: run npm run refs' });
        return;
      }
      const t = fx.truth;
      if (r.snrDb !== undefined && t.snrDb !== undefined) {
        const tol = fx.family === 'tone-nc' ? 0.2 : fx.family === 'two-tone-noise' ? 0.05 : 0.1;
        const d = Math.max(Math.abs(r.snrDb - t.snrDb), Math.abs(r.sinadDb - t.sinadDb));
        row({ budget: 'REF', fixture: `${name} numpy`, value: r.snrDb, truth: t.snrDb, diff: r.snrDb - t.snrDb, ok: d <= tol, detail: `SNR and SINAD (${r.window}) within ±${tol} dB; ENOB ${r.enob.toFixed(3)} vs ${t.enob.toFixed(3)}` });
      }
      if (r.fit3 && t.ampPk !== undefined) {
        const hi = (t.nominalSnrDb ?? 200) >= 96 && (t.snrDb ?? 200) >= 96;
        const dA = rel(r.fit3.A, t.ampPk);
        const dOff = Math.abs(r.fit3.offset - (t.offset ?? t.mean ?? 0)) / t.ampPk;
        const dF = Math.abs(r.fit4.f0Bins - t.f0Bins);
        const dS = Math.abs(r.fit4.sinadDb - t.sinadDb);
        const ok = dS <= (fx.family === 'tone-nc' ? 0.2 : 0.1) && dF <= 1e-5 && (!hi || (dA <= 1e-6 && dOff <= 1e-6));
        row({
          budget: 'REF', fixture: `${name} 1057 fit`, value: r.fit4.sinadDb, truth: t.sinadDb, diff: r.fit4.sinadDb - t.sinadDb,
          ok, status: !ok && !hi ? 'NOTE' : undefined,
          detail: `SINAD of the 4-parameter fit; A ${dA.toExponential(1)} rel, offset ${dOff.toExponential(1)}, f0 ${dF.toExponential(1)} bin${hi ? '' : ' (below 96 dB the noise moves A, offset and f0 past the budget: not judged)'}`,
        });
      }
    });
  }

  // --- REF: the numpy port of MATLAB's snr, sinad, thd, sfdr (ref-metrics.py matlabLike) equals MATLAB ------------
  if (matlab) {
    const list = Array.isArray(matlab.fixtures) ? matlab.fixtures.map((f) => [f.name, f]) : Object.entries(matlab.fixtures);
    let worst = 0, at = '', count = 0;
    for (const [name, m] of list) {
      const port = mref[name]?.matlabLike;
      if (!port || m.toi !== undefined) continue;
      for (const k of ['snr', 'sinad', 'thd', 'sfdr', 'snrAliased', 'thdAliased']) {
        if (!(Number.isFinite(m[k]) && Number.isFinite(port[k])) || m.snr >= 250) continue;
        count++;
        const d = Math.abs(port[k] - m[k]);
        if (d > worst) { worst = d; at = `${name} ${k}`; }
      }
    }
    row({ budget: 'REF', fixture: 'port = MATLAB', value: worst, truth: 0, diff: worst, ok: count > 0 && worst <= 1e-6, detail: `${count} figures, largest difference at ${at || '—'} (SNR < 250 dB)` });
  }

  // --- A-SNR-C: coherent tones, SNR, SINAD ±0.1 dB and ENOB ±0.02 bit -----------------------------------------
  for (const name of [...names('tone-coh'), ...names('adc-codes')]) {
    await guard('A-SNR-C', name, () => {
      const fx = fixture(name);
      const r = analyse(fx);
      const t = fx.truth;
      const snr = mv(r, 'M-SNR'), sinad = mv(r, 'M-SNDR'), enob = mv(r, 'M-ENOB');
      const ok = Math.abs(snr - t.snrDb) <= 0.1 && Math.abs(sinad - t.sinadDb) <= 0.1 && Math.abs(enob - t.enob) <= 0.02;
      row({ budget: 'A-SNR-C', fixture: name, value: snr, truth: t.snrDb, diff: snr - t.snrDb, ok, xfail: XF['A-SNR-C'][name] ?? '', detail: `SINAD ${(sinad - t.sinadDb).toFixed(3)} dB, ENOB ${(enob - t.enob).toFixed(4)} bit off; window ${r.resolvedWindow}` });
    });
  }

  // --- A-SNR-NC (Auto) ---------------------------------------------------------------------------------------------
  const ncCache = new Map();
  const nc = (name, window = 'auto') => {
    const k = `${name}|${window}`;
    if (!ncCache.has(k)) ncCache.set(k, analyse(fixture(name), { window }));
    return ncCache.get(k);
  };
  for (const name of names('tone-nc')) {
    await guard('A-SNR-NC', name, () => {
      const fx = fixture(name);
      const r = nc(name);
      const snr = mv(r, 'M-SNR');
      row({ budget: 'A-SNR-NC', fixture: name, value: snr, truth: fx.truth.snrDb, diff: snr - fx.truth.snrDb, ok: Math.abs(snr - fx.truth.snrDb) <= 0.2, xfail: XF['A-SNR-NC'][name] ?? '', detail: `Auto → ${r.resolvedWindow}${r.tone.isCoherent ? ' (taken as coherent)' : ''}` });
    });
  }

  // --- A-SNR-W and A-F0: every fixed window -----------------------------------------------------------------------
  for (const window of WINDOWS) {
    await guard('A-SNR-W', window, () => {
      const res = ['tone-nc-0.5-96', 'tone-nc-0.25-96'].map((name) => {
        const fx = fixture(name);
        const r = nc(name, window);
        const snr = mv(r, 'M-SNR');
        // Within ±0.2 dB of the truth, or the leakage-limited check (C10) fires naming the window's limit L and the
        // SNR is within ±0.2 dB of the truth and L combined (accuracy.md §4).
        const lim = r.checks.find((c) => c.name === 'leakage-limited');
        const t = fx.truth.snrDb;
        const comb = lim ? -10 * Math.log10(10 ** (-t / 10) + 10 ** (-lim.params.limitDb / 10)) : null;
        const ok = Math.abs(snr - t) <= 0.2 || (comb !== null && Math.abs(snr - comb) <= 0.2);
        return { name, snr, t, ok, lim: lim?.params.limitDb ?? null, comb };
      });
      const w = res.reduce((a, b) => (Math.abs(b.snr - b.t) > Math.abs(a.snr - a.t) ? b : a));
      const said = (x) => `${x.name.slice(8)} ${x.snr.toFixed(2)}${x.lim !== null ? ` (limit ${x.lim.toFixed(2)}, combined ${(x.snr - x.comb).toFixed(3)})` : ''}`;
      row({ budget: 'A-SNR-W', fixture: `${window} (δ .25, .5)`, value: w.snr, truth: w.t, diff: w.snr - w.t, ok: res.every((x) => x.ok), xfail: XF['A-SNR-W'][window] ?? '', detail: `${res.map(said).join(', ')} dB` });
    });
    await guard('A-F0', window, () => {
      const res = ['tone-nc-0.5-96', 'tone-nc-0.25-96', 'tone-nc-0.5-60', 'tone-nc-0.25-60'].map((name) => {
        const fx = fixture(name);
        const r = nc(name, window);
        return { name, d: (r.tone.refinedFreqHz - fx.truth.f0Hz) / (fx.setup.fs / fx.setup.n) };
      });
      const w = res.reduce((a, b) => (Math.abs(b.d) > Math.abs(a.d) ? b : a));
      row({ budget: 'A-F0', fixture: `${window} (δ .25, .5)`, value: w.d, truth: 0, diff: w.d, ok: res.every((x) => Math.abs(x.d) <= 1e-3), xfail: XF['A-F0'][window] ?? '', detail: `error in bins, worst ${w.name}` });
    });
  }
  await guard('A-F0', 'f0 hint', () => {
    const fx = fixture('tone-nc-0.25-96');
    const df = fx.setup.fs / fx.setup.n;
    const r = analyse(fx, { f0Hint: (fx.truth.f0Bins + 0.3) * df });
    const d = (r.tone.refinedFreqHz - fx.truth.f0Hz) / df;
    row({ budget: 'A-F0', fixture: 'tone-nc-0.25-96 hint +0.3', value: d, truth: 0, diff: d, ok: Math.abs(d) <= 1e-3, detail: 'f0 hint 0.3 bin off: it only picks the starting bin (E12)' });
  });
  await guard('A-F0', 'sine fit', () => {
    // tone-nc at SNR ≥ 60 dB with Auto: the 4-parameter fit's f0 within 1e-5 bin (its own field, r.sineFit).
    const res = names('tone-nc').map((name) => {
      const fx = fixture(name);
      const r = nc(name);
      return { name, d: r.sineFit ? (r.sineFit.freqHz - fx.truth.f0Hz) / (fx.setup.fs / fx.setup.n) : NaN, it: r.sineFit?.iterations ?? 0 };
    });
    const w = res.reduce((a, b) => (!(Math.abs(b.d) <= Math.abs(a.d)) ? b : a));
    row({ budget: 'A-F0', fixture: 'sine fit (1e-5 bin)', value: w.d, truth: 0, diff: w.d, ok: res.every((x) => Math.abs(x.d) <= 1e-5), detail: `worst ${w.name}; ${Math.max(...res.map((x) => x.it))} iterations at most` });
  });
  for (const name of [...names('tone-coh'), ...names('tone-nc'), 'tone-harm']) {
    await guard('A-SINE', name, () => {
      // IEEE 1057 4-parameter fit: A and offset within 1e-6 relative (at 96 dB and above, as the REF rows), f0 as
      // A-F0, SINAD from the residual ±0.1 dB of the truth.
      const fx = fixture(name);
      const r = fx.family === 'tone-nc' ? nc(name) : analyse(fx);
      const t = fx.truth;
      const f = r.sineFit;
      if (!f) { row({ budget: 'A-SINE', fixture: name, ok: false, detail: 'no sine fit' }); return; }
      const amp = t.ampPk ?? t.amplitude;
      const hi = (t.nominalSnrDb ?? 200) >= 96 && (t.snrDb ?? 200) >= 96;
      const dA = amp ? Math.abs(f.amplitude - amp) / amp : 0;
      const dOff = amp ? Math.abs(f.offset - (t.offset ?? t.mean ?? 0)) / amp : 0;
      const dF = Math.abs(f.freqHz - t.f0Hz) / (fx.setup.fs / fx.setup.n);
      const sinadT = t.sinadDb;
      const dS = sinadT !== undefined ? f.sinadDb - sinadT : 0;
      // f0 as A-F0: judged at SINAD ≥ 60 dB (below, the noise moves it past 1e-5 bin: the Cramér–Rao bound).
      const f0Judged = (sinadT ?? 200) >= 60;
      const ok = f.converged && Math.abs(dS) <= 0.1 && (!f0Judged || dF <= 1e-5) && (!hi || !amp || (dA <= 1e-6 && dOff <= 1e-6));
      row({ budget: 'A-SINE', fixture: name, value: f.sinadDb, truth: sinadT ?? null, diff: sinadT !== undefined ? dS : null, ok, detail: `A ${dA.toExponential(1)} rel, offset ${dOff.toExponential(1)}, f0 ${dF.toExponential(1)} bin${f0Judged ? '' : ' (not judged under 60 dB)'}, ${f.iterations} iterations${hi ? '' : ' (A and offset not judged under 96 dB)'}` });
    });
  }

  // --- A-HARM: tone-harm, tone-overlap ----------------------------------------------------------------------------
  await guard('A-HARM', 'tone-harm', () => {
    const fx = fixture('tone-harm');
    const r = analyse(fx);
    const t = fx.truth;
    for (const h of t.harmonics) {
      const got = r.harmonics.find((x) => x.order === h.order);
      const d = got ? got.dbc - h.dbc : NaN;
      row({ budget: 'A-HARM', fixture: `tone-harm H${h.order}${h.alias ? ' (aliased)' : ''}`, value: got?.dbc ?? null, truth: h.dbc, diff: d, ok: Math.abs(d) <= 0.05, xfail: XF['A-HARM'][`H${h.order}`] ?? '', detail: got ? `bin ${got.bin} (truth ${h.bin})` : 'not reported' });
    }
    const thd = mv(r, 'M-THD');
    row({ budget: 'A-HARM', fixture: 'tone-harm THD', value: thd, truth: t.thdDb, diff: thd - t.thdDb, ok: Math.abs(thd - t.thdDb) <= 0.1, detail: `${r.setup.conventions.harmonicsCount} harmonics` });
    const sfdr = mv(r, 'M-SFDR');
    row({ budget: 'A-HARM', fixture: 'tone-harm SFDR', value: sfdr, truth: t.sfdrDbc, diff: sfdr - t.sfdrDbc, ok: Math.abs(sfdr - t.sfdrDbc) <= 0.1 });
    const sp = r.worstNonHarmonicSpur;
    row({ budget: 'A-HARM', fixture: 'tone-harm spur', value: sp?.dbc ?? null, truth: t.spurDbc, diff: sp ? sp.dbc - t.spurDbc : null, ok: !!sp && Math.abs(sp.bin - t.spurBin) <= 0.5 && Math.abs(sp.dbc - t.spurDbc) <= 0.1, xfail: XF['A-HARM'].spur ?? '', detail: sp ? `found at bin ${sp.bin} (truth ${t.spurBin}), SFDR-NH ${mv(r, 'M-SFDR-NH')?.toFixed(2)} dBc` : 'no spur' });
  });
  await guard('A-HARM', 'tone-overlap', () => {
    const fx = fixture('tone-overlap');
    const r = analyse(fx);
    const h5 = r.harmonics.find((h) => h.order === 5);
    row({ budget: 'A-HARM', fixture: 'tone-overlap H5 flagged', value: h5?.overlappedWith ?? 'none', truth: 'fundamental', ok: /fund|H1|tone|signal/i.test(h5?.overlappedWith ?? ''), xfail: XF['A-HARM'].overlap ?? '', detail: `H5 folds onto the fundamental's bin; reported ${h5 ? h5.dbc.toFixed(1) : '—'} dBc` });
    const thd = mv(r, 'M-THD');
    row({ budget: 'A-HARM', fixture: 'tone-overlap THD', value: thd, truth: fx.truth.thdDb, diff: thd - fx.truth.thdDb, ok: Math.abs(thd - fx.truth.thdDb) <= 0.1, xfail: XF['A-HARM'].overlapThd ?? '', detail: 'THD without the overlapping H5 (H4 and H7 land on H2 and the tone)' });
  });
  // --- A-NAD: one tone, no noise counted twice (D48, BL330) --------------------------------------------------------
  // `twice`: noise + harmonics, D9's fill of the harmonics' bins on top of their own power (the account before D48).
  const twice = (r) => -10 * Math.log10(10 ** (-mv(r, 'M-SNR') / 10) + 10 ** (-Math.abs(mv(r, 'M-THD')) / 10));
  await guard('A-NAD', 'tone-harm-noise', () => {
    const fx = fixture('tone-harm-noise');
    const t = fx.truth;
    // Rectangular and coherent, the bins outside the tone's and DC's sum to the time-domain residual exactly; the fill
    // of those bins scatters by √18 bins of 2230 (0.008 dB) and the noise on the tone's bin by 0.004 dB: ±0.05 dB.
    for (const [label, conventions, tol] of [[`±${HARM_NOISE.half} bins`, { signalBinsOverride: HARM_NOISE.half }, 0.05], ['one bin each', {}, 0.05]]) {
      const r = analyse(fx, { conventions });
      const sinad = mv(r, 'M-SNDR'), thdn = mv(r, 'M-THDN'), enob = mv(r, 'M-ENOB'), snr = mv(r, 'M-SNR');
      const counted = r.harmonics.filter((h) => h.counted).length;
      const ok = r.resolvedWindow === 'rectangular' && counted === 9 && Math.abs(sinad - t.sinadDb) <= tol && Math.abs(thdn + sinad) <= 1e-9 && Math.abs(enob - t.enob) <= 0.01 && Math.abs(snr - t.snrDb) <= 0.1;
      row({ budget: 'A-NAD', fixture: `tone-harm-noise (${label})`, value: sinad, truth: t.sinadDb, diff: sinad - t.sinadDb, ok, detail: `SINAD ±${tol} dB of the record's noise and distortion in the time domain (closed form ${t.sinadNominalDb.toFixed(3)}); THD+N ${thdn.toFixed(3)}, ENOB ${(enob - t.enob).toFixed(4)} bit off, SNR ${(snr - t.snrDb).toFixed(3)} dB off; ${r.noise.claimedBins} of ${r.noise.bandBins} bins claimed; noise + harmonics would read ${(twice(r) - t.sinadDb).toFixed(3)} dB off` });
    }
    const ref = mref['tone-harm-noise'];
    if (!ref) row({ budget: 'A-NAD', fixture: 'tone-harm-noise numpy', status: 'SKIP', detail: 'no reference: npm run refs' });
    else {
      row({ budget: 'A-NAD', fixture: 'tone-harm-noise numpy', value: ref.sinadDb, truth: t.sinadDb, diff: ref.sinadDb - t.sinadDb, ok: Math.abs(ref.sinadDb - t.sinadDb) <= 0.05, detail: `numpy's account (ref-metrics.py, ±${HARM_NOISE.half} bins, ${ref.window}) within ±0.05 dB` });
      // IEEE 1241's time-domain method: the residual of numpy's 4-parameter sine fit (IEEE 1057) holds every sample's
      // noise and distortion once, whatever the bins. The engine's ±${HARM_NOISE.half}-bin reading against it.
      const r8 = analyse(fx, { conventions: { signalBinsOverride: HARM_NOISE.half } });
      const d = mv(r8, 'M-SNDR') - ref.fit4.sinadDb;
      row({ budget: 'A-NAD', fixture: 'tone-harm-noise 1057 fit', value: mv(r8, 'M-SNDR'), truth: ref.fit4.sinadDb, diff: d, ok: Math.abs(d) <= 0.05 && Math.abs(ref.fit4.sinadDb - t.sinadDb) <= 0.02, detail: `the tool against the residual of numpy's 4-parameter sine fit, ±0.05 dB (the fit against the truth ${(ref.fit4.sinadDb - t.sinadDb).toFixed(4)} dB); noise + harmonics would read ${(twice(r8) - ref.fit4.sinadDb).toFixed(3)} dB off` });
      row({ budget: 'A-NAD', fixture: 'tone-harm-noise MATLAB port', value: ref.matlabLike.sinad, truth: t.sinadDb, diff: ref.matlabLike.sinad - t.sinadDb, status: 'NOTE', detail: "the numpy port of MATLAB's sinad (Kaiser 38, its own bins; MATLAB itself was not run on this record)" });
    }
  });
  // The same account where the regions are the windows' own: 256 records of 1024 samples, the tone off the grid. One
  // record's windowed noise scatters by about 0.25 dB against its own time-domain power, so the mean of 256 is judged:
  // ±0.1 dB is about six standard deviations of that mean (printed).
  for (const window of ['blackman-harris', 'hann', 'auto']) {
    await guard('A-NAD', `mean ${window}`, () => {
      const M = HARM_NOISE.many;
      let sum = 0, sq = 0, old = 0, worstThdn = 0, counted = 9, claimed = 0;
      for (let j = 0; j < M.records; j++) {
        const fx = makeToneHarmNoise('tone-harm-noise-many', { n: M.n, cycles: M.cycles, hDbc: M.hDbc, snrDb: M.snrDb, seedName: `tone-harm-noise-${j}` });
        const r = analyse(fx, { window });
        const d = mv(r, 'M-SNDR') - fx.truth.sinadDb;
        sum += d;
        sq += d * d;
        old += twice(r) - fx.truth.sinadDb;
        worstThdn = Math.max(worstThdn, Math.abs(mv(r, 'M-THDN') + mv(r, 'M-SNDR')));
        counted = Math.min(counted, r.harmonics.filter((h) => h.counted).length);
        claimed += r.noise.claimedBins / M.records;
      }
      const mean = sum / M.records;
      const sd = Math.sqrt(Math.max(0, sq / M.records - mean * mean) / (M.records - 1));
      row({ budget: 'A-NAD', fixture: `${M.records} × ${M.n} samples, ${window}`, value: mean, truth: 0, diff: mean, ok: Math.abs(mean) <= 0.1 && worstThdn <= 1e-9 && counted === 9, detail: `mean SINAD − truth, ±0.1 dB (σ of the mean ${sd.toFixed(3)} dB); ${claimed.toFixed(0)} of ${M.n / 2 + 1} bins claimed on average, 9 harmonics counted; noise + harmonics would read ${(old / M.records).toFixed(3)} dB` });
    });
  }
  await guard('A-ILV', 'interleave-4', () => {
    const fx = fixture('interleave-4');
    const r = analyse(fx);
    for (const s of fx.truth.spurs) {
      const got = r.interleaveSpurs.find((x) => Math.abs(x.bin - s.bin) <= 0.5);
      const d = got ? got.dbc - s.dbc : NaN;
      row({ budget: 'A-ILV', fixture: `interleave-4 ${s.kind} k=${s.k}`, value: got?.dbc ?? null, truth: s.dbc, diff: d, ok: Math.abs(d) <= 0.05, detail: `bin ${s.bin} (region power, notes-A2a §8)` });
    }
  });

  // --- A-NOSPUR -----------------------------------------------------------------------------------------------------
  for (const [name, window] of [['tone-coh-12', 'auto'], ['tone-coh-16', 'auto'], ['tone-nc-0.5-96', 'auto'], ['tone-nc-0.5-60', 'auto'], ['tone-nc-0.25-96', 'hamming'], ['tone-nc-0.25-60', 'hann']]) {
    await guard('A-NOSPUR', `${name} ${window}`, () => {
      const fx = fixture(name);
      const r = fx.family === 'tone-nc' ? nc(name, window) : analyse(fx, { window });
      const pn = fx.truth.noisePower;
      const pb = peakBinSfdr(r, fx, pn);
      const sfdr = mv(r, 'M-SFDR');
      // When the window's leakage limits the record (C10 fires) the skirt is everywhere: then the row asks only that
      // no sidelobe is reported as a spur or a harmonic (accuracy.md §4).
      const limited = r.checks.some((c) => c.name === 'leakage-limited');
      const ok = Math.abs(sfdr - pb) <= 1 || (limited && r.worstSpur === null);
      const said = r.worstSpur ? `the worst detected component at bin ${r.worstSpur.bin} (${r.worstSpur.label})` : `no spur detected${r.noise.sfdrBound ? ', SFDR a lower bound' : ''}`;
      row({ budget: 'A-NOSPUR', fixture: `${name} ${window}`, value: sfdr, truth: pb, diff: sfdr - pb, ok, xfail: XF['A-NOSPUR'][`${name} ${window}`] ?? '', detail: `peak-bin SFDR outside the leakage (truth column); ${said}, tone at ${Math.round(fx.truth.f0Bins)}${limited ? '; leakage-limited' : ''}` });
    });
  }

  // --- A-LEVEL: a full-scale tone's plotted peak, every window, δ = 0 and 0.5 ------------------------------------
  const wref = loadRef('windows.json');
  const n = 8192;
  const fsTone = (delta) => {
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = (FS_PP / 2) * Math.sin(2 * Math.PI * ((((1001 * i) % n) / n) + (delta * i) / n) + 0.3);
    return { name: `full-scale δ=${delta}`, samples: x, setup: { fs: 1e6, n, fullScale: FS_PP, bits: null }, truth: {} };
  };
  const fsTones = [fsTone(0), fsTone(0.5)];
  for (const window of WINDOWS) {
    await guard('A-LEVEL', window, () => {
      const p = { ...WIN.DEFAULT_WINDOW_PARAMS };
      const f = wref?.facts.find((x) => { const c = wref.configs[x.c]; return c.kind === window && Object.keys(c.params).every((k) => Math.abs(c.params[k] - p[k]) < 1e-9); });
      const scallop = f?.scallop ?? FACTS.computeWindowFacts(window, p, n).scallopLossDb;
      const [p0, p5] = fsTones.map((fx) => Math.max(...analyse(fx, { window }).spectrum.dbfs));
      const ok = Math.abs(p0) <= 0.01 && Math.abs(p5 + scallop) <= 0.05;
      row({ budget: 'A-LEVEL', fixture: window, value: p0, truth: 0, diff: p0, ok, xfail: XF['A-LEVEL'][window] ?? '', detail: `peak at δ 0.5 ${p5.toFixed(3)} dBFS, the window's scalloping −${scallop.toFixed(3)} dB${f ? '' : ' (tool figure)'}` });
    });
  }

  // --- A-IMD ----------------------------------------------------------------------------------------------------------
  await guard('A-IMD', 'two-tone', () => {
    const fx = fixture('two-tone');
    const r = analyse(fx);
    const t = fx.truth;
    const im3 = mv(r, 'M-IMD'), oip3 = mv(r, 'M-IP3');
    const im2 = Math.max(...r.imTones.filter((x) => x.order === 2).map((x) => x.dbc));
    row({ budget: 'A-IMD', fixture: 'two-tone IMD3', value: im3, truth: t.imd3Dbc, diff: im3 - t.imd3Dbc, ok: Math.abs(im3 - t.imd3Dbc) <= 0.1 });
    row({ budget: 'A-IMD', fixture: 'two-tone IMD2', value: im2, truth: t.imd2Dbc, diff: im2 - t.imd2Dbc, ok: Math.abs(im2 - t.imd2Dbc) <= 0.1 });
    row({ budget: 'A-IMD', fixture: 'two-tone OIP3', value: oip3, truth: t.oip3Dbm, diff: oip3 - t.oip3Dbm, ok: Math.abs(oip3 - t.oip3Dbm) <= 0.1, detail: 'dBm into 50 Ω' });
  });

  await twoToneChecks();

  // --- A-MATLAB: the tool with MATLAB's harmonic count (6) against snr, sinad, thd, sfdr, toi -------------------------
  if (!matlab) row({ budget: 'A-MATLAB', fixture: 'ref/matlab.json', status: 'SKIP', detail: 'no MATLAB reference: npm run refs on a machine with MATLAB and the Signal Processing Toolbox' });
  else {
    const list = Array.isArray(matlab.fixtures) ? matlab.fixtures.map((f) => [f.name, f]) : Object.entries(matlab.fixtures);
    for (const [name, m0] of list) {
      await guard('A-MATLAB', name, () => {
        let m = m0;
        const fx = fixture(name);
        const r = analyse(fx, { conventions: { harmonicsCount: 6 } });
        const t = fx.truth;
        if (m.toi !== undefined) {
          // MATLAB's toi is in dB of the signal's power (no 50 Ω): the tool's OIP3 (dBm, 50 Ω) moved by −30 + 10·log10(50).
          const toolToi = mv(r, 'M-IP3') - 30 + 10 * Math.log10(50);
          const truthToi = t.oip3Dbm - 30 + 10 * Math.log10(50);
          row({ budget: 'A-MATLAB', fixture: `${name} toi`, value: toolToi, truth: m.toi, diff: toolToi - m.toi, ok: Math.abs(toolToi - m.toi) <= 0.1, detail: `MATLAB − truth ${(m.toi - truthToi).toFixed(3)} dB` });
          return;
        }
        const got = { snr: mv(r, 'M-SNR'), sinad: mv(r, 'M-SNDR'), thd: mv(r, 'M-THD'), sfdr: mv(r, 'M-SFDR') };
        // The tool folds harmonics past Nyquist: MATLAB's snr and thd with 'aliased' do the same (notes-A2a §1).
        // Where the tool leaves an overlapping harmonic out (E15), MATLAB's 'aliased' counts it on the bin it lands on
        // (tone-overlap: thd 0 dB) and its plain thd matches the tool's convention instead.
        const overlap = r.harmonics.some((h) => h.order <= 6 && (h.leftOut === 'overlap' || h.leftOut === 'dc' || h.leftOut === 'nyquist'));
        m = { ...m, snr: m.snrAliased ?? m.snr, thd: overlap ? m.thd : (m.thdAliased ?? m.thd) };
        const noiseFree = !(t.snrDb < 200) && fx.family !== 'tone-harm';
        // SNR and SINAD wherever there is noise; THD and SFDR only where the harmonics stand above it (tone-harm,
        // tone-overlap): under the noise both programs measure noise in their own bins (accuracy.md §2, A2a).
        const keys = noiseFree ? ['sinad', 'thd', 'sfdr'] : fx.family === 'tone-harm' ? ['snr', 'sinad', 'thd', 'sfdr'] : ['snr', 'sinad'];
        const worst = keys.reduce((a, b) => (Math.abs(got[b] - m[b]) > Math.abs(got[a] - m[a]) ? b : a));
        const truthOf = { snr: t.snrDb, sinad: t.sinadDb, thd: t.thd6Db, sfdr: t.sfdrDbc };
        const tm = keys.filter((k) => Number.isFinite(truthOf[k])).map((k) => `${k} ${(m[k] - truthOf[k]).toFixed(2)}`).join(', ');
        const off = (k) => `${k} ${(got[k] - m[k]).toFixed(2)}`;
        row({
          budget: 'A-MATLAB', fixture: `${name} ${worst}`, value: got[worst], truth: m[worst], diff: got[worst] - m[worst],
          ok: keys.every((k) => Math.abs(got[k] - m[k]) <= 0.1), xfail: XF['A-MATLAB'][name] ?? '',
          detail: `tool − MATLAB: ${keys.map(off).join(', ')}; MATLAB − truth: ${tm || '—'}`,
        });
        if (!noiseFree && fx.family !== 'tone-harm') {
          row({ budget: 'A-MATLAB', fixture: `${name} thd, sfdr`, value: got.thd, truth: m.thd, diff: got.thd - m.thd, status: 'NOTE', detail: `harmonics under the noise: ${off('thd')}, ${off('sfdr')} dB (each program's own bins; A2a explains)` });
        }
      });
    }
  }

  // --- A-PLOTTER: the plotter's harmonic table (lib/plotter/harmonics.ts) on the same records ----------------------
  const plotterTable = (fx, window) => {
    const x = new Float64Array(fx.n);
    for (let i = 0; i < fx.n; i++) x[i] = i / fx.setup.fs;
    return SL.drain(HARM.harmonicsSl(x, fx.samples, undefined, undefined, { window, fullScale: FS_PP }));
  };
  await guard('A-PLOTTER', 'tone-harm', () => {
    const fx = fixture('tone-harm');
    const r = analyse(fx);
    const tab = plotterTable(fx, 'rectangular');
    let worst = 0, at = '';
    for (const h of fx.truth.harmonics) {
      const a = r.harmonics.find((y) => y.order === h.order), p = tab.harmonics.find((y) => y.order === h.order);
      const d = a && p ? Math.abs(p.dbc - a.dbc) : Infinity;
      if (d > worst) { worst = d; at = `H${h.order}`; }
    }
    const dThd = Math.abs(tab.thdDb - mv(r, 'M-THD'));
    row({ budget: 'A-PLOTTER', fixture: 'tone-harm (rectangular)', value: worst, truth: 0, diff: worst, ok: worst <= 1e-9 && dThd <= 1e-9, detail: `H2–H9 dBc (largest difference ${at || '—'}) and THD (${dThd.toExponential(1)} dB): a coherent record agrees` });
  });
  await guard('A-PLOTTER', 'tone-nc-0.25-96', () => {
    const fx = fixture('tone-nc-0.25-96');
    const df = fx.setup.fs / fx.setup.n;
    const res = ['blackman-harris', 'hann', 'rectangular', 'flattop'].map((window) => {
      const r = analyse(fx, { window });
      const tab = plotterTable(fx, window);
      return { window, dF: (tab.fundamental.freq - r.tone.refinedFreqHz) / df, dThd: tab.thdDb - mv(r, 'M-THD') };
    });
    const w = res.reduce((a, b) => (Math.abs(b.dThd) + Math.abs(b.dF) > Math.abs(a.dThd) + Math.abs(a.dF) ? b : a));
    row({ budget: 'A-PLOTTER', fixture: 'tone-nc-0.25-96', value: w.dThd, truth: 0, diff: w.dThd, ok: res.every((x) => Math.abs(x.dF) <= 1e-9 && Math.abs(x.dThd) <= 1e-9), detail: `one core (E44): ${res.map((x) => `${x.window} f0 ${x.dF.toExponential(1)} bin, THD ${x.dThd.toFixed(3)} dB`).join('; ')}` });
  });
}

/** The Two-Tone example (lib/fft/data/presets.ts) in closed form: its noiseless polynomial projected on every bin it
 * fills (one coherent record: exact), the noise at its nominal σ 1.2e-5. */
function twoToneExample() {
  const ds = PRESETS.generateBuiltinPreset('two-tone');
  const n = 8192, fs = 100e6, m1 = 919, m2 = 967, a = 0.45, sigma = 1.2e-5;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const ti = i / fs;
    const x = a * Math.sin(2 * Math.PI * ((m1 / n) * fs) * ti) + a * Math.sin(2 * Math.PI * ((m2 / n) * fs) * ti);
    y[i] = x + 3e-4 * x * x - 1.4e-3 * x * x * x;
  }
  const power = (b) => {
    let c = 0, s = 0;
    for (let i = 0; i < n; i++) { const ph = (2 * Math.PI * ((b * i) % n)) / n; c += y[i] * Math.cos(ph); s += y[i] * Math.sin(ph); }
    return 2 * ((c / n) ** 2 + (s / n) ** 2);
  };
  let mean = 0, sq = 0;
  for (let i = 0; i < n; i++) { mean += y[i]; sq += y[i] * y[i]; }
  mean /= n;
  const p1 = power(m1), p2 = power(m2);
  const ps = p1 + p2;
  const pd = sq / n - mean * mean - ps;
  const products = [[2, 0], [1, 1], [0, 2], [-1, 1], [3, 0], [2, 1], [1, 2], [0, 3], [2, -1], [-1, 2]].map(([m, k]) => {
    const b = Math.abs(m * m1 + k * m2);
    return { m, n: k, bin: b, dbc: 10 * Math.log10(power(b) / Math.min(p1, p2)) };
  });
  const sinad = 10 * Math.log10(ps / (sigma * sigma + pd));
  return {
    fx: { name: 'Two-Tone example', samples: Float64Array.from(ds.data[1]), setup: { fs, n, fullScale: 2, bits: null, twoToneMode: true } },
    truth: { snrDb: 10 * Math.log10(ps / (sigma * sigma)), sinadDb: sinad, enob: (sinad - 1.7609125905568124 + 20 * Math.log10(2 / (2 * Math.sqrt(2 * ps)))) / 6.020599913279624, products },
  };
}

// --- A-TWO (D45, U7h): both tones the signal, their products of orders 2…H the distortion, no noise counted twice ------
async function twoToneChecks() {
  const figs = (r) => ({ snr: mv(r, 'M-SNR'), sinad: mv(r, 'M-SNDR'), enob: mv(r, 'M-ENOB'), thdn: mv(r, 'M-THDN') });
  const rowOf = (label, r, t, tol) => {
    const f = figs(r);
    const d = { snr: f.snr - t.snrDb, sinad: f.sinad - t.sinadDb, enob: f.enob - t.enob, thdn: f.thdn + f.sinad };
    const ok = Math.abs(d.snr) <= tol.snr && Math.abs(d.sinad) <= tol.sinad && Math.abs(d.enob) <= tol.enob && Math.abs(d.thdn) <= 1e-9;
    row({ budget: 'A-TWO', fixture: label, value: f.sinad, truth: t.sinadDb, diff: d.sinad, ok, detail: `SNR ${f.snr.toFixed(3)} (${d.snr.toFixed(3)}, ±${tol.snr}), SINAD ±${tol.sinad}, ENOB ${f.enob.toFixed(4)} (${d.enob.toFixed(4)}, ±${tol.enob}), THD+N = −SINAD; window ${r.resolvedWindow}` });
    return f;
  };
  for (const window of ['auto', 'rectangular']) {
    await guard('A-TWO', `two-tone-noise ${window}`, () => {
      const fx = fixture('two-tone-noise');
      rowOf(`two-tone-noise ${window}`, analyse(fx, { window }), fx.truth, { snr: 0.1, sinad: 0.1, enob: 0.02 });
    });
  }
  for (const window of ['auto', 'hann', 'blackman-harris']) {
    await guard('A-TWO', `two-tone-nc ${window}`, () => {
      const fx = fixture('two-tone-nc');
      rowOf(`two-tone-nc ${window}`, analyse(fx, { window }), fx.truth, { snr: 0.2, sinad: 0.1, enob: 0.02 });
    });
  }
  await guard('A-TWO', 'two-tone-welch', () => {
    const fx = fixture('two-tone-welch');
    const r = analyse(fx);
    const f = figs(r);
    const im3 = mv(r, 'M-IMD');
    const ok = Math.abs(f.snr - fx.truth.snrDb) <= 0.2 && Math.abs(f.sinad - fx.truth.sinadDb) <= 0.2 && Math.abs(im3 - fx.truth.imd3Dbc) <= 0.2;
    row({ budget: 'A-TWO', fixture: 'two-tone-welch (Hann, 16 segments)', value: f.sinad, truth: fx.truth.sinadDb, diff: f.sinad - fx.truth.sinadDb, ok, detail: `SNR ${(f.snr - fx.truth.snrDb).toFixed(3)} dB off (±0.2), SINAD ±0.2, IMD3 ${im3.toFixed(3)} (${(im3 - fx.truth.imd3Dbc).toFixed(3)}, ±0.2); ${r.conditions?.segments ?? '?'} segments` });
  });
  await guard('A-TWO', 'Two-Tone example', () => {
    const { fx, truth } = twoToneExample();
    const r = analyse(fx);
    rowOf('Two-Tone example', r, truth, { snr: 0.2, sinad: 0.05, enob: 0.01 });
    let worst = 0, at = '', found = 0;
    for (const p of truth.products) {
      const h = r.harmonics.find((x) => x.m === p.m && x.n === p.n);
      const d = h && h.counted ? Math.abs(h.dbc - p.dbc) : Infinity;
      if (h && h.counted) found++;
      if (d > worst) { worst = d; at = `${h?.label ?? `${p.m},${p.n}`} at ${p.bin}`; }
    }
    row({ budget: 'A-TWO', fixture: 'Two-Tone example products', value: worst, truth: 0, diff: worst, ok: found === 10 && worst <= 0.05, detail: `${found} of the 10 products of orders 2–3 counted at their closed-form dBc (to the weaker tone) within ±0.05 dB, largest difference ${at}` });
    const cyc = [r.tone, r.secondTone].map((t) => `${t?.cycles}${t?.isCoherent ? ' coherent' : ''}`).sort().join(', ');
    row({ budget: 'A-TWO', fixture: 'Two-Tone example cycles', ok: cyc === '919 coherent, 967 coherent', detail: `M₁, M₂: ${cyc}` });
  });
  await guard('A-TWO', 'order', () => {
    const fx = fixture('two-tone-noise');
    const s = [3, 5, 10].map((h) => mv(analyse(fx, { conventions: { harmonicsCount: h } }), 'M-SNDR'));
    const spread = Math.max(...s) - Math.min(...s);
    row({ budget: 'A-TWO', fixture: 'two-tone-noise H 3, 5, 10', value: spread, truth: 0, diff: spread, ok: spread <= 0.03, detail: `SINAD ${s.map((x) => x.toFixed(3)).join(', ')} dB: the highest order (the Harmonics count) moves it by under 0.03 dB` });
  });
  await guard('A-TWO', 'swap', () => {
    const res = [[0, 0.01], [0.01, 0]].map((tilt, i) => {
      const fx = makeTwoToneNoise(`two-tone-noise-f${i + 1}up`, { tilt });
      const r = analyse(fx);
      return { ...figs(r), cycles: [r.tone.cycles, r.secondTone?.cycles].sort((a, b) => a - b).join(', '), first: r.tone.cycles };
    });
    const [a, b] = res;
    const ok = Math.abs(a.snr - b.snr) <= 0.01 && Math.abs(a.sinad - b.sinad) <= 0.01 && Math.abs(a.enob - b.enob) <= 0.002 && a.cycles === b.cycles && a.first !== b.first;
    row({ budget: 'A-TWO', fixture: 'two-tone-noise f2 then f1 stronger', value: a.sinad - b.sinad, truth: 0, diff: a.sinad - b.sinad, ok, detail: `SNR ${a.snr.toFixed(3)} / ${b.snr.toFixed(3)}, SINAD ${a.sinad.toFixed(3)} / ${b.sinad.toFixed(3)}; the stronger tone ${a.first} then ${b.first}, cycles ${a.cycles} both` });
  });
}

// Today's expected failures, by budget and fixture or window: the finding that explains each (findings.md), or the
// step that builds the feature. Measured in S1a; a step that fixes one sees XPASS and removes its entry here.
const all = (list, f) => Object.fromEntries(list.map((k) => [k, f]));
export const XF = {
  'A-SNR-C': {},
  'A-SNR-NC': {},
  'A-SNR-W': {},
  'A-F0': {},
  'A-HARM': {},
  'A-NOSPUR': {},
  // The plotted dBFS is on D6's amplitude scale since A2b-2 (E6): every window's tone reads its level.
  'A-LEVEL': {},
  'A-MATLAB': {},
};
