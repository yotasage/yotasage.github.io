/**
 * K13c (BL454): which chart's context menu is open, and where; one at a time on the page. usePlotView.ts opens it (a
 * right click without a drag, a long press, Shift+F10 or the Menu key on a focused chart); the chart's legend slot
 * (useChartLegend.tsx) renders the part `chartMenu`'s ChartMenu for its own key while it is open.
 */
import { useSyncExternalStore } from 'react';
import type { ChartPanel } from '../../lib/inl/plot/frame';

export interface MenuAt {
  /** The chart key. */
  key: string;
  /** Viewport point the menu opens at. */
  x: number;
  y: number;
  /** The same point in the chart box's px. */
  px: number;
  py: number;
  /** The panel under the point, as drawn (or the one a keyboard opening points at). */
  panel: ChartPanel | null;
  /** Opened by the keyboard (focus goes back to `back` when it closes). */
  keyboard: boolean;
  back: HTMLElement | null;
  /** Opened at (performance.now()), so the browser's own menu event that follows is swallowed. */
  at: number;
}

let open: MenuAt | null = null;
const subs = new Set<() => void>();
const emit = () => {
  for (const f of [...subs]) f();
};
const subscribe = (f: () => void): (() => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function openChartMenu(m: Omit<MenuAt, 'at'>): void {
  open = { ...m, at: typeof performance === 'undefined' ? 0 : performance.now() };
  emit();
}

export function closeChartMenu(): void {
  if (!open) return;
  open = null;
  emit();
}

export const chartMenuOpen = (): MenuAt | null => open;

/** The menu open on `key`, or null (renders only when that changes). */
export function useChartMenu(key: string): MenuAt | null {
  return useSyncExternalStore(subscribe, () => (open?.key === key ? open : null), () => null);
}
