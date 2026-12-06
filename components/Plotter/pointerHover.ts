/**
 * The pointer's questions to the data core (P3c2, notes-P3a.md §2 "Hover at most once per animation frame"): the
 * HUD's samples, the snapped point (marker preview, marker drags, cursor snapping, new markers, the context menu) and
 * the trace under the pointer are `hover` queries through the host's hover lane, never the page's arrays. Moves are
 * sent from an animation frame (the newest position waits); a click uses the latest reply when it was for the same
 * position and otherwise asks and waits.
 */
import { findSubplotAtPx, type SnappedPoint } from '../../lib/plotter/interaction';
import { type PlotLayout, mapPxToValue } from '../../lib/plotter/layout';
import { type CursorSnapMode, type FigureConfig, type PlotMarker, formatEng } from '../../lib/plotter/types';
import type { Reply, SnapAnswer } from '../../lib/plotter/worker/protocol';
import type { PlotHostLink } from './usePlotHost';
import { movedFrames } from '../../lib/plotter/render/present';
import type { FigureView } from '../../lib/plotter/figureView';
import type { UsePlotCanvasPointerArgs } from './usePlotCanvasPointer';
import type { CanvasMenuState } from './CanvasContextMenu';
import type { PageTrace } from '../../lib/plotter/traceResolve';

export type HoverReply = Extract<Reply, { type: 'hover' }>;
export interface HoverQ {
  px: number;
  py: number;
  snapMode: CursorSnapMode;
  selectedTraceId: string | null;
  want: { samples: boolean; snap: boolean; hit: boolean };
}

const latest = new WeakMap<PlotHostLink, { q: HoverQ; reply: HoverReply }>();

/** Asks the core about a pointer position; resolves with null when a newer move replaced it. */
export async function askHover(link: PlotHostLink, q: HoverQ, perFrame: boolean): Promise<HoverReply | null> {
  const reply = await link.hover.ask(perFrame ? 'move' : 'click', { ...q }, perFrame);
  if (reply) latest.set(link, { q, reply });
  return reply;
}

/** The answer for a click at (px, py) with what `want` names: the latest move's when it was there, else a new ask. */
export async function hoverAt(link: PlotHostLink, q: HoverQ): Promise<HoverReply | null> {
  const last = latest.get(link);
  if (
    last &&
    Math.abs(last.q.px - q.px) < 0.5 &&
    Math.abs(last.q.py - q.py) < 0.5 &&
    last.q.snapMode === q.snapMode &&
    last.q.selectedTraceId === q.selectedTraceId &&
    (!q.want.snap || last.q.want.snap) &&
    (!q.want.hit || last.q.want.hit)
  ) {
    return last.reply;
  }
  return askHover(link, q, false);
}

/** The core's snapped point with the trace's label, colour and unit from the page's trace configs. */
export function snapPointOf(s: SnapAnswer | null, traces: PageTrace[]): SnappedPoint | null {
  if (!s) return null;
  const tr = s.traceId ? traces.find((t) => t.config.id === s.traceId) : undefined;
  return { ...s, traceLabel: tr?.config.label ?? '', color: tr?.config.color ?? '', unit: tr?.config.unit ?? '' };
}

/** A new marker at a snapped point (the canvas's marker tool and the `m` key). */
export function markerAt(figure: FigureConfig, p: SnappedPoint, fallbackColor: string): PlotMarker {
  const idx = figure.markers.length + 1;
  return {
    id: `mk_${Date.now()}_${idx}`,
    x: p.x,
    y: p.y,
    traceId: p.traceId,
    label: `M${idx}`,
    color: p.traceId ? p.color : fallbackColor,
    subplot: p.subplot,
    yAxis: p.yAxis,
  };
}

