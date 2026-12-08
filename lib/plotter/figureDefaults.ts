/**
 * The plotter's default figure (`createBaseFigure`), on its own so tools that draw through the plotter's scene (the
 * FFT & Spectrum Analyzer, U2a of docs/fft/milestones.md) get it without the presets' readers and datasets; pure,
 * type imports only. `presets.ts` re-exports it, so every import of it from there keeps working.
 */
import type { FigureConfig } from './types';

/** A complete `FigureConfig` with the plotter's defaults, `overrides` on top. */
export function createBaseFigure(overrides: Partial<FigureConfig> = {}): FigureConfig {
  return {
    title: '',
    xLabel: 'Time [s]',
    yLeftLabel: 'Voltage [V]',
    yRightLabel: '',
    mode: 'line',
    theme: 'auto',
    xScale: 'linear',
    yLeftScale: 'linear',
    yRightScale: 'linear',
    showGrid: true,
    showMinorGrid: false,
    showLegend: true,
    legendPos: 'upper-right',
    subplotMode: 'single',
    autoDualY: true,
    aspectRatio: 16 / 9,
    xLim: null,
    yLeftLim: null,
    yRightLim: null,
    homeXLim: null,
    homeYLeftLim: null,
    showXLabel: true,
    showYLabel: true,
    showXTicks: true,
    showYTicks: true,
    xTickFormat: 'si',
    yTickFormat: 'si',
    xDisplayRange: null,
    yDisplayRange: null,
    refLines: [],
    spans: [],
    markers: [],
    annotations: [],
    xyXTraceId: null,
    eye: { uiPeriod: 1e-10, triggerOffset: 0, uiSpan: 2, threshold: null },
    histogram: { bins: 28, density: true, showGaussianFit: true },
    regression: { enabled: false, traceId: null, degree: 1 },
    exportShowCursors: false,
    ...overrides,
  };
}
