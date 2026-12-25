/**
 * The workspace check of security.md I1/L2 for figures, traces, cursors and views, and the whole file
 * (`checkWorkspace`). Primitives, caps and datasets are in `validate.ts`. Every object is built fresh from known
 * fields; optional fields that are missing stay missing, so a valid file reads back exactly as it was saved.
 */

import type { PlotDataset } from './data/dataset';
import type { FigureView } from './figureView';
import { FALLBACK_COLOUR } from './colour';
import { DEFAULT_LEGEND_POSITION, normalizeLegendPosition } from './legend';
import { createBaseFigure } from './presets';
import { X_TIME_AXES } from './clock';
import { MAX_MODE_TRACES } from './modeTraces';
import { sweepViewOf } from './sweepView';
import type {
  CurveFitModel,
  CursorSnapMode,
  CursorState,
  EyeLaneConfig,
  EyePaletteId,
  EyeUiFrom,
  EyeRenderStyle,
  FigureConfig,
  LineStyle,
  MarkerShape,
  PlotAnnotation,
  PlotCursorItem,
  PlotMarker,
  PlotMode,
  PlotThemeChoice,
  ProtocolDecoderConfig,
  ProtocolKind,
  RefLineItem,
  ShadedSpanItem,
  SubplotConfig,
  TickDirection,
  TickFormatMode,
  TraceConfig,
  ViewBookmark,
} from './types';
import { SPEC_MAX_OVERLAP, SPEC_MAX_SEGMENT, SPEC_MIN_SEGMENT, SPEC_WINDOWS, SPECTROGRAM_CONFIG_DEFAULTS, SPECTROGRAM_PALETTES } from './specConfig';
import { Checker, Obj, Repairs, WORKSPACE_LIMITS as L, WorkspaceError, checkDataset, members, own, safeKey } from './validate';

export const PLOT_MODES = /* @__PURE__ */ members<PlotMode>({ line: 1, scatter: 1, step: 1, stem: 1, bar: 1, area: 1, histogram: 1, xy: 1, eye: 1, digital: 1, spectrogram: 1 });
export const THEME_CHOICES = /* @__PURE__ */ members<PlotThemeChoice>({ auto: 1, 'mpl-default': 1, 'mpl-grid': 1, 'ieee-paper': 1, 'dark-scope': 1, 'seaborn-clean': 1 });
export const LINE_STYLES = /* @__PURE__ */ members<LineStyle>({ solid: 1, dashed: 1, dotted: 1, dashdot: 1 });
export const MARKER_SHAPES = /* @__PURE__ */ members<MarkerShape>({ none: 1, circle: 1, square: 1, triangle: 1, diamond: 1, cross: 1 });
const SNAP_MODES = /* @__PURE__ */ members<CursorSnapMode>({ free: 1, selected: 1, closest: 1 });
const TICK_FORMATS = /* @__PURE__ */ members<TickFormatMode>({ si: 1, 'si-ascii': 1, plain: 1, sci: 1 });
const TICK_DIRECTIONS = /* @__PURE__ */ members<TickDirection>({ out: 1, in: 1 });
const EYE_STYLES = /* @__PURE__ */ members<EyeRenderStyle>({ persistence: 1, uniform: 1 });
const EYE_PALETTES = /* @__PURE__ */ members<EyePaletteId>({ phosphor: 1, viridis: 1, thermal: 1, ice: 1 });
const EYE_UI_FROM = /* @__PURE__ */ members<EyeUiFrom>({ period: 1, half: 1, bit: 1, visitor: 1 });
const FIT_MODELS = /* @__PURE__ */ members<CurveFitModel>({ poly: 1, exp: 1, gaussian: 1, 'damped-sine': 1, power: 1 });
const PROTOCOLS = /* @__PURE__ */ members<ProtocolKind>({ spi: 1, i2c: 1, uart: 1, can: 1 });
const AXES = ['left', 'right'] as const;
/** The highest index of a run of a family (spiceSweep.ts `SWEEP_LIMITS.maxRuns`). */
const MAX_RUN = 99_999;
const HV = ['h', 'v'] as const;
const SCALES = ['linear', 'log'] as const;
const RADIXES = ['hex', 'dec', 'bin'] as const;

type Put<T> = <K extends keyof T>(key: K, value: T[K] | undefined) => void;
/** Sets `key` only when `value` is not `undefined`, so a field missing in the file stays missing. */
function putter<T extends object>(target: T): Put<T> {
  return (key, value) => {
    if (value !== undefined) target[key] = value as T[typeof key];
  };
}

/** An item id, or a new one (`prefix_index`) when it is missing or not valid. */
function itemId(c: Checker, p: string, o: Obj, prefix: string, i: number): string {
  return c.id(`${p}.id`, own(o, 'id')) ?? `${prefix}_${i}`;
}

