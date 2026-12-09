// U2b-2 (P14, P13, E28, ux.md §4): the plot's hover outside React. A pointer move never sets React state: this
// controller listens on the canvas itself, reads the point through the scene chunk (`sceneHover`: the peak snap on the
// spectrum, the exact bin with Alt held), and writes the crosshair, the point's marker and the axis badges (the plotter's
// look, `hoverBadges`) into an overlay of plain elements, and the readout on the status line, by direct DOM writes. Only
// mouse moves are read (the harness's B-HOVER sends `mousemove`), and mouse events the browser makes after a touch are
// left out. On touch a tap (one finger, still, short) shows the readout and badges at that point until the next tap
// (elsewhere on the plot it moves there; off the plot it goes); U5b-1: one finger dragged with the Pointer tool (no
// pan, box or cursor drag running) moves the readout with it, and a long press (./usePlotTouch) takes the finger
// (`cancelTap`: no readout at its end). The hover hides while a gesture moves the view and
// comes back with the drawn scene (`refresh`). U3c: the pointer moved onto a badge keeps the point (the canvas shows a
// pointer and a tooltip), so a click there pins a marker (./usePlotMarkers).
import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import type { AnalysisResult } from '../../lib/fft/types';
import type { FftView, FigureWords } from '../../lib/fft/plot/figureParts';
import type { SceneHover, ViewScene } from '../../lib/fft/plot/scene';
import { LONG_PRESS_MS, TOUCH_SLOP_PX } from '../../lib/plotter/touch';
import type { SiteShade } from '../../lib/plotter/types';
import type { Scene } from './useScene';

/** What the hover reads, renewed by PlotStage every render. */
export interface HoverSource {
  mod: Scene | null;
  scene: ViewScene | null;
  result: AnalysisResult;
  view: FftView;
  words: FigureWords;
  shade: SiteShade;
  /** True while a gesture moves the view. */
  busy: () => boolean;
  text: { empty: string; peak: string; bin: string; pin: string };
}

export interface PlotHover {
  /** Callback refs for the readout (on the status line) and the overlay (over the canvas). */
  readoutRef: (el: HTMLDivElement | null) => void;
  overlayRef: (el: HTMLDivElement | null) => void;
  /** Hides it (a gesture starts, the tab changes); the pointer's place is kept for `refresh`. */
  clear: () => void;
  /** After a new scene is drawn: reads again where the pointer (or the last tap) is. */
  refresh: () => void;
  /** U3b: the point shown now (the peak snap, or the bin under the pointer with Alt), null off the plot: C places there. */
  point: () => SceneHover | null;
  /** U3c: (`x`, `y`) in canvas px lies on one of the shown badges (a click there pins a marker at the point). */
  badgeAt: (x: number, y: number) => boolean;
  /** U5b-1: the point the hover would read at (`x`, `y`) in canvas px (the peak snap), without showing it. */
  pointAt: (x: number, y: number) => SceneHover | null;
  /** U5b-1: the finger down now is no tap (a long press took it): no readout at its end, no drag of the readout. */
  cancelTap: () => void;
}

/** Mouse events this soon after a touch are the browser's compatibility events. */
const TOUCH_QUIET_MS = 800;
const TAP_MOVE_PX = TOUCH_SLOP_PX;
/** U5b-1: a press held this long is a long press (./usePlotTouch), never a tap. */
const TAP_MS = LONG_PRESS_MS;
/** U3c: how far around a badge (CSS px) the pointer still holds the point. */
const BADGE_SLACK = 4;

