// E2a (notes-E2-research.md §2, §7): the results model, the one place that turns an analysis into the text its exports
// write. From a result, the view and the page's words it holds every string the page shows (the figures of merit as
// the Results rail shows them, the conditions as the figure's caption says them, the check sentences, the dock's
// Harmonics and Spurs rows, the Compare rows) beside its raw value; the CSV, JSON, LaTeX and Markdown writers
// (resultsText.ts) and the report (E2b) only lay it out. The model never formats a number itself: every string comes
// from the page's own functions (lib/fft/resultsWords.ts, lib/fft/format.ts, caption.ts). Text a person reads is in
// the page's language; ids, codes, raw values and the engine's units are the same in every language, so a script reads
// `id` and `value` from a file in either. Framework-free.

import type { AnalysisResult, CheckLevel, MetricGroup, ResampleReport, TimeGrid } from '../types';
import { HEAD_IDS } from '../plotSummary';
import { tonePair } from '../tonePair';
import { checkText, COMPARE_METRICS, compareCells, conventionWords, harmonicCells, metricText, spurCells, type Words } from '../resultsWords';
import { captionLines, captionText, type CaptionView } from './caption';

/** A shown string and what it stands for: the raw value at full precision (null where there is none or it is not
 *  finite), and a language-free code where the value is not a number (a window's id, an overlap's engine name). */
export interface Shown {
  text: string;
  value: number | null;
  code?: string;
}

export interface ModelMetric {
  id: string;
  group: MetricGroup;
  headline: boolean;
  /** As the Results rail shows it (metricText): label, value, unit and the sub-line. */
  label: string;
  shown: string;
  unit: string;
  sub?: string;
  /** The raw value (null if none or not finite) and the engine's unit. */
  value: number | null;
  engineUnit: string;
  /** The convention's code (for scripts) and its words (conventionWords; '' for a code without words). */
  convention: string;
  conventionText: string;
}

export interface ModelCheck {
  id: string;
  level: CheckLevel;
  levelText: string;
  text: string;
  look?: string;
  params?: Record<string, string | number>;
}

export interface ModelHarmonic {
  /** `H3`, or `m2n-1` for the two-tone product 2f₁ − f₂. */
  key: string;
  order: number;
  m?: number;
  n?: number;
  name: Shown;
  orderText: Shown;
  ideal: Shown;
  folded: Shown;
  zone: Shown;
  level: Shown;
  overlap: Shown;
}

export interface ModelSpur {
  label: string;
  freq: Shown;
  bin: Shown;
  level: Shown;
}

export interface ResultsModel {
  schema: 2;
  language: 'en' | 'nb';
  /** When the file was written (ISO 8601), given by the caller. */
  at: string;
  dataset: string;
  signal: string;
  unit: string;
  /** The heading: "Figures of Merit". */
  title: string;
  labels: { dataset: string; signal: string; unit: string };
  conditions: { title: string; lines: string[] };
  /** The conditions as one paragraph (the figure's caption). */
  caption: string;
  /** The settings the figures depend on, by machine keys. */
  conventions: Record<string, string | number | boolean>;
  metrics: { heads: { metric: string; value: string; unit: string; sub: string; convention: string }; rows: ModelMetric[] };
  checks: { title: string; none: string; rows: ModelCheck[] };
  harmonics: {
    title: string;
    two: boolean;
    heads: { name: string; order: string; ideal: string; folded: string; zone: string; level: string; overlap: string };
    rows: ModelHarmonic[];
  };
  spurs: { title: string; none: string; heads: { label: string; freq: string; bin: string; level: string }; rows: ModelSpur[] };
  /** For JSON only, as schema 1 had them. */
  raw: {
    windowMetrics: { kind: string; coherentGain: number; enbwBins: number; highestSidelobeDb: number; scallopingLossDb: number };
    timeGrid: TimeGrid;
    resample: ResampleReport | null;
  };
}