const lane = (c: Checker, p: string, v: unknown) => c.int(p, v, 0, 0, L.maxSubplot);

// ---------------------------------------------------------------------------------------------- traces

export function checkTrace(c: Checker, p: string, v: unknown): TraceConfig | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const id = c.id(`${p}.id`, own(o, 'id'));
  const datasetId = c.id(`${p}.datasetId`, own(o, 'datasetId'));
  const channelId = c.id(`${p}.channelId`, own(o, 'channelId'));
  if (!id || !datasetId || !channelId) {
    c.fix(p, 'dropped: no valid id, dataset or channel');
    return null;
  }
  const t: TraceConfig = {
    id,
    datasetId,
    channelId,
    label: c.str(`${p}.label`, own(o, 'label'), '', L.maxLabel),
    unit: c.str(`${p}.unit`, own(o, 'unit'), '', L.maxLabel),
    visible: c.bool(`${p}.visible`, own(o, 'visible'), true),
    color: c.colour(`${p}.color`, own(o, 'color'), FALLBACK_COLOUR),
    lineWidth: c.num(`${p}.lineWidth`, own(o, 'lineWidth'), 2, 0, 20),
    lineStyle: c.pick(`${p}.lineStyle`, own(o, 'lineStyle'), LINE_STYLES, 'solid'),
    marker: c.pick(`${p}.marker`, own(o, 'marker'), MARKER_SHAPES, 'none'),
    markerSize: c.num(`${p}.markerSize`, own(o, 'markerSize'), 4, 0, 50),
    opacity: c.num(`${p}.opacity`, own(o, 'opacity'), 1, 0, 1),
    yAxis: c.pick(`${p}.yAxis`, own(o, 'yAxis'), AXES, 'left'),
    subplot: lane(c, `${p}.subplot`, own(o, 'subplot')),
  };
  const put = putter(t);
  put('expression', c.optStr(`${p}.expression`, own(o, 'expression'), L.maxText));
  put('formulaOn', c.optRef(`${p}.formulaOn`, own(o, 'formulaOn')) ?? undefined);
  put('radix', c.optPick(`${p}.radix`, own(o, 'radix'), RADIXES));
  put('xOffset', c.optNum(`${p}.xOffset`, own(o, 'xOffset')));
  put('yGain', c.optNum(`${p}.yGain`, own(o, 'yGain')));
  put('yOffset', c.optNum(`${p}.yOffset`, own(o, 'yOffset')));
  put('fillBetweenTraceId', c.optRef(`${p}.fillBetweenTraceId`, own(o, 'fillBetweenTraceId')));
  put('sweepView', sweepViewOf(own(o, 'sweepView')));
  return t;
}

// ---------------------------------------------------------------------------------------------- figure items

function refLine(c: Checker, p: string, v: unknown, i: number): RefLineItem | null {
  const o = c.obj(p, v);
  if (!o) return null;
  return {
    id: itemId(c, p, o, 'ref', i),
    orientation: c.pick(`${p}.orientation`, own(o, 'orientation'), HV, 'h'),
    value: c.num(`${p}.value`, own(o, 'value'), 0),
    label: c.str(`${p}.label`, own(o, 'label'), ''),
    color: c.colour(`${p}.color`, own(o, 'color'), FALLBACK_COLOUR),
    subplot: lane(c, `${p}.subplot`, own(o, 'subplot')),
    yAxis: c.pick(`${p}.yAxis`, own(o, 'yAxis'), AXES, 'left'),
  };
}

function span(c: Checker, p: string, v: unknown, i: number): ShadedSpanItem | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const s: ShadedSpanItem = {
    id: itemId(c, p, o, 'sp', i),
    orientation: c.pick(`${p}.orientation`, own(o, 'orientation'), HV, 'v'),
    min: c.num(`${p}.min`, own(o, 'min'), 0),
    max: c.num(`${p}.max`, own(o, 'max'), 0),
    label: c.str(`${p}.label`, own(o, 'label'), ''),
    color: c.colour(`${p}.color`, own(o, 'color'), FALLBACK_COLOUR),
    subplot: lane(c, `${p}.subplot`, own(o, 'subplot')),
  };
  const put = putter(s);
  put('opacity', c.optNum(`${p}.opacity`, own(o, 'opacity'), 0, 1));
  put('followCursors', c.optBool(`${p}.followCursors`, own(o, 'followCursors')));
  put('showLabel', c.optBool(`${p}.showLabel`, own(o, 'showLabel')));
  return s;
}

const OFFSET = 1e5;

