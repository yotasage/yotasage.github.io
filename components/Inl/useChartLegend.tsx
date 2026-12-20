/**
 * V4b-2 (D36, notes-V0 §6 "Legend"): the legend of a chart, drawn in its canvas after the chart's list. One legend per
 * chart over the room of every panel (legend.ts' `chartLegend`), in the corner with least data or where the visitor
 * dragged it (the kind's `legend` place in plotLooks.ts). On the chart box, in the capture phase and before the chart's
 * own pick, hover and range drag: a press on the legend is the legend's (the view hook skips it through `skip`); a click
 * on a name hides or shows the trace, a click on its swatch opens `ColorSwatchPicker` as a popover at the entry, a drag
 * moves the legend (shown while dragging, one undo entry when let go). The popover is rendered by the chart beside its
 * box (`popover`, P5b: in the part `look`, LegendPopover.tsx), outside the box's `role=img`, placed over the entry. For the harness the box carries `data-legend`
 * (the box, its corner and each row's id, label, hidden, colour and swatch and name rects, and V6a's `more` row, as JSON).
 * V6a: a legend longer than half its room ends in "+ n more" (BL430), which opens the left panel's Traces tab (W5b); the chart's hover readout
 * (`readout`) moves under the legend where it would cover it.
 * P5b (D52): a double-click on a name opens the trace in the Inspector's section Trace (a name's single click waits
 * `DBL_MS` for a second, so a double-click never hides and shows it), and the popover's "More…" (`inl-legend-more`) does too.
 * K13c (BL431, BL454): `popover` also holds the chart's slot of the part `chartMenu` (fetched, without a wait, once a legend
 * is drawn): the legend's keys (LegendKeys.tsx, one Tab stop over the drawn legend) and, while open on this chart, its
 * context menu (ChartMenu.tsx, opened by usePlotView.ts through menuStore.ts).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MutableRefObject, type ReactNode, type RefObject } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { DisplayItem } from '../../lib/plotter/scene/list';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import type { ChartStyle, FrameOutput, TraceNames } from '../../lib/inl/plot/frame';
import { chartLegend, draggedPlace, legendHit, legendItems, legendRoom, onLegend, type Corner, type LegendLayout, type LegendPlace, type Rect } from '../../lib/inl/plot/legend';
import { usePart } from './lazyPart';
import { LOOK } from './lookPart';
import { MENU } from './menuPart';
import { useChartMenu } from './menuStore';
import { openTracesTab } from './LeftPanel';
import { flushColour, hideTrace, legendMeasure, legendMore, moveLegend, openTrace, publishTraces, traceNames, useKindLook } from './plotLooks';

/** P5b: how long a click on a legend name waits for a second one (a double-click opens the trace's properties). */
const DBL_MS = 280;

export interface ChartLegend {
  /** The builder's `style` (a colour being picked shown) and `names` (the page's words). */
  style: ChartStyle;
  names: TraceNames;
  /** Where the legend sits (while dragged: where the pointer has it). */
  place: LegendPlace | undefined;
  /** The legend's items over a chart just built (drawn after its list); keeps the layout for the pointer. */
  draw(c: FrameOutput, items: readonly DisplayItem[], th: ChartTheme): DisplayItem[];
  /** Whether a point on the box is on the legend (the view hook leaves such a press alone). */
  skip(px: number, py: number): boolean;
  /** The colour popover, to render beside the chart box. */
  popover: ReactNode;
  /** V6a: the ref of the chart's hover readout, which then moves under the legend wherever it would cover it. */
  readout(el: HTMLElement | null): void;
}

/** V6a: a readout in the chart box put under the legend's box (4 px apart) when the two would overlap; `data-avoid` says so. */
function avoidLegend(el: HTMLElement | null, L: LegendLayout | null | undefined, box: HTMLElement | null): void {
  if (!el) return;
  el.style.top = '';
  delete el.dataset.avoid;
  if (!L || !box) return;
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const x = r.left - b.left;
  const y = r.top - b.top;
  const pad = 4;
  if (x >= L.x + L.w + pad || x + r.width <= L.x - pad || y >= L.y + L.h + pad || y + r.height <= L.y - pad) return;
  el.style.top = `${Math.round(Math.max(0, Math.min(L.y + L.h + pad, b.height - r.height - pad)))}px`;
  el.dataset.avoid = '';
}

export interface Pop {
  id: string;
  name: string;
  colour: string;
  /** Viewport position of the entry's swatch. */
  x: number;
  y: number;
  /** K13c: opened from the legend's keys: the focus goes back to this entry when it closes. */
  back?: HTMLElement;
}

/** K13c: the legend as last laid out, for its keys (a new value only when the JSON of `data-legend` changes). */
export interface LegendKeysStore {
  get(): LegendLayout | null;
  sub(f: () => void): () => void;
  set(L: LegendLayout | null, sig: string): void;
}

