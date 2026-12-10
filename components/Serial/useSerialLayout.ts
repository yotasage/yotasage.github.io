import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { clampPane, LAYOUT_LIMITS, parseLayout, serializeLayout, shellModeFor, sizeAfterKey } from '../../lib/plotter/shellLayout';
import type { ShellLayout, ShellMode } from '../../lib/plotter/shellLayout';
import { DEFAULT_EXTRAS, parseExtras, withExtras } from '../../lib/serial/page/layoutExtras';
import type { FoldPart, LayoutExtras, RightTab, SerialView } from '../../lib/serial/page/layoutExtras';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The serial monitor's panel sizes and open states (D19: `serial.*`), in the plotter's checked form (no dock). */
export const SERIAL_LAYOUT_KEY = 'serial.layout';
/** A collapsed side panel's rail (px). */
export const RAIL_W = 38;

type Pane = 'left' | 'right';
/** Which part of the left column was asked for (the phone's sheet shows only that part, D300). */
export type LeftPart = 'ports' | 'loggers';

/**
 * The shell's mode for a width (D301): the plotter's breakpoints, except that from 1024 px the serial monitor's Inspector
 * sits beside the terminal and narrows it ('wide'), never over the find bar, the send bar and the macros. Below 1024 the
 * side panels still overlay ('narrow'), below 768 they are the phone's sheets.
 */
export function serialModeFor(width: number): ShellMode {
  const m = shellModeFor(width);
  return m === 'medium' ? 'wide' : m;
}

function readStored(): { l: ShellLayout; x: LayoutExtras } {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SERIAL_LAYOUT_KEY);
  } catch {
    // private mode: the defaults
  }
  return { l: parseLayout(raw), x: parseExtras(raw) };
}

/** U1a: whether the Monitor tab is shown (the Monitor's page keys act only then, D349); true before the shell is drawn. */
export function monitorShown(): boolean {
  if (typeof document === 'undefined') return true;
  const v = document.querySelector<HTMLElement>('[data-testid=serial-shell]')?.dataset.view;
  return !v || v === 'monitor';
}

export interface SerialSplitterProps {
  role: 'separator';
  tabIndex: number;
  'aria-orientation': 'vertical';
  'aria-valuenow': number;
  'aria-valuemin': number;
  'aria-valuemax': number;
  'aria-controls': string;
  'data-open': boolean;
  'data-pane': Pane;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLDivElement>) => void;
}

/**
 * The shell's layout (S5a1, after the plotter's useShellLayout): the breakpoint mode (from 1024 px the panels sit
 * beside the terminal, D301; 768–1023 both overlay it; below 768 they are the phone's sheets, PhoneSheets.tsx), the
 * panel widths and open states kept under `serial.layout`, and the splitters (drag, arrows, Home/End, Enter). A drag
 * moves the CSS variable only; React renders once when it ends.
 */
