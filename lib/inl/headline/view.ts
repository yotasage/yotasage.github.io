/**
 * H1 (D40, D44, D45; notes-H0.md §1, §4, §7): what a headline tile shows, read from the shown source's rail rows
 * (ResultTiles' `summaryTiles` with railRows' `missingTile` for a DAC source, adcView's `adcTiles` for an ADC log) and
 * never computed apart (one home): the label, the value (the row's value text exactly, or in a second unit the part of
 * its sub-line that unit names) split into its large part and the rest, the sub-line in words, the home row and how
 * the value is found there, "—" with its reason in words, pass/fail of a limit on the row's `data-value` (INL and DNL:
 * the verdict row's fails), and the Δ to a reference source's rows. Loaded with the strip (D46); its words are
 * lib/ui/i18n/inlHeadView.ts, registered by lib/ui/i18nRegister/inlHeadView.ts.
 */
import type { Limits } from '../noise';
import { adcRows, dacRows, type RailTile } from '../../../components/Inl/railRows';
import { signed } from '../../../components/Inl/format';
import { FIGS, limitText, unitsOf, type FigId, type HeadDoc, type HeadTile, type HeadUnit, type HeadWords, type SourceKind } from './config';

/** The shown source's rows (and, for a reference, its name). */
export interface HeadRows {
  kind: SourceKind;
  tiles: readonly RailTile[];
  /** The Inspector's typed limits (D44; `limitsOf`). */
  limits: Limits;
  name?: string;
}

export interface TileView {
  fig: FigId;
  /** The unit shown (the tile's, when the source kind has it, else the row's own); null for states and words. */
  unit: HeadUnit | null;
  label: string;
  /** The home row's `data-k` in the shown source's group (null: the source has no such row). */
  home: string | null;
  /** Whether the home row is under "More figures". */
  folded: boolean;
  /** Where the value is in the row: its value text, or the part `part` of its sub-line split at " · ". */
  find: 'value' | 'sub' | null;
  part: number;
  /** The value text exactly as the row has it; null for "—". */
  value: string | null;
  /** The value in large type and the rest (`big + rest === value`); "—" and "" when not computed. */
  big: string;
  rest: string;
  sub: string;
  /** Why "—" (words), else null. */
  reason: string | null;
  /** The row's number in the unit shown (`data-value`, `data-pct` or `data-v`), null when none. */
  number: number | null;
  state: 'pass' | 'fail' | null;
  /** "Limit ≤ 0.5 LSB" when a limit applies. */
  limit: string | null;
  /** H2c: the limit as the strip's sub-line shows it ("≤ 0.5 LSB", "± 0.05 LSB"); the whole words are `limit`. */
  limitShort: string | null;
  /** "Δ to B: +0.015 LSB" or "B has none"; null without a reference or for a figure without differences. */
  delta: string | null;
  /** H2c: the Δ as the strip's sub-line shows it ("Δ +0.015 LSB", "Δ none"); the whole words are `delta`. */
  deltaShort: string | null;
  deltaValue: number | null;
}

export const DASH = '—';
const NONE = '–';

const num = (s: string | undefined): number | null => {
  if (s === undefined || s === '') return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};

/** The leading number ("−0.065", "± 0.123", "12 000") in large type, the rest as it is; words stay whole. */
export function splitValue(value: string): { big: string; rest: string } {
  const m = /^(?:± ?)?[−+-]?\d(?:[\d.,]|[ \u2009\u202f\u00a0](?=\d))*/.exec(value);
  return m ? { big: m[0], rest: value.slice(m[0].length) } : { big: value, rest: '' };
}

const UNIT_PART: Partial<Record<HeadUnit, RegExp>> = { pctfs: /% FS$/, v: /\d [mµn]?V$/ };
/** The index of the sub-line's part (split at " · ") in a unit, or −1. */
export function partOf(sub: string | undefined, unit: HeadUnit): number {
  const re = UNIT_PART[unit];
  return sub && re ? sub.split(' · ').findIndex((p) => re.test(p)) : -1;
}

/** The row's number in a unit: its own (`data-value`), % FS (`data-pct`) or the volt form (`data-v`). */
function numberIn(row: RailTile | undefined, fig: FigId, kind: SourceKind, unit: HeadUnit | null): number | null {
  if (!row) return null;
  const own = unitsOf(fig, kind)[0] ?? null;
  return num(row.data?.[unit === own || unit === null ? 'value' : unit === 'pctfs' ? 'pct' : 'v']);
}

