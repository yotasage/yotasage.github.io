// U4d-1 (D38): what a headline strip tile shows for an analysis (its value exactly as its home shows it, D35: a tile is
// a pointer, never a second home; one sub-line in words; where its home is; "—" with the reason when the analysis does
// not compute the figure), the edits Customize… and a tile's menu make, and the figures Customize… offers. Loaded with
// the strip (components/Fft/HeadlineStrip.tsx), not in the page's first load. Framework-free.
// U4d-2a: a tile's limit judged on the exact value its home holds (the metric's number, not its rounded text), in the
// unit the limit was set in (THD and THD+N convert between dB, dBc and %; any other change of unit, e.g. dBFS to dBV
// when the full scale goes, leaves the limit "not in this unit"); collapse.
// U4d-2b: the meter view (`setMeter`; it and collapse exclude each other) and the difference of a tile to the same
// figure of a reference dataset (`setReference`, `tileDelta`: the two exact numbers' difference in the tile's unit).

import type { AnalysisResult, MetricValue } from './types';
import { DB_DECIMALS, fmtDb, fmtFixed, fmtSi, fmtSig, NONE, takesPrefix } from './format';
import type { HistoryLabel } from '../plotter/history';
import { metricText, type Words } from './resultsWords';
import { imName, imProductAt, tonePair } from './tonePair';
import {
  PRESET_TILES,
  sameFigs,
  sameLimit,
  STRIP_FIGURES,
  STRIP_PRESETS,
  STRIP_STORAGE_KEY,
  STRIP_UNITS,
  STRIP_VERSION,
  type StripDoc,
  type StripFigure,
  type StripLimit,
  type StripPreset,
  type StripTile,
  type StripUnit,
} from './strip';

/** The preset the strip's figures and units are (limits do not count), or 'custom' once edited away from every preset. */
export function presetOf(s: StripDoc): StripPreset | 'custom' {
  return STRIP_PRESETS.find((p) => sameFigs(s.tiles, PRESET_TILES[p])) ?? 'custom';
}

export function serializeStrip(s: StripDoc): string {
  return JSON.stringify({ v: STRIP_VERSION, ...s });
}

/** Writes the strip under its key unless it is there already (a full storage is no error: the session keeps it). */
export function saveStrip(storage: Pick<Storage, 'getItem' | 'setItem'> | null, s: StripDoc): void {
  try {
    const text = serializeStrip(s);
    if (storage && storage.getItem(STRIP_STORAGE_KEY) !== text) storage.setItem(STRIP_STORAGE_KEY, text);
  } catch {
    /* quota or private mode */
  }
}

/** The undo entry's label for a change of the strip (`fft.undo.strip*`, worded by the page with the figure's name). */
export function stripLabel(before: StripDoc, after: StripDoc): HistoryLabel {
  const preset = presetOf(after);
  const b = before.tiles.map((t) => t.fig);
  const a = after.tiles.map((t) => t.fig);
  const added = a.filter((f) => !b.includes(f));
  const removed = b.filter((f) => !a.includes(f));
  if (added.length + removed.length > 1 && preset !== 'custom') return { key: 'fft.undo.stripPreset', params: { preset } };
  if (added.length === 1 && removed.length === 0) return { key: 'fft.undo.stripAdd', params: { fig: added[0] } };
  if (removed.length === 1 && added.length === 0) return { key: 'fft.undo.stripRemove', params: { fig: removed[0] } };
  if (added.length === 0 && removed.length === 0) {
    const unit = after.tiles.find((t) => before.tiles.some((x) => x.fig === t.fig && x.unit !== t.unit));
    if (unit) return { key: 'fft.undo.stripUnit', params: { fig: unit.fig, unit: unit.unit ?? 'db' } };
    // A move: the tile that went furthest.
    let moved: StripFigure | null = null;
    let far = 0;
    for (const f of a) {
      const d = Math.abs(a.indexOf(f) - b.indexOf(f));
      if (d > far) [moved, far] = [f, d];
    }
    if (moved) return { key: 'fft.undo.stripMove', params: { fig: moved } };
  }
  if (preset !== 'custom') return { key: 'fft.undo.stripPreset', params: { preset } };
  return { key: 'fft.undo.stripEdit' };
}

