/**
 * H1 (D40, D44, D45; notes-H0.md §1, §4, §7): what a headline tile shows, read from the shown source's rail rows
 * (ResultTiles' `summaryTiles` with railRows' `missingTile` for a DAC source, adcTiles.ts' `adcTiles` for an ADC log) and
 * never computed apart (one home): the label, the value (the row's value text exactly, or in a second unit the part of
 * its sub-line that unit names) split into its large part and the rest, the sub-line in words, the home row and how
 * the value is found there, "—" with its reason in words, pass/fail of a limit on the row's `data-value` (INL and DNL:
 * the verdict row's fails), and the Δ to a reference source's rows. Loaded with the strip (D46); its words are
 * lib/ui/i18n/inlHeadView.ts, registered by lib/ui/i18nRegister/inlHeadView.ts.
 */
import { formOf, limitHasRows, type Limits } from '../limits';
import { limitText as typedLimitText } from '../../../components/Inl/limitWords';
import { adcRows, dacRows, type RailTile } from '../../../components/Inl/railRows';
import { signed } from '../../../components/Inl/format';
import { inUnit } from './ownUnit';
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

const UNIT_PART: Partial<Record<HeadUnit, RegExp>> = { pctfs: /% FS$/, v: /\d [mµn]?V(\/V)?$/ };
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
  inl: ['line', 'line'], dnl: ['line', 'line'], missing: ['none', 'none'], mono: ['none', 'onlyDac'], offset: ['ideal', 'adcOffset'], gain: ['ideal', 'line'],
  limits: ['limits', 'limits'], lsb: ['line', 'adcLsb'], resolution: ['none', 'none'], zero: ['line', 'onlyDac'], rms: ['line', 'line'], runs: ['runs', 'onlyDac'],
  readings: ['none', 'onlyDac'], levels: ['none', 'onlyDac'], cm: ['pair', 'pair'], pick: ['pick', 'onlyDac'], input: ['hist', 'hist'], amplitude: ['sine', 'sine'],
  range: ['rampStep', 'rampStep'], steps: ['stepped', 'stepped'], overdrive: ['hist', 'hist'], beta: ['hist', 'hist'], samples: ['hist', 'hist'],
};

