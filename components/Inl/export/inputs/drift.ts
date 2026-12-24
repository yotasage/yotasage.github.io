/**
 * E2b (D83): the Drift model and Auxiliary charts' inputs from a source (DriftBox.tsx before): `driftView` (the data and
 * the note for the code chosen by the caller), `driftInput` (the chart at any theme and size, without hover; Auxiliary
 * names its code above the plot unless drawn for the screen) and `spreadWords` (moved from InspectorDrift.tsx).
 */
import { inUnitOf, type LevelUnit } from '../../../../lib/inl/unitWords';
import { auxCodeOf, driftModelData, type AuxInput, type DriftKind, type DriftModelData, type DriftModelInput, type DriftModelWords } from '../../../../lib/inl/chart/driftfit';
import { largestChanges, type ChangeCat } from '../../../../lib/inl/chart/driftChange';
import { weightName } from '../../../../lib/inl/hintWords';
import type { ChartTheme } from '../../../../lib/inl/chart/theme';
import type { DriftResult } from '../../../../lib/inl/drift';
import type { AuxCode } from '../../../../lib/inl/reference';
import type { ChartStyle, ChartView } from '../../../../lib/inl/plot/frame';
import type { TFunc } from '../../../../lib/ui/i18n';
import { stampText, voltText } from '../../format';
import type { ResultSource } from '../../resultSources';
import { codeChoice, type CodeChoice } from './choice';

/** "267 → 113 µV RMS, 648 → 376 µV largest" and whether most of the spread remains (the honest line). */
export function spreadWords(t: TFunc, d: DriftResult): { text: string; remains: boolean } {
  const { before: b, after: a } = d;
  const text = t('inl.drift.spread', { b: voltText(b.rmsV, 3), a: voltText(a.rmsV, 3), bm: voltText(b.maxV, 3), am: voltText(a.maxV, 3) });
  return { text, remains: a.maxV > 0.5 * b.maxV || a.rmsV > 0.5 * b.rmsV };
}

/** K24b (BL292): "bit 5", "segment 2" or "offset" of the change per run. */
export const changeName = (t: TFunc, c: ChangeCat): string => (c.kind === 'offset' ? t('inl.drift.change.offset') : weightName(t, c.kind, c.index));

/** What the change per run is, in one line: the largest moves, none needed, or why it is not in the model (null: not tried, as when it is off or with a single run). */
export function changeWords(t: TFunc, d: DriftResult): string | null {
  if (d.runLeft) return t(`inl.drift.change.left.${d.runLeft.why}`, { runs: d.runLeft.runs, visits: d.runLeft.visits });
  if (!d.runTerm) return d.models.some((m) => m.runChange) ? t('inl.drift.change.notNeeded') : null;
  const big = largestChanges(d);
  return big.length ? big.map((q) => t('inl.drift.change.by', { what: changeName(t, q.cat), v: voltText(q.spanV, 3) })).join(', ') : t('inl.drift.change.small');
}

export interface DriftView {
  kind: DriftKind;
  model: DriftModelData | null;
  aux: AuxCode | null;
  auxName: string;
  note: string;
  /** V6c: Auxiliary's code, the codes with visits and mid-scale, for the code selector and the title. */
  choice: CodeChoice | null;
  /** K24b (BL297): `V/V` for a ratio to a reference, and the auxiliary value's unit in words ("°C", "unit"). */
  unit?: LevelUnit;
  auxUnit?: string;
  /** Its axis: its name with the unit when it has one. */
  auxAxis?: string;
}

export const modelWords = (t: TFunc): DriftModelWords => ({
  time: t('inl.drift.time'), o: t('inl.drift.oAxis'), g: t('inl.drift.gAxis'), tRef: t('inl.drift.tRefShort'), run: (n) => t('inl.cmp.run', { n }),
  change: t('inl.drift.change.axis'), cat: (c) => (c.kind === 'offset' ? t('inl.drift.change.offset') : c.kind === 'segment' ? t('inl.arch.segShort', { j: c.index }) : t('inl.drift.change.bit', { k: c.index })),
});
/** K24b (BL297): the auxiliary value's unit after "per": its own, or "unit". */
export const auxUnitText = (t: TFunc, unit: string | undefined): string => unit || t('inl.aux.unit');
export const slopeText = (c: AuxCode) => (Number.isFinite(c.slope) ? `${voltText(c.slope, 3)} ± ${voltText(c.slopeU, 2)}` : '–');

