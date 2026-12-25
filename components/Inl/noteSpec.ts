/**
 * K25a (BL433): the code markers' source of a More ▾ comparison (Runs, Up/down, Logs, Pair) or an ADC chart, from the
 * chart's figure spec (lib/inl/export/pyspec/markers.ts), so a marker sits where the Export tab's files and the Python
 * and TikZ writers put it. Built without the view (every code is there) and kept while the chart's data, layout and
 * looks stay the same; the theme's ink is not a trace's own colour, so such a marker takes the drawing theme's.
 * Imported by CompareBox.tsx (part `more`), AdcBox.tsx (part `adc`) and export/figureInput.ts, never by the first load.
 */
import type { AdcChartInput } from '../../lib/inl/chart/adc';
import type { CompareInput } from '../../lib/inl/chart/compareLayout';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import type { AllanInput, BitsInput } from '../../lib/inl/chart/arch';
import type { AuxInput, DriftModelInput } from '../../lib/inl/chart/driftfit';
import { adcSpec } from '../../lib/inl/export/pyspec/adc';
import { compareSpec } from '../../lib/inl/export/pyspec/compare';
import { MARKER_COMPARE, specMarkers, type SpecMarkers } from '../../lib/inl/export/pyspec/markers';
import { SEGMENT_KEY } from '../../lib/inl/export/pyspec/marks';
import { allanSpec, auxSpec, bitsSpec, driftModelSpec } from '../../lib/inl/export/pyspec/more';
import { ratioFigure } from '../../lib/inl/export/pyspec/ratio';
import type { PyFigure } from '../../lib/inl/export/pyspec/types';
import { inUnitOf } from '../../lib/inl/unitWords';
import { secondsText, weightName } from '../../lib/inl/hintWords';
import { noteNumber, type NoteOptions } from '../../lib/inl/plot/annotate';
import type { TFunc } from '../../lib/ui/i18n';
import { clockText, voltText } from './format';

export { MARKER_COMPARE } from '../../lib/inl/export/pyspec/markers';

/** Whether a comparison chart takes markers (markers.ts). */
export const compareMarkers = (kind: string): boolean => MARKER_COMPARE.includes(kind);

type Build<T> = (theme: ChartTheme, width: number, height: number) => T;
const plain = (th: ChartTheme) => [th.ink, th.ink2];
/** The spec of an input, of a ratio to a reference in its unit (K24b, BL297). */
const specOf = <T extends { ratio?: boolean }>(input: T, spec: (i: T) => PyFigure): PyFigure => (input.ratio ? ratioFigure(spec(input)) : spec(input));

/** The markers of a comparison chart's input builder (null: the kind takes none). */
export function compareMarkersOf(kind: string, build: Build<CompareInput>, th: ChartTheme): SpecMarkers | null {
  return compareMarkers(kind) ? specMarkers(specOf(build(th, 640, 400), compareSpec), plain(th)) : null;
}

/** The markers of an ADC chart's input builder. */
export function adcMarkersOf(build: Build<AdcChartInput>, th: ChartTheme): SpecMarkers {
  return specMarkers(adcSpec(build(th, 640, 400)), plain(th));
}

/** K27c (BL898): the markers of Bits, Averaging, Drift model and the Auxiliary chart, from their input builder. */
export type MoreBuild = { bits: Build<BitsInput> } | { allan: Build<AllanInput> } | { model: Build<DriftModelInput> } | { aux: Build<AuxInput> };
export function moreMarkersOf(b: MoreBuild, th: ChartTheme): SpecMarkers {
  const spec = 'bits' in b ? specOf(b.bits(th, 640, 400), bitsSpec) : 'allan' in b ? specOf(b.allan(th, 640, 400), allanSpec) : 'model' in b ? specOf(b.model(th, 640, 400), driftModelSpec) : specOf(b.aux(th, 640, 400), auxSpec);
  return specMarkers(spec, plain(th));
}

/**
 * K27c (BL898): a marker's label on a chart whose keys are not codes (marks.ts), in the page's words: "visit at
 * 14:03:05: 2.697512 V", "2.34 h: −12.31 µV", "bit 5: 0.0123 LSB", "12.8 s: 3.21 µV", a code as on the other charts.
 */
export function markLabel(m: SpecMarkers | null, t: TFunc): NoteOptions['label'] | undefined {
  const marks = m?.marks;
  if (!marks) return undefined;
  return (key, v, trace, x) => {
    // A visit now on another trace (counted, left out) reads as on its own.
    const M = marks[trace] ?? Object.values(marks)[0];
    const value = M.unit === 'V' || M.unit === 'V/V' ? inUnitOf(M.unit === 'V' ? undefined : 'V/V', voltText(v, M.digits)) : `${noteNumber(v)}${M.unit ? ` ${M.unit}` : ''}`;
    if (M.of === 'code') return t('inl.ann.markerLabel', { code: key, value });
    const at =
      M.of === 'visit' ? t('inl.ann.atVisit', { at: M.aux ? String(Number(x.toPrecision(6))) : clockText(M.timed ? Math.round(x / 1000) * 1000 : x, !!M.timed, false) })
        : M.of === 'time' ? `${Number(x.toFixed(3))} h`
          : M.of === 'tau' ? (M.timed ? secondsText(x) : `m ${key}`)
            : key >= SEGMENT_KEY ? weightName(t, 'segment', key - SEGMENT_KEY) : weightName(t, 'bit', key);
    return `${at}: ${value}`;
  };
}

/** A cache of one chart's markers: built again when the builder or the theme's ink changes. */
export function markerCache<B>(of: (build: B, th: ChartTheme) => SpecMarkers | null): (build: B | null, th: ChartTheme) => SpecMarkers | null {
  let last: { build: B; ink: string; m: SpecMarkers | null } | null = null;
  return (build, th) => {
    if (!build) return null;
    if (!last || last.build !== build || last.ink !== th.ink) last = { build, ink: th.ink, m: of(build, th) };
    return last.m;
  };
}

/**
 * The Export tab's notes options of such a chart (figureInput.ts `FigureMake.notes`): the source built on first use
 * (light theme: a figure's own looks give the traces' colours), the unit and the page's marker words.
 */
export function specNoteOptions(made: () => SpecMarkers | null, t: TFunc): NoteOptions {
  let m: SpecMarkers | null | undefined;
  const get = () => (m === undefined ? (m = made()) : m);
  const unit = () => get()?.unit ?? '';
  return {
    source: {
      at: (trace, code, p) => get()?.source.at(trace, code, p) ?? null,
      nearest: (trace, x) => get()?.source.nearest(trace, x) ?? null,
      // K27c (BL898): a drag on the preview, for keys that are not codes.
      get closest() {
        return get()?.source.closest;
      },
    },
    get keyed() {
      return !!get()?.marks;
    },
    get unit() {
      return unit();
    },
    placeholder: t('inl.ann.placeholder'),
    label: (code, v, trace, x) => markLabel(get(), t)?.(code, v, trace, x) ?? t('inl.ann.markerLabel', { code, value: `${noteNumber(v)}${unit() ? ` ${unit()}` : ''}` }),
  };
}
