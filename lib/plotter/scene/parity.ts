/**
 * The export parity matrix (E2d): every feature of the figure × every export format, `full` unless listed here as
 * `approx` (drawn, but not exactly as the plot shows it) or `none` (not in the file). Each listed cell has its reason
 * in the plotter's words (lib/ui/i18n/plotterExport.ts: `plotter.export.why.<format>.<feature>`), which the Export
 * dialog shows for the features of the current figure (`parityNotes`). parity.test.ts asserts every cell: a `full` or
 * `approx` cell's format writes the feature's mark for a figure with the feature, a `none` cell has its reason.
 * Page-side and cheap: only types are imported.
 */

import type { CursorState, FigureConfig, TraceConfig } from '../types';

export const PARITY_FORMATS = ['png', 'svg', 'pdf', 'tikz', 'python'] as const;
export type ParityFormat = (typeof PARITY_FORMATS)[number];

export const PARITY_FEATURES = [
  'line',
  'step',
  'bar',
  'scatter',
  'stem',
  'area',
  'digital',
  'bus',
  'xy',
  'histogram',
  'eye',
  'eyeUniform',
  'histogramMulti',
  'eyeMulti',
  'spectrogram',
  'miniFft',
  'fills',
  'fitPoly',
  'fitExp',
  'fitGaussian',
  'fitDampedSine',
  'fitPower',
  'residuals',
  'decoders',
  'spans',
  'refLines',
  'abCursors',
  'yCursors',
  'extraCursors',
  'markers',
  'textBoxes',
  'arrows',
  'legendInside',
  'legendOutside',
  'title',
  'caption',
  'logAxes',
  'twinAxes',
  'siLabels',
  'transparent',
  'shadows',
  'fonts',
  'unicode',
] as const;
export type ParityFeature = (typeof PARITY_FEATURES)[number];

export type ParityLevel = 'full' | 'approx' | 'none';

/** The cells that are not `full`. */
const CELLS: Partial<Record<ParityFeature, Partial<Record<ParityFormat, Exclude<ParityLevel, 'full'>>>>> = {
  line: { tikz: 'approx' },
  step: { tikz: 'approx' },
  bar: { tikz: 'approx' },
  scatter: { tikz: 'approx' },
  stem: { tikz: 'approx' },
  area: { tikz: 'approx' },
  digital: { tikz: 'approx', python: 'approx' },
  bus: { tikz: 'approx', python: 'approx' },
  xy: { tikz: 'approx' },
  eye: { tikz: 'approx', python: 'approx' },
  eyeUniform: { tikz: 'approx' },
  eyeMulti: { tikz: 'approx', python: 'approx' },
  spectrogram: { tikz: 'approx', python: 'approx' },
  decoders: { tikz: 'approx', python: 'approx' },
  transparent: { pdf: 'none', tikz: 'none', python: 'none' },
  shadows: { pdf: 'approx', tikz: 'none', python: 'none' },
  fonts: { svg: 'approx', pdf: 'approx', tikz: 'approx', python: 'approx' },
  unicode: { pdf: 'approx', tikz: 'approx' },
};

export function parityLevel(feature: ParityFeature, format: ParityFormat): ParityLevel {
  return CELLS[feature]?.[format] ?? 'full';
}

/** The i18n key of a feature's name and of a cell's reason. */
export const featureKey = (feature: ParityFeature): string => `plotter.export.feat.${feature}`;
export const reasonKey = (format: ParityFormat, feature: ParityFeature): string => `plotter.export.why.${format}.${feature}`;

/** Counts per format: full, approx, none. */
export function parityCounts(): Record<ParityFormat, Record<ParityLevel, number>> {
  const out = {} as Record<ParityFormat, Record<ParityLevel, number>>;
  for (const f of PARITY_FORMATS) {
    out[f] = { full: 0, approx: 0, none: 0 };
    for (const ft of PARITY_FEATURES) out[f][parityLevel(ft, f)]++;
  }
  return out;
}

/** What the page knows of a trace (a `PageTrace` or a `ResolvedTrace`). */
export interface ParityTrace {
  config: TraceConfig;
  kind: 'analog' | 'digital';
  digital?: { width: number };
}

const OUTSIDE_BASIC = /[^\u0000-ɏͰ-Ͽ‐-⁄⁰-₟℀-⋿]/;

