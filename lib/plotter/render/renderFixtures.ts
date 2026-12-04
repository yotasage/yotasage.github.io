/**
 * Fixtures of the renderer tests (`render.test.ts`, P3b1): the built-in presets in every plot mode and with every
 * extra the base layer draws (mini FFT, decoders, fill-between, fits, hovered trace, legends, transforms, themes),
 * each recorded on the recording context of `recording.ts`.
 */
import { PLOTTER_PRESETS } from '../presets';
import { traceXRange } from '../traceData';
import { TraceResolver } from '../traceResolve';
import type { CursorState, FigureConfig, ResolvedTrace, TraceConfig } from '../types';

export interface RenderFixture {
  name: string;
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  width: number;
  height: number;
  scale: number;
  isSiteDark?: boolean;
  transparentBg?: boolean;
  hoveredTraceId?: string;
}

interface Spec {
  name: string;
  preset: number;
  figure?: Partial<FigureConfig> | ((f: FigureConfig, t: TraceConfig[]) => Partial<FigureConfig>);
  traces?: (t: TraceConfig[]) => TraceConfig[];
  cursors?: Partial<CursorState>;
  width?: number;
  height?: number;
  scale?: number;
  isSiteDark?: boolean;
  transparentBg?: boolean;
  hover?: (t: TraceConfig[]) => string;
  /** Show 30-45 % of the traces' X range. */
  zoom?: boolean;
}

const find = (t: TraceConfig[], re: RegExp): string => {
  const c = t.find((x) => re.test(x.label));
  if (!c) throw new Error(`no trace matches ${re} among ${t.map((x) => x.label).join(', ')}`);
  return c.id;
};

