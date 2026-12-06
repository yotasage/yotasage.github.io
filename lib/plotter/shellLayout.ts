// The studio shell's panel sizes (U1b, design.md §3): the left panel (Data & Layers), the right Inspector and the
// dock, kept in localStorage under `ys.plotter.layout.v1`. Read with every field validated on its own: a value of the
// wrong type, not finite or outside its range is ignored (the default is used), so a damaged or hand-edited entry can
// never give a layout without a canvas.

export const LAYOUT_KEY = 'ys.plotter.layout.v1';

/** Widths in CSS pixels; the dock as a fraction of the shell's body height (0–50 %, design.md §3). */
export const LAYOUT_LIMITS = {
  left: { min: 240, max: 360 },
  right: { min: 280, max: 400 },
  dock: { min: 0.12, max: 0.5 },
} as const;

export type ShellPane = keyof typeof LAYOUT_LIMITS;

export interface ShellLayout {
  left: number;
  right: number;
  dock: number;
  leftOpen: boolean;
  rightOpen: boolean;
  dockOpen: boolean;
}

/** The first visit: Data & Layers open, the Inspector closed until something is selected (it opens itself then), the dock closed. */
export const DEFAULT_LAYOUT: Readonly<ShellLayout> = Object.freeze({
  left: 248,
  right: 300,
  dock: 0.3,
  leftOpen: true,
  rightOpen: false,
  dockOpen: false,
});

/** The breakpoints of design.md §3: which panels sit beside the canvas and which overlay it. */
export type ShellMode = 'phone' | 'narrow' | 'medium' | 'wide';

export function shellModeFor(width: number): ShellMode {
  if (width >= 1280) return 'wide';
  if (width >= 1024) return 'medium';
  if (width >= 768) return 'narrow';
  return 'phone';
}

export function clampPane(pane: ShellPane, value: number): number {
  const { min, max } = LAYOUT_LIMITS[pane];
  return Math.min(max, Math.max(min, value));
}

function sizeOr(pane: ShellPane, v: unknown): number {
  const { min, max } = LAYOUT_LIMITS[pane];
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : DEFAULT_LAYOUT[pane];
}

function flagOr(key: 'leftOpen' | 'rightOpen' | 'dockOpen', v: unknown): boolean {
  return typeof v === 'boolean' ? v : DEFAULT_LAYOUT[key];
}

/** The stored layout, each field validated on its own; anything unreadable gives the default. */
export function parseLayout(raw: string | null | undefined): ShellLayout {
  let o: unknown = null;
  if (typeof raw === 'string' && raw.length > 0 && raw.length < 4096) {
    try { o = JSON.parse(raw); } catch { o = null; }
  }
  const r = (o && typeof o === 'object' && !Array.isArray(o) ? o : {}) as Record<string, unknown>;
  return {
    left: sizeOr('left', r.left),
    right: sizeOr('right', r.right),
    dock: sizeOr('dock', r.dock),
    leftOpen: flagOr('leftOpen', r.leftOpen),
    rightOpen: flagOr('rightOpen', r.rightOpen),
    dockOpen: flagOr('dockOpen', r.dockOpen),
  };
}

export function serializeLayout(l: ShellLayout): string {
  return JSON.stringify({
    left: Math.round(l.left),
    right: Math.round(l.right),
    dock: Math.round(l.dock * 1000) / 1000,
    leftOpen: l.leftOpen,
    rightOpen: l.rightOpen,
    dockOpen: l.dockOpen,
  });
}

/**
 * The new size of a pane after a splitter key: arrows step 16 px (2 % of the body for the dock), with Shift 64 px
 * (8 %); Home and End go to the limits. `grow` is the arrow that makes the pane larger (Right for the left panel,
 * Left for the Inspector, Up for the dock). `null` for a key the splitter does not handle.
 */
export function sizeAfterKey(pane: ShellPane, value: number, key: string, shift: boolean, grow: 'ArrowRight' | 'ArrowLeft' | 'ArrowUp'): number | null {
  const { min, max } = LAYOUT_LIMITS[pane];
  if (key === 'Home') return min;
  if (key === 'End') return max;
  const shrink = grow === 'ArrowRight' ? 'ArrowLeft' : grow === 'ArrowLeft' ? 'ArrowRight' : 'ArrowDown';
  if (key !== grow && key !== shrink) return null;
  const step = pane === 'dock' ? (shift ? 0.08 : 0.02) : shift ? 64 : 16;
  return clampPane(pane, value + (key === grow ? step : -step));
}

/** A phone sheet's height (U5a, design.md §9): half the window or nearly all of it. */
export type SheetSize = 'half' | 'full';

/**
 * What a vertical swipe on a phone sheet's handle does (U5a): `dy` is the finger's travel in CSS pixels (down is
 * positive), `height` the sheet's height. Up by at least `min` grows a half sheet to full; down by at least `min`
 * makes a full sheet half and closes a half one; a long swipe down (over 60 % of the sheet) closes either. A shorter
 * travel keeps the size, so a tap or a small slip of the finger changes nothing.
 */
export function sheetAfterSwipe(size: SheetSize, dy: number, height: number, min = 48): SheetSize | 'closed' {
  if (!Number.isFinite(dy)) return size;
  if (dy <= -min) return 'full';
  if (dy >= min) return size === 'half' || dy >= 0.6 * Math.max(height, min) ? 'closed' : 'half';
  return size;
}