export function driftView(kind: DriftKind | null, source: ResultSource | null, interval: '95' | 'u', pick: number | null, auxName: string, t: TFunc): DriftView | null {
  const v = voltView(kind, source, interval, pick, auxName, t);
  return v && source?.unit ? { ...v, note: inUnitOf(source.unit, v.note), unit: source.unit } : v;
}

function voltView(kind: DriftKind | null, source: ResultSource | null, interval: '95' | 'u', pick: number | null, auxName: string, t: TFunc): DriftView | null {
    if (!kind || !source) return null;
    if (kind === 'model') {
      const d = source.drift;
      const model = driftModelData(d, source.runList, interval);
      if (!d || !model) return { kind, model: null, aux: null, auxName, note: t('inl.drift.none'), choice: null };
      const sw = spreadWords(t, d);
      const bars = t(interval === '95' ? 'inl.res.bars95' : 'inl.res.barsU');
      const change = changeWords(t, d);
      const per = change ? ` · ${t('inl.drift.change.head')}: ${change}${d.runTerm && !d.offsetDegree && !d.gainDegree ? ` · ${t('inl.drift.change.flat')}` : ''}` : '';
      const note = `${t('inl.drift.noteModel', { o: d.offsetDegree, g: d.gainDegree, tref: stampText(d.tRefMs), bars })}${per} · ${sw.text}${sw.remains ? ` · ${t('inl.drift.remainsShort')}` : ''}`;
      return { kind, model, aux: null, auxName, note, choice: null };
    }
    const c = auxCodeOf(source.aux, pick);
    if (!c) return { kind, model: null, aux: null, auxName, note: t('inl.aux.none'), choice: null };
    const head = pick !== null && pick !== c.code ? t('inl.arch.notePick', { pick, c: c.code }) : '';
    const codes = (source.aux?.codes ?? []).filter((q) => q.points.length > 0).map((q) => q.code).sort((x, y) => x - y);
    const choice = codeChoice(c.code, codes, pick, auxCodeOf(source.aux, null)?.code ?? c.code, 'mid');
    return { kind, model: null, aux: c, auxName, note: head + t('inl.aux.note', { c: c.code, n: c.points.length, slope: slopeText(c), name: auxName, u: auxUnitText(t, source.aux?.unit) }), choice, auxUnit: auxUnitText(t, source.aux?.unit), ...(source.aux?.unit && { auxAxis: `${auxName} (${source.aux.unit})` }) };
}


export interface DriftOptions {
  view?: ChartView;
  style?: ChartStyle;
  names?: Record<string, string>;
}

export type DriftBuild = { model: (theme: ChartTheme, width: number, height: number) => DriftModelInput } | { aux: (theme: ChartTheme, width: number, height: number, screen?: boolean) => AuxInput };

/** The chart's input at a theme and size, without hover (DriftBox spreads its own over it); null with no data. */
export function driftInput(v: DriftView, colour: string, o: DriftOptions, t: TFunc): DriftBuild | null {
  const { view } = o;
  const style = o.style ?? { traces: {} };
  const names = o.names ?? {};
  const ratio = v.unit && { ratio: true };
  if (v.model) {
    const data = v.model;
    const words = modelWords(t);
    return { model: (theme, width, height) => ({ width, height, data, theme, colour, words, hover: null, view, style, names, ...ratio }) };
  }
  if (v.aux) {
    const code = v.aux;
    const words = { x: v.auxAxis ?? v.auxName, y: t('inl.aux.y', { c: code.code }), fit: t('inl.aux.fit', { slope: slopeText(code), u: v.auxUnit ?? t('inl.aux.unit') }) };
    const plainWords = { ...words, title: t('inl.pick.code', { c: code.code }) };
    return { aux: (theme, width, height, screen = false) => ({ width, height, code, theme, colour, words: screen ? words : plainWords, hover: null, view, style, names, ...ratio }) };
  }
  return null;
}