/** Writes the floating Hover HUD from a reply (zero React re-renders); the X and Y of the pointer itself need no data. */
export function hudFromReply(
  el: HTMLDivElement | null,
  layout: PlotLayout<PageTrace> | null,
  traces: PageTrace[],
  q: HoverQ | null,
  reply: HoverReply | null,
  xUnit: string,
  visibleClass: string
): void {
  if (!el) return;
  const sub = layout && q ? findSubplotAtPx(q.px, q.py, layout) : null;
  if (!layout || !q || !sub || sub.kind === 'fft') {
    el.classList.remove(visibleClass);
    return;
  }
  const xVal = mapPxToValue(q.px, layout.xDomain, sub.x, sub.width);
  const yVal = mapPxToValue(q.py, sub.yLeft, sub.y, sub.height, true);
  const parts = [`X: ${formatEng(xVal, xUnit)}`];
  const samples = (reply?.samples ?? []).slice(0, 3);
  if (samples.length > 0 && !layout.isHistogram && !layout.isXY) {
    for (const s of samples) {
      const cfg = traces.find((t) => t.config.id === s.traceId)?.config;
      parts.push(s.digitalValue !== undefined ? `${cfg?.label ?? ''}: ${s.digitalValue}` : `${cfg?.label ?? ''}: ${formatEng(s.y, cfg?.unit ?? '')}`);
    }
  } else {
    parts.push(`Y: ${formatEng(yVal)}`);
  }
  el.textContent = parts.join('   |   ');
  el.classList.add(visibleClass);
}

type DragLike = { kind: string; cursorId?: string; id?: string } | null;

/** Moves marker `id` of the open gesture to a snapped point (nothing when there is none or it is there already). */
function pinMarker(g: UsePlotCanvasPointerArgs, id: string, snapped: SnappedPoint | null): void {
  if (!snapped) return;
  const m = g.figure.markers.find((mk) => mk.id === id);
  if (m && (m.x !== snapped.x || m.y !== snapped.y || m.traceId !== snapped.traceId)) {
    g.drag.update({
      markers: g.figure.markers.map((mk) => (mk.id === id ? { ...mk, x: snapped.x, y: snapped.y, traceId: snapped.traceId, subplot: snapped.subplot, yAxis: snapped.yAxis } : mk)),
    });
  }
}

/**
 * A marker pin's release (P3d): the moves are answered from animation frames, so a quick drag (WebKit's, or a flick)
 * can end before the core answered its last move, or any. The release point's snap (the last move's reply when it was
 * there) moves the marker before `done` closes the gesture. A release where the pointer went down only closes it.
 */
export async function releaseMarkerPin(
  link: PlotHostLink,
  a: () => UsePlotCanvasPointerArgs,
  drag: { id: string; startPx: number; startPy: number },
  px: number,
  py: number,
  done: () => void
): Promise<void> {
  try {
    if (px !== drag.startPx || py !== drag.startPy) {
      const args = a();
      const q: HoverQ = { px, py, snapMode: args.snapMode, selectedTraceId: args.selectedTraceId, want: { samples: true, snap: true, hit: false } };
      const reply = await hoverAt(link, q);
      if (reply) pinMarker(a(), drag.id, snapPointOf(reply.snap, a().traces));
    }
  } finally {
    done();
  }
}

/**
 * Sends the hover query for a pointer move (from the next animation frame) and applies its reply: the HUD, the
 * marker preview and hovered trace when idle, a marker pin's new place and a cursor's snapped trace while dragging.
 */