const SPECS: Spec[] = [
  { name: 'line', preset: 0 },
  { name: 'line-dark-auto', preset: 0, figure: { theme: 'auto', title: 'V_{out} vs α' }, isSiteDark: true, scale: 1 },
  { name: 'line-transparent-light-auto', preset: 0, figure: { theme: 'auto' }, isSiteDark: false, transparentBg: true },
  {
    name: 'line-styles-transforms',
    preset: 0,
    figure: { despine: true, tickDirection: 'in', legendPos: 'lower-left', fontSize: 14, waterfallOffset: 0.2 },
    traces: (t) =>
      t.map((c, i) => ({
        ...c,
        lineStyle: (['dashed', 'dotted', 'dashdot', 'solid'] as const)[i % 4],
        marker: (['circle', 'square', 'triangle', 'diamond', 'cross'] as const)[i % 5],
        markerSize: 3,
        yGain: 1 + i * 0.5,
        yOffset: i * 0.1,
        xOffset: i * 1e-7,
      })),
  },
  { name: 'line-zoomed', preset: 0, figure: { legendPos: 'outside-top' }, zoom: true },
  { name: 'line-stacked-dual', preset: 5, figure: { subplotMode: 'stacked', autoDualY: true, legendPos: 'upper-left' } },
  { name: 'line-log', preset: 3, figure: { yLeftScale: 'log', showMinorGrid: true, xTickFormat: 'sci' } },
  { name: 'line-bode', preset: 3, width: 420, height: 300 },
  { name: 'step', preset: 0, figure: { mode: 'step' } },
  { name: 'step-hover', preset: 0, figure: { mode: 'step' }, hover: (t) => t[1].id },
  { name: 'line-hover', preset: 5, hover: (t) => t[0].id },
  { name: 'scatter', preset: 4 },
  { name: 'stem', preset: 4, figure: { mode: 'stem' } },
  { name: 'bar', preset: 4, figure: { mode: 'bar' } },
  { name: 'area', preset: 0, figure: { mode: 'area', theme: 'ieee-paper' } },
  { name: 'xy', preset: 5, figure: (_f, t) => ({ mode: 'xy', xyXTraceId: t[0].id }) },
  { name: 'xy-preset0', preset: 0, figure: (_f, t) => ({ mode: 'xy', xyXTraceId: t[0].id, theme: 'seaborn-clean' }) },
  { name: 'histogram', preset: 1, figure: { mode: 'histogram', histogram: { bins: 40, density: true, showGaussianFit: true } } },
  { name: 'histogram-counts', preset: 0, figure: { mode: 'histogram', histogram: { bins: 25, density: false, showGaussianFit: false } } },
  { name: 'eye', preset: 1 },
  { name: 'eye-uniform', preset: 1, figure: (f) => ({ eye: { ...f.eye, renderStyle: 'uniform', palette: 'viridis' } }) },
  { name: 'digital', preset: 2 },
  { name: 'digital-zoomed', preset: 2, zoom: true, scale: 1 },
  {
    name: 'decoders',
    preset: 2,
    figure: (_f, t): Partial<FigureConfig> => ({
      mode: 'line',
      decoders: [
        {
          id: 'dec_spi',
          protocol: 'spi',
          label: 'SPI',
          enabled: true,
          channels: { clk: find(t, /clk|sck/i), mosi: find(t, /mosi|sdi|data/i), cs: find(t, /cs/i) },
          subplot: t.find((c) => c.id === find(t, /dac_out/i))?.subplot,
        },
        {
          id: 'dec_uart',
          protocol: 'uart',
          label: 'UART',
          enabled: true,
          channels: { rx: find(t, /dac_out/i) },
          baudRate: 2e6,
          threshold: 1.2,
          subplot: t.find((c) => c.id === find(t, /dac_out/i))?.subplot,
        },
      ],
    }),
  },
  { name: 'mini-fft', preset: 0, figure: { miniFft: { enabled: true, window: 'full' } } },
  {
    name: 'mini-fft-cursors',
    preset: 5,
    figure: (_f, t) => ({ miniFft: { enabled: true, window: 'cursors', traceId: t[1].id } }),
    cursors: { enabled: true },
  },
  {
    name: 'fill-between',
    preset: 0,
    traces: (t) => t.map((c, i) => (i === 1 ? { ...c, fillBetweenTraceId: t[2].id } : c)),
  },
  { name: 'fit-poly', preset: 4, figure: (_f, t) => ({ regression: { enabled: true, traceId: t[0].id, degree: 3, model: 'poly' } }) },
  {
    name: 'fit-damped-sine-residuals',
    preset: 0,
    figure: (_f, t) => ({ regression: { enabled: true, traceId: t[1].id, degree: 1, model: 'damped-sine', showResiduals: true } }),
  },
  { name: 'fit-exp', preset: 5, figure: (_f, t) => ({ regression: { enabled: true, traceId: t[0].id, degree: 1, model: 'exp' } }) },
];

function zoom(traces: ResolvedTrace[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const tr of traces) {
    const r = traceXRange(tr, false);
    lo = Math.min(lo, r.min);
    hi = Math.max(hi, r.max);
  }
  return [lo + 0.3 * (hi - lo), lo + 0.45 * (hi - lo)];
}

/** The fixtures, built afresh (each call resolves the presets again). */
export function renderFixtures(): RenderFixture[] {
  return SPECS.map((s) => {
    const built = PLOTTER_PRESETS[s.preset].build();
    const configs = s.traces ? s.traces(built.traces) : built.traces;
    const over = typeof s.figure === 'function' ? s.figure(built.figure, configs) : s.figure ?? {};
    let figure: FigureConfig = { ...built.figure, ...over };
    const traces = new TraceResolver().resolve(built.datasets, configs, figure.waterfallOffset);
    if (s.zoom) figure = { ...figure, xLim: zoom(traces) };
    return {
      name: s.name,
      traces,
      figure,
      cursors: { ...built.cursors, ...s.cursors },
      width: s.width ?? 900,
      height: s.height ?? 560,
      scale: s.scale ?? 2,
      isSiteDark: s.isSiteDark,
      transparentBg: s.transparentBg,
      hoveredTraceId: s.hover?.(configs),
    };
  });
}
