/**
 * K13c (BL454, BL431): the pure parts of the charts' context menu and the legend's keys (components/Inl/ChartMenu.tsx,
 * LegendKeys.tsx): a point's values on a panel, the menu header's numbers, the trace a menu acts on, the keys that
 * move in the menu, the legend's arrow keys and the menu's place in the window. The keys that open it and where a menu
 * opened by the keyboard points are in menuKeys.ts (the page's first load), re-exported here.
 */
import type { ChartPanel, ChartTrace } from './frame';

export { isMenuKey, keyMenuPoint } from './menuKeys';

/** The data values at a point of a panel (px, py in the box's px), log-aware; null outside a usable panel. */
export function panelValueAt(p: ChartPanel, px: number, py: number): { x: number; y: number } | null {
  if (!(p.w > 0 && p.h > 0)) return null;
  const fx = (px - p.x) / p.w;
  const fy = (p.y + p.h - py) / p.h;
  const at = (lo: number, hi: number, f: number, log: boolean) =>
    log && lo > 0 && hi > 0 ? Math.exp(Math.log(lo) + f * (Math.log(hi) - Math.log(lo))) : lo + f * (hi - lo);
  return { x: at(p.x0, p.x1, fx, p.xLog), y: at(p.y0, p.y1, fy, p.yLog) };
}

/** A value for the menu's header: four significant digits (whole numbers from 1000), an exponent beyond 1e±5, no trailing zeros, a real minus. */
export function menuNumber(v: number): string {
  if (!Number.isFinite(v)) return '–';
  if (v === 0) return '0';
  const a = Math.abs(v);
  let s: string;
  if (a >= 1e5 || a < 1e-4) {
    const [m, e] = v.toExponential(3).split('e');
    s = `${m.replace(/\.?0+$/, '')}e${Number(e)}`;
  } else if (a >= 1000) s = String(Math.round(v));
  else s = v.toPrecision(4).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return s.replace(/-/g, '−');
}

/**
 * The trace a menu acts on: the legend entry under the point when there is one, else the first shown trace of the
 * panel under it (the legend's order: the chart's own first trace), else the chart's first shown trace.
 */
export function menuTrace(traces: readonly ChartTrace[], hidden: (id: string) => boolean, panel: string | null, legendId: string | null): ChartTrace | null {
  if (legendId) {
    const l = traces.find((q) => q.id === legendId);
    if (l) return l;
  }
  const shown = traces.filter((q) => !hidden(q.id));
  return (panel ? shown.find((q) => q.panel === panel) : undefined) ?? shown[0] ?? null;
}

/**
 * The item a key moves to in a menu of `enabled.length` items (the WAI-ARIA menu: ↓ ↑ wrap around, Home and End;
 * disabled items are skipped). `at` is the item focused now (-1: none). Null for any other key, or no item to go to.
 */
export function menuStep(at: number, key: string, enabled: readonly boolean[]): number | null {
  const n = enabled.length;
  const ok = enabled.map((e, i) => (e ? i : -1)).filter((i) => i >= 0);
  if (!ok.length) return null;
  if (key === 'Home') return ok[0];
  if (key === 'End') return ok[ok.length - 1];
  const dir = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
  if (!dir) return null;
  for (let k = 1; k <= n; k++) {
    const i = (((at + dir * k) % n) + n) % n;
    if (enabled[i]) return i;
  }
  return null;
}

/** The entry a key moves to in the legend's `n` entries: ↓ → next, ↑ ← back (no wrap), Home, End; null for other keys. */
export function legendStep(at: number, key: string, n: number): number | null {
  if (n <= 0) return null;
  const i = Math.max(0, Math.min(n - 1, at));
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  if (key === 'ArrowDown' || key === 'ArrowRight') return Math.min(n - 1, i + 1);
  if (key === 'ArrowUp' || key === 'ArrowLeft') return Math.max(0, i - 1);
  return null;
}

/** The menu's top left in the viewport: at the point, kept `pad` px inside a viewport of `vw`×`vh` for a menu `w`×`h`. */
export function menuPlace(x: number, y: number, w: number, h: number, vw: number, vh: number, pad = 8): { left: number; top: number } {
  return {
    left: Math.max(pad, Math.min(x, vw - w - pad)),
    top: Math.max(pad, Math.min(y, vh - h - pad)),
  };
}
