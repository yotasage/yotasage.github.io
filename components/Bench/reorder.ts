import { type MutableRefObject, useEffect, useLayoutEffect, useRef } from 'react';
import type { TFunc } from '../../lib/ui/i18n';

// Instrument control (step C7e): moving the cards, and the bench view's fronts, by dragging them, with the keyboard
// and from a menu. One hook for both: `useReorder(container, options)` on the element whose children are the items
// (`[data-order-key]`, in the order the page shows them), given as the element itself (a callback ref's state). The visitor's order itself is lib/bench/view/order.ts.
//
// A drag starts on an item's head (`[data-drag-handle]`), never on a button, a field or a menu in it: with a mouse
// or pen after 5 px of movement, by touch after a press of 400 ms held still (moving first scrolls, as always). The
// lifted item follows the pointer; the others make room as it passes (translated to the places they will take, with
// a short transition); dropped, the order is saved and every item settles from where it was seen into its new place
// (FLIP). Escape, a lost pointer or the window losing focus put it back. The area scrolls when the pointer is near
// its upper or lower edge. Under reduced motion nothing slides. Nothing here renders: the items are moved by their
// inline `transform`, which React never writes on them.

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const HANDLE = '[data-drag-handle]';
const NOT_FROM = 'button, a, input, select, textarea, label, summary, [contenteditable], [role="menu"], [role="dialog"], [data-no-drag]';
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 10;
const PRESS_MS = 400;
const SLIDE_MS = 180;
const EDGE = 56;
const SPEED = 18;

export interface ReorderWords {
  moved: (name: string, place: number, count: number) => string;
  at: (name: string, place: number, count: number) => string;
  lifted: (name: string, place: number, count: number) => string;
}

/** The words said (aria-live) as an item is lifted, moved or put back, in the page's language. */
export function orderWords(t: TFunc): ReorderWords {
  return {
    moved: (name, n, count) => t('bench.order.moved', { name, n, count }),
    at: (name, n, count) => t('bench.order.at', { name, n, count }),
    lifted: (name, n, count) => t('bench.order.lifted', { name, n, count }),
  };
}

