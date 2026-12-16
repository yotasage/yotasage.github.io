import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  PLOTTER_SHELL,
  clampPane,
  parseLayout,
  serializeLayout,
  shellModeFor,
  sizeAfterKey,
} from '../../lib/plotter/shellLayout';
import type { ShellLayout, ShellMode, ShellPane, ShellSpec } from '../../lib/plotter/shellLayout';
import type { PlotterUi } from './usePlotterUi';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Width of a side panel's collapsed rail (the panels draw it themselves). */
export const RAIL_W = 38;

function readStored(spec: ShellSpec): ShellLayout {
  try { return parseLayout(window.localStorage.getItem(spec.key), spec); } catch { return { ...spec.defaults }; }
}

function writeStored(spec: ShellSpec, l: ShellLayout) {
  try { window.localStorage.setItem(spec.key, serializeLayout(l)); } catch { /* private mode or full: the layout is only not kept */ }
}

/** What the hook needs of the side panels' open state (the plotter's usePlotterUi; the FFT tool's own state). */
export type ShellPanels = Pick<PlotterUi, 'leftCollapsed' | 'rightCollapsed' | 'setLeftCollapsed' | 'setRightCollapsed'>;

export interface SplitterProps {
  role: 'separator';
  tabIndex: number;
  'aria-orientation': 'vertical' | 'horizontal';
  'aria-valuenow': number;
  'aria-valuemin': number;
  'aria-valuemax': number;
  'aria-controls': string;
  'data-open': boolean;
  'data-pane': ShellPane;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLDivElement>) => void;
}

/**
 * The studio shell's layout (U1b, design.md §3): the panel sizes and the dock, the breakpoint mode, the stored layout
 * (`ys.plotter.layout.v1`) and the splitters. The side panels' open state stays in usePlotterUi (`leftCollapsed`,
 * `rightCollapsed`), which the panels, the toolbar and a canvas selection already use; this hook reads it, starts it
 * from the stored layout and keeps it. A splitter drag moves the CSS variable on the shell element only, so React
 * renders nothing but the canvas's own resize while the pointer moves; the size is kept when the pointer is released.
 * `spec` (FFT U1c-1) gives another studio its own key, limits, first-visit layout and pane ids; the default is the
 * plotter's.
 */
