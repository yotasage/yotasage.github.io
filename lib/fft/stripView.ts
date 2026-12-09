// U4d-1 (D38): what a headline strip tile shows for an analysis (its value exactly as its home shows it, D35: a tile is
// a pointer, never a second home; one sub-line in words; where its home is; "—" with the reason when the analysis does
// not compute the figure), the edits Customize… and a tile's menu make, and the figures Customize… offers. Loaded with
// the strip (components/Fft/HeadlineStrip.tsx), not in the page's first load. Framework-free.

import type { AnalysisResult, MetricValue } from './types';
import { DB_DECIMALS, fmtDb, fmtSi, NONE } from './format';
import { STRIP_FIGURES, STRIP_UNITS, type StripDoc, type StripFigure, type StripTile, type StripUnit } from './strip';

export function removeTile(s: StripDoc, i: number): StripDoc {
  return i < 0 || i >= s.tiles.length ? s : { tiles: s.tiles.filter((_, k) => k !== i) };
}

/** The tile at `from` moved to `to` (clamped). */
export function moveTile(s: StripDoc, from: number, to: number): StripDoc {
  const n = s.tiles.length;
  const dest = Math.max(0, Math.min(n - 1, to));
  if (from < 0 || from >= n || dest === from) return s;
  const tiles = s.tiles.slice();
  const [t] = tiles.splice(from, 1);
  tiles.splice(dest, 0, t);
  return { tiles };
}

/** The tile's unit (undefined: its home's). A unit the figure does not have leaves the strip as it is. */
export function setTileUnit(s: StripDoc, i: number, unit: StripUnit | undefined): StripDoc {
  const t = s.tiles[i];
  if (!t || t.unit === unit || (unit && !STRIP_UNITS[t.fig]?.includes(unit))) return s;
  const tiles = s.tiles.slice();
  tiles[i] = unit ? { fig: t.fig, unit } : { fig: t.fig };
  return { tiles };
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
}

/** The band chips' words from the Cursors tab (components/Fft/pageMarks.ts), when A and B are placed. */
export interface BandWords {
  power: string;
  snr: string | null;
}

/**
 * Splits a value for the large type: the number, and the rest in the smaller unit type ("−108.76" and "dBFS per bin",
 * "21.399" and "MHz"); a pair ("−75.00 / −80.00 dBc") keeps both numbers large and only its unit small.
 */
function split(value: string, unit?: string): { main: string; unit: string } {
  if (value.includes(' / ')) return unit && value.endsWith(` ${unit}`) ? { main: value.slice(0, -unit.length - 1), unit } : { main: value, unit: '' };
  const m = /^(\S*\d)\s(\D.*)$/.exec(value);
  return m ? { main: m[1], unit: m[2] } : { main: value, unit: '' };
}

const P = (key: string, params?: Phrase['params']): Phrase => ({ key: `fft.strip.sub.${key}`, params });
const WHY = (key: string): Phrase => ({ key: `fft.strip.why.${key}` });
/** The first part of a row's sub-line ("0.0122 %" of "0.0122 % · includes noise"). */
const firstPart = (m: MetricValue | undefined) => (m?.secondary ?? '').split(' · ')[0];
const rowValue = (m: MetricValue) => (m.unit ? `${m.formatted} ${m.unit}` : m.formatted);
const unitSym = (r: AnalysisResult) => (r.unit === 'none' ? '' : r.unit);

function view(tile: StripTile, value: string | null, sub: Phrase | null, why: Phrase | null, home: StripHome, match: HomeMatch = 'value', unit?: string): TileView {
  const s = value === null ? { main: NONE, unit: '' } : split(value, unit);
  return { tile, value, main: s.main, unit: s.unit, sub, why, home, match };
}

/** Why a metric the strip asks for is not in this analysis. */
function whyMissing(fig: StripFigure, r: AnalysisResult): Phrase {
  if (fig === 'M-IMD' || fig === 'M-IP3') return WHY(r.setup.twoToneMode ? 'secondTone' : 'twoTone');
  if (fig === 'M-ILV') return WHY(r.setup.interleaveChannels > 1 ? 'noIlvSpur' : 'interleave');
  if (fig === 'M-FOMW' || fig === 'M-FOMS') return WHY(r.setup.powerWatts === null ? 'power' : 'notComputed');
  if (fig === 'M-JIT') return WHY('jitter');
  return WHY('notComputed');
}