/** Why a figure is "—" on a source kind (`inl.head.why.*`). */
const WHY: Record<FigId, [string, string]> = {
  inl: ['line', 'line'], dnl: ['line', 'line'], missing: ['none', 'none'], mono: ['none', 'onlyDac'], offset: ['ideal', 'sine'], gain: ['ideal', 'line'],
  limits: ['limits', 'onlyDac'], lsb: ['line', 'stepped'], resolution: ['none', 'none'], zero: ['line', 'onlyDac'], rms: ['line', 'line'], runs: ['runs', 'onlyDac'],
  readings: ['none', 'onlyDac'], levels: ['none', 'onlyDac'], cm: ['pair', 'pair'], pick: ['pick', 'onlyDac'], input: ['hist', 'hist'], amplitude: ['sine', 'sine'],
  range: ['rampStep', 'rampStep'], steps: ['stepped', 'stepped'], overdrive: ['hist', 'hist'], beta: ['hist', 'hist'], samples: ['hist', 'hist'],
};

/** The sub-line in words from the row's data (`inl.head.sub.*`), or the row's own words where it has them. */
function subOf(t: HeadWords, fig: FigId, row: RailTile, rows: HeadRows): string {
  const d = row.data ?? {};
  const s = (k: string, v?: Record<string, string | number>) => t(`inl.head.sub.${k}`, v);
  switch (fig) {
    case 'inl':
      return s('atCode', { c: d.code });
    case 'dnl':
      return rows.kind === 'dac' ? s('atStep', { a: d.prev, b: d.code }) : s('atCode', { c: d.code });
    case 'missing': {
      const codes = (d.codes ?? '').split(',').filter(Boolean);
      if (codes.length) return s('codes', { codes: codes.slice(0, 4).join(', ') + (codes.length > 4 ? ' …' : '') });
      return num(d.gaps) ? s('gaps') : s('none');
    }
    case 'mono':
      return d.state === 'non-monotonic' ? s('firstAt', { c: d.at ?? '' }) : s(d.state === 'monotonic-inverting' ? 'falling' : 'rising');
    case 'offset':
      return rows.kind === 'dac' ? s('atCode', { c: d.code ?? '' }) : s('mid');
    case 'limits':
      return d.state === 'fail' ? s('fails', { i: d['inl-fails'], d: d['dnl-fails'] }) : s('allIn', { n: d.checked ?? '' });
    case 'resolution':
      return s('noiseFree', { nf: Number(d['noise-free']).toFixed(1) });
    case 'input':
      return s(d.from === 'assumed' ? 'assumed' : 'found');
    case 'range':
      return s(rows.tiles.some((q) => q.k === 'input') ? 'ramp' : 'stepped');
    case 'steps':
    case 'overdrive':
      return row.sub ?? s('ends');
    default:
      return s(({ gain: 'ideal', lsb: 'line', zero: 'line', rms: 'everyStep', runs: 'pool', readings: 'used', levels: 'sweep', cm: 'cm', pick: 'picked', amplitude: 'fitted', beta: 'beta', samples: 'hist' } as Record<string, string>)[fig]);
  }
}

/** A difference in the unit and decimals of the shown text ("+0.015 LSB", "−1.20 mV", "+3"). */
function deltaText(t: HeadWords, d: number, unit: HeadUnit | null, big: string, rest: string): string {
  const dec = (/[.,](\d+)/.exec(big)?.[1] ?? '').length;
  let scale = 1;
  let u = unit === 'n' || unit === null ? '' : t(`inl.head.unit.${unit}`);
  if (unit === 'v') {
    const p = /([mµn]?)V\s*$/.exec(rest)?.[1] ?? '';
    scale = p === 'm' ? 1e3 : p === 'µ' ? 1e6 : p === 'n' ? 1e9 : 1;
    u = `${p}V`;
  }
  return `${signed(d * scale, dec, true)}${u ? ` ${u}` : ''}`;
}

