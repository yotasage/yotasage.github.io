// U6b-1 (P37, ux.md §9): the plot's text alternative, the words a screen reader gives for the canvas
// (`aria-describedby`): the tone, the Results rail's headline figures exactly as their rows show them, and the
// harmonics as the dock's Harmonics table shows them, then how the keys work. Framework-free; PlotStage renders it
// into a hidden element on every new result, view or language, never on a hover or a cursor move.
import type { AnalysisResult } from './types';
import { fmtDb, fmtSi, NONE } from './format';
import { metricText, overlapWords, type Words } from './resultsWords';

/** The rail's headline rows (components/Fft/ResultsList.tsx reads the same list). */
export const HEADLINE_METRICS = ['M-SNR', 'M-SNDR', 'M-ENOB', 'M-SFDR', 'M-THD', 'M-FUND'] as const;
/** U7g: the rail's heading, also read by the text alternative: a two-tone record's f₂, IMD3 / IMD2 and OIP3 / IIP3 follow f₁. */
export const HEAD_IDS: readonly string[] = [...HEADLINE_METRICS, 'M-FUND2', 'M-IMD', 'M-IP3'];

/** At most this many harmonics are read out; the rest are counted. */
export const SUMMARY_HARMONICS = 9;

/** The sentences of the text alternative, in order (joined with spaces by `plotSummary`). */
export function plotSummaryParts(r: AnalysisResult, t: Words, title: string, keys: string): string[] {
  const out: string[] = [];
  if (title) out.push(`${title}.`);
  const tone = r.tone;
  if (tone && Number.isFinite(tone.freqHz) && tone.power > 0) {
    const level = tone.dbfs !== null ? fmtDb(tone.dbfs, 2, 'dBFS') : fmtDb(tone.dbv, 2, 'dBV');
    out.push(t('fft.a11y.tone', { f: fmtSi(tone.freqHz, 'Hz', 7), level }));
  } else out.push(t('fft.a11y.noTone'));
  const byId = new Map(r.metrics.map((m) => [m.id, m]));
  const figs = HEAD_IDS.flatMap((id) => {
    const m = byId.get(id);
    if (!m) return [];
    const w = metricText(m, t);
    const value = w.formatted && w.formatted !== NONE ? `${w.formatted}${w.unit ? ` ${w.unit}` : ''}` : NONE;
    return [`${w.label} ${value}`];
  });
  if (figs.length) out.push(t('fft.a11y.figures', { list: figs.join('; ') }));
  // U7g (BL324): a two-tone record's harmonics of one tone are no figure (its IMD rows are above).
  const hs = r.setup.twoToneMode && r.secondTone ? [] : r.harmonics.filter((h) => h.order >= 2);
  if (hs.length) {
    const said = hs.slice(0, SUMMARY_HARMONICS).map((h) => {
      const level = `${h.underNoise ? '≤ ' : ''}${fmtDb(h.dbc, 2, 'dBc')}`;
      const why = h.overlappedWith ? ` (${overlapWords(h.overlappedWith, t)})` : !h.counted ? ` (${t('fft.a11y.leftOut')})` : '';
      return `H${h.order} ${fmtSi(h.foldedFreqHz, 'Hz', 5)} ${level}${why}`;
    });
    if (hs.length > SUMMARY_HARMONICS) said.push(t('fft.a11y.more', { n: hs.length - SUMMARY_HARMONICS }));
    out.push(t('fft.a11y.harmonics', { list: said.join('; ') }));
  } else out.push(t('fft.a11y.noHarmonics'));
  if (keys) out.push(keys);
  return out;
}

export const plotSummary = (r: AnalysisResult, t: Words, title: string, keys: string): string => plotSummaryParts(r, t, title, keys).join(' ');