export interface ReorderOptions {
  /** The keys shown, in their present order. */
  keys: readonly string[];
  /** `x`: Alt+ArrowLeft and Alt+ArrowRight move an item (the cards); `y`: Alt+ArrowUp and Alt+ArrowDown (the fronts). */
  axis: 'x' | 'y';
  /** Keep the new order: `key` to place `to` (0-based) among `keys`. */
  onMove: (key: string, to: number) => void;
  name: (key: string) => string;
  say: (text: string) => void;
  words: ReorderWords;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Drag {
  key: string;
  item: HTMLElement;
  pointer: number;
  touch: boolean;
  active: boolean;
  timer: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  from: number;
  to: number;
  els: HTMLElement[];
  slots: Box[];
  c0: DOMRect | null;
  scroller: HTMLElement | null;
  raf: number;
}

const reduced = (): boolean => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function itemsOf(c: HTMLElement): HTMLElement[] {
  return Array.from(c.children).filter((e): e is HTMLElement => e instanceof HTMLElement && e.dataset.orderKey !== undefined);
}

/** The nearest ancestor that scrolls up and down, else the page. */
function scrollerOf(e: HTMLElement): HTMLElement | null {
  for (let p = e.parentElement; p !== null && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : null;
}

function editable(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || t.closest('input, textarea, select') !== null);
}

/** The place among `slots` the point is over (else the nearest by its middle). */
function placeAt(slots: readonly Box[], x: number, y: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return i;
    const d = (x - (s.x + s.w / 2)) ** 2 + (y - (s.y + s.h / 2)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export interface Reorder {
  /** One place earlier (−1) or later (+1), with the keyboard or a menu; the focus stays on the item. */
  step: (key: string, delta: number) => void;
}

type Middles = Map<string, { x: number; y: number }>;

interface Engine extends Reorder {
  down: (e: PointerEvent) => void;
  key: (e: KeyboardEvent) => void;
  settle: () => void;
  stop: () => void;
}

function middles(c: HTMLElement): Middles {
  const m: Middles = new Map();
  for (const el of itemsOf(c)) {
    const r = el.getBoundingClientRect();
    m.set(el.dataset.orderKey as string, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }
  return m;
}

/** The hook's workings, made once per hook: every listener keeps its identity, so it is removed as it was added. */
function engine(box: MutableRefObject<HTMLElement | null>, opts: MutableRefObject<ReorderOptions>): Engine {
  let drag: Drag | null = null;
  /** Where each item was seen just before a new order was kept (its middle), for the settle. */
  let seen: Middles | null = null;
  let focusBack: { el: Element | null; show: boolean } | null = null;
  let tidy = 0;

  const keep = (key: string, to: number, show: boolean): void => {
    const c = box.current;
    const o = opts.current;
    seen = c !== null ? middles(c) : null;
    focusBack = { el: document.activeElement, show };
    o.onMove(key, to);
    o.say(o.words.moved(o.name(key), to + 1, o.keys.length));
  };

  const step = (key: string, delta: number): void => {
    const o = opts.current;
    const from = o.keys.indexOf(key);
    if (from < 0 || drag !== null) return;
    const to = Math.max(0, Math.min(o.keys.length - 1, from + delta));
    if (to === from) o.say(o.words.at(o.name(key), from + 1, o.keys.length));
    else keep(key, to, true);
  };

  /** A new order is in the page: every item settles from where it was seen into its place; the focus stays. */
  const settle = (): void => {
    const c = box.current;
    if (drag !== null && drag.active) end('quiet');
    const was = seen;
    seen = null;
    if (c === null) return;
    const els = itemsOf(c);
    window.clearTimeout(tidy);
    for (const el of els) {
      el.style.transition = 'none';
      el.style.transform = '';
    }
    const slide: HTMLElement[] = [];
    if (was !== null && !reduced()) {
      for (const el of els) {
        const b = was.get(el.dataset.orderKey as string);
        if (b === undefined) continue;
        const r = el.getBoundingClientRect();
        const dx = b.x - (r.left + r.width / 2);
        const dy = b.y - (r.top + r.height / 2);
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        el.style.transform = `translate(${dx}px, ${dy}px)`;
        slide.push(el);
      }
      if (slide.length > 0) void c.offsetWidth;
      for (const el of slide) {
        el.style.transition = `transform ${SLIDE_MS}ms var(--bn-ease, ease)`;
        el.style.transform = '';
      }
    }
    tidy = window.setTimeout(() => {
      for (const el of els) {
        el.style.transition = '';
        delete el.dataset.lifted;
      }
      delete c.dataset.reordering;
    }, slide.length > 0 ? SLIDE_MS + 40 : 0);
    const f = focusBack;
    focusBack = null;
    if (f !== null && f.el instanceof HTMLElement && f.el.isConnected) {
      if (document.activeElement !== f.el) f.el.focus({ preventScroll: true });
      const item = f.el.closest<HTMLElement>('[data-order-key]');
      if (f.show && item !== null) item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  // ---- the drag ---------------------------------------------------------------------------------------------------
  const layout = (d: Drag): void => {
    const c = box.current;
    if (c === null || d.c0 === null) return;
    const cr = c.getBoundingClientRect();
    const to = placeAt(d.slots, d.x - cr.left, d.y - cr.top);
    d.to = to;
    for (let i = 0; i < d.els.length; i++) {
      const el = d.els[i];
      if (i === d.from) {
        const dx = d.x - d.x0 - (cr.left - d.c0.left);
        const dy = d.y - d.y0 - (cr.top - d.c0.top);
        el.style.transform = `translate(${dx}px, ${dy}px) scale(1.02)`;
        continue;
      }
      const j = d.from < to && i > d.from && i <= to ? i - 1 : to < d.from && i >= to && i < d.from ? i + 1 : i;
      const a = d.slots[i];
      const b = d.slots[j];
      el.style.transform = j === i ? '' : `translate(${b.x - a.x}px, ${b.y - a.y}px)`;
    }
  };

  const scroll = (): void => {
    const d = drag;
    if (d === null || !d.active) return;
    d.raf = window.requestAnimationFrame(scroll);
    const s = d.scroller;
    if (s === null) return;
    const page = s === document.scrollingElement;
    const r = page ? null : s.getBoundingClientRect();
    const top = r === null ? 0 : r.top;
    const bottom = r === null ? window.innerHeight : r.bottom;
    const by = d.y < top + EDGE ? -((top + EDGE - d.y) / EDGE) * SPEED : d.y > bottom - EDGE ? ((d.y - (bottom - EDGE)) / EDGE) * SPEED : 0;
    if (by === 0) return;
    const was = s.scrollTop;
    s.scrollTop = was + Math.round(Math.max(-SPEED, Math.min(SPEED, by)));
    if (s.scrollTop !== was) layout(d);
  };

  const lift = (d: Drag): void => {
    const c = box.current;
    if (c === null) return;
    const els = itemsOf(c);
    const from = els.indexOf(d.item);
    if (from < 0) {
      end('quiet');
      return;
    }
    const cr = c.getBoundingClientRect();
    d.c0 = cr;
    d.els = els;
    d.from = from;
    d.to = from;
    d.slots = els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height };
    });
    d.active = true;
    d.scroller = scrollerOf(c);
    window.clearTimeout(tidy);
    const slow = reduced();
    for (const el of els) el.style.transition = el === d.item || slow ? 'none' : `transform ${SLIDE_MS}ms var(--bn-ease, ease)`;
    c.dataset.reordering = '';
    d.item.dataset.lifted = d.touch ? 'touch' : '';
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';
    const sel = window.getSelection();
    if (sel !== null) sel.removeAllRanges();
    const o = opts.current;
    o.say(o.words.lifted(o.name(d.key), from + 1, els.length));
    layout(d);
    d.raf = window.requestAnimationFrame(scroll);
  };

  const onMove = (e: PointerEvent): void => {
    const d = drag;
    if (d === null || e.pointerId !== d.pointer) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.active) {
      const far = Math.hypot(d.x - d.x0, d.y - d.y0);
      if (d.touch ? far > TOUCH_SLOP : far > MOUSE_SLOP) {
        if (d.touch) end('quiet');
        else lift(d);
      }
      return;
    }
    layout(d);
  };
  const onUp = (e: PointerEvent): void => {
    if (drag !== null && e.pointerId === drag.pointer) end(drag.active ? 'drop' : 'quiet');
  };
  const onCancel = (e: PointerEvent): void => {
    if (drag !== null && e.pointerId === drag.pointer) end('cancel');
  };
  const onEscape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || drag === null || !drag.active) return;
    e.preventDefault();
    e.stopPropagation();
    end('cancel');
  };
  const onBlur = (): void => {
    if (drag !== null) end('cancel');
  };
  // By touch, once lifted the finger moves the item, not the page; a long press opens no menu.
  const onTouchMove = (e: TouchEvent): void => {
    if (drag !== null && drag.active && e.cancelable) e.preventDefault();
  };
  const onContext = (e: Event): void => {
    if (drag !== null && drag.touch) e.preventDefault();
  };
  const swallow = (e: MouseEvent): void => {
    e.stopPropagation();
    e.preventDefault();
  };
  const TOUCH_OPTS: AddEventListenerOptions = { passive: false, capture: true };