function marker(c: Checker, p: string, v: unknown, i: number): PlotMarker | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const m: PlotMarker = {
    id: itemId(c, p, o, 'mk', i),
    x: c.num(`${p}.x`, own(o, 'x'), 0),
    y: c.num(`${p}.y`, own(o, 'y'), 0),
    traceId: c.ref(`${p}.traceId`, own(o, 'traceId')),
    label: c.str(`${p}.label`, own(o, 'label'), ''),
    color: c.colour(`${p}.color`, own(o, 'color'), FALLBACK_COLOUR),
    subplot: lane(c, `${p}.subplot`, own(o, 'subplot')),
    yAxis: c.pick(`${p}.yAxis`, own(o, 'yAxis'), AXES, 'left'),
  };
  const put = putter(m);
  put('labelDx', c.optNum(`${p}.labelDx`, own(o, 'labelDx'), -OFFSET, OFFSET));
  put('labelDy', c.optNum(`${p}.labelDy`, own(o, 'labelDy'), -OFFSET, OFFSET));
  put('showLabel', c.optBool(`${p}.showLabel`, own(o, 'showLabel')));
  put('shape', c.optPick(`${p}.shape`, own(o, 'shape'), MARKER_SHAPES));
  return m;
}

function annotation(c: Checker, p: string, v: unknown, i: number): PlotAnnotation | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const a: PlotAnnotation = {
    id: itemId(c, p, o, 'an', i),
    kind: c.pick(`${p}.kind`, own(o, 'kind'), ['textbox', 'arrow'] as const, 'textbox'),
    x: c.num(`${p}.x`, own(o, 'x'), 0),
    y: c.num(`${p}.y`, own(o, 'y'), 0),
    text: c.str(`${p}.text`, own(o, 'text'), '', L.maxText),
    color: c.colour(`${p}.color`, own(o, 'color'), FALLBACK_COLOUR),
    subplot: lane(c, `${p}.subplot`, own(o, 'subplot')),
    yAxis: c.pick(`${p}.yAxis`, own(o, 'yAxis'), AXES, 'left'),
  };
  const put = putter(a);
  put('x2', c.optNum(`${p}.x2`, own(o, 'x2')));
  put('y2', c.optNum(`${p}.y2`, own(o, 'y2')));
  put('bgColor', c.optColour(`${p}.bgColor`, own(o, 'bgColor')));
  put('fontSize', c.optNum(`${p}.fontSize`, own(o, 'fontSize'), 4, 72));
  put('fontWeight', c.optPick(`${p}.fontWeight`, own(o, 'fontWeight'), ['normal', 'bold'] as const));
  put('textAlign', c.optPick(`${p}.textAlign`, own(o, 'textAlign'), ['left', 'center', 'right'] as const));
  put('bgOpacity', c.optNum(`${p}.bgOpacity`, own(o, 'bgOpacity'), 0, 1));
  put('borderWidth', c.optNum(`${p}.borderWidth`, own(o, 'borderWidth'), 0, 20));
  put('padding', c.optNum(`${p}.padding`, own(o, 'padding'), 0, 200));
  return a;
}

function decoder(c: Checker, p: string, v: unknown, i: number): ProtocolDecoderConfig | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const channels: Record<string, string> = {};
  const ch = c.obj(`${p}.channels`, own(o, 'channels'));
  if (ch) {
    let n = 0;
    for (const k of Object.keys(ch)) {
      const ref = /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(k) && safeKey(k) && n < 16 ? c.ref(`${p}.channels.${k}`, ch[k]) : null;
      if (ref) {
        channels[k] = ref;
        n++;
      } else if (!(k in channels)) c.fix(`${p}.channels.${k.slice(0, 40)}`, 'dropped');
    }
  }
  const d: ProtocolDecoderConfig = {
    id: itemId(c, p, o, 'dec', i),
    protocol: c.pick(`${p}.protocol`, own(o, 'protocol'), PROTOCOLS, 'uart'),
    label: c.str(`${p}.label`, own(o, 'label'), ''),
    enabled: c.bool(`${p}.enabled`, own(o, 'enabled'), false),
    channels,
  };
  const put = putter(d);
  put('baudRate', c.optNum(`${p}.baudRate`, own(o, 'baudRate'), 1, 1e10));
  put('threshold', c.optNum(`${p}.threshold`, own(o, 'threshold')));
  put('subplot', c.optInt(`${p}.subplot`, own(o, 'subplot'), 0, L.maxSubplot));
  return d;
}

function bookmark(c: Checker, p: string, v: unknown, i: number): ViewBookmark | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const b: ViewBookmark = {
    id: itemId(c, p, o, 'bm', i),
    name: c.str(`${p}.name`, own(o, 'name'), ''),
    xLim: c.lim(`${p}.xLim`, own(o, 'xLim')),
    yLeftLim: c.lim(`${p}.yLeftLim`, own(o, 'yLeftLim')),
    yRightLim: c.lim(`${p}.yRightLim`, own(o, 'yRightLim')),
  };
  if (own(o, 'subplotYLimits') !== undefined) b.subplotYLimits = c.limitMap(`${p}.subplotYLimits`, own(o, 'subplotYLimits'));
  return b;
}

