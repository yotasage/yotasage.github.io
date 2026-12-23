/**
 * E2b (D83): the Bits and Averaging charts' inputs from a source (ArchBox.tsx before): `archView` (the data and the
 * note for the code chosen by the caller) and `archInput` (the chart at any theme and size, without hover; Averaging
 * names its code above the plot unless drawn for the screen, where the code selector is the title).
 */
import { inUnitOf, type LevelUnit } from '../../../../lib/inl/unitWords';
import { allanData, bitsData, bitsPnData, type AllanData, type AllanInput, type AllanWords, type ArchKind, type BitCat, type BitsData, type BitsInput, type BitsWords } from '../../../../lib/inl/chart/arch';
import type { ChartTheme } from '../../../../lib/inl/chart/theme';
import { secondsText, weightName } from '../../../../lib/inl/hintWords';
import type { ChartStyle, ChartView } from '../../../../lib/inl/plot/frame';
import type { TFunc } from '../../../../lib/ui/i18n';
import { signed, voltText } from '../../format';
import type { ResultSource } from '../../resultSources';
import { codeChoice, type CodeChoice } from './choice';
import { allanOthers, allanStrip } from '../../../../lib/inl/chart/allanMore';

/** K11 (BL289): Averaging's other codes over the shown one, and the strip of every code's minimum. */
export interface AllanMore {
  others: boolean;
  strip: boolean;
  /** K9 (BL290): the pair's Bits as P and N side by side (the error view). */
  pn?: boolean;
  /** K7p (BL286): the 95 % bounds drawn, and whether the readings beyond the clipping were left out (for the note). */
  ci?: boolean;
  clip?: boolean;
}

/** K7p (BL286): the noise type of α (S(f) ∝ f^α) as a word. */
export const noiseType = (t: TFunc, alpha: number): string => t(`inl.arch.alpha.${Math.max(-2, Math.min(2, alpha))}`);

export interface ArchView {
  kind: ArchKind;
  bits: BitsData | null;
  allan: AllanData | null;
  note: string;
  /** V6c: Averaging's code, the codes with series and mid-scale, for the code selector and the title. */
  choice: CodeChoice | null;
  /** K24b (BL297): `V/V` for a ratio to a reference. */
  unit?: LevelUnit;
}

export const catShort = (t: TFunc) => (c: BitCat) => (c.kind === 'segment' ? t('inl.arch.segShort', { j: c.index }) : t('inl.arch.bitShort', { k: c.index }));
export const runName = (t: TFunc, r: number) => t('inl.cmp.run', { n: r + 1 });

export function allanWords(t: TFunc, d: AllanData): AllanWords {
  const c = d.curves[0];
  const at = d.timed ? secondsText(c.min.tauS) : String(c.min.m);
  return {
    codeName: (k: number) => t('inl.pick.code', { c: k }), strip: { x: t('inl.arch.stripX'), y: t(d.timed ? 'inl.arch.stripTau' : 'inl.arch.stripM') },
    x: t(d.timed ? 'inl.arch.tau' : 'inl.arch.readings'), y: t('inl.arch.adevY'), adev: t('inl.arch.adev'), bm: t('inl.arch.bm'), white: t('inl.arch.white'), ...(d.bounds ? { ci: t('inl.arch.ci') } : {}),
    min: c.min.atEdge ? t('inl.arch.falling', { t: at, v: voltText(c.min.adev, 3) }) : t('inl.arch.min', { v: voltText(c.min.adev, 3), t: at }),
  };
}

export function bitsWords(t: TFunc, d: BitsData): BitsWords {
  return { y: t(d.view === 'error' ? 'inl.arch.yError' : 'inl.arch.yChange'), cat: catShort(t), residual: t('inl.arch.residual'), code: t('inl.res.code') };
}

export function archView(kind: ArchKind | null, source: ResultSource | null, interval: '95' | 'u', pick: number | null, change: boolean, t: TFunc, extra?: AllanMore): ArchView | null {
  const v = voltView(kind, source, interval, pick, change, t, extra);
  return v && source?.unit ? { ...v, note: inUnitOf(source.unit, v.note), unit: source.unit } : v;
}

