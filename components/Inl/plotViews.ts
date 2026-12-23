/**
 * V4b-1 (D36, D37): the page's views of every chart, kept in memory while the page is open (never undone, not saved
 * yet: the session's `plots` come with V4b-2). One store for the whole page, so the strip's tools and buttons, the keys
 * and each chart's canvas (usePlotView.ts) act on the same state: the views and their back/forward history per chart key
 * (lib/inl/plot/view.ts), the pointer tool (`select`, `pan`, `zoom`), Space held, the wheel hint's time and the chart
 * shown (`active`, registered by the hook of the canvas that is visible) with the panels and items it last drew.
 */
import { useSyncExternalStore } from 'react';
import { noteCapsOf } from './plotNotes';
import type { DisplayItem } from '../../lib/plotter/scene/list';
import { DEFAULT_VIEW, type ChartPanel, type ChartView } from '../../lib/inl/plot/frame';
import type * as FitView from '../../lib/inl/plot/fitView';
import { panelItems } from '../../lib/inl/plot/legend';
import { backView, canBack, canForward, fitAll, forwardView, pushView, viewOf, zoomCentre, type Axis, type Views } from '../../lib/inl/plot/view';

export type PlotTool = 'select' | 'pan' | 'zoom' | 'text' | 'arrow' | 'marker';

/** V5b: the tools that place annotations (useChartNotes.tsx takes their presses). */
export const NOTE_TOOLS: readonly PlotTool[] = ['text', 'arrow', 'marker'];
export const noteTool = (t: PlotTool): boolean => NOTE_TOOLS.includes(t);

/** The chart whose canvas is shown: what the keys and the strip's buttons act on. */
export interface ActiveChart {
  key: string;
  /** The panels and items as last drawn. */
  drawn(): { panels: readonly ChartPanel[]; items: readonly DisplayItem[] };
  /** The panel the pointer was last over (or the first). */
  panel(): string;
  /** The axes a pan drag and `+`/`-` change (the Sweep: time only). */
  axes: readonly Axis[];
}

let views: Views = {};
let tool: PlotTool = 'select';
let space = false;
let hintAt = 0;
let hintIs: HintKind = 'wheel';
let dragHinted = false;
let active: ActiveChart | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const subscribeViews = (f: () => void): (() => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
export const getViews = (): Views => views;
export const getTool = (): PlotTool => tool;
export const spaceHeld = (): boolean => space;
export const hintTime = (): number => hintAt;
/** Which hint shows: the plain wheel's, or the first drag zoom's (P4, D51). */
export const hintKind = (): HintKind => hintIs;
export const activeChart = (): ActiveChart | null => active;

/** A new view for `key` (one history entry, or merged into the last one by its gesture). */
export function changeView(key: string, next: ChartView, gesture?: { tag: string; at: number }): void {
  const n = pushView(views, key, next, gesture);
  if (n === views) return;
  views = n;
  emit();
}

export function viewBack(key: string): void {
  const n = backView(views, key);
  if (n !== views) {
    views = n;
    emit();
  }
}

export function viewForward(key: string): void {
  const n = forwardView(views, key);
  if (n !== views) {
    views = n;
    emit();
  }
}

/** Forget a key's view and history (the Sweep when other logs are opened). */
export function forgetView(key: string): void {
  if (!views[key]) return;
  const n = { ...views };
  delete n[key];
  views = n;
  emit();
}

/** V4b-2: every view replaced (a session file's `plots.views`, histories started again from them). */
export function setViews(next: Views): void {
  views = next;
  emit();
}

export function setTool(t: PlotTool): void {
  if (t === tool) return;
  tool = t;
  emit();
}

export function setSpace(on: boolean): void {
  if (on === space) return;
  space = on;
  emit();
}

/** The plain wheel's hint on the status line (shown for `HINT_MS`). */
export const HINT_MS = 2000;
export type HintKind = 'wheel' | 'drag';
export function showHint(kind: HintKind = 'wheel'): void {
  hintAt = performance.now();
  hintIs = kind;
  emit();
}
/** P4 (D51): the first drag zoom of a visit says how drag zoom works, once. */
export function dragHint(): void {
  if (dragHinted) return;
  dragHinted = true;
  showHint('drag');
}

export function setActive(a: ActiveChart): void {
  active = a;
  emit();
}

export function dropActive(a: ActiveChart): void {
  if (active !== a) return;
  active = null;
  emit();
}

// ── What the keys and the buttons do to the chart shown ──

const panelOf = (a: ActiveChart): ChartPanel | undefined => {
  const { panels } = a.drawn();
  const id = a.panel();
  return panels.find((p) => p.id === id) ?? panels[0];
};

/** Fit: double-click, `R` and the Fit button. */
export function fitActive(): void {
  if (active) changeView(active.key, fitAll());
}

/** `Y`: fit y over the x in view, on the panel the pointer was last over. */
export function fitYActive(): void {
  const a = active;
  if (!a) return;
  const p = panelOf(a);
  if (!p) return;
  // K29: its maths come on the first press (kept after); the chart as drawn when pressed.
  const { panels, items } = a.drawn();
  // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
  void (import('../../lib/inl/plot/fitView') as Promise<typeof FitView>).then((m) => changeView(a.key, m.fitY(viewOf(views, a.key), panels, p.id, () => m.itemsYExtent(panelItems(items, p), p))));
}

/** `+` / `-`: zoom about the centre of the panel the pointer was last over. */
export function zoomActive(inward: boolean): void {
  const a = active;
  if (!a) return;
  const p = panelOf(a);
  if (p) changeView(a.key, zoomCentre(viewOf(views, a.key), a.drawn().panels, p.id, inward, a.axes));
}

export const backActive = (): void => {
  if (active) viewBack(active.key);
};
export const forwardActive = (): void => {
  if (active) viewForward(active.key);
};

// ── React ──

/** The view of `key`, re-rendering only when it changes. */
export function useChartView(key: string): ChartView {
  return useSyncExternalStore(subscribeViews, () => viewOf(views, key), () => DEFAULT_VIEW);
}

/** The strip's state: the tool, and whether the chart shown can go back or forward. */
export function useViewStrip(): { tool: PlotTool; key: string | null; back: boolean; fwd: boolean; space: boolean } {
  const t = useSyncExternalStore(subscribeViews, () => tool, () => 'select' as PlotTool);
  const key = useSyncExternalStore(subscribeViews, () => active?.key ?? null, () => null);
  const back = useSyncExternalStore(subscribeViews, () => (active ? canBack(views, active.key) : false), () => false);
  const fwd = useSyncExternalStore(subscribeViews, () => (active ? canForward(views, active.key) : false), () => false);
  const sp = useSyncExternalStore(subscribeViews, () => space, () => false);
  return { tool: t, key, back, fwd, space: sp };
}

// ── Keys (installed once by the page) ──

const inField = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest('[role=dialog],[role=menu]'));
const pressable = (el: EventTarget | null): boolean => el instanceof HTMLElement && !!el.closest('button,a,summary,[role=button],[role=tab],[role=radio],[role=menuitem]');