function subplotConfigs(c: Checker, p: string, v: unknown): Record<number, SubplotConfig> | undefined {
  const o = c.obj(p, v);
  if (!o) return undefined;
  const out: Record<number, SubplotConfig> = {};
  for (const k of c.subplotKeys(p, o)) {
    const q = `${p}.${k}`;
    const s = c.obj(q, o[k]);
    if (!s) continue;
    const cfg: SubplotConfig = {};
    const put = putter(cfg);
    if (own(s, 'yLeftLim') !== undefined) cfg.yLeftLim = c.lim(`${q}.yLeftLim`, own(s, 'yLeftLim'));
    if (own(s, 'yRightLim') !== undefined) cfg.yRightLim = c.lim(`${q}.yRightLim`, own(s, 'yRightLim'));
    put('yLeftLabel', c.optStr(`${q}.yLeftLabel`, own(s, 'yLeftLabel')));
    put('yLeftScale', c.optPick(`${q}.yLeftScale`, own(s, 'yLeftScale'), SCALES));
    put('heightWeight', c.optNum(`${q}.heightWeight`, own(s, 'heightWeight'), 0.01, 100));
    out[k] = cfg;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- figure

/** A figure with every field checked; a missing or broken figure is the default figure (F45). */
export function checkFigure(c: Checker, p: string, v: unknown, opts: { hold?: boolean } = {}): FigureConfig {
  const d = createBaseFigure();
  const o = c.obj(p, v) ?? {};
  const g = (k: string) => own(o, k);
  const rawLegend = g('legendPos');
  const legendPos = rawLegend === undefined ? d.legendPos : normalizeLegendPosition(rawLegend);
  if (rawLegend !== undefined && legendPos === DEFAULT_LEGEND_POSITION && rawLegend !== 'upper-right' && rawLegend !== 'top-right') {
    c.fix(`${p}.legendPos`, 'not a legend position');
  }
  const eye = c.obj(`${p}.eye`, g('eye')) ?? {};
  const hist = c.obj(`${p}.histogram`, g('histogram')) ?? {};
  const reg = c.obj(`${p}.regression`, g('regression')) ?? {};
  const f: FigureConfig = {
    title: c.str(`${p}.title`, g('title'), d.title),
    xLabel: c.str(`${p}.xLabel`, g('xLabel'), d.xLabel),
    yLeftLabel: c.str(`${p}.yLeftLabel`, g('yLeftLabel'), d.yLeftLabel),
    yRightLabel: c.str(`${p}.yRightLabel`, g('yRightLabel'), d.yRightLabel),
    mode: c.pick(`${p}.mode`, g('mode'), PLOT_MODES, d.mode),
    theme: c.pick(`${p}.theme`, g('theme'), THEME_CHOICES, d.theme),
    xScale: c.pick(`${p}.xScale`, g('xScale'), SCALES, d.xScale),
    yLeftScale: c.pick(`${p}.yLeftScale`, g('yLeftScale'), SCALES, d.yLeftScale),
    yRightScale: c.pick(`${p}.yRightScale`, g('yRightScale'), SCALES, d.yRightScale),
    showGrid: c.bool(`${p}.showGrid`, g('showGrid'), d.showGrid),
    showMinorGrid: c.bool(`${p}.showMinorGrid`, g('showMinorGrid'), d.showMinorGrid),
    showLegend: legendPos === 'none' ? false : c.bool(`${p}.showLegend`, g('showLegend'), d.showLegend),
    legendPos,
    subplotMode: c.pick(`${p}.subplotMode`, g('subplotMode'), ['single', 'stacked'] as const, d.subplotMode),
    autoDualY: c.bool(`${p}.autoDualY`, g('autoDualY'), d.autoDualY),
    aspectRatio: c.num(`${p}.aspectRatio`, g('aspectRatio'), d.aspectRatio, 0.1, 10),
    xLim: c.lim(`${p}.xLim`, g('xLim')),
    yLeftLim: c.lim(`${p}.yLeftLim`, g('yLeftLim')),
    yRightLim: c.lim(`${p}.yRightLim`, g('yRightLim')),
    refLines: c.list(`${p}.refLines`, g('refLines'), L.maxItems, (x, q, i) => refLine(c, q, x, i)),
    spans: c.list(`${p}.spans`, g('spans'), L.maxItems, (x, q, i) => span(c, q, x, i)),
    markers: c.list(`${p}.markers`, g('markers'), L.maxItems, (x, q, i) => marker(c, q, x, i)),
    annotations: c.list(`${p}.annotations`, g('annotations'), L.maxItems, (x, q, i) => annotation(c, q, x, i)),
    xyXTraceId: c.ref(`${p}.xyXTraceId`, g('xyXTraceId')),
    eye: {
      uiPeriod: c.num(`${p}.eye.uiPeriod`, own(eye, 'uiPeriod'), d.eye.uiPeriod, Number.MIN_VALUE),
      triggerOffset: c.num(`${p}.eye.triggerOffset`, own(eye, 'triggerOffset'), d.eye.triggerOffset),
      uiSpan: c.num(`${p}.eye.uiSpan`, own(eye, 'uiSpan'), d.eye.uiSpan, 0.01, 64),
      threshold: c.optNum(`${p}.eye.threshold`, own(eye, 'threshold')) ?? null,
    },
    histogram: {
      bins: c.int(`${p}.histogram.bins`, own(hist, 'bins'), d.histogram.bins, 1, 10_000),
      density: c.bool(`${p}.histogram.density`, own(hist, 'density'), d.histogram.density),
      showGaussianFit: c.bool(`${p}.histogram.showGaussianFit`, own(hist, 'showGaussianFit'), d.histogram.showGaussianFit),
    },
    regression: {
      enabled: c.bool(`${p}.regression.enabled`, own(reg, 'enabled'), d.regression.enabled),
      traceId: c.ref(`${p}.regression.traceId`, own(reg, 'traceId')),
      degree: c.pick(`${p}.regression.degree`, own(reg, 'degree'), [1, 2, 3] as const, d.regression.degree),
    },
    exportShowCursors: c.bool(`${p}.exportShowCursors`, g('exportShowCursors'), d.exportShowCursors),
  };
  const putEye = putter(f.eye);
  putEye('renderStyle', c.optPick(`${p}.eye.renderStyle`, own(eye, 'renderStyle'), EYE_STYLES));
  putEye('palette', c.optPick(`${p}.eye.palette`, own(eye, 'palette'), EYE_PALETTES));
  putEye('traceId', c.optRef(`${p}.eye.traceId`, own(eye, 'traceId')));
  // O2c: who set the UI. A figure saved before O2c has no `uiFrom` nor `uiTraceId`: a UI other than the default was
  // set on purpose (typed, or a preset's), so it counts as the visitor's and is never replaced by a measured one. O2d:
  // `uiTraceId` without `uiFrom` is a measurement that found no UI (the UI is kept as it is).
  const uiFrom = c.optPick(`${p}.eye.uiFrom`, own(eye, 'uiFrom'), EYE_UI_FROM);
  const uiTraceId = c.optRef(`${p}.eye.uiTraceId`, own(eye, 'uiTraceId'));
  putEye('uiFrom', uiFrom ?? (own(eye, 'uiFrom') === undefined && uiTraceId === undefined && f.eye.uiPeriod !== d.eye.uiPeriod ? 'visitor' : undefined));
  putEye('uiTraceId', uiTraceId);
  putEye('uiRun', c.optInt(`${p}.eye.uiRun`, own(eye, 'uiRun'), 0, MAX_RUN));
  // O2d: the core's document only (checkRequest.ts 'doc'): the fold waits for the measured UI (eyeHold.ts).
  if (opts.hold && own(eye, 'hold') === true) f.eye.hold = true;
  const mask = c.obj(`${p}.eye.mask`, own(eye, 'mask'));
  if (mask) {
    f.eye.mask = {
      enabled: c.bool(`${p}.eye.mask.enabled`, own(mask, 'enabled'), false),
      marginX: c.num(`${p}.eye.mask.marginX`, own(mask, 'marginX'), 0.2, 0, 1),
      marginY: c.num(`${p}.eye.mask.marginY`, own(mask, 'marginY'), 0.2, 0, 1),
    };
    putter(f.eye.mask)('place', c.optPick(`${p}.eye.mask.place`, own(mask, 'place'), ['centre', 'opening'] as const));
  }
  putter(f.histogram)('traceId', c.optRef(`${p}.histogram.traceId`, own(hist, 'traceId')));
  // N5: more traces in the histogram and eye lanes (a figure saved before N5 has neither: one trace, as before).
  const more = [...new Set(c.list(`${p}.histogram.moreTraceIds`, own(hist, 'moreTraceIds'), MAX_MODE_TRACES - 1, (x, q) => c.id(q, x)))].filter((id) => id !== f.histogram.traceId);
  if (more.length > 0) f.histogram.moreTraceIds = more;
  const seen = new Set<string>(f.eye.traceId ? [f.eye.traceId] : []);
  const lanes = c.list(`${p}.eye.lanes`, own(eye, 'lanes'), MAX_MODE_TRACES - 1, (x, q) => {
    const lo = c.obj(q, x);
    const id = lo ? c.id(`${q}.traceId`, own(lo, 'traceId')) : null;
    if (!lo || !id || seen.has(id)) return null;
    seen.add(id);
    const lane: EyeLaneConfig = {
      traceId: id,
      uiPeriod: c.num(`${q}.uiPeriod`, own(lo, 'uiPeriod'), f.eye.uiPeriod, Number.MIN_VALUE),
      triggerOffset: c.num(`${q}.triggerOffset`, own(lo, 'triggerOffset'), 0),
      uiSpan: c.num(`${q}.uiSpan`, own(lo, 'uiSpan'), f.eye.uiSpan, 0.01, 64),
    };
    const putLane = putter(lane);
    putLane('uiFrom', c.optPick(`${q}.uiFrom`, own(lo, 'uiFrom'), EYE_UI_FROM));
    putLane('uiTraceId', c.optRef(`${q}.uiTraceId`, own(lo, 'uiTraceId')));
    putLane('uiRun', c.optInt(`${q}.uiRun`, own(lo, 'uiRun'), 0, MAX_RUN));
    if (opts.hold && own(lo, 'hold') === true) lane.hold = true;
    return lane;
  });
  if (lanes.length > 0) f.eye.lanes = lanes;
  const putReg = putter(f.regression);
  putReg('model', c.optPick(`${p}.regression.model`, own(reg, 'model'), FIT_MODELS));
  putReg('showResiduals', c.optBool(`${p}.regression.showResiduals`, own(reg, 'showResiduals')));

  const put = putter(f);
  const lo = c.obj(`${p}.legendOffset`, g('legendOffset'));
  if (lo) f.legendOffset = { x: c.num(`${p}.legendOffset.x`, own(lo, 'x'), 0, -OFFSET, OFFSET), y: c.num(`${p}.legendOffset.y`, own(lo, 'y'), 0, -OFFSET, OFFSET) };
  else if (g('legendOffset') === null) f.legendOffset = null;
  put('subplotConfigs', subplotConfigs(c, `${p}.subplotConfigs`, g('subplotConfigs')));
  f.homeXLim = c.homeLim(`${p}.homeXLim`, g('homeXLim'));
  f.homeYLeftLim = c.homeLim(`${p}.homeYLeftLim`, g('homeYLeftLim'));
  f.showXLabel = c.bool(`${p}.showXLabel`, g('showXLabel'), d.showXLabel ?? true);
  f.showYLabel = c.bool(`${p}.showYLabel`, g('showYLabel'), d.showYLabel ?? true);
  f.showXTicks = c.bool(`${p}.showXTicks`, g('showXTicks'), d.showXTicks ?? true);
  f.showYTicks = c.bool(`${p}.showYTicks`, g('showYTicks'), d.showYTicks ?? true);
  f.xTickFormat = c.pick(`${p}.xTickFormat`, g('xTickFormat'), TICK_FORMATS, d.xTickFormat ?? 'si');
  f.yTickFormat = c.pick(`${p}.yTickFormat`, g('yTickFormat'), TICK_FORMATS, d.yTickFormat ?? 'si');
  put('fontSize', c.optNum(`${p}.fontSize`, g('fontSize'), 4, 72));
  put('tickDirection', c.optPick(`${p}.tickDirection`, g('tickDirection'), TICK_DIRECTIONS));
  put('despine', c.optBool(`${p}.despine`, g('despine')));
  f.xDisplayRange = c.pair(`${p}.xDisplayRange`, g('xDisplayRange'));
  f.yDisplayRange = c.pair(`${p}.yDisplayRange`, g('yDisplayRange'));
  put('waterfallOffset', c.optNum(`${p}.waterfallOffset`, g('waterfallOffset')));
  put('xTimeOrigin', c.optNum(`${p}.xTimeOrigin`, g('xTimeOrigin'), -1e11, 1e11));
  put('xTimeAxis', c.optPick(`${p}.xTimeAxis`, g('xTimeAxis'), X_TIME_AXES));
  // O4a: a wrong value reads as aligned (the saved offsets were made aligned unless the visitor turned it off).
  if (g('xClockAlign') != null) f.xClockAlign = c.bool(`${p}.xClockAlign`, g('xClockAlign'), true);
  if (g('xDayMarks') != null) f.xDayMarks = c.bool(`${p}.xDayMarks`, g('xDayMarks'), true);
  const fft = c.obj(`${p}.miniFft`, g('miniFft'));
  if (fft) {
    f.miniFft = {
      enabled: c.bool(`${p}.miniFft.enabled`, own(fft, 'enabled'), false),
      window: c.pick(`${p}.miniFft.window`, own(fft, 'window'), ['full', 'cursors'] as const, 'full'),
    };
    putter(f.miniFft)('traceId', c.optRef(`${p}.miniFft.traceId`, own(fft, 'traceId')));
  }
  const sg = c.obj(`${p}.spectrogram`, g('spectrogram'));
  if (sg) {
    const q = `${p}.spectrogram`;
    const d = SPECTROGRAM_CONFIG_DEFAULTS;
    const fsc = c.optNum(`${q}.fullScale`, own(sg, 'fullScale'), 1e-300, 1e300);
    const rg = c.pair(`${q}.range`, own(sg, 'range'));
    f.spectrogram = {
      window: c.pick(`${q}.window`, own(sg, 'window'), SPEC_WINDOWS, d.window),
      segment: c.int(`${q}.segment`, own(sg, 'segment'), d.segment, SPEC_MIN_SEGMENT, SPEC_MAX_SEGMENT),
      overlap: c.num(`${q}.overlap`, own(sg, 'overlap'), d.overlap, 0, SPEC_MAX_OVERLAP),
      scale: c.pick(`${q}.scale`, own(sg, 'scale'), ['dB', 'dBFS', 'psd'] as const, d.scale),
      fullScale: fsc ?? null,
      reduce: c.pick(`${q}.reduce`, own(sg, 'reduce'), ['max', 'mean'] as const, d.reduce),
      palette: c.pick(`${q}.palette`, own(sg, 'palette'), SPECTROGRAM_PALETTES, d.palette),
      range: rg ? [rg[0], rg[1]] : null,
    };
    putter(f.spectrogram)('traceId', c.optRef(`${q}.traceId`, own(sg, 'traceId')));
    putter(f.spectrogram)('freqScale', c.optPick(`${q}.freqScale`, own(sg, 'freqScale'), SCALES));
  }
  // F1: a figure saved before the frequency axis had a scale of its own kept a log frequency axis in `yLeftScale`:
  // it opens with the same spectrogram, and the time plot linear.
  if (f.mode === 'spectrogram' && f.yLeftScale === 'log' && f.spectrogram?.freqScale === undefined) {
    f.spectrogram = { ...(f.spectrogram ?? SPECTROGRAM_CONFIG_DEFAULTS), freqScale: 'log' };
    f.yLeftScale = 'linear';
  }
  if (g('decoders') !== undefined) f.decoders = c.list(`${p}.decoders`, g('decoders'), L.maxDecoders, (x, q, i) => decoder(c, q, x, i));
  if (g('bookmarks') !== undefined) f.bookmarks = c.list(`${p}.bookmarks`, g('bookmarks'), L.maxBookmarks, (x, q, i) => bookmark(c, q, x, i));
  return f;
}

// ---------------------------------------------------------------------------------------------- cursors, view

function cursorItem(c: Checker, p: string, v: unknown, i: number): PlotCursorItem | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const item: PlotCursorItem = {
    id: itemId(c, p, o, 'cur', i),
    orientation: c.pick(`${p}.orientation`, own(o, 'orientation'), ['v', 'h'] as const, 'v'),
    value: c.num(`${p}.value`, own(o, 'value'), 0),
    label: c.str(`${p}.label`, own(o, 'label'), ''),
    color: c.colour(`${p}.color`, own(o, 'color'), FALLBACK_COLOUR),
  };
  const put = putter(item);
  put('subplot', c.optInt(`${p}.subplot`, own(o, 'subplot'), 0, L.maxSubplot));
  put('yAxis', c.optPick(`${p}.yAxis`, own(o, 'yAxis'), AXES));
  return item;
}

export function checkCursors(c: Checker, p: string, v: unknown): CursorState {
  const o = c.obj(p, v) ?? {};
  const g = (k: string) => own(o, k);
  const s: CursorState = {
    enabled: c.bool(`${p}.enabled`, g('enabled'), true),
    a: c.num(`${p}.a`, g('a'), 0),
    b: c.num(`${p}.b`, g('b'), 1),
  };
  const put = putter(s);
  for (const k of ['aLabel', 'bLabel', 'y1Label', 'y2Label'] as const) put(k, c.optStr(`${p}.${k}`, g(k)));
  for (const k of ['aColor', 'bColor', 'y1Color', 'y2Color'] as const) put(k, c.optColour(`${p}.${k}`, g(k)));
  for (const k of ['aTraceId', 'bTraceId'] as const) put(k, c.optRef(`${p}.${k}`, g(k)));
  for (const k of ['aRun', 'bRun'] as const) put(k, c.optInt(`${p}.${k}`, g(k), 0, MAX_RUN));
  for (const k of ['lockDeltaX', 'yEnabled', 'bodeMargins', 'laneValues'] as const) put(k, c.optBool(`${p}.${k}`, g(k)));
  for (const k of ['y1', 'y2'] as const) put(k, c.optNum(`${p}.${k}`, g(k)));
  for (const k of ['ySubplot', 'y1Subplot', 'y2Subplot'] as const) put(k, c.optInt(`${p}.${k}`, g(k), 0, L.maxSubplot));
  for (const k of ['y1Axis', 'y2Axis'] as const) put(k, c.optPick(`${p}.${k}`, g(k), AXES));
  put('snapMode', c.optPick(`${p}.snapMode`, g('snapMode'), SNAP_MODES));
  if (g('extraCursors') !== undefined) s.extraCursors = c.list(`${p}.extraCursors`, g('extraCursors'), L.maxCursors, (x, q, i) => cursorItem(c, q, x, i));
  return s;
}

export function checkView(c: Checker, p: string, v: unknown): FigureView | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const view: FigureView = {
    xLim: c.lim(`${p}.xLim`, own(o, 'xLim')),
    yLeftLim: c.lim(`${p}.yLeftLim`, own(o, 'yLeftLim')),
    yRightLim: c.lim(`${p}.yRightLim`, own(o, 'yRightLim')),
    subplotYLimits: c.limitMap(`${p}.subplotYLimits`, own(o, 'subplotYLimits')),
  };
  if (own(o, 'subplotYRightLimits') !== undefined) view.subplotYRightLimits = c.limitMap(`${p}.subplotYRightLimits`, own(o, 'subplotYRightLimits'));
  return view;
}

