/**
 * Extended Canvas 2D rendering routines kept modular so engine.ts stays lean:
 *   - Intensity-Graded Persistence & Uniform Alpha Eye Diagram + Hexagonal Eye Mask testing
 *   - Docked Live Mini-FFT spectrum subplot
 *   - Confidence / PVT Fill-Between bands
 *   - Nonlinear & Polynomial Scientific Curve Fitting + optional Residuals
 *   - SPI / I2C / UART / CAN Protocol Decoder overlay ribbon
 *   - Horizontal Y1 / Y2 Measurement Cursors
 */

import { ScientificFitResult, computeScientificFit } from './curveFit';
import {
  DecodedFrame,
  decodeCan,
  decodeI2c,
  decodeSpi,
  decodeUart,
  sliceAnalogToDigital,
} from './decoders';
import { buildEyePersistenceImage, evaluateEyeMask } from './eyePersistence';
import { PlotLayout, SubplotRect, decimateSeries, mapValueToPx } from './layout';
import { traceLength, traceSeries } from './traceData';
import { computeEyeDiagram } from './measurements';
import { roundedRectPath } from './overlayRenderer';
import {
  CursorState,
  FigureConfig,
  PlotThemeTokens,
  ProtocolDecoderConfig,
  ResolvedTrace,
  formatEng,
} from './types';

const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
const crisp = (v: number) => Math.round(v) + 0.5;

const FIT_CACHE = new WeakMap<Float64Array, Map<string, ScientificFitResult | null>>();

function getCachedScientificFit(
  x: Float64Array,
  y: Float64Array,
  model: NonNullable<FigureConfig['regression']['model']>,
  degree: 1 | 2 | 3,
  xMin: number,
  xMax: number
): ScientificFitResult | null {
  let byKey = FIT_CACHE.get(y);
  if (!byKey) {
    byKey = new Map();
    FIT_CACHE.set(y, byKey);
  }
  const key = `${model}:${degree}:${xMin.toPrecision(6)}:${xMax.toPrecision(6)}`;
  if (byKey.has(key)) return byKey.get(key) ?? null;
  const res = computeScientificFit(x, y, model, degree, xMin, xMax);
  if (byKey.size > 16) byKey.clear();
  byKey.set(key, res);
  return res;
}

let cachedOffscreenCanvas: HTMLCanvasElement | null = null;