function voltView(kind: ArchKind | null, source: ResultSource | null, interval: '95' | 'u', pick: number | null, change: boolean, t: TFunc, extra?: AllanMore): ArchView | null {
    if (!kind || !source) return null;
    const bars = t(interval === '95' ? 'inl.res.bars95' : 'inl.res.barsU');
    if (kind === 'bits') {
      const names = { combined: t('inl.arch.combined'), run: (r: number) => runName(t, r), change: (r: number, a: number) => t('inl.arch.runDiff', { a: runName(t, r), b: runName(t, a) }) };
      const pn = !change && extra?.pn && source.pnBw && source.pn ? bitsPnData(source.pnBw[0], source.pnBw[1], interval, source.pn, source.pnColours ?? ['', '']) : null;
      const d = pn ?? bitsData(source.bw, change ? 'change' : 'error', interval, names);
      let note = t('inl.arch.noBits');
      if (pn && source.pn) note = t('inl.arch.notePn', { p: source.pn[0], n: source.pn[1], bars });
      else if (d && d.view === 'error') {
        const line = source.bw?.combined ? t(`inl.line.${source.table.chosen?.kind ?? 'terminal'}`) : '';
        note = t('inl.arch.noteError', { line, bars, rms: d.residual ? d.residual.rms.toFixed(4) : '–', pct: d.residual ? (d.residual.explained * 100).toFixed(1) : '–' });
      } else if (d && d.largest) {
        const c = d.cats[d.largest.cat];
        const lsb = source.bw?.combined?.lsbV ?? NaN;
        note = t('inl.arch.noteChange', { bars, cat: weightName(t, c.kind, c.index), v: voltText(d.largest.value, 3), lsb: signed(d.largest.value / lsb, 4, true) });
      } else if (d) note = t('inl.arch.noChange');
      return { kind, bits: d, allan: null, note, choice: null };
    }
    const a0 = allanData(source.arch, pick);
    const a = a0 && extra && (extra.others || extra.strip || extra.ci) ? {
      ...a0,
      others: extra.others ? allanOthers(source.arch, a0.code) : undefined,
      strip: extra.strip ? allanStrip(source.arch, levelOf(source), a0.timed) : null,
      ...(extra.ci ? { bounds: true } : {}),
    } : a0;
    if (!a) return { kind, bits: null, allan: null, note: t('inl.arch.noAllan'), choice: null };
    const c = a.curves[0];
    const w = allanWords(t, a);
    const head = pick !== null && pick !== a.code ? t('inl.arch.notePick', { pick, c: a.code }) : '';
    const more = a.curves.length > 1 ? t('inl.arch.noteMore', { k: a.curves.length - 1 }) : '';
    const al = source.arch?.allan;
    const codes = (al?.codes ?? []).filter((q) => q.curves.some((v) => v.m.length)).map((q) => q.code).sort((x, y) => x - y);
    const mid = al && al.midCode !== null && codes.includes(al.midCode) ? al.midCode : null;
    const choice = codeChoice(a.code, codes, pick, mid ?? codes[0] ?? a.code, mid !== null ? 'mid' : 'first');
    // K7p (BL286, BL285): the readings beyond the clipping on the shown series, when bounds or the clipping are asked for;
    // the pair's differential says which readings it is.
    const beyond = c.ci?.beyond ?? 0;
    const tail = (extra?.ci || extra?.clip) && beyond > 0 ? ` · ${t(c.ci?.clipped ? 'inl.arch.beyondOut' : 'inl.arch.beyond', { n: beyond })}` : '';
    const diff = !source.arch?.allan?.codes.length || source.arch.allan !== source.arch.diffAllan ? '' : ` · ${t('inl.arch.diffNote', { n: c.n, s: c.stretch })}`;
    return { kind, bits: null, allan: a, note: head + t('inl.arch.noteAllan', { c: a.code, n: c.n, run: c.run + 1, more, state: w.min }) + diff + tail, choice };
}


/** A code's pooled level on the source's table (NaN without one). */
function levelOf(source: ResultSource): (code: number) => number {
  const m = new Map<number, number>();
  for (const lv of source.table.levels) m.set(lv.code, lv.value);
  return (c) => m.get(c) ?? NaN;
}

export interface ArchOptions {
  view?: ChartView;
  style?: ChartStyle;
  names?: Record<string, string>;
}

export type ArchBuild = { bits: (theme: ChartTheme, width: number, height: number) => BitsInput } | { allan: (theme: ChartTheme, width: number, height: number, screen?: boolean) => AllanInput };

/** The chart's input at a theme and size, without hover (ArchBox spreads its own over it); null with no data. */
export function archInput(v: ArchView, colour: string, o: ArchOptions, t: TFunc): ArchBuild | null {
  const { view } = o;
  const style = o.style ?? { traces: {} };
  const names = o.names ?? {};
  const ratio = v.unit && { ratio: true };
  if (v.bits) {
    const data = v.bits;
    const words = bitsWords(t, data);
    return { bits: (theme, width, height) => ({ width, height, data, theme, colour, words, hover: null, view, style, names, ownLegend: false, ...ratio }) };
  }
  if (v.allan) {
    const data = v.allan;
    const words = allanWords(t, data);
    const plainWords = { ...words, title: t('inl.pick.code', { c: data.code }) };
    return { allan: (theme, width, height, screen = false) => ({ width, height, data, theme, colour, words: screen ? words : plainWords, hover: null, view, style, names, ownLegend: false, ...ratio }) };
  }
  return null;
}
