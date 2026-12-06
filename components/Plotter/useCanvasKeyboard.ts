/**
 * The plot by keyboard (U6a, ux.md §11, D31). The canvas is one tab stop; while it has the focus Tab and Shift+Tab
 * walk its items (canvasItems of lib/plotter/canvasKeys.ts: cursors, markers, text boxes and arrows, regions) and the
 * focus leaves after the last; Enter or F2 edits a text box's, arrow's or marker's text in place (X3b), Enter opens
 * other items in the Inspector; arrow keys move the selected item one pixel step
 * (Shift: ten): a cursor as its drag does (not undoable, D3), a marker, text box, arrow or region as one undo entry per
 * burst of keys (committed on key release or blur); with nothing selected Left/Right pan and + / − zoom in X (the
 * zoom history's nudge). Delete and Escape stay with the stage's key handler. The text alternative (figure, traces and
 * their ranges, the keys) is written into a hidden element the canvas is described by, at most twice a second; the
 * live region (polite) gets the selected item and the A/B readout at most once a second. lib/plotter/canvasKeys.ts is
 * its own chunk (B-JS), loaded when the page is idle after the first frame, on focus, or on the first selection.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MutableRefObject } from 'react';
import type * as CanvasKeys from '../../lib/plotter/canvasKeys';
import type { PlotLayout } from '../../lib/plotter/layout';
import type { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { gestureLabel } from '../../lib/plotter/undoLabels';
import type { DragSink } from './usePlotterSession';

interface Options {
  layoutRef: MutableRefObject<PlotLayout<PageTrace> | null>;
  figure: FigureConfig;
  cursors: CursorState;
  selectedItem: SelectedCanvasItem | null;
  xUnit: string;
  drag: DragSink;
  t: (key: string, params?: Record<string, string | number>) => string;
  onSelectItem: (item: SelectedCanvasItem | null) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onInspect: () => void;
  /** X3b: opens the inline editor on a text box, arrow or marker; false for items without text. */
  onEditText: (item: SelectedCanvasItem) => boolean;
}

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const DRAG_KIND = { marker: 'markerPin', annotation: 'annotBody', span: 'spanBody' } as const;
/** The live region changes at most this often (ux.md §11). */
const LIVE_MS = 1000;
const SUMMARY_MS = 500;

let keysModule: Promise<typeof CanvasKeys> | null = null;
let keysLoaded: typeof CanvasKeys | null = null;
function loadKeys(): Promise<typeof CanvasKeys> {
  // @ts-expect-error TS2835: with "module": "node16" our own files want an extension in import() (CLAUDE.md).
  keysModule ??= (import('../../lib/plotter/canvasKeys') as Promise<typeof CanvasKeys>).then((m) => (keysLoaded = m));
  return keysModule;
}