const finite = (v: number | null | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const shown = (text: string, value: number | null | undefined, code?: string): Shown =>
  code === undefined ? { text, value: finite(value) } : { text, value: finite(value), code };

/** The settings the figures depend on (schema 1's `conventions`, the band as `lo..hi` or `full`). */
export function conventionsSummary(r: AnalysisResult): Record<string, string | number | boolean> {
  const c = r.setup.conventions;
  return {
    estimator: r.setup.estimator,
    window: r.resolvedWindow,
    fsHz: r.setup.fs,
    n: r.setup.n,
    fullScale: r.setup.fullScale ?? 'none',
    bits: r.setup.bits ?? 'none',
    harmonicsCount: c.harmonicsCount,
    snrExcludesHarmonics: c.snrExcludesHarmonics,
    thdNegativeDb: c.thdNegativeDb,
    enobFsCorrection: c.enobFsCorrection,
    noiseBinCompensation: c.noiseBinCompensation,
    refImpedanceOhm: c.refImpedanceOhm,
    bandHz: r.setup.band ? `${r.setup.band[0]}..${r.setup.band[1]}` : 'full',
  };
}

/** The checks as the Checks list shows them, with their language-free id, level and parameters. */
function modelChecks(r: AnalysisResult, t: Words): ModelCheck[] {
  return r.checks.map((chk) => {
    const w = checkText(chk, t);
    return { id: chk.id, level: chk.level, levelText: w.level, text: w.text, ...(w.look !== undefined ? { look: w.look } : {}), params: chk.params };
  });
}

/** The model of `r` as `view` shows it, in the words of `t` (the page's language `language`), written at `at`. */
export function resultsModel(r: AnalysisResult, view: CaptionView, t: Words, at: Date, language: 'en' | 'nb' = 'en'): ResultsModel {
  const byId = new Map(r.metrics.map((m) => [m.id, m]));
  const heads = new Set<string>(HEAD_IDS);
  // The Results rail's order: the headline figures first, then the rest (M-HD2 kept: the rail leaves it out, exports keep it).
  const ordered = [...HEAD_IDS.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])), ...r.metrics.filter((m) => !heads.has(m.id))];
  const metrics: ModelMetric[] = ordered.map((m) => {
    const x = metricText(m, t);
    return {
      id: m.id,
      group: m.group,
      headline: heads.has(m.id),
      label: x.label,
      shown: x.formatted,
      unit: x.unit,
      ...(x.sub ? { sub: x.sub } : {}),
      value: finite(m.value),
      engineUnit: m.unit,
      convention: m.convention ?? '',
      conventionText: conventionWords(m, t),
    };
  });
  const two = tonePair(r) !== null;
  const harmonics: ModelHarmonic[] = r.harmonics.map((h) => {
    const c = harmonicCells(h, t);
    const product = h.m !== undefined && h.n !== undefined;
    return {
      key: product ? `m${h.m}n${h.n}` : `H${h.order}`,
      order: h.order,
      ...(product ? { m: h.m, n: h.n } : {}),
      name: shown(c.name, null, h.label ?? `H${h.order}`),
      orderText: shown(c.order, h.order),
      ideal: shown(c.ideal, h.idealFreqHz),
      folded: shown(c.folded, h.foldedFreqHz),
      zone: shown(c.zone, h.nyquistZone),
      level: shown(c.level, h.dbc),
      overlap: shown(c.overlap, null, h.overlappedWith ?? ''),
    };
  });
  const spurs: ModelSpur[] = r.topSpurs.map((s) => {
    const c = spurCells(s);
    return { label: c.label, freq: shown(c.freq, s.freqHz), bin: shown(c.bin, s.bin), level: shown(c.level, s.dbc) };
  });
  const harmTitle = two ? t('fft.results.productsTitle', { n: r.conditions.harmonics }) : t('fft.results.harmonicsTitle');
  return {
    schema: 2,
    language,
    at: at.toISOString(),
    dataset: r.datasetName,
    signal: r.signalLabel,
    unit: r.unit,
    title: t('fft.results.title'),
    labels: { dataset: t('fft.compare.dataset'), signal: t('fft.setup.sec.signal'), unit: t('fft.data.unit') },
    conditions: { title: t('fft.cond.title'), lines: captionLines(r, view, t) },
    caption: captionText(r, view, t),
    conventions: conventionsSummary(r),
    metrics: {
      heads: { metric: t('fft.results.metric'), value: t('fft.results.value'), unit: t('fft.data.unit'), sub: '', convention: t('fft.results.convention') },
      rows: metrics,
    },
    checks: { title: t('fft.checks.title'), none: t('fft.checks.none'), rows: modelChecks(r, t) },
    harmonics: {
      title: `${harmTitle} (${r.harmonics.length})`,
      two,
      heads: {
        name: t(two ? 'fft.table.product' : 'fft.table.order'),
        order: t('fft.table.order'),
        ideal: t('fft.table.ideal'),
        folded: t('fft.table.folded'),
        zone: t('fft.table.zone'),
        level: t('fft.table.level'),
        overlap: t('fft.table.overlap'),
      },
      rows: harmonics,
    },
    spurs: {
      title: `${t('fft.results.spursTitle')} (${r.topSpurs.length})`,
      none: t('fft.dock.noSpurs'),
      heads: { label: t('fft.table.label'), freq: t('fft.table.freq'), bin: t('fft.table.bin'), level: t('fft.table.level') },
      rows: spurs,
    },
    raw: {
      windowMetrics: {
        kind: r.windowMetrics.kind,
        coherentGain: r.windowMetrics.coherentGain,
        enbwBins: r.windowMetrics.enbwBins,
        highestSidelobeDb: r.windowMetrics.highestSidelobeDb,
        scallopingLossDb: r.windowMetrics.scallopingLossDb,
      },
      timeGrid: r.timeGrid,
      resample: r.resample,
    },
  };
}

// ------------------------------------------------------------------------------------------------------ Compare

/** A column of the Compare table: its head as shown and its language-free id. */
export interface CompareColumn {
  id: string;
  head: string;
}

export interface CompareRowModel {
  dataset: string;
  /** One per column after the dataset's: fs, N, the window, the figures, the checks' count. */
  cells: Shown[];
  checks: ModelCheck[];
}

export interface CompareModel {
  title: string;
  datasetHead: string;
  columns: CompareColumn[];
  rows: CompareRowModel[];
}

/** The Compare dock's table of `rows` (the analysed results) as the page shows it, in the words of `t`. */
export function compareModel(rows: readonly AnalysisResult[], t: Words): CompareModel {
  const columns: CompareColumn[] = [
    { id: 'fs', head: 'fs' },
    { id: 'n', head: 'N' },
    { id: 'window', head: t('fft.compare.window') },
    ...COMPARE_METRICS.map(([id, head]) => ({ id, head })),
    { id: 'checks', head: t('fft.compare.checks') },
  ];
  return {
    title: t('fft.compare.caption'),
    datasetHead: t('fft.compare.dataset'),
    columns,
    rows: rows.map((r) => {
      const c = compareCells(r, t);
      const value = (id: string) => r.metrics.find((m) => m.id === id)?.value;
      return {
        dataset: r.datasetName,
        cells: [
          shown(c.fs, r.setup.fs),
          shown(c.n, r.setup.n),
          shown(c.window, null, r.resolvedWindow),
          ...COMPARE_METRICS.map(([id], i) => shown(c.metrics[i], value(id))),
          shown(c.checks, r.checks.length),
        ],
        checks: modelChecks(r, t),
      };
    }),
  };
}
