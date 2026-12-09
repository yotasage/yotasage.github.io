/**
 * P2 (D56, BL440): a chart's notes from the page's first load, the thin hook every chart calls; the notes' code itself
 * (ChartNotes.tsx with annotate.ts, NoteParts.tsx, noteOps.ts, noteSources.ts) is the part `notes` (notesPart.ts),
 * loaded on first use. Until it is there this hook draws nothing and handles no press: it tells the strip's tools what
 * the chart takes (`setNoteCaps`), asks for the part while a note tool is chosen (Notes ▾, T, A, M) or the chart has
 * notes (the wait on the status line after 150 ms), and while a note tool waits for it a press on the chart does
 * nothing, so it picks no code; the tool stays chosen and the first press once the part is there places the note.
 * Once loaded, `ChartNotesHost` (rendered as `overlay`) runs the notes' hook and hands its functions here through a ref;
 * `draw` changes with theirs, so a chart that redraws on `draw` shows its notes as they change. `figure` uses the host's,
 * or, for an export built before the host has rendered (the exports load the part first), the part's `figureNotes`.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { DisplayItem, DisplayList } from '../../lib/plotter/scene/list';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import type { ResultsKind, ResultsSeries } from '../../lib/inl/chart/results';
import type { ChartPanel, ChartStyle, ChartTrace } from '../../lib/inl/plot/frame';
import type { MarkerSource } from '../../lib/inl/plot/annotate';
import type { PlotWords } from '../../lib/inl/plot/plotState';
import { usePart } from './lazyPart';
import { NOTES } from './notesPart';
import { dropNoteCaps, notesFor, setNoteCaps, setOrphans, useNotes } from './plotNotes';
import { getTool, noteTool, subscribeViews } from './plotViews';

/** A results chart's data for its marker source, made in the part (noteSources.ts' `resultsSource`). */
export interface ResultsNoteSource {
  kind: ResultsKind;
  series: ResultsSeries;
  colour: string;
  style?: ChartStyle | null;
  compare?: { series: ResultsSeries } | null;
}

/** What a chart hands over each frame: its panels as drawn, theme, marker source (or its data), traces and looks, the value unit. */
export interface NoteDraw {
  panels: readonly ChartPanel[];
  th: ChartTheme;
  source?: MarkerSource | null;
  results?: ResultsNoteSource;
  traces?: readonly ChartTrace[];
  style?: ChartStyle;
  unit?: string;
}

export interface ChartNotesOptions {
  key: string;
  wrap: RefObject<HTMLElement | null>;
  /** Whether the chart has codes to pin markers to. */
  markers: boolean;
  redraw?: () => void;
  legendSkip?: (px: number, py: number) => boolean;
  /** The overlay (editor, popover, orphans' line) hidden, its state kept: a More ▾ chart is shown in the box's place. */
  quiet?: boolean;
}

/** What the part's host hands over after each render. */
export interface NotesImpl {
  draw(d: NoteDraw): DisplayItem[];
  figure(list: DisplayList, d: NoteDraw): DisplayList;
  skip(px: number, py: number): boolean;
}

export interface ChartNotes extends NotesImpl {
  /** The notes' items over a chart just built (after its list, before its legend), with the selection's handles. */
  draw(d: NoteDraw): DisplayItem[];
  /** An export's list with the notes as on screen (no selection). */
  figure(list: DisplayList, d: NoteDraw): DisplayList;
  /** Whether a point on the box is on a note (the view hook leaves such a press alone). */
  skip(px: number, py: number): boolean;
  /** The part's host: the editor, the popover and the orphans' line, rendered beside the chart box. */
  overlay: ReactNode;
}

/** Whether a results chart has codes to pin markers to (the DNL histogram has none). */
export const resultsMarkers = (kind: ResultsKind): boolean => kind !== 'hist';

/** The unit of a results chart's marker labels. */
export const resultsUnit = (kind: ResultsKind): string => (kind === 'transfer' ? 'V' : kind === 'hist' ? '' : 'LSB');

const NO_ITEMS: DisplayItem[] = [];
/** Whether a press is on a control in the chart box (left to it). */
export const onControl = (t: EventTarget | null) => t instanceof Element && !!t.closest('button,input,select,textarea,a,[role=button]');

export function useChartNotes(opts: ChartNotesOptions): ChartNotes {
  const { t } = useI18n();
  const { key, markers } = opts;
  const o = useRef(opts);
  o.current = opts;
  const tr = useRef(t);
  tr.current = t;
  const has = useNotes(key).length > 0;
  const toolOn = useSyncExternalStore(subscribeViews, () => noteTool(getTool()), () => false);
  const { mod } = usePart(NOTES, has || toolOn);

  useEffect(() => {
    setNoteCaps(key, { markers });
  }, [key, markers]);
  useEffect(() => () => {
    dropNoteCaps(key);
    setOrphans(key, []);
  }, [key]);

  // A press with a note tool before the part is there: nothing (the chart's own pick and drag left alone too).
  useEffect(() => {
    const el = o.current.wrap.current;
    if (mod || !toolOn || !el) return undefined;
    const hold = (e: PointerEvent | MouseEvent) => {
      if (e.button !== 0 || onControl(e.target)) return;
      const r = el.getBoundingClientRect();
      if (o.current.legendSkip?.(e.clientX - r.left, e.clientY - r.top)) return;
      e.stopPropagation();
      e.preventDefault();
    };
    const cap = { capture: true };
    el.addEventListener('pointerdown', hold, cap);
    el.addEventListener('click', hold, cap);
    return () => {
      el.removeEventListener('pointerdown', hold, cap);
      el.removeEventListener('click', hold, cap);
    };
  }, [mod, toolOn]);

  const sink = useRef<NotesImpl | null>(null);
  const [ver, setVer] = useState(0);
  const changed = useCallback(() => setVer((v) => v + 1), []);
  // A new function each time the host's changes, so the chart's drawing effect runs again.
  const draw = useMemo(() => {
    void ver;
    return (d: NoteDraw): DisplayItem[] => sink.current?.draw(d) ?? NO_ITEMS;
  }, [ver]);
  const figure = useCallback((list: DisplayList, d: NoteDraw): DisplayList => {
    if (sink.current) return sink.current.figure(list, d);
    const m = NOTES.mod;
    return m ? m.figureNotes(list, notesFor(o.current.key), d, tr.current as PlotWords) : list;
  }, []);
  const skip = useCallback((px: number, py: number): boolean => sink.current?.skip(px, py) ?? false, []);
  const Host = mod?.ChartNotesHost;
  const overlay = Host ? <Host opts={opts} sink={sink} changed={changed} /> : null;
  return { draw, figure, skip, overlay };
}
