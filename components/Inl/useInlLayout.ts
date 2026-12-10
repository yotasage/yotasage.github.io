/**
 * L6a: the analyser's shell layout, the pattern of components/Plotter/useShellLayout.ts: the mode by width
 * (`shellModeFor`, reused as it is), panel sizes and open panels kept in `localStorage`, splitters with ARIA
 * (`role=separator`, arrow keys ±16 px, Shift ±64, double-click collapses) and pointer drag; below 768 the panels and
 * the dock are bottom sheets (`sheetAfterSwipe`, reused as it is).
 * V1a (D27, D28): the left pane is Logs & Setup and the right one the Results rail, kept in `inl.layout.v2` (v1's
 * right width was the Inspector's, so only its left width, open flags and dock height carry over); first-visit widths
 * 280/280 at 1440 px and up, 260/260 below; at medium width (1024–1279) the rail stays in the grid and Logs & Setup
 * overlays the stage, below 1024 both overlay.
 * W4b-1 (D61, D62): the right panel holds the tabs Results and Inspector, the tab kept as `rightTab` in `inl.layout.v3`
 * (v2 read: its left width, open flags and dock height, and its right width when the visitor had changed it); first-visit
 * widths 280/300 from 1440 px, 260/280 below, the right panel 240–420; closed at wide or medium width it is the
 * InspectorFrame's narrow rail (`railShown`, 38 px as the plotter's); `showRight(tab)` opens it (a phone's right sheet) at a tab.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { shellModeFor, sheetAfterSwipe, type ShellMode, type SheetSize } from '../../lib/plotter/shellLayout';

export const INL_LAYOUT_KEY = 'inl.layout.v3';
export const INL_LAYOUT_V2 = 'inl.layout.v2';
export const INL_LAYOUT_V1 = 'inl.layout.v1';
export type InlPane = 'left' | 'right' | 'dock';
export type InlSheet = InlPane;
/** W4b-1 (D61): the right panel's tabs, Results first. */
export type RightTab = 'results' | 'inspector';
export const RIGHT_TABS: readonly RightTab[] = ['results', 'inspector'];
/** The collapsed right panel's rail, as the plotter's (useShellLayout's RAIL_W). */
export const INL_RAIL_W = 38;

const LIMITS: Record<InlPane, [number, number]> = { left: [240, 420], right: [240, 420], dock: [120, 600] };

export interface InlLayout {
  left: number;
  right: number;
  dock: number;
  leftOpen: boolean;
  rightOpen: boolean;
  dockOpen: boolean;
  rightTab: RightTab;
}

export const DEFAULT_INL_LAYOUT: Readonly<InlLayout> = Object.freeze({ left: 280, right: 300, dock: 220, leftOpen: true, rightOpen: true, dockOpen: false, rightTab: 'results' as RightTab });

/** D62's first-visit layout for a window `width` px wide: 280/300 from 1440 px, 260/280 below. */
export function defaultInlLayout(width: number): InlLayout {
  const wide = width >= 1440;
  return { ...DEFAULT_INL_LAYOUT, left: wide ? 280 : 260, right: wide ? 300 : 280 };
}

const clamp = (pane: InlPane, v: number) => Math.round(Math.min(LIMITS[pane][1], Math.max(LIMITS[pane][0], v)));

/**
 * The kept layout (v3); else v2's left width, open flags, dock height and its right width when it was not v2's
 * first-visit one (280 from 1440 px, 260 below), the tab Results; else v1's left width, open flags and dock height.
 */
