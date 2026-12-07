/**
 * L6a: the analyser's shell layout, the pattern of components/Plotter/useShellLayout.ts: the mode by width
 * (`shellModeFor`, reused as it is), panel sizes and open panels kept in `localStorage` `inl.layout.v1` (D17),
 * splitters with ARIA (`role=separator`, arrow keys ±16 px, Shift ±64, double-click collapses) and pointer drag;
 * below 1280 px the Inspector overlays the canvas, below 1024 the Logs panel too, below 768 the panels and the dock
 * are bottom sheets (`sheetAfterSwipe`, reused as it is).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { shellModeFor, sheetAfterSwipe, type ShellMode, type SheetSize } from '../../lib/plotter/shellLayout';

export const INL_LAYOUT_KEY = 'inl.layout.v1';
export type InlPane = 'left' | 'right' | 'dock';
export type InlSheet = InlPane;

const LIMITS: Record<InlPane, [number, number]> = { left: [240, 420], right: [280, 440], dock: [120, 600] };

export interface InlLayout {
  left: number;
  right: number;
  dock: number;
  leftOpen: boolean;
  rightOpen: boolean;
  dockOpen: boolean;
}

export const DEFAULT_INL_LAYOUT: Readonly<InlLayout> = Object.freeze({ left: 300, right: 320, dock: 220, leftOpen: true, rightOpen: true, dockOpen: false });

const clamp = (pane: InlPane, v: number) => Math.round(Math.min(LIMITS[pane][1], Math.max(LIMITS[pane][0], v)));

export function parseInlLayout(raw: string | null): InlLayout {
  const out = { ...DEFAULT_INL_LAYOUT };
  if (!raw) return out;
  try {
    const o = JSON.parse(raw) as Partial<Record<keyof InlLayout, unknown>>;
    for (const p of ['left', 'right', 'dock'] as const) if (typeof o[p] === 'number' && Number.isFinite(o[p])) out[p] = clamp(p, o[p] as number);
    for (const k of ['leftOpen', 'rightOpen', 'dockOpen'] as const) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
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
      setLayout(parseInlLayout(window.localStorage.getItem(INL_LAYOUT_KEY)));
    } catch {
      /* storage blocked: the default */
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

  const leftInGrid = (mode === 'wide' || mode === 'medium') && layout.leftOpen;
  const rightInGrid = mode === 'wide' && layout.rightOpen;
  const leftShown = mode === 'phone' ? sheet === 'left' : leftInGrid || overlay === 'left';
  const rightShown = mode === 'phone' ? sheet === 'right' : rightInGrid || overlay === 'right';
  const dockShown = mode === 'phone' ? sheet === 'dock' : layout.dockOpen;

  const toggle = useCallback((pane: InlPane) => {
    if (mode === 'phone') {
      setSheet((s) => (s === pane ? null : pane));
      setSheetSize('half');
      return;
    }
    if (pane === 'dock') return setLayout((l) => ({ ...l, dockOpen: !l.dockOpen }));
    if (pane === 'left' && (mode === 'wide' || mode === 'medium')) return setLayout((l) => ({ ...l, leftOpen: !l.leftOpen }));
    if (pane === 'right' && mode === 'wide') return setLayout((l) => ({ ...l, rightOpen: !l.rightOpen }));
    setOverlay((o) => (o === pane ? null : pane));
  }, [mode]);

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
    '--inl-rw': rightInGrid ? `${layout.right}px` : '0px',
    '--inl-rs': rightInGrid ? 'var(--inl-split)' : '0px',
    '--inl-left': `${layout.left}px`,
    '--inl-right': `${layout.right}px`,
    '--inl-dock': `${layout.dock}px`,
  }) as CSSProperties, [layout, leftInGrid, rightInGrid]);

  return { shellRef, layout, mode, style, dragging, leftShown, rightShown, dockShown, leftInGrid, rightInGrid, overlay, sheet, sheetSize, setSheetSize, toggle, close, splitter, swipe };
}

export type InlLayoutApi = ReturnType<typeof useInlLayout>;