/** A limit in words for the sub-line and the undo entry ("≥ 80 dBc", "≤ 0.01 %", "≥ 21.4 MHz"). */
export function limitText(l: StripLimit): string {
  return `${l.dir === 'ge' ? '≥' : '≤'} ${takesPrefix(l.unit) ? fmtSi(l.value, l.unit, 6) : `${fmtSig(l.value, 6)}${l.unit ? ` ${l.unit}` : ''}`}`;
}

/** The undo label of any change of the strip: collapse or show, a limit set or removed, else ./strip.ts `stripLabel`. */
export function changeLabel(before: StripDoc, after: StripDoc): HistoryLabel {
  if (!before.meter !== !after.meter) return { key: after.meter ? 'fft.undo.stripMeter' : 'fft.undo.stripPlot' };
  if (before.reference !== after.reference) return after.reference ? { key: 'fft.undo.stripRef', params: { name: after.reference } } : { key: 'fft.undo.stripNoRef' };
  if (!before.collapsed !== !after.collapsed) return { key: after.collapsed ? 'fft.undo.stripCollapse' : 'fft.undo.stripExpand' };
  if (sameFigs(before.tiles, after.tiles)) {
    const k = after.tiles.findIndex((t, i) => !sameLimit(t.limit, before.tiles[i].limit));
    if (k >= 0) {
      const { fig, limit } = after.tiles[k];
      return limit ? { key: 'fft.undo.stripLimit', params: { fig, limit: limitText(limit) } } : { key: 'fft.undo.stripNoLimit', params: { fig } };
    }
  }
  return stripLabel(before, after);
}

/** A preset's tiles, each keeping the limit its figure had in `from`, and `from`'s collapsed flag, meter view and reference. */
export function presetFrom(p: StripPreset, from: StripDoc): StripDoc {
  const tiles = PRESET_TILES[p].map((t) => {
    const limit = from.tiles.find((x) => x.fig === t.fig)?.limit;
    return limit ? { ...t, limit } : { ...t };
  });
  return { ...from, tiles };
}

export function removeTile(s: StripDoc, i: number): StripDoc {
  return i < 0 || i >= s.tiles.length ? s : { ...s, tiles: s.tiles.filter((_, k) => k !== i) };
}

/** The tile at `from` moved to `to` (clamped). */
export function moveTile(s: StripDoc, from: number, to: number): StripDoc {
  const n = s.tiles.length;
  const dest = Math.max(0, Math.min(n - 1, to));
  if (from < 0 || from >= n || dest === from) return s;
  const tiles = s.tiles.slice();
  const [t] = tiles.splice(from, 1);
  tiles.splice(dest, 0, t);
  return { ...s, tiles };
}

/** The tile's unit (undefined: its home's). A unit the figure does not have leaves the strip as it is. */
export function setTileUnit(s: StripDoc, i: number, unit: StripUnit | undefined): StripDoc {
  const t = s.tiles[i];
  if (!t || t.unit === unit || (unit && !STRIP_UNITS[t.fig]?.includes(unit))) return s;
  const tiles = s.tiles.slice();
  const { unit: _old, ...rest } = t;
  tiles[i] = unit ? { ...rest, unit } : rest;
  return { ...s, tiles };
}

/** The tile's limit set (or taken away with undefined); the strip as it is when nothing changes. */
export function setTileLimit(s: StripDoc, i: number, limit: StripLimit | undefined): StripDoc {
  const t = s.tiles[i];
  if (!t || (!limit && !t.limit) || (limit && !takesLimit(t.fig))) return s;
  const tiles = s.tiles.slice();
  const { limit: _old, ...rest } = t;
  tiles[i] = limit ? { ...rest, limit: { ...limit } } : rest;
  return { ...s, tiles };
}

/** The strip collapsed to its thin bar (which ends the meter view), or shown again. */
export function setCollapsed(s: StripDoc, on: boolean): StripDoc {
  if (!s.collapsed === !on) return s;
  const { collapsed: _c, meter: _m, ...rest } = s;
  return on ? { ...rest, collapsed: true } : s.meter ? { ...rest, meter: true } : rest;
}

