// Group `cur` (U3a, docs/fft/notes-U3a.md): what cursors A and B and the peak search of lib/fft/cursors.ts read, on
// the analysis's own results through runAnalysis (the worker's entry): the band power and the integrated noise of
// `noise-white` between two cursors against the fixture's truth, the density at a cursor and the band's mean density
// against the analysis's own, Δf and ΔdB exact, the peak walk P, N, N, … on `tone-harm`, and the SNR over the whole
// analysis band against the analysis's SNR (DFT coherent and not, with harmonics, and Welch).

import * as importedCursors from '../../../lib/fft/cursors.ts';
import { guard, row, unwrap, rel } from './lib.mjs';
import { fixture, forget } from './fixtures/families.mjs';
import { analyse, mv } from './check-tone.mjs';

const CUR = unwrap(importedCursors);
const dB = (x) => 10 * Math.log10(x);

export async function runCurChecks() {
  // --- noise-white (Welch, Hann, 64 segments): band power and integrated noise between two cursors -----------------
  await guard('CUR', 'noise-white-1M', () => {
    const fx = fixture('noise-white-1M');
    const r = analyse(fx);
    const sp = r.spectrum;
    const df = sp.df;
    const fs = fx.setup.fs;
    const a = Math.round(fs / 50 / df);
    const b = Math.round((0.45 * fs) / df);
    // B before A: the band is the same either way.
    const c = CUR.measureCursors(r, b, a, 'dBFS', 'noise');
    const band = c.band;
    // Bins a … b cover (a − ½)·df to (b + ½)·df.
    const truth = fx.truth.psdV2Hz * band.bins * df;
    row({ budget: 'CUR', fixture: `noise-white-1M band power`, value: band.power, truth, diff: dB(band.power / truth), ok: Math.abs(dB(band.power / truth)) <= 0.05, detail: `${band.bins} bins, ${(a * df) / 1e3}–${(b * df) / 1e3} kHz; V², diff in dB (≤ 0.05 dB)` });
    const nz = band.noise;
    const nTruth = Math.sqrt(fx.truth.psdV2Hz * nz.bins * df);
    const nd = 20 * Math.log10(nz.rms / nTruth);
    row({ budget: 'CUR', fixture: `noise-white-1M ∫ noise`, value: nz.rms, truth: nTruth, diff: nd, ok: Math.abs(nd) <= 0.05, detail: `V rms; ${nz.excludedBins} bins of ${nz.excluded.join(', ') || 'nothing'} ${nz.filled ? 'filled at the mean noise' : 'left out'}; diff in dB (≤ 0.05 dB)` });
    densityRows('noise-white-1M', r, [a, b, 1234, sp.power.length - 1], 'nsd', 'noise');
    deltaRow('noise-white-1M', r, b, a, 'nsd', 'noise');
    snrRow('noise-white-1M (Welch)', r);
    forget('noise-white-1M');
  });

  // --- tone fixtures: density, Δ, full-band SNR ---------------------------------------------------------------------
  for (const name of ['tone-coh-16', 'tone-nc-0.25-96', 'tone-harm']) {
    await guard('CUR', name, () => {
      const fx = fixture(name);
      const r = analyse(fx);
      const k0 = r.tone.bin;
      if (name === 'tone-coh-16') {
        densityRows(name, r, [1, k0, k0 + 17, r.spectrum.power.length - 1], 'dBFS', 'tone');
        deltaRow(name, r, k0, k0 + 1000, 'dBV', 'tone');
      }
      snrRow(name, r);
      if (name === 'tone-harm') peakWalk(fx, r);
      forget(name);
    });
  }
}

/** The density (ASD, NSD) and level at each cursor equal the analysis's own arrays at its bin; the band's mean
 * density over the whole analysis band equals the analysis's mean ASD (analyze.ts `figures`). */
function densityRows(name, r, bins, unit, scale) {
  const sp = r.spectrum;
  const level = unit === 'nsd' ? sp.nsdDbfsHz : unit === 'dBV' ? (scale === 'noise' ? null : sp.dbv) : scale === 'noise' ? null : sp.dbfs;
  let worst = 0;
  for (const k of bins) {
    const p = CUR.cursorPoint(r, k, unit, scale);
    worst = Math.max(worst, rel(p.asd, sp.asd[k]), Math.abs(p.nsdDb - sp.nsdDbfsHz[k]) / Math.max(1, Math.abs(sp.nsdDbfsHz[k])));
    if (level) worst = Math.max(worst, Math.abs(p.level - level[k]) / Math.max(1, Math.abs(level[k])));
  }
  row({ budget: 'CUR', fixture: `${name} density at a cursor`, value: worst, truth: 0, diff: worst, ok: worst <= 1e-12, detail: `ASD, NSD and the ${unit} level at bins ${bins.join(', ')} against the spectrum's arrays: worst relative difference` });
  const nz = CUR.bandNoise(r, r.bins.bandStartBin, r.bins.bandEndBin);
  const gain = r.setup.inputGain > 0 ? r.setup.inputGain : 1;
  const meanAsd = Math.sqrt(r.noise.noisePower / (Math.max(1, r.noise.bandBins) * Math.max(1e-30, sp.df))) / gain;
  row({ budget: 'CUR', fixture: `${name} mean density`, value: nz.meanAsd, truth: meanAsd, diff: rel(nz.meanAsd, meanAsd), ok: rel(nz.meanAsd, meanAsd) <= 1e-12, detail: 'the whole analysis band between the cursors against the analysis\'s mean ASD (V/√Hz), relative' });
}