/** The sub-line in words from the row's data (`inl.head.sub.*`), or the row's own words where it has them. */
function subOf(t: HeadWords, fig: FigId, row: RailTile, rows: HeadRows): string {
  const d = row.data ?? {};
  const s = (k: string, v?: Record<string, string | number>) => t(`inl.head.sub.${k}`, v);
  // K27d (BL804): a pair whose edges do not match says so before the code.
  const unmet = d.unmet ? `${t('inl.sum.unmet')} · ` : '';
  switch (fig) {
    case 'inl':
      return unmet + s('atCode', { c: d.code });
    case 'dnl':
      return unmet + (rows.kind === 'dac' ? s('atStep', { a: d.prev, b: d.code }) : s('atCode', { c: d.code }));
    case 'missing': {
      const codes = (d.codes ?? '').split(',').filter(Boolean);
      if (codes.length) return s('codes', { codes: codes.slice(0, 4).join(', ') + (codes.length > 4 ? ' …' : '') });
      return num(d.gaps) ? s('gaps') : s('none');
    }
    case 'mono':
      return d.state === 'non-monotonic' ? s('firstAt', { c: d.at ?? '' }) : s(d.state === 'monotonic-inverting' ? 'falling' : 'rising');
    case 'offset':
      return rows.kind === 'dac' ? s('atCode', { c: d.code ?? '' }) : s(d.ideal ? 'ideal' : 'mid');
    case 'limits':
      if (d.state === 'open') return row.sub ?? '';
      return d.state === 'fail' ? s('fails', { i: d['inl-fails'] || 0, d: d['dnl-fails'] || 0 }) : s('allIn', { n: d.checked ?? '' });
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

/** The SI prefix a value in `own` (V, or an ADC input's own unit) is shown with ("m" of " mV"), '' without one. */
function prefixOf(rest: string, own: string): string {
  const s = rest.trim();
  return s.length === own.length + 1 && s.endsWith(own) && 'mµn'.includes(s[0]) ? s[0] : '';
}

/** A difference in the unit and decimals of the shown text ("+0.015 LSB", "−1.20 mV", "+3"). */
function deltaText(t: HeadWords, d: number, unit: HeadUnit | null, big: string, rest: string, own: string): string {
  const dec = (/[.,](\d+)/.exec(big)?.[1] ?? '').length;
  let scale = 1;
  let u = unit === 'n' || unit === null ? '' : t(`inl.head.unit.${unit}`);
  if (unit === 'v') {
    const p = prefixOf(rest, own);
    scale = p === 'm' ? 1e3 : p === 'µ' ? 1e6 : p === 'n' ? 1e9 : 1;
    u = `${p}${own}`;
  }
  return `${signed(d * scale, dec, true)}${u ? ` ${u}` : ''}`;
}

const decs = (s: string): number => (/[.,](\d+)/.exec(s)?.[1] ?? '').length;
const within = (x: number, lo?: number, hi?: number): boolean => (lo === undefined || x >= lo) && (hi === undefined || x <= hi);
const fixed = (x: number, d: number): string => x.toFixed(Math.min(Math.max(d, 0), 20)).replace('-', '−');

/** H3: when the value as shown and the limit's text read the other way than the verdict (0.477 shown, "≤ 0.477"
 *  failing on 0.4771), the comparison with the bound in question and the value given with just enough decimals to
 *  tell them apart and agree with the verdict ("0.4771 > 0.477"); null when the shown value already reads right.
 *  `shown`: the value's decimals as shown in the limit's unit, null when the tile shows another unit (then the
 *  bound's own decimals are what the visitor compares). */
export function limitEdge(x: number, lo: number | undefined, hi: number | undefined, shown: number | null): { x: string; op: string; b: string } | null {
  const ok = within(x, lo, hi);
  const bound = (y: number): number => (hi !== undefined && y > hi ? hi : lo !== undefined && y < lo ? lo : hi ?? lo!);
  const b0 = ok ? null : bound(x);
  const dShown = shown ?? decs(String(b0 ?? hi ?? lo));
  const r = Number(x.toFixed(Math.min(Math.max(dShown, 0), 20)));
  if (within(r, lo, hi) === ok) return null;
  const b = b0 ?? bound(r);
  let d = Math.max(dShown, decs(String(b)));
  for (; d < 20; d++) {
    const xr = Number(x.toFixed(d));
    if (within(xr, lo, hi) === ok && (ok || xr !== b)) break;
  }
  const op = b === hi && (ok || x > b) ? (ok ? '≤' : '>') : ok ? '≥' : '<';
  return { x: fixed(x, d), op, b: String(b).replace('-', '−') };
}

/** The value's decimals as shown, in a unit's own scale (a volt value shown in mV has three more). */
function shownDecimals(big: string, rest: string, unit: HeadUnit | null, own: string): number {
  const p = unit === 'v' ? prefixOf(rest, own) : '';
  return decs(big) + (p === 'm' ? 3 : p === 'µ' ? 6 : p === 'n' ? 9 : 0);
}

/** The units a figure has on these rows: an ADC log's offset is in % FS only as the error against a typed range, not as
 *  the sine's own offset from mid-scale (K22). */
export function unitsHere(rows: HeadRows, fig: FigId): readonly HeadUnit[] {
  const us = unitsOf(fig, rows.kind);
  if (rows.kind === 'dac' || fig !== 'offset') return us;
  const row = rows.tiles.find((q) => q.k === FIGS[fig].adc);
  return row?.data?.pct === undefined ? us.slice(0, 1) : us;
}

/** What a tile shows on the shown source's rows, with the Δ to a reference's rows when one is given. */
export function tileView(t: HeadWords, rows: HeadRows, tile: HeadTile, ref?: HeadRows | null): TileView {
  const { fig } = tile;
  const kind = rows.kind;
  const key = FIGS[fig][kind];
  const units = unitsHere(rows, fig);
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
  // K22 (BL442): the unit of the row's own numbers where the headline says V (an ADC log's LSB: its input's).
  const own = row.data?.unit ?? 'V';
  Object.assign(out, { value, big, rest, sub: subOf(t, fig, row, rows), number: numberIn(row, fig, kind, unit) });
  // Limits (D44): INL and DNL by the Inspector's limits and the verdict row's per-code fails; the verdict by its own.
  const lim = tile.limit;
  const fk = FIGS[fig].limit;
  if (fk === 'inspector') {
    // K15 (BL273): the limit in its unit and form ("± 0.05 % FS", "per code range (LSB)").
    const k = fig as 'inl' | 'dnl';
    const typed = typedLimitText(t, rows.limits, k);
    const fails = num(rows.tiles.find((q) => q.k === 'limits')?.data?.[`${fig}-fails`]);
    if (typed !== null && fails !== null) {
      out.state = fails > 0 ? 'fail' : 'pass';
      out.limit = limitHasRows(rows.limits, k) ? t('inl.head.limit', { lim: typed }) : t('inl.head.limitEach', { v: typed });
      // K26a (BL886): a limit in % FS with no ideal line is of the measured span; said in the whole words.
      if (formOf(rows.limits, k).unit === 'pctfs' && rows.tiles.find((q) => q.k === 'lsb')?.data?.fs === 'measured') out.limit += ` (${t('inl.unit.pctSpan')})`;
      out.limitShort = typed;
    }
  } else if (fk === 'own') {
    out.state = row.data?.state === 'fail' ? 'fail' : row.data?.state === 'pass' ? 'pass' : null;
  } else if (lim && 'mono' in lim) {
    out.state = row.data?.state === 'non-monotonic' ? 'fail' : 'pass';
    out.limitShort = limitText(lim, t);
    out.limit = t('inl.head.limit', { lim: out.limitShort });
  } else if (lim) {
    const { lo, hi, unit: lu, own: limOwn } = lim as { lo?: number; hi?: number; unit: HeadUnit; own?: string };
    const x0 = units.includes(lu) ? numberIn(row, fig, kind, lu) : null;
    const lo1 = limOwn ?? 'V';
    const x = x0 === null || lu !== 'v' ? x0 : inUnit(x0, own, lo1);
    if (x !== null) out.state = within(x, lo, hi) ? 'pass' : 'fail';
    out.limitShort = limitText(lim, t);
    out.limit = t('inl.head.limit', { lim: out.limitShort });
    if (x0 !== null && x === null) out.limit += ` (${t('inl.head.limUnit', { u: own, l: lo1 })})`;
    // H3: a value that rounds onto the limit is shown with the digits that decide it.
    const edge = x === null ? null : limitEdge(x, lo, hi, lu === unit && (lu !== 'v' || own === lo1) ? shownDecimals(big, rest, unit, own) : null);
    if (edge) {
      const uw = limOwn ?? (lu === 'n' ? '' : t(`inl.head.unit.${lu}`));
      const u = uw ? ` ${uw}` : '';
      out.limit = t('inl.head.limitEdge', { lim: out.limitShort, x: `${edge.x}${u}` });
      out.limitShort = t('inl.head.limEdge', { ...edge, u });
    }
  }
  // Δ to the reference (D45): of the rows' numbers in the unit shown, of magnitudes for max |INL| and |DNL|.
  if (ref && FIGS[fig].delta && ref.kind === kind && out.number !== null) {
    const rk = FIGS[fig][kind];
    const refRow = ref.tiles.find((q) => q.k === rk);
    const b0 = numberIn(refRow, fig, kind, unit);
    const b = b0 === null || unit !== 'v' ? b0 : inUnit(b0, refRow?.data?.unit ?? 'V', own);
    const name = ref.name ?? '';
    if (b === null) {
      out.delta = t('inl.head.refNone', { name });
      out.deltaShort = t('inl.head.deltaNone');
    } else {
      const mag = fig === 'inl' || fig === 'dnl';
      const d = mag ? Math.abs(out.number) - Math.abs(b) : out.number - b;
      out.deltaValue = d;
      const dt = deltaText(t, d, unit, big, rest, own);
      out.delta = t(mag ? 'inl.head.deltaMag' : 'inl.head.delta', { name, what: fig.toUpperCase(), d: dt });
      out.deltaShort = t('inl.head.deltaShort', { d: dt });
    }
  }
  return out;
}

/** Every tile of the doc on the shown source. */
export const stripView = (t: HeadWords, rows: HeadRows, doc: HeadDoc, ref?: HeadRows | null): TileView[] => doc.tiles.map((q) => tileView(t, rows, q, ref));

/** H2a: the strip a source kind shows (moved to config.ts in H2b, where Customize… and the pins need it). */
export { shownTiles } from './edit';