/** What a tile shows on the shown source's rows, with the Δ to a reference's rows when one is given. */
export function tileView(t: HeadWords, rows: HeadRows, tile: HeadTile, ref?: HeadRows | null): TileView {
  const { fig } = tile;
  const kind = rows.kind;
  const key = FIGS[fig][kind];
  const units = unitsOf(fig, kind);
  const unit = tile.unit && units.includes(tile.unit) ? tile.unit : (units[0] ?? null);
  const split = kind === 'dac' ? dacRows(rows.tiles) : adcRows(rows.tiles);
  const row = key === null ? undefined : key === 'pick' ? (split.pick ?? undefined) : rows.tiles.find((q) => q.k === key);
  const out: TileView = {
    fig, unit, label: fig === 'pick' && row?.data?.code ? t('inl.head.pickCode', { c: row.data.code }) : t(`inl.head.fig.${fig}`), home: row ? row.k : null,
    folded: !!row && split.folded.includes(row), find: null, part: -1, value: null, big: DASH, rest: '', sub: '', reason: null, number: null, state: null, limit: null, limitShort: null, delta: null, deltaShort: null, deltaValue: null,
  };
  const dash = (why: string, vars?: Record<string, string | number>): TileView => ({ ...out, reason: t(`inl.head.why.${why}`, vars) });
  // A row that says why it has no value (an ADC log's gain error, H1b) gives its own words.
  if (row && row.value === NONE && row.data?.why) return { ...out, reason: row.sub ?? null };
  if (!row || row.value === NONE || row.value === '') return dash(WHY[fig][kind === 'dac' ? 0 : 1]);
  let value = row.value;
  if (unit !== null && unit !== units[0]) {
    const i = partOf(row.sub, unit);
    if (i < 0) return dash('noUnit', { u: t(`inl.head.unit.${unit}`) });
    value = row.sub!.split(' · ')[i];
    out.part = i;
    out.find = 'sub';
  } else out.find = 'value';
  const { big, rest } = splitValue(value);
  Object.assign(out, { value, big, rest, sub: subOf(t, fig, row, rows), number: numberIn(row, fig, kind, unit) });
  // Limits (D44): INL and DNL by the Inspector's limits and the verdict row's per-code fails; the verdict by its own.
  const lim = tile.limit;
  const fk = FIGS[fig].limit;
  if (fk === 'inspector') {
    const typed = rows.limits[fig as 'inl' | 'dnl'];
    const fails = num(rows.tiles.find((q) => q.k === 'limits')?.data?.[`${fig}-fails`]);
    if (typed !== null && fails !== null) {
      out.state = fails > 0 ? 'fail' : 'pass';
      out.limit = t('inl.head.limitEach', { v: String(typed) });
      out.limitShort = t('inl.head.limitEachShort', { v: String(typed) });
    }
  } else if (fk === 'own') {
    out.state = row.data?.state === 'fail' ? 'fail' : row.data?.state === 'pass' ? 'pass' : null;
  } else if (lim && 'mono' in lim) {
    out.state = row.data?.state === 'non-monotonic' ? 'fail' : 'pass';
    out.limitShort = limitText(lim, t);
    out.limit = t('inl.head.limit', { lim: out.limitShort });
  } else if (lim) {
    const { lo, hi, unit: lu } = lim as { lo?: number; hi?: number; unit: HeadUnit };
    const x = units.includes(lu) ? numberIn(row, fig, kind, lu) : null;
    if (x !== null) out.state = (lo === undefined || x >= lo) && (hi === undefined || x <= hi) ? 'pass' : 'fail';
    out.limitShort = limitText(lim, t);
    out.limit = t('inl.head.limit', { lim: out.limitShort });
  }
  // Δ to the reference (D45): of the rows' numbers in the unit shown, of magnitudes for max |INL| and |DNL|.
  if (ref && FIGS[fig].delta && ref.kind === kind && out.number !== null) {
    const rk = FIGS[fig][kind];
    const b = numberIn(ref.tiles.find((q) => q.k === rk), fig, kind, unit);
    const name = ref.name ?? '';
    if (b === null) {
      out.delta = t('inl.head.refNone', { name });
      out.deltaShort = t('inl.head.deltaNone');
    } else {
      const mag = fig === 'inl' || fig === 'dnl';
      const d = mag ? Math.abs(out.number) - Math.abs(b) : out.number - b;
      out.deltaValue = d;
      const dt = deltaText(t, d, unit, big, rest);
      out.delta = t(mag ? 'inl.head.deltaMag' : 'inl.head.delta', { name, what: fig.toUpperCase(), d: dt });
      out.deltaShort = t('inl.head.deltaShort', { d: dt });
    }
  }
  return out;
}

/** Every tile of the doc on the shown source. */
export const stripView = (t: HeadWords, rows: HeadRows, doc: HeadDoc, ref?: HeadRows | null): TileView[] => doc.tiles.map((q) => tileView(t, rows, q, ref));

/** H2a: the strip a source kind shows (moved to config.ts in H2b, where Customize… and the pins need it). */
export { shownTiles } from './config';