/**
 * The view keys, not while typing in a field or in a dialog or menu, nor with Ctrl, ⌘ or Alt: `V` `H` `Z` the tools
 * (V5b: `T` `A` `M` the note tools, Escape back to Select),
 * `R` fit, `Y` fit y, `B` / `Shift+B` back and forward, `+` / `-` zoom about the centre, Space held pans.
 * Returns the cleanup. `ready()` says whether a chart can be shown at all.
 */
export function installViewKeys(ready: () => boolean): () => void {
  const down = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || inField(e.target) || !ready()) return;
    if (e.key === ' ') {
      // Space on a button still presses it.
      if (pressable(e.target)) return;
      e.preventDefault();
      setSpace(true);
      return;
    }
    if (e.repeat && !/^[+\-=]$/.test(e.key)) return;
    const k = e.key;
    let done = true;
    if (k === 'v' || k === 'V') setTool('select');
    else if (k === 'h' || k === 'H') setTool('pan');
    else if (k === 'z' || k === 'Z') setTool('zoom');
    else if (k === 't' || k === 'T' || k === 'a' || k === 'A' || k === 'm' || k === 'M') {
      // V5b: a note tool only where the chart shown takes notes (the marker: where it has codes).
      const c = noteCapsOf(active?.key);
      const m = k === 'm' || k === 'M';
      if (c && (!m || c.markers)) setTool(k === 't' || k === 'T' ? 'text' : k === 'a' || k === 'A' ? 'arrow' : 'marker');
      else done = false;
    }
    else if (k === 'Escape' && tool !== 'select') setTool('select');
    else if (!active) done = false;
    else if (k === 'r' || k === 'R') fitActive();
    else if (k === 'y' || k === 'Y') fitYActive();
    else if (k === 'b') backActive();
    else if (k === 'B') forwardActive();
    else if (k === '+' || k === '=') zoomActive(true);
    else if (k === '-' || k === '_') zoomActive(false);
    else done = false;
    if (done) e.preventDefault();
  };
  const up = (e: KeyboardEvent) => {
    if (e.key === ' ') setSpace(false);
  };
  const blur = () => setSpace(false);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', blur);
  };
}