export function useSerialLayout() {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<ShellMode>('wide');
  const [sizes, setSizes] = useState({ left: 260, right: 300 });
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(false);
  const [leftPart, setLeftPart] = useState<LeftPart>('ports');
  // U1a: the title bar's tab (R17, D346) and the folded sections of the left column (R21, D350), kept at every width
  const [view, setView] = useState<SerialView>(DEFAULT_EXTRAS.view);
  const [folded, setFolded] = useState<LayoutExtras['folded']>(DEFAULT_EXTRAS.folded);
  // U1b (R16, D383): the right sidebar's chosen tab, kept as layout (not an undo entry)
  const [rightTab, setRightTab] = useState<RightTab>(DEFAULT_EXTRAS.rightTab);
  // U1b: the state read from storage is in place (the first effects after load still see the defaults, which must not
  // be written over what was kept)
  const [ready, setReady] = useState(false);
  const stored = useRef<ShellLayout | null>(null);
  const storedText = useRef('');

  useIsoLayoutEffect(() => {
    const { l, x } = readStored();
    stored.current = l;
    storedText.current = withExtras(serializeLayout(l), x);
    setView(x.view);
    setFolded(x.folded);
    setRightTab(x.rightTab);
    setReady(true);
    const m = serialModeFor(window.innerWidth);
    setMode(m);
    setSizes({ left: l.left, right: l.right });
    setLeftOpen(m === 'wide' ? l.leftOpen : false);
    // From 1024 to 1279 px the Inspector starts closed, as it did when it overlaid: the terminal keeps its width until
    // something opens it.
    setRightOpen(m === 'wide' && window.innerWidth >= 1280 ? l.rightOpen : false);
    const queries = [768, 1024, 1280].map((w) => window.matchMedia(`(min-width: ${w}px)`));
    let last = m;
    const onChange = () => {
      const next = serialModeFor(window.innerWidth);
      if (next === last) return;
      last = next;
      setMode(next);
      if (next === 'narrow' || next === 'phone') {
        setLeftOpen(false);
        setRightOpen(false);
      }
    };
    queries.forEach((q) => q.addEventListener('change', onChange));
    return () => queries.forEach((q) => q.removeEventListener('change', onChange));
  }, []);

  useEffect(() => {
    const prev = stored.current;
    if (!prev || !ready) return;
    const next: ShellLayout = {
      ...prev,
      left: sizes.left,
      right: sizes.right,
      leftOpen: mode === 'wide' ? leftOpen : prev.leftOpen,
      rightOpen: mode === 'wide' ? rightOpen : prev.rightOpen,
    };
    const text = withExtras(serializeLayout(next), { view, folded, rightTab });
    stored.current = next;
    if (text === storedText.current) return;
    storedText.current = text;
    try {
      window.localStorage.setItem(SERIAL_LAYOUT_KEY, text);
    } catch {
      // private mode or full: the layout is only not kept
    }
  }, [sizes, leftOpen, rightOpen, mode, view, folded, rightTab, ready]);

  /** Folds or unfolds a section of the left column (R21, D350); not an undo entry, as the panels' open states. */
  const setFold = useCallback((part: FoldPart, fold: boolean) => setFolded((f) => (f[part] === fold ? f : { ...f, [part]: fold })), []);

  const setOpen = useCallback((pane: Pane, open: boolean) => (pane === 'left' ? setLeftOpen(open) : setRightOpen(open)), []);
  /** Opens the left column on the part asked for (the status line's loggers chip, the phone's Ports and Loggers) and
   * brings that part into view once it is drawn. */
  const showLeft = useCallback((part: LeftPart) => {
    setLeftPart(part);
    setLeftOpen(true);
    setFold(part, false);
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`#serial-left-pane [data-testid=${part === 'loggers' ? 'serial-loggers' : 'serial-ports'}]`);
      el?.scrollIntoView({ block: 'nearest' });
    });
  }, [setFold]);
  const cssVar = (pane: Pane) => (pane === 'left' ? '--sh-left' : '--sh-right');

  const splitter = (pane: Pane): SerialSplitterProps => {
    const open = pane === 'left' ? leftOpen : rightOpen;
    const value = sizes[pane];
    const grow = pane === 'left' ? 'ArrowRight' : 'ArrowLeft';
    return {
      role: 'separator',
      tabIndex: 0,
      'aria-orientation': 'vertical',
      'aria-valuenow': open ? Math.round(value) : 0,
      'aria-valuemin': 0,
      'aria-valuemax': LAYOUT_LIMITS[pane].max,
      'aria-controls': pane === 'left' ? 'serial-left-pane' : 'serial-right-pane',
      'data-open': open,
      'data-pane': pane,
      onDoubleClick: () => setOpen(pane, !open),
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setOpen(pane, !open);
          return;
        }
        const next = sizeAfterKey(pane, value, e.key, e.shiftKey, grow);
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
        if (!shell) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const x0 = e.clientX;
        const start = open ? value : LAYOUT_LIMITS[pane].min;
        let current = value;
        let moved = false;
        const move = (ev: PointerEvent) => {
          const d = pane === 'left' ? ev.clientX - x0 : x0 - ev.clientX;
          if (!moved && Math.abs(d) < 3) return;
          if (!moved) {
            moved = true;
            shell.dataset.dragging = pane;
            if (!open) setOpen(pane, true);
          }
          current = clampPane(pane, start + d);
          shell.style.setProperty(cssVar(pane), `${Math.round(current)}px`);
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
    '--sh-left': `${Math.round(sizes.left)}px`,
    '--sh-right': `${Math.round(sizes.right)}px`,
    '--sh-rail': `${RAIL_W}px`,
  } as CSSProperties;

  return { shellRef, bodyRef, mode, leftOpen, rightOpen, setOpen, leftPart, setLeftPart, showLeft, splitter, style, view, setView, folded, setFold, rightTab, setRightTab };
}
