// U3b (ux.md §5, §8): cursors A and B on the plot, outside React. The document holds them (U3a: bins of its bin grid,
// lib/fft/state/marks.ts); this controller shows them on the views with a frequency axis (Spectrum, Integrated noise)
// at the shown result's bins (`marksOn`: the same frequency on a new grid), drawn into an overlay of plain elements by
// direct DOM writes: the two lines, the band between them, the points on the trace and the badges (the plotter's look,
// lib/fft/plot/cursorMarks.ts). It redraws on every drawn scene (PlotStage's `marks`, also each frame of a gesture) and
// on every change of the cursors in the store (a subscription), so a drag renders no React tree; the numbers are
// CursorReadout's (./CursorReadout.tsx), which reads the same store.
//
// Keys (X2b-1a: through the page's router, ./useFftKeys.ts, but the arrows): C places A and Shift+C places B at the hover's
// point (its peak snap, or with Alt held, Alt+C, the bin under the pointer), or at the middle of the view with no pointer on the
// plot; P moves the active cursor to the highest peak in view, N to the next lower peak and Shift+N to the next higher
// (the worker's peak search, newest wins); Delete removes the active cursor (Escape clears nothing); the arrow keys move
// it by one bin (Shift: ten) while the plot has the focus, a held key being one undo entry. A press on a line (within
// CURSOR_GRIP_PX) drags it (./usePlotPointer: before any pan or box, only there), one undo entry; the pointer over a line
// shows the resize cursor.
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import type { AnalysisResult } from '../../lib/fft/types';
import type { FftView, FigureWords } from '../../lib/fft/plot/figureParts';
import type { CursorMarks, ViewScene } from '../../lib/fft/plot/scene';
import type { SiteShade } from '../../lib/plotter/types';
import type { BinGrid, CursorsDoc } from '../../lib/fft/state/doc';
import { marksOn, type CursorId } from '../../lib/fft/state/marks';
import { peakAsync } from '../../lib/fft/worker/client';
import type { PeakDirection } from '../../lib/fft/cursors';
import type { RunKeyId } from '../../lib/fft/keys';
import { useStore } from './fftStore';
import { useKeyActions, type KeyAction } from './useFftKeys';
import type { Scene } from './useScene';
import type { PlotHover } from './usePlotHover';

/** What the cursors read, renewed by PlotStage every render. */
export interface CursorSource {
  mod: Scene | null;
  result: AnalysisResult;
  view: FftView;
  words: FigureWords;
  shade: SiteShade;
  /** The view has a frequency axis (Spectrum, Integrated noise): the cursors are shown and the keys act. */
  on: boolean;
}

/** A drag of a cursor's line (./usePlotPointer calls it before a pan or a box). */
export interface CursorGrip {
  hit: (x: number, y: number) => CursorId | null;
  start: (which: CursorId) => void;
  move: (x: number) => void;
  end: (cancelled: boolean) => void;
}

export interface PlotCursors {
  overlayRef: (el: HTMLDivElement | null) => void;
  /** Draws the cursors on `scene` (each scene drawn: React's or a gesture's frame). */
  draw: (scene: ViewScene | null) => void;
  grip: RefObject<CursorGrip>;
  /**
   * U5b-1: places `which` at (`x`, `y`) in canvas px with the hover's peak snap (as C does at the pointer), one undo
   * entry; false when this view shows no cursors or there is no point there.
   */
  placeAtPx: (which: CursorId, x: number, y: number) => boolean;
  /** X2b-1a: Delete's last part: clears the active cursor on a view with cursors; false when there was none. */
  del: () => boolean;
}

/** The shown result's bin grid (the analysed spectrum's: DFT or Welch, also under a zoom FFT's view). */
export const gridOf = (r: AnalysisResult): BinGrid => ({ df: r.spectrum.df, bins: r.spectrum.power.length });

const STEP_KEYS = new Set(['ArrowLeft', 'ArrowRight']);