/** Δf and ΔdB between the cursors are exactly the spectrum's frequencies and levels subtracted. */
function deltaRow(name, r, a, b, unit, scale) {
  const sp = r.spectrum;
  const c = CUR.measureCursors(r, a, b, unit, scale);
  const lvl = unit === 'nsd' ? sp.nsdDbfsHz : unit === 'dBV' ? sp.dbv : sp.dbfs;
  const dF = c.band.df - (sp.freqs[b] - sp.freqs[a]);
  const dL = c.band.dLevel - (lvl[b] - lvl[a]);
  row({ budget: 'CUR', fixture: `${name} Δf, ΔdB`, value: Math.abs(dF) + Math.abs(dL), truth: 0, diff: Math.abs(dF) + Math.abs(dL), ok: dF === 0 && dL === 0, detail: `Δf ${c.band.df.toFixed(3)} Hz, ΔdB ${c.band.dLevel.toFixed(4)} (${unit}) against freqs and the ${unit} array: exact` });
}

/** The SNR over the whole analysis band equals the analysis's SNR (and the integrated noise its M-NINT). */
function snrRow(name, r) {
  const nz = CUR.measureCursors(r, r.bins.bandStartBin, r.bins.bandEndBin, 'dBFS', 'tone').band.noise;
  const snr = mv(r, 'M-SNR');
  const nint = mv(r, 'M-NINT');
  const d = nz.snrDb - snr;
  row({ budget: 'CUR', fixture: `${name} SNR full band`, value: nz.snrDb, truth: snr, diff: d, ok: Math.abs(d) <= 0.01 && rel(nz.rms, nint) <= 1e-9, detail: `dB (≤ 0.01 dB); integrated noise ${nz.rms.toExponential(4)} V rms vs M-NINT ${nint.toExponential(4)}; ${nz.excluded.length} components excluded, ${nz.filled ? 'filled' : 'not filled'}` });
}

/** P, then N repeatedly, walks f0, then the harmonics and the spur in falling level; Shift+N walks back. */
function peakWalk(fx, r) {
  const t = fx.truth;
  const want = [{ bin: t.f0Bins, dbc: 0, name: 'f0' }, ...t.harmonics.map((h) => ({ bin: h.bin, dbc: h.dbc, name: `H${h.order}` })), { bin: t.spurBin, dbc: t.spurDbc, name: 'spur' }]
    .sort((x, y) => y.dbc - x.dbc);
  const got = [];
  let k = CUR.findPeak(r, 'top', null);
  while (k !== null && got.length < want.length) {
    got.push(k);
    k = CUR.findPeak(r, 'lower', k);
  }
  const back = [];
  k = got[got.length - 1];
  for (let i = 0; i < want.length - 1 && k !== null; i++) back.push((k = CUR.findPeak(r, 'higher', k)));
  const bad = want.filter((w, i) => got[i] !== w.bin).map((w) => w.name);
  const backOk = back.length === want.length - 1 && back.every((b, i) => b === want[want.length - 2 - i].bin);
  // Within a range: the highest peak between H3 and H2's bins.
  const lo = Math.min(t.harmonics[0].bin, t.harmonics[1].bin), hi = Math.max(t.harmonics[0].bin, t.harmonics[1].bin);
  const inRange = want.filter((w) => w.bin >= lo && w.bin <= hi)[0]?.bin ?? null;
  const rangeOk = CUR.findPeak(r, 'top', null, lo, hi) === inRange;
  row({ budget: 'CUR', fixture: 'tone-harm peak walk', value: got.length - bad.length, truth: want.length, diff: bad.length, ok: !bad.length && backOk && rangeOk, detail: `P, N × ${want.length - 1}: ${want.map((w) => w.name).join(', ')}${bad.length ? `; wrong at ${bad.join(', ')} (got bins ${got.join(', ')})` : ''}; Shift+N back ${backOk ? 'ok' : 'wrong'}; P in a range ${rangeOk ? 'ok' : 'wrong'}` });
}