/** U4d-2b: the meter view (the tiles fill the stage; it shows a collapsed strip again), or the plot back. */
export function setMeter(s: StripDoc, on: boolean): StripDoc {
  if (!s.meter === !on) return s;
  const { meter: _m, collapsed: _c, ...rest } = s;
  return on ? { ...rest, meter: true } : s.collapsed ? { ...rest, collapsed: true } : rest;
}

/** U4d-2b: the dataset each tile shows its difference to (its id), or none. */
export function setReference(s: StripDoc, id: string | undefined): StripDoc {
  if (s.reference === id) return s;
  const { reference: _r, ...rest } = s;
  return id ? { ...rest, reference: id } : rest;
}

// ---- Limits (U4d-2a) -------------------------------------------------------------------------------------------

/** No limit on the band's tiles (they come and go with cursors A and B), the cycle count and DC offset / peak-to-peak. */
const NO_LIMIT: ReadonlySet<StripFigure> = new Set<StripFigure>(['C-POWER', 'C-SNR', 'M-CYCLES', 'M-STAT']);
export const takesLimit = (fig: StripFigure): boolean => !NO_LIMIT.has(fig);

/** The figures whose good side is low: their limit starts as ≤ (THD in the positive dB convention is the other way). */
const LOW_IS_GOOD: ReadonlySet<StripFigure> = new Set<StripFigure>(['M-THD', 'M-THDN', 'M-NF', 'H-2', 'H-3', 'M-IMD', 'M-ILV', 'M-NINT', 'M-JIT', 'M-FOMW']);
export function defaultDir(fig: StripFigure, unit: string): StripLimit['dir'] {
  return LOW_IS_GOOD.has(fig) && !(fig === 'M-THD' && unit === 'dB') ? 'le' : 'ge';
}

/** The base unit of a figure shown with an SI prefix (the limit is kept in it: "21.4 MHz" is 21.4e6 Hz). */
const SI_BASE: Partial<Record<StripFigure, (u: string) => string>> = {
  'M-FUND': () => 'Hz',
  'M-FUND2': () => 'Hz',
  'M-NINT': (u) => `${u}rms`,
  'M-JIT': () => 's',
  'M-FOMW': () => 'J/step',
  'M-STAT.rms': (u) => u,
};

/** The exact number a tile's limit is judged on, in its home's unit (THD and THD+N in their row's dB). */
interface Basis {
  v: number;
  unit: string;
}

/** dB of the power ratio (≤ 0 for distortion below the tone): THD's row in "dB" has the other sign. */
const ratioSign = (fig: StripFigure, unit: string) => (fig === 'M-THD' && unit === 'dB' ? -1 : 1);
const isRatioUnit = (u: string) => u === 'dB' || u === 'dBc' || u === '%';

/** `x` in `from` as a number in `to` for this figure: the same unit as it is; THD and THD+N between dB, dBc and %. */
export function convertValue(fig: StripFigure, x: number, from: string, to: string): number | null {
  if (from === to) return x;
  if ((fig !== 'M-THD' && fig !== 'M-THDN') || !isRatioUnit(from) || !isRatioUnit(to)) return null;
  const raw = from === '%' ? (x > 0 ? 20 * Math.log10(x / 100) : null) : ratioSign(fig, from) * x;
  if (raw === null) return null;
  return to === '%' ? 100 * 10 ** (raw / 20) : ratioSign(fig, to) * raw;
}

/** The limit as it reads in `unit` (the direction turns where the unit's sign does), or null when it does not convert. */
export function limitIn(fig: StripFigure, l: StripLimit, unit: string): StripLimit | null {
  if (l.unit === unit) return l;
  const v = convertValue(fig, l.value, l.unit, unit);
  if (v === null) return null;
  const flip = ratioSign(fig, l.unit) !== ratioSign(fig, unit);
  return { dir: flip ? (l.dir === 'ge' ? 'le' : 'ge') : l.dir, value: Number(v.toPrecision(6)), unit };
}