/** A rail figure's sub-line in words. */
function railSub(fig: StripFigure, m: MetricValue, r: AnalysisResult): Phrase | null {
  switch (fig) {
    case 'M-SNR': {
      const n = /^snr:excl-H2\.\.H(\d+)$/.exec(m.convention);
      return n ? P('snrExcl', { n: n[1] }) : P('snrIncl');
    }
    case 'M-SNDR':
      return r.setup.bits !== null ? P('ideal', { bits: r.setup.bits, db: fmtDb(6.0206 * r.setup.bits + 1.7609) }) : P('sinad');
    case 'M-ENOB':
      if (r.setup.bits !== null && m.value !== null) return P('deficit', { d: fmtDb(r.setup.bits - m.value, DB_DECIMALS.level, ''), bits: r.setup.bits });
      return P(m.convention === 'enob:fs-corr' ? 'enobFs' : 'enobNoFs');
    case 'M-SFDR': {
      const w = r.worstSpur;
      if (!w || r.noise.sfdrBound) return P('noSpur');
      return w.isHarmonic ? P('spurHarm', { h: w.label, f: fmtSi(w.freqHz, 'Hz', 4) }) : P('spurAt', { f: fmtSi(w.freqHz, 'Hz', 4) });
    }
    case 'M-THD':
    case 'M-THDN':
      return P('plain', { text: firstPart(m) });
    case 'M-FUND':
      return { key: r.tone.isCoherent ? 'fft.kpi.coherent' : 'fft.kpi.nonCoherent' };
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
      return P('cycles');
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
export function tileView(r: AnalysisResult, tile: StripTile, band: BandWords | null): TileView {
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
    if (!h) return view(tile, null, null, WHY('harmonic'), home);
    const f = fmtSi(h.foldedFreqHz, 'Hz', 5);
    const sub = h.overlappedWith ? P('overlap', { with: h.overlappedWith }) : h.underNoise ? P('underNoise', { f }) : P('at', { f });
    return view(tile, fmtDb(h.dbc, 2, 'dBc'), sub, null, home, 'value', 'dBc');
  }
  const metric = fig === 'M-FUND.level' ? 'M-FUND' : fig === 'M-STAT.rms' ? 'M-STAT' : fig;
  const home: StripHome = { kind: 'rail', metric };
  const m = r.metrics.find((x) => x.id === metric);
  if (!m) return view(tile, null, null, whyMissing(fig, r), home);
  if (fig === 'M-FUND.level') {
    const level = r.tone.dbfs !== null ? fmtDb(r.tone.dbfs, DB_DECIMALS.level, 'dBFS') : fmtDb(r.tone.dbv, DB_DECIMALS.level, 'dBV');
    const u = unitSym(r);
    return view(tile, level, P('amplitude', { a: fmtSi(r.tone.peakAmplitude, u ? `${u}pk` : 'pk', 4) }), null, home, 'part');
  }
  if (fig === 'M-STAT.rms') return view(tile, fmtSi(r.stats.acRms, unitSym(r), 4), P('rms'), null, home, 'part');
  if (!m.formatted || m.formatted === NONE) return view(tile, null, null, whyMissing(fig, r), home);
  if (tile.unit === 'pct') {
    const pct = firstPart(m);
    if (!pct.endsWith(' %')) return view(tile, null, null, WHY('notComputed'), home);
    return view(tile, pct, P('plain', { text: rowValue(m) }), null, home, 'part', '%');
  }
  return view(tile, rowValue(m), railSub(fig, m, r), null, home, 'value', m.unit || undefined);
}

/** The figures Customize… lists: every one, the band's only while A and B are placed or when on the strip. */
export function offeredFigures(s: StripDoc, band: boolean): StripFigure[] {
  return STRIP_FIGURES.filter((f) => (f !== 'C-POWER' && f !== 'C-SNR') || band || s.tiles.some((t) => t.fig === f));
}
