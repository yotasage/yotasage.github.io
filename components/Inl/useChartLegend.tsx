/**
 * V4b-2 (D36, notes-V0 §6 "Legend"): the legend of a chart, drawn in its canvas after the chart's list. One legend per
 * chart over the room of every panel (legend.ts' `chartLegend`), in the corner with least data or where the visitor
 * dragged it (the kind's `legend` place in plotLooks.ts). On the chart box, in the capture phase and before the chart's
 * own pick, hover and range drag: a press on the legend is the legend's (the view hook skips it through `skip`); a click
 * on a name hides or shows the trace, a click on its swatch opens `ColorSwatchPicker` as a popover at the entry, a drag
 * moves the legend (shown while dragging, one undo entry when let go). The popover is rendered by the chart beside its
 * box (`popover`), outside the box's `role=img`, placed over the entry. For the harness the box carries `data-legend`
 * (the box, its corner and each row's id, label, hidden, colour and swatch and name rects, and V6a's `more` row, as JSON).
 * V6a: a legend longer than half its room ends in "+ n more" (BL430), which opens Traces ▾; the chart's hover readout
 * (`readout`) moves under the legend where it would cover it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { DisplayItem, DisplayList } from '../../lib/plotter/scene/list';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import type { ChartStyle, FrameOutput, TraceNames } from '../../lib/inl/plot/frame';
import { chartLegend, draggedPlace, legendHit, legendItems, legendRoom, listWithLegend, onLegend, type Corner, type LegendLayout, type LegendPlace, type Rect } from '../../lib/inl/plot/legend';
import ColorSwatchPicker from '../Plotter/ColorSwatchPicker';
import { colourTrace, flushColour, hideTrace, legendMeasure, legendMore, moveLegend, publishTraces, traceNames, useKindLook } from './plotLooks';
import rs from '../../styles/InlResults.module.css';

export interface ChartLegend {
  /** The builder's `style` (a colour being picked shown) and `names` (the page's words). */
  style: ChartStyle;
  names: TraceNames;
  /** Where the legend sits (while dragged: where the pointer has it). */
  place: LegendPlace | undefined;
  /** The legend's items over a chart just built (drawn after its list); keeps the layout for the pointer. */
  draw(c: FrameOutput, items: readonly DisplayItem[], th: ChartTheme): DisplayItem[];
  /** A figure's list with the legend as on screen (same place, style and words). */
  figure(c: FrameOutput & { list: DisplayList }, th: ChartTheme): DisplayList;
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

interface Pop {
  id: string;
  name: string;
  colour: string;
  /** Viewport position of the entry's swatch. */
  x: number;
  y: number;
}

export function useChartLegend(opts: { key: string; kind: string; wrap: RefObject<HTMLElement | null>; redraw?: () => void }): ChartLegend {
  const { t } = useI18n();
  const { key, kind } = opts;
  const look = useKindLook(kind);
  const [live, setLive] = useState<LegendPlace | null>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const laid = useRef<{ L: LegendLayout; room: Rect } | null>(null);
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
    if (el) {
      el.dataset.legend = L
        ? JSON.stringify({
            x: L.x, y: L.y, w: L.w, h: L.h, corner: L.corner,
            rows: L.rows.map((r) => ({ id: r.id, label: r.label, hidden: r.hidden, colour: r.colour, kind: r.kind, swatch: r.swatch, name: r.name })),
            more: L.more ?? null,
          })
        : '';
    }
    return L ? legendItems(L, th) : [];
  }, [key, kind, look.style, place]);

  // An export puts the legend where the screen has it (the corner the screen chose, or the visitor's place).
  const figure = useCallback((c: FrameOutput & { list: DisplayList }, th: ChartTheme): DisplayList => {
    const auto = auto0.current;
    return listWithLegend(c, th, look.style, place ?? (auto ? { corner: auto.corner } : null), legendMeasure(th), legendMore());
  }, [look.style, place]);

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
      // V6a (BL430): "+ n more" opens Traces ▾ in the strip, after this press's click is done with.
      if (hit?.part === 'more') {
        window.setTimeout(() => document.querySelector<HTMLButtonElement>('[data-testid=inl-chart-traces]')?.click(), 0);
        return;
      }
      const row = hit && pr.L.rows.find((r) => r.id === hit.id);
      if (!hit || !row) return;
      if (hit.part === 'name') hideTrace(kindRef.current, row.id, !row.hidden, row.label);
      else {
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
      el.removeEventListener('pointerdown', onDown, cap);
      el.removeEventListener('pointermove', onMove, cap);
      el.removeEventListener('pointerup', onUp, cap);
      el.removeEventListener('pointercancel', onUp, cap);
      el.removeEventListener('click', onClick, cap);
      el.removeEventListener('dblclick', onDbl, cap);
      el.removeEventListener('pointerleave', onLeave);
    };
  }

  const popover = pop ? <LegendPopover key={`${pop.id}@${pop.x},${pop.y}`} pop={pop} kind={kind} label={t('inl.looks.colourOf', { name: pop.name })} onClose={() => setPop(null)} /> : null;
  return { style: look.style, names: traceNames(t), place, draw, figure, skip, popover, readout };
}

/** The picker over a legend entry: opened at once; closing it (outside click, Escape, a swatch chosen) commits. */
function LegendPopover({ pop, kind, label, onClose }: { pop: Pop; kind: string; label: string; onClose(): void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [colour, setColour] = useState(pop.colour);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const trigger = ref.current?.querySelector<HTMLButtonElement>('[data-testid=inl-legend-colour]');
    if (!trigger) return undefined;
    trigger.click();
    let opened = false;
    const mo = new MutationObserver(() => {
      const open = trigger.getAttribute('aria-expanded') === 'true';
      if (open) opened = true;
      else if (opened) {
        flushColour();
        close.current();
      }
    });
    mo.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
    const gone = () => {
      flushColour();
      close.current();
    };
    window.addEventListener('scroll', gone, { capture: true, passive: true });
    window.addEventListener('resize', gone);
    return () => {
      mo.disconnect();
      window.removeEventListener('scroll', gone, { capture: true });
      window.removeEventListener('resize', gone);
    };
  }, []);
  const left = Math.max(4, Math.min(pop.x, (typeof window === 'undefined' ? 1000 : window.innerWidth) - 236));
  return (
    <div ref={ref} className={rs.legendPop} style={{ left, top: pop.y }} data-testid="inl-legend-pop" data-trace={pop.id}>
      <ColorSwatchPicker
        value={colour}
        ariaLabel={label}
        testId="inl-legend-colour"
        onChange={(hex) => {
          setColour(hex);
          colourTrace(kind, pop.id, hex, pop.name);
        }}
      />
    </div>
  );
}
