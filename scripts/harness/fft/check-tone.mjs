// The tone budgets: A-SNR-C, A-SNR-NC, A-SNR-W, A-HARM, A-NOSPUR, A-F0, A-SINE, A-LEVEL, A-IMD, A-MATLAB, A-PLOTTER
// and the interleaving spurs, through runAnalysis (the worker's entry), against each fixture's truth; the REF rows
// check the numpy reference itself against the truth.

import * as importedAnalyze from '../../../lib/fft/metrics/analyze.ts';
import * as importedWindows from '../../../lib/fft/dsp/windows.ts';
import * as importedFacts from '../../../lib/fft/dsp/windowFacts.ts';
import * as importedHarmonics from '../../../lib/plotter/harmonics.ts';
import * as importedSliced from '../../../lib/plotter/worker/sliced.ts';
import { FIXTURES, fixture, stamp, FS_PP } from './fixtures/families.mjs';
import { guard, loadRef, rel, row, unwrap } from './lib.mjs';

const A = unwrap(importedAnalyze);
const WIN = unwrap(importedWindows);
const FACTS = unwrap(importedFacts);
const HARM = unwrap(importedHarmonics);
const SL = unwrap(importedSliced);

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
        const tol = fx.family === 'tone-nc' ? 0.2 : 0.1;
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
        const lim = r.checks.find((c) => c.id === 'leakage-limited' || typeof c.params?.limitDb === 'number');
        const ok = Math.abs(snr - fx.truth.snrDb) <= 0.2 || (!!lim && Math.abs(lim.params.limitDb - snr) <= 1);
        return { name, snr, t: fx.truth.snrDb, ok };
      });
      const w = res.reduce((a, b) => (Math.abs(b.snr - b.t) > Math.abs(a.snr - a.t) ? b : a));
      row({ budget: 'A-SNR-W', fixture: `${window} (δ .25, .5)`, value: w.snr, truth: w.t, diff: w.snr - w.t, ok: res.every((x) => x.ok), xfail: XF['A-SNR-W'][window] ?? '', detail: `${res.map((x) => `${x.name.slice(8)} ${x.snr.toFixed(2)}`).join(', ')} dB; no "leakage-limited" check exists today` });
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
    row({ budget: 'A-F0', fixture: 'tone-nc-0.25-96 hint +0.3', value: d, truth: 0, diff: d, ok: Math.abs(d) <= 1e-3, xfail: 'E12', detail: 'f0 hint 0.3 bin off: the reported f0 is the hint, not the measured one' });
  });
  row({ budget: 'A-F0', fixture: 'sine fit (1e-5 bin)', ok: false, xfail: 'A2b', detail: "the tool has no IEEE 1057 fit; numpy's meets it (REF '1057 fit' rows)" });
  row({ budget: 'A-SINE', fixture: 'tone-coh-*, tone-nc-*', ok: false, xfail: 'A2b', detail: "IEEE 1057 3- and 4-parameter fits not built (E17); the REF '1057 fit' rows show numpy meets the budget" });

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
  await guard('A-ILV*', 'interleave-4', () => {
    const fx = fixture('interleave-4');
    const r = analyse(fx);
    for (const s of fx.truth.spurs) {
      const got = r.interleaveSpurs.find((x) => Math.abs(x.bin - s.bin) <= 0.5);
      const d = got ? got.dbc - s.dbc : NaN;
      row({ budget: 'A-ILV*', fixture: `interleave-4 ${s.kind} k=${s.k}`, value: got?.dbc ?? null, truth: s.dbc, diff: d, ok: Math.abs(d) <= 0.1, detail: `bin ${s.bin}; accuracy.md §4 has no budget for it yet (A2a): ±0.1 dB used` });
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
      row({ budget: 'A-NOSPUR', fixture: `${name} ${window}`, value: sfdr, truth: pb, diff: sfdr - pb, ok: Math.abs(sfdr - pb) <= 1, xfail: XF['A-NOSPUR'][`${name} ${window}`] ?? '', detail: `peak-bin SFDR outside the leakage (truth column); the tool's worst spur at bin ${r.worstSpur?.bin}, tone at ${Math.round(fx.truth.f0Bins)}` });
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

  // --- A-MATLAB: the tool with MATLAB's harmonic count (6) against snr, sinad, thd, sfdr, toi -------------------------
  if (!matlab) row({ budget: 'A-MATLAB', fixture: 'ref/matlab.json', status: 'SKIP', detail: 'no MATLAB reference: npm run refs on a machine with MATLAB and the Signal Processing Toolbox' });
  else {
    const list = Array.isArray(matlab.fixtures) ? matlab.fixtures.map((f) => [f.name, f]) : Object.entries(matlab.fixtures);
    for (const [name, m] of list) {
      await guard('A-MATLAB', name, () => {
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
    row({ budget: 'A-PLOTTER', fixture: 'tone-nc-0.25-96', value: w.dThd, truth: 0, diff: w.dThd, ok: res.every((x) => Math.abs(x.dF) <= 1e-9 && Math.abs(x.dThd) <= 1e-9), xfail: 'E44', detail: `two cores: ${res.map((x) => `${x.window} f0 ${x.dF.toExponential(1)} bin, THD ${x.dThd.toFixed(3)} dB`).join('; ')}` });
  });
}

// Today's expected failures, by budget and fixture or window: the finding that explains each (findings.md), or the
// step that builds the feature. Measured in S1a; a step that fixes one sees XPASS and removes its entry here.
const all = (list, f) => Object.fromEntries(list.map((k) => [k, f]));
export const XF = {
  'A-SNR-C': {},
  // Taken as coherent within 1e-3 cycles, rectangular, the leakage skirt counted as noise (E10); a non-coherent tone
  // with Blackman–Harris loses the skirt past its first null to the noise (E11).
  'A-SNR-NC': {
    ...all(['tone-nc-0.00001-96', 'tone-nc-0.0001-96', 'tone-nc-0.0005-96', 'tone-nc-0.0009-96', 'tone-nc-0.00001-130', 'tone-nc-0.0001-130'], 'E10'),
    ...all(['tone-nc-0.25-96', 'tone-nc-0.5-96', 'tone-nc-0.25-130', 'tone-nc-0.5-130'], 'E11'),
  },
  'A-SNR-W': all(['rectangular', 'hann', 'hamming', 'blackman', 'blackman-harris', 'nuttall', 'flattop', 'chebyshev', 'gaussian', 'tukey', 'bartlett', 'welch'], 'E11'),
  // The log-parabolic peak refiner (Hann has its own formula) is biased for every other window (E16).
  'A-F0': all(['hamming', 'blackman', 'blackman-harris', 'nuttall', 'flattop', 'kaiser', 'chebyshev', 'gaussian', 'tukey', 'bartlett', 'welch'], 'E16'),
  'A-HARM': {},
  // The worst "spur" is the leakage skirt or a sidelobe next to the tone, summed over the tone's width (E13).
  'A-NOSPUR': all(['tone-nc-0.5-96 auto', 'tone-nc-0.5-60 auto', 'tone-nc-0.25-96 hamming', 'tone-nc-0.25-60 hann'], 'E13'),
  // Power per bin (noise-correct): a tone's peak reads 10·log10(ENBW) low; only the rectangular window is right (E6).
  'A-LEVEL': all(['hann', 'hamming', 'blackman', 'blackman-harris', 'nuttall', 'flattop', 'kaiser', 'chebyshev', 'gaussian', 'tukey', 'bartlett', 'welch'], 'E6'),
  // The tool's own failures (E10, E11) against MATLAB's right answers; the rest A2a explains (MATLAB's noise estimate on
  // a noise-free record with a spur, and its 6-harmonic SNR on a 12-bit tone at −60 dBFS whose harmonics are large).
  'A-MATLAB': {
    ...all(['tone-nc-0.00001-96', 'tone-nc-0.0001-96', 'tone-nc-0.0005-96', 'tone-nc-0.0009-96', 'tone-nc-0.00001-130', 'tone-nc-0.0001-130', 'tone-nc-0.0001-60'], 'E10'),
    ...all(['tone-nc-0.25-96', 'tone-nc-0.5-96', 'tone-nc-0.25-130', 'tone-nc-0.5-130'], 'E11'),
    ...all(['tone-harm', 'tone-coh-12-m60'], 'A2a'),
  },
};
