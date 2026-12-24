/**
 * Results the semantic figure reads from the samples, cached per array (moved from render/extras.ts in E1): the
 * scientific fit per (y, model, degree, view) and the protocol decoders' frames per (settings, source arrays), with
 * analog sources sliced to logic once per (y, x, threshold) (F9). The paint only reads them.
 */
import { ScientificFitResult, computeScientificFit } from '../curveFit';
import { DecodedFrame, decodeCan, decodeI2c, decodeSpi, decodeUart, sliceAnalogToDigital } from '../decoders';
import { measuredTrace } from '../measuredRun';
import type { FigureConfig, ProtocolDecoderConfig, ResolvedTrace } from '../types';

const FIT_CACHE = new WeakMap<Float64Array, Map<string, ScientificFitResult | null>>();

export function cachedScientificFit(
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
  const found = traces.find((t) => t.config.id === traceId);
  if (!found) return null;
  const tr = measuredTrace(found);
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

export function runDecoder(dec: ProtocolDecoderConfig, traces: ResolvedTrace[]): DecodedFrame[] {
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

