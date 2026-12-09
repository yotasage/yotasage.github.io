// FFT U4b-1 (D35; findings P6, P17): the results rail's words. `conditionsLines` says under Results which settings
// produced the figures (the estimator with N and fs, the window and who chose it, the band, the harmonics counted and the
// conventions), one short line each; `conventionWords` says a metric's convention in words for its row's tooltip and
// the Theory panel. The metrics keep their short codes (`snr:excl-H2..H10`, `thdn:-SNDR`, `enob:fs-corr`, …) for the
// results exports (CSV, JSON, LaTeX, Markdown), so the page reads those codes here and never shows them. Every number
// goes through lib/fft/format.ts. Framework-free: the words come in as `t` (lib/ui/i18n/fftResults*.ts).

import { fmtInt, fmtPct, fmtSi, windowShortName } from './format';
import type { AnalysisResult, MetricPhrase, MetricValue } from './types';
import { imName, tonePair } from './tonePair';

/** The page's words: `useI18n().t` cast to plain keys (as FftTool does for the status summary). */
export type Words = (key: string, params?: Record<string, string | number>) => string;

/** The lines of the conditions under Results, in the visitor's language. */
export function conditionsLines(r: AnalysisResult, t: Words): string[] {
  const c = r.conditions;
  const s = r.setup;
  const conv = s.conventions;
  const n = fmtInt(c.recordN);
  const fs = fmtSi(s.fs, 'Hz', 5);
  const lines: string[] = [t('fft.cond.data', { name: r.datasetName })];
  if (c.estimator === 'welch') {
    lines.push(t('fft.cond.welch', { k: fmtInt(c.segments), seg: fmtInt(c.transformN), ov: fmtPct(100 * c.overlap), n, fs }));
    if (s.welchDetrend === 'mean') lines.push(t('fft.cond.detrendMean'));
    else if (s.welchDetrend === 'linear') lines.push(t('fft.cond.detrendLinear'));
  } else {
    lines.push(t('fft.cond.dft', { n, fs }));
    if (c.estimator === 'czt' && r.cztView) {
      lines.push(t('fft.cond.czt', { f1: fmtSi(r.cztView.f1, 'Hz', 5), f2: fmtSi(r.cztView.f2, 'Hz', 5), p: fmtInt(r.cztView.points) }));
    }
  }
  const w = windowShortName(c.window, c.kaiserBeta, t);
  // The window's ENBW is the dock's Window figures' (U4b-2, D36, P59): the line names the window and who chose it.
  lines.push(t(c.windowReason.id === 'fixed' ? 'fft.cond.window' : 'fft.cond.windowAuto', { w }));
  const [lo, hi] = c.bandHz;
  lines.push(s.band ? t('fft.cond.band', { lo: fmtSi(lo, 'Hz', 5), hi: fmtSi(hi, 'Hz', 5) }) : t('fft.cond.bandAll', { hi: fmtSi(hi, 'Hz', 5) }));
  const h = c.harmonics;
  // U7h-2 (D45): on two tones the SNR convention leaves out (or counts) the IM products of orders 2…H.
  const im = tonePair(r) !== null;
  lines.push(t(conv.snrExcludesHarmonics ? (im ? 'fft.cond.snrExclIm' : 'fft.cond.snrExcl') : im ? 'fft.cond.snrInclIm' : 'fft.cond.snrIncl', { n: h }));
  lines.push(t(conv.thdNegativeDb ? 'fft.cond.thdNeg' : 'fft.cond.thdPos', { n: h }));
  lines.push(t(s.fullScale === null ? 'fft.cond.enobNoScale' : conv.enobFsCorrection ? 'fft.cond.enobFs' : 'fft.cond.enobNoFs'));
  lines.push(t(c.noiseFill ? 'fft.cond.fill' : 'fft.cond.noFill'));
  if (conv.refImpedanceOhm > 0) lines.push(t('fft.cond.zref', { r: fmtSi(conv.refImpedanceOhm, 'Ω', 4) }));
  return lines;
}

/**
 * The convention of `m` in words ("Leaves out H2–H10 (IEEE 1241)"), read from its export code; '' for a code this
 * function does not know, so a new code never reaches the page as it is (the unit test lists every code the
 * analysis writes).
 */