// ---------------------------------------------------------------------------------------------- the whole file

export interface CheckedFigure {
  id: string;
  traces: TraceConfig[];
  /** As saved: a v1 figure still carries its view limits, a v2 figure has them in `view`. */
  figure: FigureConfig;
  view: FigureView | null;
  cursors: CursorState;
  selectedTraceId: string | null;
}

export interface CheckedWorkspace {
  schema: 'ysplot-v1' | 'ysplot-v2';
  datasets: PlotDataset[];
  figures: CheckedFigure[];
  activeFigureId: string | null;
  repairs: Repairs;
}

function checkFigureEntry(c: Checker, p: string, o: Obj, id: string): CheckedFigure {
  const traces = c.list(`${p}.traces`, own(o, 'traces'), L.maxTraces, (x, q) => checkTrace(c, q, x));
  return {
    id,
    traces,
    figure: checkFigure(c, `${p}.figure`, own(o, 'figure')),
    view: checkView(c, `${p}.view`, own(o, 'view')),
    cursors: checkCursors(c, `${p}.cursors`, own(o, 'cursors')),
    selectedTraceId: c.ref(`${p}.selectedTraceId`, own(o, 'selectedTraceId')) ?? traces[0]?.id ?? null,
  };
}

/**
 * Reads and checks a workspace file of any version: its text, or (the autosave, P1b) the value already parsed with
 * its sample arrays in place. Throws a `WorkspaceError` for something that is not a workspace, a schema newer than
 * this page reads, or more numbers than the cap; anything else loads, repaired where needed.
 */
