/**
 * V1c (D32; notes-V0.md §2): the Results rail's rows, framework-free. Each source's tiles (ResultTiles' `summaryTiles`
 * for a DAC source, adcView's `adcTiles` for an ADC log) split into the common rows, always shown in a datasheet's
 * order, the folded rows under "More figures ▸" and the selected code's block; the missing-codes row of a DAC source
 * (new: the table's steps over codes missing from the data and the levels stage's `missing` reports); where each
 * row's value leads (its chart and the code to pick, through chartLink.ts); and the one line a folded source shows.
 * Nothing of a source's tiles is lost: a key not named here goes to the folded rows, after the named ones.
 */
import type { StepInfo } from '../../lib/inl/linearityTypes';
import type { MissingCodes } from '../../lib/inl/levelTypes';
import type { TFunc } from '../../lib/ui/i18n';
import type { ChartTarget } from './chartLink';
import { signed } from './format';

export interface RailTile {
  k: string;
  label: string;
  value: string;
  sub?: string;
  title?: string;
  data?: Record<string, string>;
}

export interface RailRows<T extends RailTile> {
  common: T[];
  folded: T[];
  /** The selected code's block (DAC sources only). */
  pick: T | null;
}

/** D32: a DAC source's (the pair's or one log's) common rows in order; `missing` is the rail's own row. */
export const DAC_COMMON = ['limits', 'inl', 'dnl', 'missing', 'mono', 'offset', 'gain', 'lsb', 'resolution'] as const;
export const DAC_FOLDED = ['zero', 'rms', 'runs', 'readings', 'levels', 'cm'] as const;
/** An ADC log's common rows: the scale is the first of `ADC_SCALE` it has (LSB when stepped, the sine's amplitude,
 *  the ramp's range); a stepped test's range and steps are folded. */
export const ADC_HEAD = ['max-dnl', 'max-inl', 'missing'] as const;
export const ADC_SCALE = ['lsb', 'amplitude', 'range'] as const;
export const ADC_TAIL = ['offset', 'gain', 'rms', 'input'] as const;
export const ADC_FOLDED = ['overdrive', 'range', 'steps', 'beta', 'samples'] as const;

function split<T extends RailTile>(tiles: readonly T[], common: readonly string[], folded: readonly string[]): RailRows<T> {
  const by = new Map(tiles.map((q) => [q.k, q]));
  const used = new Set<string>(['pick']);
  const take = (keys: readonly string[]) => {
    const out: T[] = [];
    for (const k of keys) {
      const q = by.get(k);
      if (q && !used.has(k)) {
        out.push(q);
        used.add(k);
      }
    }
    return out;
  };
  const c = take(common);
  const f = take(folded);
  for (const q of tiles) if (!used.has(q.k)) f.push(q);
  return { common: c, folded: f, pick: by.get('pick') ?? null };
}

export const dacRows = <T extends RailTile>(tiles: readonly T[]): RailRows<T> => split(tiles, DAC_COMMON, DAC_FOLDED);

export function adcRows<T extends RailTile>(tiles: readonly T[]): RailRows<T> {
  const scale = ADC_SCALE.find((k) => tiles.some((q) => q.k === k));
  return split(tiles, [...ADC_HEAD, ...(scale ? [scale] : []), ...ADC_TAIL], ADC_FOLDED);
}

export interface MissingInfo {
  /** How many codes are missing, the first of them (null: none) and up to `LIST_MAX` of them in order. */
  count: number;
  first: number | null;
  codes: number[];
  /** Gaps of the levels stage whose codes are not known (a step not near a whole number of median steps). */
  unknownGaps: number;
}

const LIST_MAX = 64;

/**
 * The codes a DAC source misses: those inside a step that spans codes absent from the data (`StepInfo.gap`), and the
 * codes of the levels stage's `gap` and `not-measured` reports (`shared` is two codes at one visit, not a missing one).
 * Ranges are merged, never listed one by one, so a wide gap costs nothing.
 */
export function missingCodes(steps: readonly Pick<StepInfo, 'code' | 'prevCode' | 'gap'>[], reports: readonly Pick<MissingCodes, 'kind' | 'codes'>[]): MissingInfo {
  const spans: [number, number][] = [];
  for (const q of steps) {
    if (!q.gap) continue;
    const lo = Math.min(q.code, q.prevCode) + 1;
    const hi = Math.max(q.code, q.prevCode) - 1;
    if (hi >= lo) spans.push([lo, hi]);
  }
  let unknownGaps = 0;
  for (const r of reports) {
    if (r.kind === 'shared') continue;
    if (!r.codes.length && r.kind === 'gap') unknownGaps++;
    for (const c of r.codes) if (Number.isInteger(c)) spans.push([c, c]);
  }
  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1] + 1) last[1] = Math.max(last[1], s[1]);
    else merged.push([s[0], s[1]]);
  }
  let count = 0;
  const codes: number[] = [];
  for (const [lo, hi] of merged) {
    count += hi - lo + 1;
    for (let c = lo; c <= hi && codes.length < LIST_MAX; c++) codes.push(c);
  }
  return { count, first: merged.length ? merged[0][0] : null, codes, unknownGaps };
}