export function conventionWords(m: Pick<MetricValue, 'id' | 'convention'>, t: Words): string {
  const code = m.convention ?? '';
  let x: RegExpMatchArray | null;
  if ((x = code.match(/^bins:(\d+)[–-](\d+)$/))) return t('fft.conv.bins', { a: fmtInt(Number(x[1])), b: fmtInt(Number(x[2])) });
  if (code === 'coherence:leakage') return t('fft.conv.coherence');
  if ((x = code.match(/^band:(.+)$/))) return t(m.id === 'M-NINT' ? 'fft.conv.bandIntegrated' : 'fft.conv.band', { bw: x[1] });
  if (code === 'enob:fs-corr') return t('fft.conv.enobFs');
  if (code === 'enob:no-fs-corr') return t('fft.conv.enobNoFs');
  if ((x = code.match(/^snr:excl-H2\.\.H(\d+)$/))) return t('fft.conv.snrExcl', { n: Number(x[1]) });
  if (code === 'snr:incl-harm') return t('fft.conv.snrIncl');
  if ((x = code.match(/^snr:excl-IM2\.\.IM(\d+)$/))) return t('fft.conv.snrExclIm', { n: Number(x[1]) });
  if (code === 'snr:incl-im') return t('fft.conv.snrInclIm');
  if (code === 'thdn:-SNDR') return t('fft.conv.thdn');
  if ((x = code.match(/^thd:H2\.\.H(\d+):(neg|pos)$/))) return t(x[2] === 'neg' ? 'fft.conv.thdNeg' : 'fft.conv.thdPos', { n: Number(x[1]) });
  if (code === 'folded-bins') return t('fft.conv.folded');
  if ((x = code.match(/^worst:(.+)$/))) return x[1] === 'non-harm' ? t('fft.conv.worstNonHarm') : t('fft.conv.worstHarm', { h: x[1] });
  if (code === 'excl-H2..Hn') return t('fft.conv.exclHarm');
  if (code === 'log-of-mean-power') return t('fft.conv.meanPower');
  if (code === 'all-noise-as-jitter') return t('fft.conv.jitter');
  if ((x = code.match(/^N=(\d+)$/))) return t('fft.conv.record', { n: fmtInt(Number(x[1])) });
  if (code === 'ref:weaker-tone') return t('fft.conv.weakerTone');
  if (code === 'tone:upper') return t('fft.conv.upperTone');
  if ((x = code.match(/^R=(.+)Ω$/))) return t('fft.conv.zref', { r: fmtSi(Number(x[1]), 'Ω', 4) });
  if ((x = code.match(/^(offset|gain-timing):k=(\d+)$/))) return t(x[1] === 'offset' ? 'fft.conv.ilvOffset' : 'fft.conv.ilvGainTiming', { k: Number(x[2]) });
  if ((x = code.match(/^P=(.+)$/))) return t('fft.conv.power', { p: x[1] });
  if ((x = code.match(/^BW=(.+)$/))) return t('fft.conv.bw', { bw: x[1] });
  return '';
}

/** A metric's row as the page shows it (U6a-1, P41): its label, value, unit and sub-line in the visitor's words. */
export interface MetricText {
  label: string;
  formatted: string;
  unit: string;
  sub?: string;
}

/** `m.words` said in `t`; a part without words is the engine's (symbols, units and numbers read the same). */
export function metricText(m: MetricValue, t: Words): MetricText {
  const w = m.words;
  if (!w) return { label: m.label, formatted: m.formatted, unit: m.unit, sub: m.secondary };
  const say = (p: MetricPhrase) => t(p.key, p.params);
  return {
    label: w.label ? say(w.label) : m.label,
    formatted: w.formatted ? say(w.formatted) : m.formatted,
    unit: w.unit ? say(w.unit) : m.unit,
    sub: w.sub ? w.sub.map(say).join(' · ') : m.secondary,
  };
}

/** A metric's description in the Theory (U6a-2): `fft.theory.d.<id>` (lib/ui/i18n/fftTheoryMetrics.ts), or the engine's
 *  English when the words have none (t() gives the key back). */
export function metricDescription(m: MetricValue, t: Words): string {
  const key = `fft.theory.d.${m.id}`;
  const s = t(key);
  return s === key ? m.description : s;
}

/** The engine's names of what a harmonic overlaps or where it is left out (lib/dsp/metrics.ts, metrics/measure.ts). */
const OVERLAP: Record<string, string> = {
  'the fundamental': 'fft.table.withFund',
  'tone 2': 'fft.table.withTone2',
  'at DC': 'fft.table.atDc',
  'at Nyquist': 'fft.table.atNyquist',
};

/** A harmonic's overlap in words ("the fundamental" → "grunntonen"); "DC" and "H3" read the same, a two-tone product
 *  with subscripts ("f1 + f2" → "f₁ + f₂", U7h-2). */
export function overlapWords(raw: string, t: Words): string {
  const key = OVERLAP[raw];
  return key ? t(key) : imName(raw);
}