export function parseInlLayout(raw: string | null, width = 1440, v2: string | null = null, v1: string | null = null): InlLayout {
  const out = defaultInlLayout(width);
  const read = (text: string, panes: readonly InlPane[]) => {
    const o = JSON.parse(text) as Partial<Record<keyof InlLayout, unknown>>;
    for (const p of panes) if (typeof o[p] === 'number' && Number.isFinite(o[p])) out[p] = clamp(p, o[p] as number);
    for (const k of ['leftOpen', 'rightOpen', 'dockOpen'] as const) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
    if (RIGHT_TABS.includes(o.rightTab as RightTab)) out.rightTab = o.rightTab as RightTab;
    return o;
  };
  try {
    if (raw) read(raw, ['left', 'right', 'dock']);
    else if (v2) {
      const o = read(v2, ['left', 'dock']);
      if (typeof o.right === 'number' && Number.isFinite(o.right) && o.right !== (width >= 1440 ? 280 : 260)) out.right = clamp('right', o.right);
      out.rightTab = 'results';
    } else if (v1) read(v1, ['left', 'dock']);
  } catch {
    /* the default */
  }
  return out;
}

export interface SplitterProps {
  role: 'separator';
  tabIndex: number;
  'aria-orientation': 'vertical' | 'horizontal';
  'aria-valuenow': number;
  'aria-valuemin': number;
  'aria-valuemax': number;
  'data-pane': InlPane;
  onPointerDown(e: PointerEvent<HTMLDivElement>): void;
  onKeyDown(e: KeyboardEvent<HTMLDivElement>): void;
  onDoubleClick(): void;
}