export function checkWorkspace(input: string | Record<string, unknown>): CheckedWorkspace {
  let raw: unknown = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      throw new WorkspaceError('invalid');
    }
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('invalid');
  const o = raw as Obj;
  const schema = own(o, 'schema');
  if (schema !== 'ysplot-v1' && schema !== 'ysplot-v2') {
    const m = typeof schema === 'string' ? /^ysplot-v(\d{1,6})$/.exec(schema) : null;
    if (m && Number(m[1]) > 2) throw new WorkspaceError('newer', { schema: String(schema).slice(0, 40) });
    throw new WorkspaceError('invalid');
  }
  const c = new Checker();
  const datasets = c.list('datasets', own(o, 'datasets'), L.maxDatasets, (x, q) => checkDataset(c, q, x));
  const figures: CheckedFigure[] = [];
  let activeFigureId: string | null = null;
  if (schema === 'ysplot-v1') {
    figures.push(checkFigureEntry(c, '', o, 'fig1'));
  } else {
    const seen = new Set<string>();
    c.list('figures', own(o, 'figures'), L.maxFigures, (x, q, i) => {
      const f = c.obj(q, x);
      if (!f) return null;
      const id = c.id(`${q}.id`, own(f, 'id')) ?? `fig${i + 1}`;
      if (seen.has(id)) {
        c.fix(q, 'a second figure with the same id');
        return null;
      }
      seen.add(id);
      figures.push(checkFigureEntry(c, q, f, id));
      return null;
    });
    if (figures.length === 0) throw new WorkspaceError('invalid');
    const active = c.ref('activeFigureId', own(o, 'activeFigureId'));
    activeFigureId = active && seen.has(active) ? active : null;
  }
  return { schema, datasets, figures, activeFigureId, repairs: c.repairs() };
}

/** A saved style preset's style: only the style fields, each checked like a figure's (L2). */
export function checkStyle(c: Checker, v: unknown): FigureConfig {
  return checkFigure(c, 'style', v);
}