export function hoverMove(link: PlotHostLink, a: () => UsePlotCanvasPointerArgs, drag: () => DragLike, px: number, py: number, hudClass: string): void {
  const args = a();
  const d = drag();
  const closest = d?.kind === 'vCursor';
  const q: HoverQ = {
    px,
    py,
    snapMode: closest ? 'closest' : args.snapMode,
    selectedTraceId: args.selectedTraceId,
    want: { samples: true, snap: args.tool === 'marker' || d?.kind === 'markerPin' || (closest && args.snapMode === 'closest'), hit: !d },
  };
  void askHover(link, q, true).then((reply) => {
    if (!reply) return;
    const g = a();
    const now = drag();
    const layout = g.layoutRef.current;
    hudFromReply(g.hoverHudRef.current, layout, g.traces, g.hoverPxRef.current ? q : null, reply, g.xUnit, hudClass);
    const snapped = snapPointOf(reply.snap, g.traces);
    if (now?.kind === 'markerPin' && d?.kind === 'markerPin') {
      if (now.id) pinMarker(g, now.id, snapped);
      return;
    }
    if (now?.kind === 'vCursor' && closest && q.want.snap && !g.cursors.lockDeltaX && (now.cursorId === 'a' || now.cursorId === 'b')) {
      const id = reply.snap?.traceId ?? null;
      if (now.cursorId === 'a' && g.cursors.aTraceId !== id) g.onUpdateCursors({ aTraceId: id });
      if (now.cursorId === 'b' && g.cursors.bTraceId !== id) g.onUpdateCursors({ bTraceId: id });
      return;
    }
    if (now || !layout) return;
    const sub = findSubplotAtPx(px, py, layout);
    if (!sub || sub.kind !== 'analog') return;
    g.markerPreviewRef.current = g.tool === 'marker' ? snapped : null;
    const hit = reply.hit ? g.traces.find((t) => t.config.id === reply.hit?.traceId) : undefined;
    g.hoveredTraceRef.current = hit ? { id: hit.config.id, label: hit.config.label } : null;
    g.scheduleOverlayRedraw();
  });
}

/** The canvas context menu at a right click, at the core's snapped point (or the pointer's own values). */
export function contextMenuAt(
  g: UsePlotCanvasPointerArgs,
  layout: PlotLayout<PageTrace>,
  sub: PlotLayout<PageTrace>['subplots'][number],
  rc: { clientX: number; clientY: number; px: number; py: number },
  snapped: SnappedPoint | null,
  hitMarkerId: string | undefined
): CanvasMenuState {
  const dataX = snapped ? snapped.x : mapPxToValue(rc.px, layout.xDomain, sub.x, sub.width);
  const dataY = snapped ? snapped.y : mapPxToValue(rc.py, sub.yLeft, sub.y, sub.height, true);
  const matchTrace = (snapped?.traceId ? g.traces.find((t) => t.config.id === snapped.traceId) : null) ?? g.activeTrace;
  return {
    clientX: rc.clientX,
    clientY: rc.clientY,
    dataX,
    dataY,
    subplot: sub.index,
    yAxis: snapped?.yAxis ?? 'left',
    traceId: matchTrace?.config.id ?? null,
    traceLabel: matchTrace?.config.label ?? null,
    traceColor: matchTrace?.config.color ?? '#dc2626',
    unit: matchTrace?.config.unit ?? '',
    markerId: hitMarkerId ?? (g.selectedItem?.kind === 'marker' ? g.selectedItem.id : null),
  };
}

/**
 * Draws `image` (a frame drawn for the view `from`, already drawn at identity, so margins and labels stay) moved to
 * the view `to` inside each lane that moves (`movedFrames`: X and Y, linear or log, U4a), and sets `layout`'s domains
 * to the moved ones for the overlay. `k` is device pixels per CSS pixel of the frame.
 */
export function presentMoved(ctx: CanvasRenderingContext2D, image: CanvasImageSource, layout: PlotLayout<PageTrace>, from: FigureView, to: FigureView, k: number): void {
  const r = movedFrames(layout, from, to);
  layout.subplots.forEach((sub, i) => {
    const m = r.moves[i];
    const y = r.y[i];
    if (!m || !y) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sub.x * k, sub.y * k, sub.width * k, sub.height * k);
    ctx.clip();
    ctx.clearRect(sub.x * k, sub.y * k, sub.width * k, sub.height * k);
    ctx.imageSmoothingEnabled = m.sx < 1 || m.sy < 1;
    ctx.setTransform(m.sx, 0, 0, m.sy, m.tx * k, m.ty * k);
    ctx.drawImage(image, 0, 0);
    ctx.restore();
    sub.yLeft = { ...sub.yLeft, min: y.left.min, max: y.left.max };
    if (sub.yRight && y.right) sub.yRight = { ...sub.yRight, min: y.right.min, max: y.right.max };
  });
  layout.xDomain = { ...layout.xDomain, min: r.x.min, max: r.x.max };
}