export function useInlLayout() {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<InlLayout>(DEFAULT_INL_LAYOUT);
  const [mode, setMode] = useState<ShellMode>('wide');
  const [overlay, setOverlay] = useState<'left' | 'right' | null>(null);
  const [sheet, setSheet] = useState<InlSheet | null>(null);
  const [sheetSize, setSheetSize] = useState<SheetSize>('half');
  const [dragging, setDragging] = useState<InlPane | null>(null);
  const loaded = useRef(false);

  useLayoutEffect(() => {
    try {
      const ls = window.localStorage;
      setLayout(parseInlLayout(ls.getItem(INL_LAYOUT_KEY), window.innerWidth, ls.getItem(INL_LAYOUT_V2), ls.getItem(INL_LAYOUT_V1)));
    } catch {
      setLayout(defaultInlLayout(window.innerWidth));
    }
    loaded.current = true;
    const measure = () => setMode(shellModeFor(window.innerWidth));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    if (!loaded.current || dragging) return;
    try {
      window.localStorage.setItem(INL_LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      /* storage blocked */
    }
  }, [layout, dragging]);

  useEffect(() => {
    setOverlay(null);
    setSheet(null);
  }, [mode]);

  const leftInGrid = mode === 'wide' && layout.leftOpen;
  const rightInGrid = (mode === 'wide' || mode === 'medium') && layout.rightOpen;
  const leftShown = mode === 'phone' ? sheet === 'left' : leftInGrid || overlay === 'left';
  const rightShown = mode === 'phone' ? sheet === 'right' : rightInGrid || overlay === 'right';
  const dockShown = mode === 'phone' ? sheet === 'dock' : layout.dockOpen;
  const railShown = (mode === 'wide' || mode === 'medium') && !layout.rightOpen;

  const toggle = useCallback((pane: InlPane) => {
    if (mode === 'phone') {
      setSheet((s) => (s === pane ? null : pane));
      setSheetSize('half');
      return;
    }
    if (pane === 'dock') return setLayout((l) => ({ ...l, dockOpen: !l.dockOpen }));
    if (pane === 'left' && mode === 'wide') return setLayout((l) => ({ ...l, leftOpen: !l.leftOpen }));
    if (pane === 'right' && (mode === 'wide' || mode === 'medium')) return setLayout((l) => ({ ...l, rightOpen: !l.rightOpen }));
    setOverlay((o) => (o === pane ? null : pane));
  }, [mode]);

  /** W4b-1: the right panel's tab; `showRight` also opens the panel (a phone's right sheet, an overlay below 1024). */
  const setRightTab = useCallback((tab: RightTab) => setLayout((l) => (l.rightTab === tab ? l : { ...l, rightTab: tab })), []);
  const showRight = useCallback((tab: RightTab) => {
    setLayout((l) => ({ ...l, rightTab: tab, rightOpen: mode === 'wide' || mode === 'medium' ? true : l.rightOpen }));
    if (mode === 'phone') setSheet('right');
    else if (mode !== 'wide' && mode !== 'medium') setOverlay('right');
  }, [mode]);
  /** The phone bar's Results and Inspector: the right sheet at that tab, or closed when it already shows it. */
  const sheetTab = useCallback((tab: RightTab) => {
    if (sheet === 'right' && layout.rightTab === tab) return setSheet(null);
    setRightTab(tab);
    setSheet('right');
    setSheetSize('half');
  }, [sheet, layout.rightTab, setRightTab]);

  const close = useCallback((pane: InlPane) => {
    if (mode === 'phone') setSheet((s) => (s === pane ? null : s));
    else if (pane === 'dock') setLayout((l) => ({ ...l, dockOpen: false }));
    else if (overlay === pane) setOverlay(null);
    else setLayout((l) => ({ ...l, [pane === 'left' ? 'leftOpen' : 'rightOpen']: false }));
  }, [mode, overlay]);

  const splitter = useCallback((pane: InlPane): SplitterProps => {
    const [min, max] = LIMITS[pane];
    const sign = pane === 'left' ? 1 : -1;
    return {
      role: 'separator',
      tabIndex: 0,
      'aria-orientation': pane === 'dock' ? 'horizontal' : 'vertical',
      'aria-valuenow': layout[pane],
      'aria-valuemin': min,
      'aria-valuemax': max,
      'data-pane': pane,
      onPointerDown: (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const start = pane === 'dock' ? e.clientY : e.clientX;
        const from = layout[pane];
        setDragging(pane);
        const move = (ev: globalThis.PointerEvent) => {
          const d = (pane === 'dock' ? ev.clientY : ev.clientX) - start;
          setLayout((l) => ({ ...l, [pane]: clamp(pane, from + (pane === 'dock' ? -d : sign * d)) }));
        };
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          setDragging(null);
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      },
      onKeyDown: (e) => {
        const grow = pane === 'dock' ? 'ArrowUp' : pane === 'left' ? 'ArrowRight' : 'ArrowLeft';
        const shrink = pane === 'dock' ? 'ArrowDown' : pane === 'left' ? 'ArrowLeft' : 'ArrowRight';
        const step = e.shiftKey ? 64 : 16;
        let v: number | null = null;
        if (e.key === grow) v = layout[pane] + step;
        else if (e.key === shrink) v = layout[pane] - step;
        else if (e.key === 'Home') v = min;
        else if (e.key === 'End') v = max;
        if (v === null) return;
        e.preventDefault();
        setLayout((l) => ({ ...l, [pane]: clamp(pane, v as number) }));
      },
      onDoubleClick: () => close(pane),
    };
  }, [layout, close]);

  /** A swipe on a sheet's head: to half, full or closed (`sheetAfterSwipe`). */
  const swipe = useCallback((dy: number) => {
    const next = sheetAfterSwipe(sheetSize, dy, window.innerHeight);
    if (next === 'closed') setSheet(null);
    else setSheetSize(next);
  }, [sheetSize]);

  const style = useMemo(() => ({
    '--inl-lw': leftInGrid ? `${layout.left}px` : '0px',
    '--inl-ls': leftInGrid ? 'var(--inl-split)' : '0px',
    '--inl-rw': rightInGrid ? `${layout.right}px` : railShown ? `${INL_RAIL_W}px` : '0px',
    '--inl-rs': rightInGrid ? 'var(--inl-split)' : '0px',
    '--inl-left': `${layout.left}px`,
    '--inl-right': `${layout.right}px`,
    '--inl-dock': `${layout.dock}px`,
  }) as CSSProperties, [layout, leftInGrid, rightInGrid, railShown]);

  return { shellRef, layout, mode, style, dragging, leftShown, rightShown, dockShown, leftInGrid, rightInGrid, railShown, overlay, sheet, sheetSize, setSheetSize, toggle, close, splitter, swipe, setRightTab, showRight, sheetTab };
}

export type InlLayoutApi = ReturnType<typeof useInlLayout>;