function keysStore(): LegendKeysStore {
  let L: LegendLayout | null = null;
  let sig = '';
  const subs = new Set<() => void>();
  return {
    get: () => L,
    sub: (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    set: (next, s) => {
      if (s === sig) return;
      sig = s;
      L = next;
      for (const f of [...subs]) f();
    },
  };
}

export function useChartLegend(opts: { key: string; kind: string; wrap: RefObject<HTMLElement | null>; redraw?: () => void }): ChartLegend {
  const { t } = useI18n();
  const { key, kind } = opts;
  const look = useKindLook(kind);
  const [live, setLive] = useState<LegendPlace | null>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const laid = useRef<{ L: LegendLayout; room: Rect } | null>(null);
  const keys = useRef<LegendKeysStore | null>(null);
  keys.current ??= keysStore();
  const auto0 = useRef<{ sig: string; corner: Corner } | null>(null);
  const o = useRef(opts);
  o.current = opts;
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const place = live ?? look.place;
  // The committed place arrives through the looks: the drag's own place is let go then.
  useEffect(() => setLive(null), [look.place, kind]);

  const draw = useCallback((c: FrameOutput, items: readonly DisplayItem[], th: ChartTheme): DisplayItem[] => {
    publishTraces(key, kind, c.traces);
    // The automatic corner is worked out again only when the panels, their domains or the traces listed change, never
    // for a hover, a pick or a look (their marks would chase the legend away from the pointer).
    const sig = `${c.panels.map((p) => `${p.id},${p.x},${p.y},${p.w},${p.h},${p.x0},${p.x1},${p.y0},${p.y1}`).join(';')}|${c.traces.map((q) => q.id).join(' ')}`;
    const auto = auto0.current;
    const at = place ?? (auto && auto.sig === sig ? { corner: auto.corner } : null);
    const L = chartLegend(c, items, look.style, at, legendMeasure(th), legendMore());
    if (!place && L?.corner) auto0.current = { sig, corner: L.corner };
    const room = legendRoom(c.panels);
    laid.current = L && room ? { L, room } : null;
    const el = o.current.wrap.current;
    const json = L
      ? JSON.stringify({
          x: L.x, y: L.y, w: L.w, h: L.h, corner: L.corner,
          rows: L.rows.map((r) => ({ id: r.id, label: r.label, hidden: r.hidden, colour: r.colour, kind: r.kind, swatch: r.swatch, name: r.name })),
          more: L.more ?? null,
        })
      : '';
    if (el) el.dataset.legend = json;
    keys.current!.set(L ?? null, json);
    return L ? legendItems(L, th) : [];
  }, [key, kind, look.style, place]);

  const skip = useCallback((px: number, py: number) => onLegend(laid.current?.L, px, py), []);
  const readoutEl = useRef<HTMLElement | null>(null);
  const readout = useCallback((el: HTMLElement | null) => {
    readoutEl.current = el;
  }, []);
  // After every render of the chart (a hover moves its readout): clear of the legend as last laid out.
  useLayoutEffect(() => avoidLegend(readoutEl.current, laid.current?.L, o.current.wrap.current));

  // The pointer on the legend, before the chart's own handlers and the view hook (which skips it); attached to the
  // box as it is after each render (a chart's box can come and go with its tab).
  const attached = useRef<{ el: HTMLElement; off: () => void } | null>(null);
  useEffect(() => {
    const el = o.current.wrap.current;
    if (el === (attached.current?.el ?? null)) return;
    attached.current?.off();
    attached.current = el ? { el, off: attach(el) } : null;
  });
  useEffect(() => () => {
    attached.current?.off();
    attached.current = null;
  }, []);

  function attach(el: HTMLElement): () => void {
    let press: { id: number; x: number; y: number; L: LegendLayout; room: Rect; moved: boolean } | null = null;
    let swallow = false;
    let cursor: string | null = null;
    let named: { id: string; timer: number } | null = null;
    const pos = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const setCursor = (on: boolean) => {
      const c = el.querySelector('canvas');
      if (!c) return;
      if (on && cursor === null) {
        cursor = c.style.cursor;
        c.style.cursor = 'pointer';
      } else if (!on && cursor !== null) {
        c.style.cursor = cursor;
        cursor = null;
      }
    };
    const onDown = (e: PointerEvent) => {
      const l = laid.current;
      const p = pos(e);
      if (!l || !onLegend(l.L, p.x, p.y) || e.button > 0) return;
      e.stopPropagation();
      e.preventDefault();
      press = { id: e.pointerId, x: p.x, y: p.y, L: l.L, room: l.room, moved: false };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer already gone */
      }
    };
    const onMove = (e: PointerEvent) => {
      const p = pos(e);
      if (!press) {
        setCursor(onLegend(laid.current?.L, p.x, p.y));
        return;
      }
      if (e.pointerId !== press.id) return;
      e.stopPropagation();
      const dx = p.x - press.x;
      const dy = p.y - press.y;
      if (!press.moved && Math.hypot(dx, dy) < 4) return;
      press.moved = true;
      setLive(draggedPlace(press.L, press.room, dx, dy));
      o.current.redraw?.();
    };
    const onUp = (e: PointerEvent) => {
      const pr = press;
      if (!pr || e.pointerId !== pr.id) return;
      press = null;
      e.stopPropagation();
      swallow = true;
      if (e.type === 'pointercancel') {
        setLive(null);
        return;
      }
      const p = pos(e);
      if (pr.moved) {
        const next = draggedPlace(pr.L, pr.room, p.x - pr.x, p.y - pr.y);
        setLive(next);
        moveLegend(kindRef.current, next);
        return;
      }
      const hit = legendHit(pr.L, p.x, p.y);
      // V6a (BL430): "+ n more" opens the left panel's Traces tab (W5b), after this press's click is done with.
      if (hit?.part === 'more') {
        window.setTimeout(openTracesTab, 0);
        return;
      }
      const row = hit && pr.L.rows.find((r) => r.id === hit.id);
      if (!hit || !row) return;
      if (hit.part === 'name') {
        const k = kindRef.current;
        if (named) window.clearTimeout(named.timer);
        if (named?.id === row.id) {
          named = null;
          openTrace(o.current.key, k, row.id, row.label);
          return;
        }
        const id = row.id;
        const hide = !row.hidden;
        named = { id, timer: window.setTimeout(() => {
          named = null;
          hideTrace(k, id, hide, row.label);
        }, DBL_MS) };
      } else {
        const r = el.getBoundingClientRect();
        setPop({ id: row.id, name: row.label, colour: row.colour, x: r.left + row.swatch.x, y: r.top + row.swatch.y + row.swatch.h });
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const onDbl = (e: MouseEvent) => {
      const p = pos(e);
      if (onLegend(laid.current?.L, p.x, p.y)) e.stopPropagation();
    };
    const onLeave = () => setCursor(false);
    const cap = { capture: true };
    el.addEventListener('pointerdown', onDown, cap);
    el.addEventListener('pointermove', onMove, cap);
    el.addEventListener('pointerup', onUp, cap);
    el.addEventListener('pointercancel', onUp, cap);
    el.addEventListener('click', onClick, cap);
    el.addEventListener('dblclick', onDbl, cap);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      if (named) window.clearTimeout(named.timer);
      el.removeEventListener('pointerdown', onDown, cap);
      el.removeEventListener('pointermove', onMove, cap);
      el.removeEventListener('pointerup', onUp, cap);
      el.removeEventListener('pointercancel', onUp, cap);
      el.removeEventListener('click', onClick, cap);
      el.removeEventListener('dblclick', onDbl, cap);
      el.removeEventListener('pointerleave', onLeave);
    };
  }

  const closePop = () => {
    const back = pop?.back;
    setPop(null);
    // K13c: opened from the legend's keys: the focus back on its entry (the picker's own button is gone).
    if (back) window.setTimeout(() => {
      const a = document.activeElement;
      if (!a || a === document.body || !a.isConnected) back.focus();
    }, 0);
  };
  const popover = (
    <>
      {pop ? <LegendPop key={`${pop.id}@${pop.x},${pop.y}`} pop={pop} chartKey={key} kind={kind} onClose={closePop} /> : null}
      <MenuSlot chartKey={key} kind={kind} wrap={opts.wrap} keys={keys.current!} laid={laid} onColour={setPop} />
    </>
  );
  return { style: look.style, names: traceNames(t), place, draw, skip, popover, readout };
}

/**
 * K13c: the chart's slot of the part `chartMenu`: the legend's keys once a legend is drawn (the part fetched without a wait,
 * nobody waits for it), the context menu while open on this chart (the part asked for with its wait shown).
 */
function MenuSlot(props: { chartKey: string; kind: string; wrap: RefObject<HTMLElement | null>; keys: LegendKeysStore; laid: MutableRefObject<{ L: LegendLayout } | null>; onColour(p: Pop): void }) {
  const L = useSyncExternalStore(props.keys.sub, props.keys.get, () => null);
  const at = useChartMenu(props.chartKey);
  const p = usePart(MENU, !!at);
  useEffect(() => {
    if (L && !MENU.mod) MENU.load().catch(() => {});
  }, [L]);
  const m = p.mod;
  if (!m) return null;
  return (
    <>
      {L && <m.LegendKeys L={L} chartKey={props.chartKey} kind={props.kind} wrap={props.wrap} onColour={props.onColour} />}
      {at && <m.ChartMenu at={at} chartKey={props.chartKey} kind={props.kind} legend={props.laid.current?.L ?? null} />}
    </>
  );
}

/** P5b (B-JS): the legend's popover, in the part `look` (LegendPopover.tsx); nothing until it is there (the wait on the status line). */
function LegendPop(props: { pop: Pop; chartKey: string; kind: string; onClose(): void }) {
  const p = usePart(LOOK);
  return p.mod ? <p.mod.LegendPopover {...props} /> : null;
}
