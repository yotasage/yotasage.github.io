/**
 * K13c (BL454, B-JS): what the page's first load needs of the chart menu (usePlotView.ts): the keys that open it and
 * where a menu opened by the keyboard points. The rest is in chartMenu.ts (the part `menu`), which re-exports these.
 */
import type { ChartPanel } from './frame';

/** Whether a key opens the context menu on a focused chart: Shift+F10 or the Menu key (`ContextMenu`). */
export const isMenuKey = (e: { key: string; shiftKey: boolean; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }): boolean =>
  !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'));

/** Where a menu opened by the keyboard points: the centre of the panel the pointer was last over (else the first usable one). */
export function keyMenuPoint(panels: readonly ChartPanel[], last: string | null): { px: number; py: number; panel: string } | null {
  const ps = panels.filter((p) => p.w > 0 && p.h > 0);
  const p = ps.find((q) => q.id === last) ?? ps[0];
  return p ? { px: Math.round(p.x + p.w / 2), py: Math.round(p.y + p.h / 2), panel: p.id } : null;
}