  const listen = (on: boolean): void => {
    if (on) {
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      window.addEventListener('keydown', onEscape, true);
      window.addEventListener('blur', onBlur);
      window.addEventListener('contextmenu', onContext, true);
      window.addEventListener('touchmove', onTouchMove, TOUCH_OPTS);
    } else {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('keydown', onEscape, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('contextmenu', onContext, true);
      window.removeEventListener('touchmove', onTouchMove, TOUCH_OPTS);
    }
  };

  /** Ends a press or a drag. `drop`: released, the new place is kept; `cancel`: Escape, a lost pointer or focus, back
   * to its place (said); `quiet`: a press that never lifted, or the list changed under it. */
  function end(how: 'drop' | 'cancel' | 'quiet'): void {
    const d = drag;
    if (d === null) return;
    drag = null;
    window.clearTimeout(d.timer);
    window.cancelAnimationFrame(d.raf);
    listen(false);
    if (!d.active) return;
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    if (how === 'drop') {
      // The click that follows the release belongs to the drag, not to what lies under the pointer.
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      if (d.to !== d.from) {
        keep(d.key, d.to, false);
        return;
      }
    }
    // Back to its place: everything slides home.
    const c = box.current;
    const slow = reduced() || how === 'quiet';
    for (const el of d.els) {
      el.style.transition = slow ? 'none' : `transform ${SLIDE_MS}ms var(--bn-ease, ease)`;
      el.style.transform = '';
    }
    window.clearTimeout(tidy);
    tidy = window.setTimeout(() => {
      for (const el of d.els) el.style.transition = '';
      delete d.item.dataset.lifted;
      if (c !== null) delete c.dataset.reordering;
    }, slow ? 0 : SLIDE_MS + 40);
    const o = opts.current;
    if (how !== 'quiet') o.say(o.words.at(o.name(d.key), d.from + 1, d.els.length));
  }

  const down = (e: PointerEvent): void => {
    const c = box.current;
    if (c === null || drag !== null || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target instanceof Element ? e.target : null;
    const handle = t !== null ? t.closest<HTMLElement>(HANDLE) : null;
    if (t === null || handle === null || !c.contains(handle) || t.closest(NOT_FROM) !== null) return;
    const item = handle.closest<HTMLElement>('[data-order-key]');
    if (item === null || item.parentElement !== c || itemsOf(c).length < 2) return;
    const d: Drag = {
      key: item.dataset.orderKey as string, item, pointer: e.pointerId, touch: e.pointerType === 'touch', active: false, timer: 0,
      x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, from: -1, to: -1, els: [], slots: [], c0: null, scroller: null, raf: 0,
    };
    drag = d;
    listen(true);
    if (d.touch) d.timer = window.setTimeout(() => { if (drag === d) lift(d); }, PRESS_MS);
  };

  const key = (e: KeyboardEvent): void => {
    const c = box.current;
    if (c === null || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || editable(e.target)) return;
    const x = opts.current.axis === 'x';
    const delta = e.key === (x ? 'ArrowLeft' : 'ArrowUp') ? -1 : e.key === (x ? 'ArrowRight' : 'ArrowDown') ? 1 : 0;
    if (delta === 0 || !(e.target instanceof Element) || e.target.closest('[data-no-order]') !== null) return;
    const item = e.target.closest<HTMLElement>('[data-order-key]');
    if (item === null || item.parentElement !== c) return;
    e.preventDefault();
    step(item.dataset.orderKey as string, delta);
  };

  return { step, down, key, settle, stop: () => end('quiet') };
}

/** See the head of this file. `el` is the element whose children are the items (null while it is not in the page). */
export function useReorder(el: HTMLElement | null, options: ReorderOptions): Reorder {
  const opts = useRef(options);
  opts.current = options;
  const box = useRef<HTMLElement | null>(el);
  box.current = el;
  const made = useRef<Engine | null>(null);
  if (made.current === null) made.current = engine(box, opts);
  const e = made.current;
  const sig = options.keys.join('\n');
  useIsoLayoutEffect(() => e.settle(), [e, sig]);
  useEffect(() => {
    if (el === null) return undefined;
    el.addEventListener('pointerdown', e.down);
    el.addEventListener('keydown', e.key);
    return () => {
      el.removeEventListener('pointerdown', e.down);
      el.removeEventListener('keydown', e.key);
      e.stop();
    };
  }, [e, el]);
  return e;
}