/** Pass or fail of `v` (in `unit`) against the limit, judged in the limit's own unit; 'na' when it does not convert. */
export function judge(fig: StripFigure, v: number, unit: string, l: StripLimit): 'pass' | 'fail' | 'na' {
  const x = convertValue(fig, v, unit, l.unit);
  if (x === null || !Number.isFinite(x)) return 'na';
  return (l.dir === 'ge' ? x >= l.value : x <= l.value) ? 'pass' : 'fail';
}

const PREFIX: Readonly<Record<string, number>> = { f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, μ: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 };

/**
 * A typed limit value in `unit`: a plain number for the dB family, %, bits ("−80", "-80 dBc", "0,5"); with an SI prefix
 * for a unit that takes one ("21.4 MHz", "21.4M", "10 fJ/step"). Null when it is not one number. (Its own small reader,
 * so the strip's chunk imports no first-load module it did not import before: see notes-U4d-2a.md §6 on B-JS.)
 */
export function parseLimit(text: string, unit: string): number | null {
  let t = text.trim().replace(/\u2212/g, '-').replace(/[\s\u00a0\u2009\u202f]/g, '');
  const u = unit.replace(/\s/g, '');
  if (u && t.toLowerCase().endsWith(u.toLowerCase())) t = t.slice(0, -u.length);
  const m = /^([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?)(\D?)$/i.exec(t);
  if (!m) return null;
  const scale = m[2] ? (takesPrefix(unit) ? PREFIX[m[2]] : undefined) : 1;
  if (scale === undefined) return null;
  const v = Number(m[1].replace(',', '.')) * scale;
  return Number.isFinite(v) ? v : null;
}

// ---- What a tile shows -----------------------------------------------------------------------------------------

/** Words with their values (a key of lib/ui/i18n/fftStrip.ts). */
export interface Phrase {
  key: string;
  params?: Record<string, string | number>;
}

/** Where a tile's figure lives: the rail's row, the Harmonics table's row of an order, or a Cursors tab cell. */
export type StripHome = { kind: 'rail'; metric: string } | { kind: 'harmonic'; order: number } | { kind: 'cursor'; cell: 'power' | 'snr' };

/** How the tile's value is found in its home: the home's value exactly, or one part of its sub-line. */
export type HomeMatch = 'value' | 'part';

export interface TileView {
  tile: StripTile;
  /** The value exactly as its home shows it ("−78.30 dBc"), or null when it is not computed ("—" with `why`). */
  value: string | null;
  /** The value split for the large type: the number and its unit (`main` + ' ' + `unit` is `value`). */
  main: string;
  unit: string;
  sub: Phrase | null;
  why: Phrase | null;
  home: StripHome;
  match: HomeMatch;
  /** U4d-2a: the unit a limit is typed in for this tile (null: the tile takes no limit now), and the exact value in it. */
  limitUnit: string | null;
  exact: number | null;
  /** The tile's limit with its verdict (null without a limit, or when the tile shows "—"). */
  limit: TileLimit | null;
}

export interface TileLimit {
  /** 'na': the limit's unit is not the tile's and does not convert (dBFS set, now dBV): neither pass nor fail. */
  verdict: 'pass' | 'fail' | 'na';
  /** The limit in the tile's unit ("≥ 80 dBc"), or in its own when it does not convert. */
  text: string;
  /** The number of a pair the limit is on ("IMD3" of "IMD3 / IMD2"), else null. */
  part: string | null;
}

/** The band chips' words from the Cursors tab (components/Fft/pageMarks.ts), when A and B are placed. */
export interface BandWords {
  power: string;
  snr: string | null;
}

/**
 * Splits a value for the large type: the number, and the rest in the smaller unit type ("−108.76" and "dBFS per bin",
 * "21.399" and "MHz", a bound "> 126.94" and "dBc"); a pair ("−75.00 / −80.00 dBc") keeps both numbers large and only its unit small.
 */
function split(value: string, unit?: string): { main: string; unit: string } {
  if (value.includes(' / ')) return unit && value.endsWith(` ${unit}`) ? { main: value.slice(0, -unit.length - 1), unit } : { main: value, unit: '' };
  const m = /^((?:[<>≤≥] )?\S*\d)\s(\D.*)$/.exec(value);
  return m ? { main: m[1], unit: m[2] } : { main: value, unit: '' };
}

const P = (key: string, params?: Phrase['params']): Phrase => ({ key: `fft.strip.sub.${key}`, params });
const WHY = (key: string): Phrase => ({ key: `fft.strip.why.${key}` });
/** The first part of a row's sub-line ("0.0122 %" of "0.0122 % · includes noise"). */
const firstPart = (m: MetricValue | undefined) => (m?.secondary ?? '').split(' · ')[0];
/** The row's value and unit as the rail shows them: in the page's words when given (U6a-1: "1753 koherent"). */
const rowValue = (m: MetricValue, words?: Words) => {
  const x = words ? metricText(m, words) : m;
  return x.unit ? `${x.formatted} ${x.unit}` : x.formatted;
};
const unitSym = (r: AnalysisResult) => (r.unit === 'none' ? '' : r.unit);

function view(tile: StripTile, value: string | null, sub: Phrase | null, why: Phrase | null, home: StripHome, match: HomeMatch = 'value', unit?: string, basis?: Basis | null): TileView {
  const s = value === null ? { main: NONE, unit: '' } : split(value, unit);
  const b = value !== null && basis && Number.isFinite(basis.v) && takesLimit(tile.fig) ? basis : null;
  const limitUnit = b ? (tile.unit === 'pct' ? '%' : b.unit) : null;
  const exact = b && limitUnit !== null ? convertValue(tile.fig, b.v, b.unit, limitUnit) : null;
  let limit: TileLimit | null = null;
  if (b && limitUnit !== null && tile.limit) {
    const shown = limitIn(tile.fig, tile.limit, limitUnit);
    limit = {
      verdict: shown ? judge(tile.fig, b.v, b.unit, tile.limit) : 'na',
      text: limitText(shown ?? tile.limit),
      part: tile.fig === 'M-IMD' ? 'IMD3' : tile.fig === 'M-IP3' ? 'OIP3' : null,
    };
  }
  return { tile, value, main: s.main, unit: s.unit, sub, why, home, match, limitUnit, exact, limit };
}

/** A left-out harmonic's sub-line (U6a-1): what it overlaps, or where it falls (DC, Nyquist), in words. */
function overlapPhrase(w: string): Phrase {
  if (w === 'at DC' || w === 'at Nyquist') return P(w === 'at DC' ? 'leftAtDc' : 'leftAtNyquist');
  if (w === 'the fundamental' || w === 'tone 2') return P(w === 'tone 2' ? 'overlapTone2' : 'overlapFund');
  return P('overlap', { with: w });
}

/** U7g (BL324): the harmonic figures of one tone, which a two-tone record does not show (its IMD rows instead). */
const TWO_TONE_OUT: ReadonlySet<StripFigure> = new Set<StripFigure>(['M-THD', 'H-2', 'H-3', 'M-SFDR-NH']);

/** Why a metric the strip asks for is not in this analysis. */
function whyMissing(fig: StripFigure, r: AnalysisResult): Phrase {
  if (fig === 'M-IMD' || fig === 'M-IP3' || fig === 'M-FUND2') return WHY(r.setup.twoToneMode ? 'secondTone' : 'twoTone');
  if (TWO_TONE_OUT.has(fig) && tonePair(r)) return WHY('twoToneHarm');
  if (fig === 'M-ILV') return WHY(r.setup.interleaveChannels > 1 ? 'noIlvSpur' : 'interleave');
  if (fig === 'M-FOMW' || fig === 'M-FOMS') return WHY(r.setup.powerWatts === null ? 'power' : 'notComputed');
  if (fig === 'M-JIT') return WHY('jitter');
  return WHY('notComputed');
}

/** A rail figure's sub-line in words. */
function railSub(fig: StripFigure, m: MetricValue, r: AnalysisResult): Phrase | null {
  switch (fig) {
    case 'M-SNR': {
      if (r.noise.snrCapped) return P('noNoise');
      const n = /^snr:excl-H2\.\.H(\d+)$/.exec(m.convention);
      if (n) return P('snrExcl', { n: n[1] });
      // U7h-2 (D45): on two tones the IM products of orders 2…H.
      const im = /^snr:excl-IM2\.\.IM(\d+)$/.exec(m.convention);
      return im ? P('snrExclIm', { n: im[1] }) : P(m.convention === 'snr:incl-im' ? 'snrInclIm' : 'snrIncl');
    }
    case 'M-SNDR':
      return r.setup.bits !== null ? P('ideal', { bits: r.setup.bits, db: fmtDb(6.0206 * r.setup.bits + 1.7609) }) : P('sinad');
    case 'M-ENOB':
      if (r.setup.bits !== null && m.value !== null) return P('deficit', { d: fmtDb(r.setup.bits - m.value, DB_DECIMALS.level, ''), bits: r.setup.bits });
      return P(m.convention === 'enob:fs-corr' ? 'enobFs' : 'enobNoFs');
    case 'M-SFDR': {
      const w = r.worstSpur;
      if (!w || r.noise.sfdrBound) return P('noSpur');
      if (tonePair(r)) {
        // U7g: a two-tone record's spur by its IM product, never a harmonic of one tone.
        const im = imProductAt(w.bins, r.imTones);
        return im ? P('spurHarm', { h: imName(im.label), f: fmtSi(w.freqHz, 'Hz', 4) }) : P('spurAt', { f: fmtSi(w.freqHz, 'Hz', 4) });
      }
      return w.isHarmonic ? P('spurHarm', { h: w.label, f: fmtSi(w.freqHz, 'Hz', 4) }) : P('spurAt', { f: fmtSi(w.freqHz, 'Hz', 4) });
    }
    case 'M-THD':
    case 'M-THDN':
      return P('plain', { text: firstPart(m) });
    case 'M-FUND':
      return { key: r.tone.isCoherent ? 'fft.kpi.coherent' : 'fft.kpi.nonCoherent' };
    case 'M-FUND2':
      return P('plain', { text: firstPart(m) });
    case 'M-SFDR-NH':
      return r.worstNonHarmonicSpur ? P('at', { f: fmtSi(r.worstNonHarmonicSpur.freqHz, 'Hz', 4) }) : P('noSpur');
    case 'M-NF':
      return P('floor');
    case 'M-NINT': {
      const b = /^band:(.+)$/.exec(m.convention);
      return b ? P('over', { bw: b[1] }) : null;
    }
    case 'M-JIT':
      return P('jitter');
    case 'M-CYCLES':
      return P(r.setup.estimator === 'welch' ? 'cyclesSegment' : 'cycles');
    case 'M-STAT':
      return P('stat');
    case 'M-IMD':
      return P('imd');
    case 'M-IP3': {
      const z = /^R=(.+)$/.exec(m.convention);
      return z ? P('ip3', { r: z[1] }) : null;
    }
    case 'M-ILV':
      return r.interleaveSpurs[0] ? P('at', { f: fmtSi(r.interleaveSpurs[0].freqHz, 'Hz', 4) }) : null;
    case 'M-FOMW':
      return P('walden');
    case 'M-FOMS':
      return P('schreier');
    default:
      return null;
  }
}

/** What the tile shows for this analysis and the cursors' band (null while A and B are not both placed). */
export function tileView(r: AnalysisResult, tile: StripTile, band: BandWords | null, words?: Words): TileView {
  const fig = tile.fig;
  if (fig === 'C-POWER' || fig === 'C-SNR') {
    const home: StripHome = { kind: 'cursor', cell: fig === 'C-POWER' ? 'power' : 'snr' };
    const v = fig === 'C-POWER' ? band?.power : band?.snr;
    return v ? view(tile, v, P('band'), null, home, 'part') : view(tile, null, null, WHY(band ? 'bandSnr' : 'cursors'), home);
  }
  if (fig === 'H-2' || fig === 'H-3') {
    const order = fig === 'H-2' ? 2 : 3;
    const h = r.harmonics.find((x) => x.order === order);
    const home: StripHome = { kind: 'harmonic', order };
    if (tonePair(r)) return view(tile, null, null, WHY('twoToneHarm'), home);
    if (!h) return view(tile, null, null, WHY('harmonic'), home);
    const f = fmtSi(h.foldedFreqHz, 'Hz', 5);
    const sub = h.overlappedWith ? overlapPhrase(h.overlappedWith) : h.underNoise ? P('underNoise', { f }) : P('at', { f });
    return view(tile, fmtDb(h.dbc, 2, 'dBc'), sub, null, home, 'value', 'dBc', { v: h.dbc, unit: 'dBc' });
  }
  const metric = fig === 'M-FUND.level' ? 'M-FUND' : fig === 'M-STAT.rms' ? 'M-STAT' : fig;
  const home: StripHome = { kind: 'rail', metric };
  const m = r.metrics.find((x) => x.id === metric);
  if (!m) return view(tile, null, null, whyMissing(fig, r), home);
  if (fig === 'M-FUND.level') {
    // The row's tone: f₁ of a two-tone record (U7d), else f₀.
    const ft = tonePair(r)?.f1 ?? r.tone;
    const fs = ft.dbfs !== null;
    const level = fs ? fmtDb(ft.dbfs as number, DB_DECIMALS.level, 'dBFS') : fmtDb(ft.dbv, DB_DECIMALS.level, 'dBV');
    const u = unitSym(r);
    const basis = fs ? { v: ft.dbfs as number, unit: 'dBFS' } : { v: ft.dbv, unit: 'dBV' };
    return view(tile, level, P('amplitude', { a: fmtSi(ft.peakAmplitude, u ? `${u}pk` : 'pk', 4) }), null, home, 'part', undefined, basis);
  }
  if (fig === 'M-STAT.rms') return view(tile, fmtSi(r.stats.acRms, unitSym(r), 4), P('rms'), null, home, 'part', undefined, { v: r.stats.acRms, unit: unitSym(r) });
  if (!m.formatted || m.formatted === NONE) return view(tile, null, null, whyMissing(fig, r), home);
  if (tile.unit === 'pct') {
    const pct = firstPart(m);
    if (!pct.endsWith(' %')) return view(tile, null, null, WHY('notComputed'), home);
    return view(tile, pct, P('plain', { text: rowValue(m, words) }), null, home, 'part', '%', m.value === null ? null : { v: m.value, unit: m.unit });
  }
  const text = rowValue(m, words);
  const unit = (words ? metricText(m, words).unit : m.unit) || undefined;
  const si = SI_BASE[fig];
  // The basis's unit: the SI base of a prefixed value, the floor's "dBFS per bin" (its row's unit is "per bin"), else the row's.
  const bu = si ? si(unitSym(r)) : fig === 'M-NF' ? split(text, unit).unit : m.unit;
  return view(tile, text, railSub(fig, m, r), null, home, 'value', unit, m.value === null ? null : { v: m.value, unit: bu });
}

/** A tile's name (U7d): the cycles per segment on Welch (the rail row's words), f₁ for f₀ on a two-tone record, else the figure's. */
export function tileName(t: (key: string) => string, fig: StripFigure, r: AnalysisResult): string {
  if (fig === 'M-CYCLES') {
    // U7h-2 (D45): both tones' cycles on a two-tone record.
    const two = tonePair(r) !== null;
    if (r.setup.estimator === 'welch') return t(two ? 'fft.m.cyclesSegmentPair' : 'fft.m.cyclesSegment');
    if (two) return t('fft.m.cyclesPair');
  }
  const name = t(`fft.strip.fig.${fig}`);
  return tonePair(r) ? name.replace('f₀', 'f₁') : name;
}

/** The figures Customize… lists: every one, the band's only while A and B are placed or when on the strip. */
export function offeredFigures(s: StripDoc, band: boolean): StripFigure[] {
  return STRIP_FIGURES.filter((f) => (f !== 'C-POWER' && f !== 'C-SNR') || band || s.tiles.some((t) => t.fig === f));
}

// ---- The difference to a reference dataset (U4d-2b) ------------------------------------------------------------

/** A tile's difference to the reference's same figure: its text ("+1.20 dB") and exact number, or "—" with the reason. */
export interface TileDelta {
  text: string | null;
  exact: number | null;
  why: Phrase | null;
}

/**
 * The tile's value less the reference's (both the exact numbers the tiles hold, D35, in the tile's unit): a dB figure in
 * dB with its row's decimals, a prefixed one with its prefix ("+12.5 kHz"), % and bits with the shown decimals. Null
 * when the tile itself has no number to compare (a "—" tile, the band's, the cycles, the statistics row); "—" with the
 * reason when the reference lacks the figure or has it in another unit (dBV against dBFS).
 */
export function tileDelta(v: TileView, ref: TileView): TileDelta | null {
  if (v.exact === null || v.limitUnit === null) return null;
  if (ref.exact === null || ref.limitUnit === null) return { text: null, exact: null, why: ref.why ?? WHY('notComputed') };
  if (ref.limitUnit !== v.limitUnit) return { text: null, exact: null, why: { key: 'fft.strip.deltaUnit', params: { unit: ref.limitUnit } } };
  const d = v.exact - ref.exact;
  const u = v.limitUnit;
  const places = (/\.(\d+)/.exec(v.main)?.[1].length ?? 0);
  const text = u.startsWith('dB')
    ? fmtDb(d, Math.max(places, DB_DECIMALS.level), 'dB')
    : takesPrefix(u)
      ? fmtSi(d, u, 4)
      : u === '%'
        ? `${fmtSig(d, 3)} %`
        : `${fmtFixed(d, places)}${u ? ` ${u}` : ''}`;
  return { text: /^-|^0(\.0*)?( |$)/.test(text) ? text : `+${text}`, exact: d, why: null };
}

// ---- The meter view's grid (U4d-2b) ----------------------------------------------------------------------------

/**
 * The meter view's type (styles/FftStrip.module.css `.meter` sets the same, from `--mf`, the value's size): the value in
 * JetBrains Mono (0.6 em a character) at line height 1.1, its unit at 0.42 of it after a 0.3 em space (a unit of more
 * than four characters, "dBFS per bin", on a line of its own under the number at line height 1.15), the label at 0.3
 * and the sub-line and difference at 0.26 of it but never under 13 px, at line heights 1.25 and 1.3, and a tile's
 * padding (the tile menu is not in the meter view: Customize… in its head line does all it does).
 */
export const METER = { unit: 0.42, label: 0.3, sub: 0.26, min: 13, padX: 16, padY: 10, max: 240, gap: 8 } as const;

/** In the meter view a long unit goes under the number (so it does not set the width of every tile's type). */
export const unitBelow = (unit: string): boolean => [...unit].length > 4;

/** A value's width in em of its own size in the meter view. */
function meterWidth(x: { main: string; unit: string }): number {
  const n = 0.6 * [...x.main].length;
  const u = 0.6 * METER.unit * [...x.unit].length;
  return !x.unit ? n : unitBelow(x.unit) ? Math.max(n, u) : n + u + 0.3 * METER.unit;
}

/**
 * The columns of the meter view's grid in a `w`×`h` box and the value's font size (px) that is the largest letting every
 * tile's value fit whole: each column count is tried, the one giving the largest type wins. `lines` is the number of
 * small lines under the value (the sub-line, and the difference to a reference).
 */
export function meterLayout(w: number, h: number, tiles: readonly { main: string; unit: string }[], lines: number): { cols: number; font: number } {
  const n = Math.max(1, tiles.length);
  const M = METER;
  const wide = Math.max(1, ...tiles.map(meterWidth));
  const below = tiles.some((x) => unitBelow(x.unit)) ? 1.15 * M.unit : 0;
  const tall = (f: number) => (1.1 + below) * f + 1.25 * Math.max(M.min, M.label * f) + lines * 1.3 * Math.max(M.min, M.sub * f) + 2 * M.padY + 2;
  let best = { cols: 1, font: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const tw = (w - (cols - 1) * M.gap) / cols - 2 * M.padX - 2;
    const th = (h - (rows - 1) * M.gap) / rows;
    let lo = 0;
    let hi = Math.min(M.max, tw / wide);
    if (hi > 0 && tall(hi) <= th) lo = hi;
    else for (let k = 0; k < 30 && hi > 0; k++) {
      const mid = (lo + hi) / 2;
      if (tall(mid) <= th) lo = mid;
      else hi = mid;
    }
    if (lo > best.font) best = { cols, font: lo };
  }
  return { cols: best.cols, font: Math.max(8, Math.floor(best.font * 0.97)) };
}