export function useCanvasKeyboard(o: Options) {
  const opts = useRef(o);
  opts.current = o;
  const gesture = useRef(false);
  const fresh = useRef(false);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const liveRef = useRef<HTMLDivElement | null>(null);

  const endBurst = useCallback(() => {
    if (!gesture.current) return;
    gesture.current = false;
    opts.current.drag.commit();
  }, []);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLCanvasElement>) => {
    const c = opts.current;
    const K = keysLoaded;
    if (!K) { void loadKeys(); return; }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const { canvasItems, nextCanvasItem, nudgeCanvasItem, viewKeyLimits } = K;
    const layout = c.layoutRef.current;
    if (e.key === 'Tab') {
      const items = canvasItems(c.figure, c.cursors, layout);
      // Entering the plot starts from its first item (Shift+Tab: its last), whatever was selected before.
      const next = fresh.current ? (e.shiftKey ? items[items.length - 1] : items[0]) : nextCanvasItem(items, c.selectedItem, e.shiftKey);
      fresh.current = false;
      if (next === undefined) return;
      e.preventDefault();
      endBurst();
      c.onSelectItem(next);
      return;
    }
    fresh.current = false;
    if ((e.key === 'Enter' || e.key === 'F2') && c.selectedItem) {
      e.preventDefault();
      endBurst();
      // Enter and F2 edit a text box's, arrow's or marker's text in place (X3b); Enter opens other items in the Inspector.
      if (!c.onEditText(c.selectedItem) && e.key === 'Enter') c.onInspect();
      return;
    }
    const dir = ARROWS[e.key];
    if (dir && c.selectedItem) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const p = nudgeCanvasItem(c.selectedItem, dir[0] * step, dir[1] * step, c.figure, c.cursors, layout);
      if (!p) return;
      if ('cursors' in p) {
        c.onUpdateCursors(p.cursors);
        return;
      }
      if (!gesture.current && c.selectedItem.kind !== 'cursor') {
        const label = gestureLabel(DRAG_KIND[c.selectedItem.kind], c.selectedItem.id, c.figure);
        if (!label) return;
        c.drag.begin(label);
        gesture.current = true;
      }
      c.drag.update(p.figure);
      return;
    }
    if (!c.selectedItem && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { // + and - are the page's keys (X3a)
      const lim = viewKeyLimits(e.key, e.shiftKey, layout);
      if (lim) {
        e.preventDefault();
        c.drag.nudge({ xLim: lim });
      }
    }
  }, [endBurst]);

  const onKeyUp = useCallback((e: KeyboardEvent<HTMLCanvasElement>) => {
    if (ARROWS[e.key]) endBurst();
  }, [endBurst]);
  const onFocus = useCallback(() => { fresh.current = true; void loadKeys(); }, []);
  const onBlur = useCallback(() => { fresh.current = false; endBurst(); }, [endBurst]);

  // --- the text alternative: rewritten from the layout the presenter last drew ---
  const summaryTimer = useRef(0);
  const writeSummary = useCallback((K: typeof CanvasKeys) => {
    const c = opts.current;
    const layout = c.layoutRef.current;
    const text = K.canvasSummary(layout, c.xUnit, K.canvasItems(c.figure, c.cursors, layout).length, c.t);
    if (summaryRef.current && summaryRef.current.textContent !== text) summaryRef.current.textContent = text;
  }, []);
  const refreshSummary = useCallback(() => {
    if (summaryTimer.current) return;
    summaryTimer.current = window.setTimeout(() => {
      summaryTimer.current = 0;
      if (keysLoaded) writeSummary(keysLoaded);
      else if (!keysModule) {
        const idle = (cb: () => void) => (typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(cb) : window.setTimeout(cb, 200));
        idle(() => void loadKeys().then(writeSummary));
      }
    }, SUMMARY_MS);
  }, [writeSummary]);

  // --- the live region: the selection and the A/B readout, at most one change per LIVE_MS ---
  const lastAt = useRef(-LIVE_MS);
  const lastText = useRef('');
  const liveTimer = useRef(0);
  const [liveTick, setLiveTick] = useState(0);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    if (liveTimer.current) return;
    const wait = Math.max(0, LIVE_MS - (performance.now() - lastAt.current));
    liveTimer.current = window.setTimeout(() => {
      liveTimer.current = 0;
      const K = keysLoaded;
      if (!K) { void loadKeys().then(() => setLiveTick((n) => n + 1)); return; }
      const c = opts.current;
      const text = K.canvasReadout(c.selectedItem, c.figure, c.cursors, c.layoutRef.current, c.xUnit, c.t);
      if (text === lastText.current) return;
      lastText.current = text;
      lastAt.current = performance.now();
      if (liveRef.current) liveRef.current.textContent = text;
    }, wait);
  }, [o.selectedItem, o.cursors, o.figure.markers, o.figure.annotations, o.figure.spans, o.xUnit, liveTick]);

  useEffect(() => () => {
    window.clearTimeout(summaryTimer.current);
    window.clearTimeout(liveTimer.current);
  }, []);

  /** Back from the inline editor by key (X3b): the focus returns with the selection kept, so Tab goes on from it. */
  const refocus = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    el.focus({ preventScroll: true });
    fresh.current = false;
  }, []);

  return { onKeyDown, onKeyUp, onFocus, onBlur, refocus, refreshSummary, summaryRef, liveRef };
}