/** The features the figure uses (as the export draws it: `transparentBg` is the dialog's option). */
export function figureFeatures(figure: FigureConfig, traces: readonly ParityTrace[], cursors: CursorState, transparentBg: boolean): Set<ParityFeature> {
  const f = new Set<ParityFeature>(['fonts', 'siLabels']);
  const visible = traces.filter((t) => t.config.visible);
  const analog = visible.filter((t) => t.kind !== 'digital');
  const mode = figure.mode;
  if (analog.length > 0 && (mode === 'line' || mode === 'step' || mode === 'bar' || mode === 'scatter' || mode === 'stem' || mode === 'area' || mode === 'xy' || mode === 'histogram')) f.add(mode);
  if (mode === 'eye') f.add(figure.eye?.renderStyle === 'uniform' ? 'eyeUniform' : 'eye');
  // N5: several traces (two or more of them visible).
  const shownMore = (ids: readonly string[] | undefined) => (ids ?? []).filter((id) => visible.some((t) => t.config.id === id)).length > 0;
  if (mode === 'histogram' && analog.length > 1 && shownMore(figure.histogram?.moreTraceIds)) f.add('histogramMulti');
  if (mode === 'eye' && visible.length > 1 && shownMore(figure.eye?.lanes?.map((l) => l.traceId))) f.add('eyeMulti');
  if (mode === 'spectrogram' && analog.length > 0) f.add('spectrogram');
  for (const t of visible) {
    if (t.kind === 'digital') f.add((t.digital?.width ?? 1) > 1 ? 'bus' : 'digital');
    if (t.config.fillBetweenTraceId) f.add('fills');
    if (t.config.yAxis === 'right') f.add('twinAxes');
  }
  if (figure.miniFft?.enabled) f.add('miniFft');
  const reg = figure.regression;
  if (reg?.enabled) {
    f.add(reg.model === 'exp' ? 'fitExp' : reg.model === 'gaussian' ? 'fitGaussian' : reg.model === 'damped-sine' ? 'fitDampedSine' : reg.model === 'power' ? 'fitPower' : 'fitPoly');
    if (reg.showResiduals) f.add('residuals');
  }
  if (figure.decoders?.some((d) => d.enabled)) f.add('decoders');
  if (figure.spans.length > 0) f.add('spans');
  if (figure.refLines.length > 0) f.add('refLines');
  if (cursors.enabled && figure.exportShowCursors) f.add('abCursors');
  if (cursors.yEnabled) f.add('yCursors');
  if ((cursors.extraCursors?.length ?? 0) > 0) f.add('extraCursors');
  if (figure.markers.length > 0) f.add('markers');
  if (figure.annotations.some((a) => a.kind === 'textbox')) f.add('textBoxes');
  if (figure.annotations.some((a) => a.kind === 'arrow')) f.add('arrows');
  if (figure.showLegend && figure.legendPos !== 'none') {
    f.add(figure.legendPos === 'outside-top' ? 'legendOutside' : 'legendInside');
    if (figure.legendPos !== 'outside-top') f.add('shadows');
  }
  if (figure.title.trim()) f.add('title');
  if (figure.caption?.trim()) f.add('caption');
  if (figure.xScale === 'log' || (figure.mode === 'spectrogram' ? figure.spectrogram?.freqScale === 'log' : figure.yLeftScale === 'log') || figure.yRightScale === 'log') f.add('logAxes');
  if (figure.autoDualY) f.add('twinAxes');
  if (transparentBg) f.add('transparent');
  const texts = [figure.title, figure.caption, figure.xLabel, figure.yLeftLabel, figure.yRightLabel, ...visible.map((t) => t.config.label), ...figure.markers.map((m) => m.label), ...figure.annotations.map((a) => a.text)];
  if (texts.some((s) => s && OUTSIDE_BASIC.test(s))) f.add('unicode');
  return f;
}

/** The cells of `format` that are not `full`, for the features in `features`, in the matrix's order. */
export function parityNotes(format: ParityFormat, features: ReadonlySet<ParityFeature>): Array<{ feature: ParityFeature; level: Exclude<ParityLevel, 'full'> }> {
  const out: Array<{ feature: ParityFeature; level: Exclude<ParityLevel, 'full'> }> = [];
  for (const ft of PARITY_FEATURES) {
    if (!features.has(ft)) continue;
    const level = parityLevel(ft, format);
    if (level !== 'full') out.push({ feature: ft, level });
  }
  return out;
}