export function usePlotHover(src: RefObject<HoverSource>, canvasRef: RefObject<HTMLCanvasElement | null>): PlotHover {
  const readout = useRef<HTMLDivElement | null>(null);
  const overlay = useRef<HTMLDivElement | null>(null);
  const pos = useRef<{ x: number; y: number } | null>(null);
  const over = useRef(false);
  const sticky = useRef(false);
  const alt = useRef(false);
  const touchAt = useRef(-Infinity);
  const touches = useRef(new Set<number>());
  const tap = useRef<{ id: number; x: number; y: number; t: number; scrub: boolean } | null>(null);
  const shown = useRef<SceneHover | null>(null);
  // U3c: the shown badges' boxes (canvas px), so the pointer can go onto one and click it.
  const rects = useRef<{ x: number; y: number; w: number; h: number }[]>([]);

  const writeReadout = (h: SceneHover | null) => {
    const el = readout.current;
    const s = src.current;
    if (!el) return;
    if (!h || !s.mod) {
      el.textContent = s.text.empty;
      delete el.dataset.x;
      delete el.dataset.bin;
      delete el.dataset.snap;
      return;
    }
    const snap = h.snap ? `   · ${h.snap === 'peak' ? s.text.peak : s.text.bin}` : '';
    el.textContent = `x = ${s.mod.hoverXText(h)}   y = ${s.mod.hoverYText(h)}`.trimEnd() + snap;
    el.dataset.x = String(h.x);
    el.dataset.bin = String(h.index);
    if (h.snap) el.dataset.snap = h.snap;
    else delete el.dataset.snap;
  };

  const draw = (h: SceneHover | null) => {
    shown.current = h;
    writeReadout(h);
    const o = overlay.current;
    const mod = src.current.mod;
    if (!o) return;
    if (!h || !mod) {
      rects.current = [];
      o.hidden = true;
      o.dataset.badges = '';
      return;
    }
    const [v, hz, dot, bx, by] = Array.from(o.children) as HTMLElement[];
    o.hidden = false;
    v.style.transform = `translate(${h.px}px, ${h.area.y}px)`;
    v.style.height = `${h.area.height}px`;
    v.style.color = h.ink;
    hz.style.transform = `translate(${h.area.x}px, ${h.py}px)`;
    hz.style.width = `${h.area.width}px`;
    hz.style.color = h.ink;
    dot.style.transform = `translate(${h.px}px, ${h.py}px)`;
    dot.style.color = h.dot;
    dot.dataset.snap = h.snap ?? '';
    const badges = mod.hoverBadges(h, mod.badgeMeasure);
    [bx, by].forEach((el, i) => {
      const b = badges[i];
      if (!el.style.font) el.style.font = mod.BADGE_FONT;
      el.textContent = b.text;
      el.style.transform = `translate(${b.x}px, ${b.y}px)`;
      el.style.width = `${b.w}px`;
      el.style.background = b.bg;
      el.style.color = b.fg;
    });
    o.dataset.badges = badges.map((b) => [b.axis, b.of, b.text, b.x.toFixed(1), b.y.toFixed(1), b.w.toFixed(1), b.bg].join('|')).join(';');
    rects.current = badges.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h }));
    o.dataset.x = String(h.x);
    o.dataset.y = String(h.y);
    o.dataset.bin = String(h.index);
    o.dataset.snap = h.snap ?? '';
    o.dataset.tap = sticky.current ? '1' : '0';
  };

  const readAt = (p: { x: number; y: number } | null, withAlt: boolean) => {
    const s = src.current;
    if (!p || !s.mod || !s.scene || s.busy()) return null;
    return s.mod.sceneHover(s.scene, s.result, s.view, s.words, s.shade, p.x, p.y, withAlt);
  };
  const read = () => readAt(pos.current, alt.current);
  const update = () => draw(read());
  const drop = () => {
    pos.current = null;
    sticky.current = false;
    draw(null);
  };

  /** U3c: on a shown badge (4 px of slack, so the gap between the plot area and the X axis's badge is crossed). */
  const onBadge = (x: number, y: number) =>
    !!shown.current && rects.current.some((r) => x >= r.x - BADGE_SLACK && x <= r.x + r.w + BADGE_SLACK && y >= r.y - BADGE_SLACK && y <= r.y + r.h + BADGE_SLACK);

  // The latest functions for the listeners, which are added once.
  const fns = useRef({ update, drop, draw, onBadge, readAt });
  fns.current = { update, drop, draw, onBadge, readAt };

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const local = (e: { clientX: number; clientY: number }) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const fromTouch = () => performance.now() - touchAt.current < TOUCH_QUIET_MS;
    const onMove = (e: MouseEvent) => {
      if (fromTouch()) return;
      over.current = true;
      sticky.current = false;
      const p = local(e);
      // U3c: on a badge the point stays (the pointer went there to click it and pin a marker).
      if (!e.buttons && fns.current.onBadge(p.x, p.y)) {
        if (c.dataset.pin !== '1') {
          c.dataset.pin = '1';
          c.title = src.current.text.pin;
        }
        return;
      }
      if (c.dataset.pin) {
        delete c.dataset.pin;
        c.removeAttribute('title');
      }
      pos.current = p;
      alt.current = e.altKey;
      if (e.buttons || src.current.busy()) return;
      fns.current.update();
    };
    const onOut = (e: MouseEvent) => {
      if (fromTouch() || (e.relatedTarget instanceof Node && c.contains(e.relatedTarget))) return;
      over.current = false;
      delete c.dataset.pin;
      c.removeAttribute('title');
      fns.current.drop();
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      touchAt.current = performance.now();
      touches.current.add(e.pointerId);
      tap.current = touches.current.size === 1 ? { id: e.pointerId, ...local(e), t: e.timeStamp, scrub: false } : null;
    };
    // U5b-1: one finger dragged with the Pointer tool moves the readout (nothing else is dragging: `busy` is false).
    const onTouchMove = (e: PointerEvent) => {
      const t = tap.current;
      if (e.pointerType !== 'touch' || !t || t.id !== e.pointerId || touches.current.size !== 1 || src.current.busy()) return;
      const p = local(e);
      if (!t.scrub && Math.hypot(p.x - t.x, p.y - t.y) <= TAP_MOVE_PX) return;
      t.scrub = true;
      pos.current = p;
      sticky.current = true;
      alt.current = false;
      fns.current.update();
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      touchAt.current = performance.now();
      touches.current.delete(e.pointerId);
      const t = tap.current;
      tap.current = null;
      if (!t || t.id !== e.pointerId || t.scrub || src.current.busy()) return;
      const p = local(e);
      if (Math.hypot(p.x - t.x, p.y - t.y) > TAP_MOVE_PX || e.timeStamp - t.t > TAP_MS) return;
      pos.current = p;
      sticky.current = true;
      alt.current = false;
      fns.current.update();
    };
    const onCancel = (e: PointerEvent) => {
      touches.current.delete(e.pointerId);
      tap.current = null;
    };
    // A tap anywhere off the plot takes a tap's readout away.
    const onDocDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      touchAt.current = performance.now();
      if (sticky.current && !(e.target instanceof Node && c.contains(e.target))) fns.current.drop();
    };
    const onAlt = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return;
      const down = e.type === 'keydown';
      if (!over.current && !sticky.current) {
        alt.current = down;
        return;
      }
      // Over the plot, Alt only changes the snap (not the browser's menu).
      e.preventDefault();
      if (alt.current === down) return;
      alt.current = down;
      fns.current.update();
    };
    const onBlur = () => {
      alt.current = false;
    };
    c.addEventListener('mousemove', onMove);
    c.addEventListener('mouseout', onOut);
    c.addEventListener('pointerdown', onDown);
    c.addEventListener('pointermove', onTouchMove);
    c.addEventListener('pointerup', onUp);
    c.addEventListener('pointercancel', onCancel);
    document.addEventListener('pointerdown', onDocDown, true);
    window.addEventListener('keydown', onAlt);
    window.addEventListener('keyup', onAlt);
    window.addEventListener('blur', onBlur);
    return () => {
      c.removeEventListener('mousemove', onMove);
      c.removeEventListener('mouseout', onOut);
      c.removeEventListener('pointerdown', onDown);
      c.removeEventListener('pointermove', onTouchMove);
      c.removeEventListener('pointerup', onUp);
      c.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('pointerdown', onDocDown, true);
      window.removeEventListener('keydown', onAlt);
      window.removeEventListener('keyup', onAlt);
      window.removeEventListener('blur', onBlur);
    };
    // The refs read live values; the listeners are added once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const readoutRef = useCallback((el: HTMLDivElement | null) => {
    readout.current = el;
    if (el) fns.current.draw(shown.current);
  }, []);
  const overlayRef = useCallback((el: HTMLDivElement | null) => {
    overlay.current = el;
  }, []);
  return useMemo(
    () => ({
      readoutRef,
      overlayRef,
      clear: () => fns.current.draw(null),
      refresh: () => (pos.current && (over.current || sticky.current) ? fns.current.update() : fns.current.draw(null)),
      point: () => (over.current || sticky.current ? shown.current : null),
      badgeAt: (x: number, y: number) => (over.current || sticky.current) && fns.current.onBadge(x, y),
      pointAt: (x: number, y: number) => fns.current.readAt({ x, y }, false),
      cancelTap: () => {
        tap.current = null;
      },
    }),
    [readoutRef, overlayRef],
  );
}