export function usePlotCursors(src: RefObject<CursorSource>, canvasRef: RefObject<HTMLCanvasElement | null>, hover: PlotHover): PlotCursors {
  const store = useStore();
  const overlay = useRef<HTMLDivElement | null>(null);
  const scene = useRef<ViewScene | null>(null);
  const marks = useRef<CursorMarks | null>(null);
  const dragging = useRef<CursorId | null>(null);
  const stepping = useRef(false);
  const peakSeq = useRef(0);

  const grid = () => gridOf(src.current.result);
  const place = (): CursorsDoc => marksOn(store.getState().history.present, grid()).cursors;
  const setCursor = (which: CursorId, bin: number | null) => store.dispatch({ type: 'cursor', which, bin, grid: grid() });

  const hide = (o: HTMLDivElement) => {
    marks.current = null;
    o.hidden = true;
    o.dataset.a = '';
    o.dataset.b = '';
    o.dataset.badges = '';
  };

  const redraw = () => {
    const o = overlay.current;
    if (!o) return;
    const s = src.current;
    const sc = scene.current;
    const c = place();
    if (!s.mod || !sc || !s.on || (c.a === undefined && c.b === undefined)) {
      hide(o);
      return;
    }
    const mod = s.mod;
    const m = mod.cursorMarks(sc, s.result, s.view, s.words, s.shade, c, s.result.spectrum.df, mod.badgeMeasure);
    marks.current = m;
    const [band, la, lb, da, db, ...slots] = Array.from(o.children) as HTMLElement[];
    o.hidden = false;
    if (m.band) {
      band.hidden = false;
      band.style.transform = `translate(${m.band.x0}px, ${m.area.y}px)`;
      band.style.width = `${m.band.x1 - m.band.x0}px`;
      band.style.height = `${m.area.height}px`;
    } else band.hidden = true;
    for (const [w, line, dot] of [['a', la, da], ['b', lb, db]] as const) {
      const l = m.lines.find((x) => x.which === w);
      line.hidden = !l?.inView;
      dot.hidden = !l?.inView || l.py === null;
      o.dataset[w] = l ? String(l.bin) : '';
      o.dataset[`p${w}`] = l?.inView ? l.px.toFixed(2) : '';
      if (!l?.inView) continue;
      line.style.transform = `translate(${l.px}px, ${m.area.y}px)`;
      line.style.height = `${m.area.height}px`;
      line.style.color = l.colour;
      line.dataset.active = l.active ? '1' : '0';
      if (l.py !== null) {
        dot.style.transform = `translate(${l.px}px, ${l.py}px)`;
        dot.style.color = l.colour;
      }
    }
    slots.forEach((el, i) => {
      const b = m.badges[i];
      el.hidden = !b;
      if (!b) return;
      if (!el.style.font) el.style.font = mod.BADGE_FONT;
      el.textContent = b.text;
      el.style.transform = `translate(${b.x}px, ${b.y}px)`;
      el.style.width = `${b.w}px`;
      el.style.background = b.bg;
      el.style.color = b.fg;
    });
    o.dataset.active = c.active;
    o.dataset.band = m.band ? `${m.band.x0.toFixed(1)},${m.band.x1.toFixed(1)}` : '';
    o.dataset.badges = m.badges.map((b) => [b.axis, b.of, b.text, b.x.toFixed(1), b.y.toFixed(1), b.w.toFixed(1), b.bg].join('|')).join(';');
  };

  /** P, N, Shift+N: the worker's peak search; a newer press or a new result drops an older answer. */
  const seek = (dir: PeakDirection) => {
    const s = src.current;
    const sc = scene.current;
    if (!s.mod || !sc) return;
    const g = grid();
    const c = place();
    const which = c.active;
    const from = c[which];
    const top = dir === 'top' || from === undefined;
    const range = top ? s.mod.binsInView(sc, g.df, g.bins) : null;
    if (top && !range) return;
    const req = ++peakSeq.current;
    const r0 = s.result;
    peakAsync('main', top ? 'top' : dir, top ? null : from, range?.[0] ?? null, range?.[1] ?? null)
      .then((p) => {
        if (req !== peakSeq.current || src.current.result !== r0 || p.bin === null) return;
        store.dispatch({ type: 'cursor', which, bin: p.bin, grid: gridOf(r0) });
      })
      .catch(() => {
        /* no result on the panel yet, or a newer analysis replaced it: nothing to move */
      });
  };

  /** C and Shift+C: at the hover's point, else the middle of the view. */
  const placeAt = (which: CursorId) => {
    const s = src.current;
    const sc = scene.current;
    if (!s.mod || !sc) return;
    const g = grid();
    const h = hover.point();
    const k = h ? Math.max(0, Math.min(g.bins - 1, Math.round(h.x / g.df))) : s.mod.binAtPx(sc, sc.sub.x + sc.sub.width / 2, g.df, g.bins);
    setCursor(which, k);
  };

  const placeAtPx = (which: CursorId, x: number, y: number) => {
    const s = src.current;
    if (!s.on || !s.mod || !scene.current) return false;
    const h = hover.pointAt(x, y);
    if (!h) return false;
    const g = grid();
    fns.current.endStep();
    setCursor(which, Math.max(0, Math.min(g.bins - 1, Math.round(h.x / g.df))));
    return true;
  };

  const endStep = () => {
    if (!stepping.current) return;
    stepping.current = false;
    store.dispatch({ type: 'commit' });
  };

  /** The view shows cursors (a frequency axis, a scene): their keys act. */
  const on = () => !!(src.current.on && scene.current && src.current.mod);
  const del = () => {
    const cur = place();
    if (!on() || cur[cur.active] === undefined) return false;
    setCursor(cur.active, null);
    return true;
  };

  // The latest functions for the listeners, which are added once.
  const fns = useRef({ redraw, seek, placeAt, endStep, placeAtPx, del, on });
  fns.current = { redraw, seek, placeAt, endStep, placeAtPx, del, on };

  // X2b-1a: C, Shift+C, P, N, Shift+N and Delete are rows of lib/fft/keys.ts run by the page's router (./useFftKeys.ts),
  // only on a view with cursors; `del` (Delete, after a selected note and a selected marker: PlotStage) clears the active one.
  const live = (f: () => void): KeyAction => () => (on() ? f() : false);
  const acts: Partial<Record<RunKeyId, KeyAction>> = {};
  for (const w of ['a', 'b'] as const) acts[`cursor.${w}`] = live(() => fns.current.placeAt(w));
  for (const d of ['top', 'lower', 'higher'] as const) acts[`peak.${d}`] = live(() => fns.current.seek(d));
  useKeyActions(acts);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The arrows on the focused plot (listed-only rows of the key table; the plot is inert under Theory and the meter).
      const k = e.key;
      const c = canvasRef.current;
      if (!STEP_KEYS.has(k) || e.ctrlKey || e.metaKey || e.altKey || !c || document.activeElement !== c || dragging.current || !fns.current.on()) return;
      e.preventDefault();
      const cur = place();
      const bin = cur[cur.active];
      if (bin === undefined) return;
      const g = grid();
      const next = Math.max(0, Math.min(g.bins - 1, bin + (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1)));
      if (!stepping.current) {
        stepping.current = true;
        store.dispatch({ type: 'begin' });
      }
      setCursor(cur.active, next);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (STEP_KEYS.has(e.key)) fns.current.endStep();
    };
    const onBlur = () => fns.current.endStep();
    // The pointer over a line shows the resize cursor (a stylesheet rule on data-grip wins over the tools' cursor).
    const onMove = (e: MouseEvent) => {
      const c = canvasRef.current;
      if (!c || dragging.current) return;
      const r = c.getBoundingClientRect();
      const on = !e.buttons && src.current.on && !!src.current.mod?.cursorAt(marks.current, e.clientX - r.left, e.clientY - r.top);
      if (on) c.dataset.grip = '1';
      else delete c.dataset.grip;
    };
    // Every change of the cursors (a key, a drag step, undo, a reload) redraws them, outside React.
    let lastDoc = store.getState().history.present;
    const unsubscribe = store.subscribe(() => {
      const d = store.getState().history.present;
      if (d.cursors === lastDoc.cursors && d.binGrid === lastDoc.binGrid) {
        lastDoc = d;
        return;
      }
      lastDoc = d;
      fns.current.redraw();
    });
    const canvas = canvasRef.current;
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas?.addEventListener('blur', onBlur);
    canvas?.addEventListener('mousemove', onMove);
    return () => {
      unsubscribe();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas?.removeEventListener('blur', onBlur);
      canvas?.removeEventListener('mousemove', onMove);
    };
    // The refs read live values; the listeners are added once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grip = useRef<CursorGrip>(null as unknown as CursorGrip);
  grip.current = {
    hit: (x, y) => (src.current.on && src.current.mod ? src.current.mod.cursorAt(marks.current, x, y) : null),
    start: (which) => {
      fns.current.endStep();
      dragging.current = which;
      const c = canvasRef.current;
      if (c) c.dataset.grip = '1';
      store.dispatch({ type: 'begin' });
      // A press on a line makes it the active one (the same bin: no move).
      const bin = place()[which];
      if (bin !== undefined) setCursor(which, bin);
    },
    move: (x) => {
      const which = dragging.current;
      const sc = scene.current;
      const mod = src.current.mod;
      if (!which || !sc || !mod) return;
      const g = grid();
      const k = mod.binAtPx(sc, x, g.df, g.bins);
      if (k !== place()[which]) setCursor(which, k);
    },
    end: (cancelled) => {
      if (!dragging.current) return;
      dragging.current = null;
      store.dispatch({ type: cancelled ? 'cancel' : 'commit' });
    },
  };

  return useMemo(
    () => ({
      overlayRef: (el: HTMLDivElement | null) => {
        overlay.current = el;
        if (el) fns.current.redraw();
      },
      draw: (s: ViewScene | null) => {
        scene.current = s;
        fns.current.redraw();
      },
      grip,
      placeAtPx: (which: CursorId, x: number, y: number) => fns.current.placeAtPx(which, x, y),
      del: () => fns.current.del(),
    }),
    // `draw` and the overlay's ref read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
}
