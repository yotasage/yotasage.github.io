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
import { adcSpec } from '../../lib/inl/export/pyspec/adc';
import { compareSpec } from '../../lib/inl/export/pyspec/compare';
import { MARKER_COMPARE, specMarkers, type SpecMarkers } from '../../lib/inl/export/pyspec/markers';
import { noteNumber, type NoteOptions } from '../../lib/inl/plot/annotate';
import type { TFunc } from '../../lib/ui/i18n';

export { MARKER_COMPARE } from '../../lib/inl/export/pyspec/markers';

/** Whether a comparison chart takes code markers (a code axis): Runs, Up/down, Logs, Pair. */
export const compareMarkers = (kind: string): boolean => MARKER_COMPARE.includes(kind);

type Build<T> = (theme: ChartTheme, width: number, height: number) => T;
const plain = (th: ChartTheme) => [th.ink, th.ink2];

/** The markers of a comparison chart's input builder (null: the kind takes none). */
export function compareMarkersOf(kind: string, build: Build<CompareInput>, th: ChartTheme): SpecMarkers | null {
  return compareMarkers(kind) ? specMarkers(compareSpec(build(th, 640, 400)), plain(th)) : null;
}

/** The markers of an ADC chart's input builder. */
export function adcMarkersOf(build: Build<AdcChartInput>, th: ChartTheme): SpecMarkers {
  return specMarkers(adcSpec(build(th, 640, 400)), plain(th));
}

/** A cache of one chart's markers: built again when the builder or the theme's ink changes. */
export function markerCache<T>(of: (build: Build<T>, th: ChartTheme) => SpecMarkers | null): (build: Build<T> | null, th: ChartTheme) => SpecMarkers | null {
  let last: { build: Build<T>; ink: string; m: SpecMarkers | null } | null = null;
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
      at: (trace, code) => get()?.source.at(trace, code) ?? null,
      nearest: (trace, x) => get()?.source.nearest(trace, x) ?? null,
    },
    get unit() {
      return unit();
    },
    placeholder: t('inl.ann.placeholder'),
    label: (code, v) => t('inl.ann.markerLabel', { code, value: `${noteNumber(v)}${unit() ? ` ${unit()}` : ''}` }),
  };
}