export function useShellLayout(ui: ShellPanels, spec: ShellSpec = PLOTTER_SHELL) {
  const { limits, defaults, ids } = spec;
  const shellRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<ShellMode>('wide');
  const [sizes, setSizes] = useState({ left: defaults.left, right: defaults.right, dock: defaults.dock });
  const [dockOpen, setDockOpen] = useState(defaults.dockOpen);
  const stored = useRef<ShellLayout | null>(null);
  const { leftCollapsed, rightCollapsed, setLeftCollapsed, setRightCollapsed } = ui;

  // Read the stored layout before the first paint; the panels that overlay the canvas at this width start closed.
  useIsoLayoutEffect(() => {
    const l = readStored(spec);
    stored.current = l;
    const m = shellModeFor(window.innerWidth);
    setMode(m);
    setSizes({ left: l.left, right: l.right, dock: l.dock });
    // Below 768 px (U5a) the panels and the dock are sheets over the plot: every one starts closed.
    setDockOpen(m === 'phone' ? false : l.dockOpen);
    setLeftCollapsed(m === 'narrow' || m === 'phone' ? true : !l.leftOpen);
    setRightCollapsed(m === 'wide' ? !l.rightOpen : true);
    const queries = [768, 1024, 1280].map((w) => window.matchMedia(`(min-width: ${w}px)`));
    let last = m;
    const onChange = () => {
      const next = shellModeFor(window.innerWidth);
      if (next === last) return;
      last = next;
      setMode(next);
      // A panel that would now cover the canvas is closed; it opens again from its rail or the toolbar.
      if (next === 'narrow') { setLeftCollapsed(true); setRightCollapsed(true); }
      if (next === 'medium') setRightCollapsed(true);
      if (next === 'phone') { setLeftCollapsed(true); setRightCollapsed(true); setDockOpen(false); }
    };
    queries.forEach((q) => q.addEventListener('change', onChange));
    return () => queries.forEach((q) => q.removeEventListener('change', onChange));
    // The spec is fixed for a page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setLeftCollapsed, setRightCollapsed]);

  // Keep the layout: sizes always; a side panel's open state only where it sits beside the canvas (an overlay that
  // was opened for a moment is not the visitor's layout).
  useEffect(() => {
    const prev = stored.current;
    if (!prev) return;
    const next: ShellLayout = {
      ...prev,
      left: sizes.left,
      right: sizes.right,
      dock: sizes.dock,
      // A phone sheet opened for a moment is not the desktop's dock either.
      dockOpen: mode === 'phone' ? prev.dockOpen : dockOpen,
      leftOpen: mode === 'wide' || mode === 'medium' ? !leftCollapsed : prev.leftOpen,
      rightOpen: mode === 'wide' ? !rightCollapsed : prev.rightOpen,
    };
    if (serializeLayout(next) === serializeLayout(prev)) return;
    stored.current = next;
    writeStored(spec, next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sizes, dockOpen, leftCollapsed, rightCollapsed, mode]);

  const isOpen = useCallback((pane: ShellPane) => (pane === 'left' ? !leftCollapsed : pane === 'right' ? !rightCollapsed : dockOpen), [leftCollapsed, rightCollapsed, dockOpen]);
  const setOpen = useCallback((pane: ShellPane, open: boolean) => {
    if (pane === 'left') setLeftCollapsed(!open);
    else if (pane === 'right') setRightCollapsed(!open);
    else setDockOpen(open);
  }, [setLeftCollapsed, setRightCollapsed]);

  const cssVar = (pane: ShellPane) => (pane === 'left' ? '--sh-left' : pane === 'right' ? '--sh-right' : '--sh-dock');
  const cssValue = (pane: ShellPane, v: number) => (pane === 'dock' ? `${(v * 100).toFixed(2)}%` : `${Math.round(v)}px`);

  const splitter = (pane: ShellPane): SplitterProps => {
    const open = isOpen(pane);
    const value = sizes[pane];
    const grow = pane === 'left' ? 'ArrowRight' : pane === 'right' ? 'ArrowLeft' : 'ArrowUp';
    const scale = pane === 'dock' ? 100 : 1;
    return {
      role: 'separator',
      tabIndex: 0,
      'aria-orientation': pane === 'dock' ? 'horizontal' : 'vertical',
      'aria-valuenow': open ? Math.round(value * scale) : 0,
      'aria-valuemin': 0,
      'aria-valuemax': Math.round(limits[pane].max * scale),
      'aria-controls': ids[pane],
      'data-open': open,
      'data-pane': pane,
      onDoubleClick: () => setOpen(pane, !open),
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(pane, !open); return; }
        const next = sizeAfterKey(pane, value, e.key, e.shiftKey, grow, limits);
        if (next === null) return;
        e.preventDefault();
        e.stopPropagation();
        setSizes((s) => ({ ...s, [pane]: next }));
        if (!open) setOpen(pane, true);
      },
      onPointerDown: (e) => {
        if (e.button !== 0) return;
        const el = e.currentTarget;
        const shell = shellRef.current;
        const body = bodyRef.current;
        if (!shell || !body) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const x0 = e.clientX;
        const start = open ? value : limits[pane].min;
        const rect = body.getBoundingClientRect();
        let current = value;
        let moved = false;
        const move = (ev: PointerEvent) => {
          const d = pane === 'left' ? ev.clientX - x0 : x0 - ev.clientX;
          if (!moved && Math.abs(pane === 'dock' ? ev.clientY - e.clientY : d) < 3) return;
          if (!moved) {
            moved = true;
            shell.dataset.dragging = pane;
            if (!open) setOpen(pane, true);
          }
          current = pane === 'dock'
            ? clampPane('dock', (rect.bottom - ev.clientY) / Math.max(1, rect.height), limits)
            : clampPane(pane, start + d, limits);
          shell.style.setProperty(cssVar(pane), cssValue(pane, current));
        };
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          delete shell.dataset.dragging;
          if (moved) setSizes((s) => ({ ...s, [pane]: current }));
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      },
    };
  };

  const style = {
    '--sh-left': cssValue('left', sizes.left),
    '--sh-right': cssValue('right', sizes.right),
    '--sh-dock': cssValue('dock', sizes.dock),
    '--sh-rail': `${RAIL_W}px`,
  } as CSSProperties;

  return { shellRef, bodyRef, mode, sizes, dockOpen, setDockOpen, setOpen, splitter, style };
}
