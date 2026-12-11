/**
 * L13b: the architecture view's hints (lib/inl/hints.ts, keys with their numbers) as sentences in the page's language
 * (words `inl.hint.*` of lib/ui/i18n/inlArch.ts) and the chart or code each rests on. Plain facts read off the numbers,
 * never a verdict on the device. Runs are shown counted from 1 (the engine's index + 1), as everywhere on the page.
 */
import { signed, voltText } from '../../components/Inl/format';
import type { Hint } from './hints';

export type HintWordsFn = (key: string, vars?: Record<string, string | number>) => string;

export interface HintTarget {
  /** The chart tab the hint rests on, the code to pick (null: none) and, for Bits, the change view. */
  chart: 'dnl' | 'inl' | 'bits' | 'allan' | 'noise';
  code: number | null;
  change?: boolean;
  poly?: boolean;
}

const num = (v: number | string | undefined): number => (typeof v === 'number' ? v : Number(v));
/** A share 0–1 as a percentage with one decimal. */
export const pctText = (x: number): string => (Number.isFinite(x) ? (x * 100).toFixed(1) : '–');
/** Three significant figures. */
const sig3 = (x: number): string => (Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(0) : x.toPrecision(3)) : '–');

/** A time in seconds: ms below 1 s, seconds below 10 min, then minutes and hours. */
export function secondsText(s: number): string {
  if (!Number.isFinite(s)) return '–';
  if (s < 1) return `${sig3(s * 1e3)} ms`;
  if (s < 600) return `${sig3(s)} s`;
  if (s < 36000) return `${sig3(s / 60)} min`;
  return `${sig3(s / 3600)} h`;
}

/** A bit or segment's name: `bit 5`, `segment 3`. */
export const weightName = (t: HintWordsFn, kind: string, index: number): string => (kind === 'segment' ? t('inl.arch.seg', { j: index }) : t('inl.arch.bit', { k: index }));

/** The chart and code the hint rests on. */
export function hintTarget(h: Hint): HintTarget {
  const p = h.params;
  switch (h.key) {
    case 'carryLargest':
      return { chart: 'dnl', code: num(p.code) };
    case 'bitMoved':
      return { chart: 'bits', code: null, change: true };
    case 'bitWeightsExplain':
    case 'bitWeightsPoor':
      return { chart: 'bits', code: null };
    case 'noiseGrows':
    case 'noiseFlat':
    case 'effectiveResolution':
      return { chart: 'noise', code: null };
    case 'inlBow':
    case 'inlS':
    case 'inlLocal':
      return { chart: 'inl', code: null, poly: true };
    case 'averagingFloor':
    case 'averagingHelps':
      return { chart: 'allan', code: num(p.code) };
    case 'slowNoise':
      return { chart: 'allan', code: null };
  }
}

/** The link's words for a target. */
export function targetText(t: HintWordsFn, g: HintTarget): string {
  if (g.chart === 'dnl') return t('inl.hint.go.dnl', { c: g.code ?? '' });
  if (g.chart === 'allan') return g.code !== null ? t('inl.hint.go.allan', { c: g.code }) : t('inl.arch.tab.allan');
  if (g.chart === 'bits') return t(g.change ? 'inl.hint.go.change' : 'inl.hint.go.bits');
  return t(`inl.hint.go.${g.chart}`);
}

/** The hint as one sentence. */
export function hintText(t: HintWordsFn, h: Hint): string {
  const p = h.params;
  const n = (k: string) => num(p[k]);
  switch (h.key) {
    case 'carryLargest': {
      const common = { prev: n('prevCode'), code: n('code'), dnl: signed(n('dnl'), 4), bar: (n('u') * n('k')).toFixed(4), pred: signed(n('predicted'), 4) };
      if (p.kind === 'segment') return t('inl.hint.segmentLargest', { ...common, j: n('index') });
      return t('inl.hint.carryLargest', { ...common, bit: weightName(t, 'bit', n('index')), mid: n('midScale') ? t('inl.hint.carryMid') : '' });
    }
    case 'bitMoved':
      return t('inl.hint.bitMoved', {
        bit: weightName(t, String(p.kind), n('index')), dv: voltText(n('deltaV'), 3).replace(/^(?=\d)/, '+'), dlsb: signed(n('deltaLsb'), 4, true), z: Math.abs(n('z')).toFixed(0),
        against: n('against') + 1, run: n('run') + 1, same: n('sameAsCarry') ? t('inl.hint.bitMovedSame') : '',
      });
    case 'bitWeightsExplain':
    case 'bitWeightsPoor':
      return t(`inl.hint.${h.key}`, { pct: pctText(n('explained')), res: n('residualRms').toFixed(4), inl: n('inlRms').toFixed(4) });
    case 'noiseGrows':
      return t('inl.hint.noiseGrows', { ppm: n('ppm').toFixed(1), u: n('ppmU').toFixed(1), r2: n('r2').toFixed(2), n: n('codes') });
    case 'noiseFlat':
      return t('inl.hint.noiseFlat', { s: voltText(n('sigmaV'), 3), n: n('codes') });
    case 'effectiveResolution':
      return t('inl.hint.effectiveResolution', {
        b: n('bits').toFixed(1), nf: n('noiseFreeBits').toFixed(1), lb: n('levelBits').toFixed(1), dac: n('dacBits'), span: voltText(n('spanV'), 4), s: voltText(n('sigmaV'), 3),
      });
    case 'inlBow':
      return t('inl.hint.inlBow', { pct: pctText(n('explained')) });
    case 'inlS':
      return t('inl.hint.inlS', { p3: pctText(n('explained3')), p2: pctText(n('explained2')) });
    case 'inlLocal':
      return t('inl.hint.inlLocal', { p3: pctText(n('explained3')) });
    case 'averagingFloor':
    case 'averagingHelps':
      return t(`inl.hint.${h.key}`, { c: n('code'), t: secondsText(n('tauS')), a: voltText(n('adev'), 3) });
    case 'slowNoise':
      return t('inl.hint.slowNoise', { m: Math.round(n('block')), r: n('ratio').toFixed(2), n: n('codes') });
  }
}
