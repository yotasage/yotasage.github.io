// U3c (ux.md §5): the visitor's pinned markers on the plot, outside React. The figure draws them (view.pinned, through
// ./usePlotScene); this controller pins, selects and removes them:
// - M pins a marker at the hover's point (its peak snap, Alt the bin under the pointer), or with no pointer on the plot
//   at the active cursor; a click on a hover badge pins one there too (./usePlotHover keeps the point while the pointer
//   is on a badge). Each pin is one undo entry (the store's `pinMarker`), and the new marker is selected.
// - A click on a pinned marker selects it (a ring in the `fft-pins` overlay, its row in the dock's Markers tab), a
//   click elsewhere on the plot clears the selection; Delete removes the selected marker (one undo entry) before the
//   active cursor (./usePlotCursors leaves Delete to this controller while a marker is selected).
// The selection is the page's (./pageMarks), not the document's: it is neither saved nor undone.
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import type { PinnedPlace, ViewScene } from '../../lib/fft/plot/scene';
import { marksOn } from '../../lib/fft/state/marks';
import { keysOff, useStore } from './fftStore';
import { pageMarks } from './pageMarks';
import { gridOf, type CursorSource } from './usePlotCursors';
import type { PlotHover } from './usePlotHover';

export interface PlotMarkers {
  overlayRef: (el: HTMLDivElement | null) => void;
  /** Places the selection ring on `scene` (each scene drawn: React's or a gesture's frame). */
  draw: (scene: ViewScene | null) => void;
}

/** A press that moves less than this (CSS px) before its release is a click. */
const CLICK_PX = 4;

export function usePlotMarkers(src: RefObject<CursorSource>, canvasRef: RefObject<HTMLCanvasElement | null>, hover: PlotHover): PlotMarkers {
  const store = useStore();
  const marks = pageMarks(store);
  const overlay = useRef<HTMLDivElement | null>(null);
  const scene = useRef<ViewScene | null>(null);
  const places = useRef<PinnedPlace[]>([]);

  const redraw = () => {
    const o = overlay.current;
    if (!o) return;
    const s = src.current;
    const sc = scene.current;
    places.current = s.mod && sc && s.on ? s.mod.pinnedPlaces(sc) : [];
    o.dataset.pins = places.current.map((p) => `${p.id}|${p.px.toFixed(1)}|${p.py.toFixed(1)}`).join(';');
    const ring = o.firstElementChild as HTMLElement | null;
    const id = marks.selected.get();
    const at = id ? places.current.find((p) => p.id === id) : undefined;
    o.dataset.selected = id ?? '';
    if (!ring) return;
    ring.hidden = !at;
    if (at) ring.style.transform = `translate(${at.px}px, ${at.py}px)`;
  };

  /** Pins a marker at `bin` of the shown result's grid and selects it (none when one is there or 64 are pinned). */
  const pinAt = (bin: number) => {
    const g = gridOf(src.current.result);
    store.dispatch({ type: 'pinMarker', bin, grid: g });
    const doc = store.getState().history.present;
    const m = marksOn(doc, g).markers.find((x) => x.bin === bin);
    if (m) marks.selected.set(m.id);
  };

  /** M: the hover's point, else the active cursor. */
  const pinHere = (): boolean => {
    const s = src.current;
    const g = gridOf(s.result);
    const h = hover.point();
    if (h) {
      pinAt(Math.max(0, Math.min(g.bins - 1, Math.round(h.x / g.df))));
      return true;
    }
    const c = marksOn(store.getState().history.present, g).cursors;
    const k = c[c.active];
    if (k === undefined) return false;
    pinAt(k);
    return true;
  };

  const removeSelected = (): boolean => {
    const id = marks.selected.get();
    if (!id) return false;
    marks.selected.set(null);
    store.dispatch({ type: 'removeMarker', id });
    return true;
  };

  const fns = useRef({ redraw, pinAt, pinHere, removeSelected });
  fns.current = { redraw, pinAt, pinHere, removeSelected };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || keysOff(e.target)) return;
      if (e.key === 'Delete' && !e.shiftKey && !e.altKey) {
        if (fns.current.removeSelected()) e.preventDefault();
        return;
      }
      if (e.repeat || e.shiftKey || (e.key.toLowerCase() !== 'm' && e.code !== 'KeyM')) return;
      const s = src.current;
      if (!s.on || !s.mod || !scene.current) return;
      if (fns.current.pinHere()) e.preventDefault();
    };
    // A click (a press that hardly moved): on a hover badge it pins, on a pinned marker it selects, elsewhere on the
    // plot it clears the selection.
    let down: { x: number; y: number } | null = null;
    const local = (e: MouseEvent, c: HTMLCanvasElement) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onDown = (e: PointerEvent) => {
      const c = canvasRef.current;
      down = c && e.button === 0 ? local(e, c) : null;
      // U8c-2: a press on a callout (labelMarks.ts `labelGrip`, which marks it after this) has no click here.
      if (c) delete c.dataset.labelPress;
    };
    const onClick = (e: MouseEvent) => {
      const c = canvasRef.current;
      const s = src.current;
      if (!c || !down || !s.on || !s.mod || c.dataset.labelPress) return;
      const p = local(e, c);
      const moved = Math.hypot(p.x - down.x, p.y - down.y);
      down = null;
      if (moved > CLICK_PX) return;
      const h = hover.point();
      if (h && hover.badgeAt(p.x, p.y)) {
        const g = gridOf(s.result);
        fns.current.pinAt(Math.max(0, Math.min(g.bins - 1, Math.round(h.x / g.df))));
        return;
      }
      marks.selected.set(s.mod.pinnedAt(places.current, p.x, p.y));
    };
    // The selection goes with its marker (removed, undone, a reload); every change of it redraws the ring.
    const unsubscribe = store.subscribe(() => {
      const id = marks.selected.get();
      if (id && !store.getState().history.present.markers.some((m) => m.id === id)) marks.selected.set(null);
    });
    const unSel = marks.selected.subscribe(() => fns.current.redraw());
    const canvas = canvasRef.current;
    document.addEventListener('keydown', onKey);
    canvas?.addEventListener('pointerdown', onDown);
    canvas?.addEventListener('click', onClick);
    return () => {
      unsubscribe();
      unSel();
      document.removeEventListener('keydown', onKey);
      canvas?.removeEventListener('pointerdown', onDown);
      canvas?.removeEventListener('click', onClick);
    };
    // The refs read live values; the listeners are added once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    }),
    // `draw` and the overlay's ref read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
}