/** The missing-codes row of a DAC source. */
export function missingTile(t: TFunc, m: MissingInfo): RailTile {
  const shown = m.codes.slice(0, 8).join(', ') + (m.count > 8 ? ' …' : '');
  const value = m.count ? String(m.count) : m.unknownGaps ? t('inl.rail.gaps', { n: m.unknownGaps }) : t('inl.rail.none');
  const sub = m.count ? (m.unknownGaps ? `${shown} · ${t('inl.rail.gaps', { n: m.unknownGaps })}` : shown) : undefined;
  return { k: 'missing', label: t('inl.rail.missing'), value, sub, data: { value: String(m.count), codes: m.codes.join(','), gaps: String(m.unknownGaps) } };
}

const num = (s: string | undefined): number | null => {
  if (s === undefined || s === '') return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};
const firstOf = (list: string | undefined): number | null => num(list?.split(',')[0]);

/**
 * Where a DAC row's value leads (notes-V0.md §2): max |INL| → INL at its code, max |DNL| → DNL at the step's upper
 * code, missing → DNL at the first, monotonic → DNL at the first code against the line, the verdict → the chart of the
 * first failing code at it (the limits are drawn with the guides), offset, gain, LSB and the line at code 0 →
 * Transfer, resolution → Noise, RMS DNL → the DNL histogram, runs → Runs, the common mode → Pair, levels → Transfer.
 */
export function dacTarget(q: RailTile): ChartTarget | null {
  const d = q.data ?? {};
  switch (q.k) {
    case 'inl':
      return { chart: 'inl', code: num(d.code) };
    case 'dnl':
      return { chart: 'dnl', code: num(d.code) };
    case 'missing':
      return { chart: 'dnl', code: firstOf(d.codes) };
    case 'mono':
      return { chart: 'dnl', code: num(d.at) };
    case 'limits':
      return { chart: d.chart === 'dnl' ? 'dnl' : 'inl', code: firstOf(d.fails) };
    case 'offset':
    case 'gain':
    case 'lsb':
    case 'zero':
    case 'levels':
      return { chart: 'transfer', code: null };
    case 'resolution':
      return { chart: 'noise', code: null };
    case 'rms':
      return { chart: 'hist', code: null };
    case 'runs':
      return { chart: 'runs', code: null };
    case 'cm':
      return { chart: 'pair', code: null };
    default:
      return null;
  }
}

/** Where an ADC row's value leads: DNL and missing codes on the code histogram (histogram tests), INL and the
 *  stepped test's scale on the transition levels; the other rows on the test's first chart. */
export function adcTarget(q: RailTile, hist: boolean): ChartTarget {
  const d = q.data ?? {};
  const first = hist ? 'adc-hist' : 'adc-trans';
  switch (q.k) {
    case 'max-dnl':
      return { chart: first, code: num(d.code) };
    case 'max-inl':
      return { chart: 'adc-trans', code: num(d.code) };
    case 'missing':
      return { chart: first, code: firstOf(d.codes) };
    case 'lsb':
    case 'range':
    case 'steps':
      return { chart: 'adc-trans', code: null };
    default:
      return { chart: first, code: null };
  }
}

/** A folded source's one line: "A · max |INL| 0.41 · max |DNL| 0.22 LSB" (magnitudes; "–" when not computed). */
export function foldText(t: TFunc, name: string, inl: number | null, dnl: number | null): string {
  const v = (x: number | null) => (x === null || !Number.isFinite(x) ? '–' : signed(Math.abs(x), 2));
  return `${name} · ${t('inl.rail.foldInl', { v: v(inl) })} · ${t('inl.rail.foldDnl', { v: v(dnl) })}`;
}

/** The value of a row's `data-value`, or null. */
export const rowValue = (tiles: readonly RailTile[], k: string): number | null => num(tiles.find((q) => q.k === k)?.data?.value);

/** V1d (D28): the headline strip's four figures below 1024 px: max |INL|, max |DNL|, missing codes and monotonic for a
 *  DAC source; an ADC log has no monotonic row, so its RMS DNL is the fourth. Those a source has, in that order. */
export const HEADLINE_DAC = ['inl', 'dnl', 'missing', 'mono'] as const;
export const HEADLINE_ADC = ['max-inl', 'max-dnl', 'missing', 'rms'] as const;

export function headlineRows<T extends RailTile>(tiles: readonly T[], adc: boolean): T[] {
  const by = new Map(tiles.map((q) => [q.k, q]));
  return (adc ? HEADLINE_ADC : HEADLINE_DAC).flatMap((k) => by.get(k) ?? []);
}