/** Render Eye Diagram in either Intensity-Graded Persistence heatmap OR classic Uniform Alpha style, plus Eye Mask. */
export function drawEyeSubplot(
  ctx: CanvasRenderingContext2D,
  sub: SubplotRect,
  layout: PlotLayout,
  figure: FigureConfig,
  theme: PlotThemeTokens
): void {
  const tr = sub.traces[0];
  if (!tr) return;
  const xDom = layout.xDomain;
  const { segments, metrics } = layout.cachedEye ?? computeEyeDiagram(tr.x, tr.y, figure.eye);
  const renderStyle = figure.eye.renderStyle ?? 'persistence';

  ctx.save();
  if (renderStyle === 'persistence' && typeof document !== 'undefined' && segments.length > 0) {
    const rasterW = Math.max(64, Math.min(900, Math.round(sub.width)));
    const rasterH = Math.max(48, Math.min(540, Math.round(sub.height)));
    const palette = figure.eye.palette ?? 'phosphor';
    const img = buildEyePersistenceImage(
      segments,
      xDom.min,
      xDom.max,
      sub.yLeft.min,
      sub.yLeft.max,
      rasterW,
      rasterH,
      palette
    );
    if (!cachedOffscreenCanvas) cachedOffscreenCanvas = document.createElement('canvas');
    if (cachedOffscreenCanvas.width !== img.width || cachedOffscreenCanvas.height !== img.height) {
      cachedOffscreenCanvas.width = img.width;
      cachedOffscreenCanvas.height = img.height;
    }
    const octx = cachedOffscreenCanvas.getContext('2d');
    if (octx && typeof ImageData !== 'undefined') {
      const imageData = octx.createImageData(img.width, img.height);
      imageData.data.set(img.pixels);
      octx.putImageData(imageData, 0, 0);
      ctx.globalAlpha = Math.max(0.25, Math.min(1, tr.config.opacity));
      ctx.drawImage(cachedOffscreenCanvas, sub.x, sub.y, sub.width, sub.height);
    }
  } else {
    ctx.strokeStyle = tr.config.color;
    ctx.lineWidth = Math.max(1, tr.config.lineWidth);
    ctx.globalAlpha = Math.max(0.16, Math.min(0.85, tr.config.opacity));
    for (const seg of segments) {
      ctx.beginPath();
      for (let i = 0; i < seg.x.length; i++) {
        const px = mapValueToPx(seg.x[i], xDom, sub.x, sub.width);
        const py = mapValueToPx(seg.y[i], sub.yLeft, sub.y, sub.height, true);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }

  // Optional hexagonal Eye Mask compliance overlay
  const maskRes = evaluateEyeMask(segments, figure.eye, metrics);
  if (maskRes && maskRes.polygon.length >= 3) {
    ctx.globalAlpha = 1;
    ctx.beginPath();
    maskRes.polygon.forEach(([mx, my], idx) => {
      const px = mapValueToPx(mx, xDom, sub.x, sub.width);
      const py = mapValueToPx(my, sub.yLeft, sub.y, sub.height, true);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = maskRes.passed ? 'rgba(16, 185, 129, 0.16)' : 'rgba(220, 38, 38, 0.20)';
    ctx.strokeStyle = maskRes.passed ? '#10b981' : '#dc2626';
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();

    const badge = maskRes.passed ? 'MASK PASS' : `MASK FAIL (${maskRes.violationCount})`;
    ctx.font = `700 10px ${MONO_FONT}`;
    const bw = ctx.measureText(badge).width + 14;
    const bx = sub.x + 10;
    const by = sub.y + 10;
    ctx.fillStyle = maskRes.passed ? '#059669' : '#dc2626';
    roundedRectPath(ctx, bx, by, bw, 20, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, bx + 7, by + 10);
  } else if (metrics && figure.eye.threshold !== null) {
    const py = crisp(mapValueToPx(figure.eye.threshold, sub.yLeft, sub.y, sub.height, true));
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = theme.muted;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(sub.x, py);
    ctx.lineTo(sub.x + sub.width, py);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** Render the live docked Mini-FFT spectrum subplot. */
export function drawMiniFftSubplot(
  ctx: CanvasRenderingContext2D,
  sub: SubplotRect,
  layout: PlotLayout,
  theme: PlotThemeTokens,
  tickFontSize: number,
  labelFontSize: number,
  tSign: number
): void {
  const fft = layout.cachedMiniFft;
  const fDom = sub.fftXDomain;
  if (!fft || !fDom) return;

  ctx.save();
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (const tk of fDom.ticks) {
    const px = crisp(mapValueToPx(tk.value, fDom, sub.x, sub.width));
    ctx.moveTo(px, sub.y);
    ctx.lineTo(px, sub.y + sub.height);
  }
  for (const tk of sub.yLeft.ticks) {
    const py = crisp(mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true));
    ctx.moveTo(sub.x, py);
    ctx.lineTo(sub.x + sub.width, py);
  }
  ctx.stroke();

  // Spectrum area + line
  ctx.save();
  ctx.beginPath();
  ctx.rect(sub.x, sub.y, sub.width, sub.height);
  ctx.clip();
  const color = sub.traces[0]?.config.color ?? '#0284c7';
  const { xs, ys } = decimateSeries(fft.freqs, fft.magDb, fDom.min, fDom.max, Math.max(200, Math.round(sub.width)));
  if (xs.length > 1) {
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) {
      const px = mapValueToPx(xs[i], fDom, sub.x, sub.width);
      const py = mapValueToPx(ys[i], sub.yLeft, sub.y, sub.height, true);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.lineTo(mapValueToPx(xs[xs.length - 1], fDom, sub.x, sub.width), sub.y + sub.height);
    ctx.lineTo(mapValueToPx(xs[0], fDom, sub.x, sub.width), sub.y + sub.height);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.14;
    ctx.fill();
  }
  ctx.restore();

  // Peak badge
  const badge = `FFT Peak: ${formatEng(fft.peakFreqHz, 'Hz')} (${fft.peakMagDb.toFixed(1)} dB) · N=${fft.nFft}`;
  ctx.font = `600 10px ${MONO_FONT}`;
  const tw = ctx.measureText(badge).width + 12;
  ctx.fillStyle = theme.legendBg;
  ctx.strokeStyle = theme.legendBorder;
  ctx.lineWidth = 1;
  roundedRectPath(ctx, sub.x + sub.width - tw - 8, sub.y + 6, tw, 18, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = theme.fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, sub.x + sub.width - tw - 2, sub.y + 15);

  // Y ticks
  const sx0 = crisp(sub.x);
  const sy1 = crisp(sub.y + sub.height);
  ctx.fillStyle = theme.muted;
  ctx.strokeStyle = theme.spine;
  ctx.lineWidth = 1;
  ctx.font = `500 ${tickFontSize}px ${MONO_FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const tk of sub.yLeft.ticks) {
    const py = crisp(mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true));
    if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
    ctx.beginPath();
    ctx.moveTo(sx0, py);
    ctx.lineTo(sx0 + 4 * tSign, py);
    ctx.stroke();
    ctx.fillText(tk.label, sub.x - 7, py);
  }
  // X frequency ticks
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tk of fDom.ticks) {
    const px = crisp(mapValueToPx(tk.value, fDom, sub.x, sub.width));
    if (px < sub.x - 2 || px > sub.x + sub.width + 2) continue;
    ctx.beginPath();
    ctx.moveTo(px, sy1);
    ctx.lineTo(px, sy1 - 4 * tSign);
    ctx.stroke();
    ctx.fillText(tk.label, px, sub.y + sub.height + 5);
  }

  ctx.save();
  ctx.translate(16, sub.y + sub.height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = theme.fg;
  ctx.font = `600 ${Math.max(9.5, labelFontSize - 1)}px ${theme.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FFT [dB]', 0, 0);
  ctx.restore();

  ctx.restore();
}

/** Draw shaded confidence / PVT envelopes between paired traces (fillBetweenTraceId). */
export function drawFillBetweenBands(
  ctx: CanvasRenderingContext2D,
  sub: SubplotRect,
  layout: PlotLayout,
  allTraces: ResolvedTrace[]
): void {
  const xDom = layout.xDomain;
  const maxBuckets = Math.max(180, Math.round(sub.width * 0.7));
  for (const tr of sub.traces) {
    const targetId = tr.config.fillBetweenTraceId;
    if (!targetId || tr.kind !== 'analog') continue;
    const peer = allTraces.find((t) => t.config.id === targetId && t.kind === 'analog');
    if (!peer || traceLength(peer) < 2) continue;
    const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const a = traceSeries(tr, xDom.min, xDom.max, maxBuckets, 1);
    const b = traceSeries(peer, xDom.min, xDom.max, maxBuckets, 2);
    if (a.xs.length < 2 || b.xs.length < 2) continue;

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < a.xs.length; i++) {
      const px = mapValueToPx(a.xs[i], xDom, sub.x, sub.width);
      const py = mapValueToPx(a.ys[i], yDom, sub.y, sub.height, true);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = b.xs.length - 1; i >= 0; i--) {
      const px = mapValueToPx(b.xs[i], xDom, sub.x, sub.width);
      const py = mapValueToPx(b.ys[i], yDom, sub.y, sub.height, true);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = tr.config.color;
    ctx.globalAlpha = 0.16;
    ctx.fill();
    ctx.restore();
  }
}

/** Draw linear/nonlinear scientific curve fit + optional residuals stems. */
export function drawScientificFitOverlay(
  ctx: CanvasRenderingContext2D,
  sub: SubplotRect,
  layout: PlotLayout,
  figure: FigureConfig,
  theme: PlotThemeTokens
): void {
  if (!figure.regression.enabled) return;
  const tr =
    sub.traces.find((t) => t.config.id === figure.regression.traceId && t.kind === 'analog') ??
    sub.traces.find((t) => t.kind === 'analog');
  if (!tr) return;
  const xDom = layout.xDomain;
  const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
  const model = figure.regression.model ?? 'poly';
  const fit = getCachedScientificFit(tr.x, tr.y, model, figure.regression.degree, xDom.min, xDom.max);
  if (!fit) return;

  ctx.save();
  ctx.strokeStyle = theme.cursorA;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  const steps = 160;
  for (let i = 0; i <= steps; i++) {
    const xv = xDom.min + (i / steps) * (xDom.max - xDom.min);
    const yv = fit.evaluate(xv);
    if (!Number.isFinite(yv)) continue;
    const px = mapValueToPx(xv, xDom, sub.x, sub.width);
    const py = mapValueToPx(yv, yDom, sub.y, sub.height, true);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  if (figure.regression.showResiduals && fit.residualsX.length > 0) {
    const stride = Math.max(1, Math.floor(fit.residualsX.length / 90));
    ctx.strokeStyle = theme.cursorB;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < fit.residualsX.length; i += stride) {
      const xv = fit.residualsX[i];
      const fitY = fit.evaluate(xv);
      const obsY = fitY + fit.residualsY[i];
      const px = mapValueToPx(xv, xDom, sub.x, sub.width);
      const py0 = mapValueToPx(fitY, yDom, sub.y, sub.height, true);
      const py1 = mapValueToPx(obsY, yDom, sub.y, sub.height, true);
      ctx.moveTo(px, py0);
      ctx.lineTo(px, py1);
    }
    ctx.stroke();
  }
  ctx.restore();
}

type DigitalSource = { times: Float64Array; values: string[] };

/** Sliced analog traces per (y, x, threshold) (F9): the slice is a full pass over the samples. */
const SLICE_CACHE = new WeakMap<Float64Array, Map<string, { x: Float64Array; src: DigitalSource }>>();

function slicedSource(x: Float64Array, y: Float64Array, threshold: number | undefined): DigitalSource {
  let byKey = SLICE_CACHE.get(y);
  if (!byKey) {
    byKey = new Map();
    SLICE_CACHE.set(y, byKey);
  }
  const key = String(threshold);
  const hit = byKey.get(key);
  if (hit && hit.x === x) return hit.src;
  const sliced = sliceAnalogToDigital(x, y, threshold);
  const src = { times: sliced.times, values: sliced.values };
  if (byKey.size > 8) byKey.clear();
  byKey.set(key, { x, src });
  return src;
}

function resolveDigitalSource(
  traces: ResolvedTrace[],
  traceId: string | undefined,
  threshold?: number
): DigitalSource | null {
  if (!traceId) return null;
  const tr = traces.find((t) => t.config.id === traceId);
  if (!tr) return null;
  if (tr.digital && tr.digital.times.length > 0) {
    return { times: tr.digital.times, values: tr.digital.values };
  }
  if (tr.x.length > 1 && tr.y.length > 1) return slicedSource(tr.x, tr.y, threshold);
  return null;
}

/** Decoded frames per (decoder settings, source arrays) (F9); the paint only reads them. */
interface DecodeEntry {
  key: string;
  refs: unknown[];
  frames: DecodedFrame[];
}
const DECODE_CACHE: DecodeEntry[] = [];
const DECODE_CACHE_MAX = 16;

function decodeCached(key: string, refs: unknown[], run: () => DecodedFrame[]): DecodedFrame[] {
  for (let i = 0; i < DECODE_CACHE.length; i++) {
    const e = DECODE_CACHE[i];
    if (e.key === key && e.refs.length === refs.length && e.refs.every((r, j) => r === refs[j])) {
      if (i > 0) {
        DECODE_CACHE.splice(i, 1);
        DECODE_CACHE.unshift(e);
      }
      return e.frames;
    }
  }
  const frames = run();
  DECODE_CACHE.unshift({ key, refs, frames });
  if (DECODE_CACHE.length > DECODE_CACHE_MAX) DECODE_CACHE.length = DECODE_CACHE_MAX;
  return frames;
}

function runDecoder(dec: ProtocolDecoderConfig, traces: ResolvedTrace[]): DecodedFrame[] {
  const dataId = dec.channels.rx ?? dec.channels.sda ?? dec.channels.mosi ?? dec.channels.data ?? dec.channels.can;
  const clkId = dec.channels.clk ?? dec.channels.scl ?? dec.channels.sclk;
  const csId = dec.channels.cs;
  const dataSrc = resolveDigitalSource(traces, dataId, dec.threshold);
  if (!dataSrc) return [];
  const key = (extra: string) => `${dec.protocol}|${extra}`;
  if (dec.protocol === 'uart') {
    const baud = dec.baudRate ?? 115200;
    return decodeCached(key(String(baud)), [dataSrc.times, dataSrc.values], () => decodeUart(dataSrc.times, dataSrc.values, baud));
  }
  if (dec.protocol === 'can') {
    const baud = dec.baudRate ?? 500_000;
    return decodeCached(key(String(baud)), [dataSrc.times, dataSrc.values], () => decodeCan(dataSrc.times, dataSrc.values, baud));
  }
  const clkSrc = resolveDigitalSource(traces, clkId, dec.threshold);
  if (!clkSrc) return [];
  if (dec.protocol === 'i2c') {
    return decodeCached(key(''), [clkSrc.times, clkSrc.values, dataSrc.times, dataSrc.values], () =>
      decodeI2c(clkSrc.times, clkSrc.values, dataSrc.times, dataSrc.values)
    );
  }
  const csSrc = resolveDigitalSource(traces, csId, dec.threshold);
  return decodeCached(key(''), [clkSrc.times, clkSrc.values, dataSrc.times, dataSrc.values, csSrc?.times, csSrc?.values], () =>
    decodeSpi(clkSrc.times, clkSrc.values, dataSrc.times, dataSrc.values, csSrc?.times, csSrc?.values)
  );
}

/** Draw decoded SPI / I2C / UART / CAN protocol pills along the top ribbon of the target subplot. */
export function drawProtocolDecodersOverlay(
  ctx: CanvasRenderingContext2D,
  sub: SubplotRect,
  layout: PlotLayout,
  allTraces: ResolvedTrace[],
  figure: FigureConfig,
  theme: PlotThemeTokens
): void {
  const decoders = (figure.decoders ?? []).filter((d) => d.enabled && (d.subplot ?? 0) === sub.index);
  if (decoders.length === 0) return;

  const xDom = layout.xDomain;
  const pillH = 18;
  ctx.save();
  ctx.beginPath();
  ctx.rect(sub.x, sub.y, sub.width, sub.height);
  ctx.clip();

  decoders.forEach((dec, rowIdx) => {
    const frames = runDecoder(dec, allTraces);
    const ry = sub.y + 6 + rowIdx * (pillH + 4);
    for (const f of frames) {
      if (f.tEnd < xDom.min || f.tStart > xDom.max) continue;
      const x0 = Math.max(sub.x, mapValueToPx(f.tStart, xDom, sub.x, sub.width));
      const x1 = Math.min(sub.x + sub.width, mapValueToPx(f.tEnd, xDom, sub.x, sub.width));
      const w = Math.max(8, x1 - x0);
      const fill =
        f.kind === 'error'
          ? 'rgba(220,38,38,0.85)'
          : f.kind === 'addr'
            ? 'rgba(37,99,235,0.85)'
            : 'rgba(15,118,110,0.85)';
      ctx.fillStyle = fill;
      roundedRectPath(ctx, x0, ry, w, pillH, 4);
      ctx.fill();
      if (w > 22) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 9.5px ${MONO_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(f.label, x0 + w / 2, ry + pillH / 2, w - 6);
      }
    }
    if (frames.length === 0) {
      ctx.fillStyle = theme.muted;
      ctx.font = `600 9.5px ${MONO_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${dec.protocol.toUpperCase()}: no frames in view`, sub.x + 8, ry + 3);
    }
  });
  ctx.restore();
}

/** Draw horizontal Y1 / Y2 and user-added H amplitude cursors across any analog subplot. */
export function drawHorizontalYCursors(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  cursors: CursorState,
  theme: PlotThemeTokens,
  selectedCursorIds?: ReadonlySet<string>
): void {
  const extraH = (cursors.extraCursors ?? []).filter((c) => c.orientation === 'h');
  if (!cursors.yEnabled && extraH.length === 0) return;

  const findSub = (subIdx: number): SubplotRect | undefined =>
    layout.subplots.find((s) => s.kind === 'analog' && s.index === subIdx) ??
    layout.subplots.find((s) => s.kind === 'analog');

  const drawHLine = (
    id: string,
    sub: SubplotRect,
    yAxis: 'left' | 'right',
    val: number,
    color: string,
    rawTag: string
  ) => {
    const dom = yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    if (val < dom.min || val > dom.max) return;
    const isSelected = Boolean(selectedCursorIds?.has(id));
    const tag = rawTag || id.toUpperCase();
    const py = crisp(mapValueToPx(val, dom, sub.y, sub.height, true));
    ctx.save();
    if (isSelected) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(sub.x, py);
      ctx.lineTo(sub.x + sub.width, py);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 2 : 1.4;
    ctx.setLineDash(isSelected ? [6, 3] : [5, 3]);
    ctx.beginPath();
    ctx.moveTo(sub.x, py);
    ctx.lineTo(sub.x + sub.width, py);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `700 9.5px ${MONO_FONT}`;
    const pillText = `${tag} ${formatEng(val)}`;
    const pillW = Math.max(28, Math.ceil(ctx.measureText(pillText).width) + 10);
    const bx = sub.x + sub.width - pillW - 4;
    ctx.fillStyle = color;
    roundedRectPath(ctx, bx, py - 8, pillW, 16, 4);
    ctx.fill();
    if (isSelected) {
      ctx.strokeStyle = theme.fg;
      ctx.lineWidth = 1.5;
      roundedRectPath(ctx, bx - 1, py - 9, pillW + 2, 18, 5);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, bx + pillW / 2, py);
    ctx.restore();
  };

  if (cursors.yEnabled) {
    const sub1 = findSub(cursors.y1Subplot ?? cursors.ySubplot ?? 0);
    const sub2 = findSub(cursors.y2Subplot ?? cursors.ySubplot ?? 0);
    const ax1 = cursors.y1Axis ?? 'left';
    const ax2 = cursors.y2Axis ?? 'left';
    if (sub1 && sub2) {
      const dom1 = ax1 === 'right' && sub1.yRight ? sub1.yRight : sub1.yLeft;
      const dom2 = ax2 === 'right' && sub2.yRight ? sub2.yRight : sub2.yLeft;
      const y1 = cursors.y1 ?? dom1.min + (dom1.max - dom1.min) * 0.72;
      const y2 = cursors.y2 ?? dom2.min + (dom2.max - dom2.min) * 0.28;
      const tag1 = cursors.y1Label ?? 'Y1';
      const tag2 = cursors.y2Label ?? 'Y2';
      drawHLine('y1', sub1, ax1, y1, cursors.y1Color || '#d97706', tag1);
      drawHLine('y2', sub2, ax2, y2, cursors.y2Color || '#7c3aed', tag2);

      if (sub1.index === sub2.index && ax1 === ax2) {
        const dy = y2 - y1;
        const text = `${tag1}=${formatEng(y1)}  ${tag2}=${formatEng(y2)}  ΔY=${formatEng(dy)}`;
        ctx.save();
        ctx.font = `600 10px ${MONO_FONT}`;
        const tw = ctx.measureText(text).width + 14;
        const bx = sub1.x + sub1.width - tw - 8;
        const by = sub1.y + sub1.height - 26;
        ctx.fillStyle = theme.legendBg;
        ctx.strokeStyle = theme.legendBorder;
        ctx.lineWidth = 1;
        roundedRectPath(ctx, bx, by, tw, 20, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = theme.fg;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + 7, by + 10);
        ctx.restore();
      }
    }
  }

  for (const hc of extraH) {
    const sub = findSub(hc.subplot ?? 0);
    if (!sub) continue;
    drawHLine(hc.id, sub, hc.yAxis ?? 'left', hc.value, hc.color, hc.label);
  }
}
