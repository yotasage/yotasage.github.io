// U3c (ux.md §5): where the visitor's pinned markers sit on a shown scene, part of the scene chunk. The figure draws them
// (lib/fft/plot/figure.ts, `pin-<id>` markers); the page needs their pixels to select one with a click and to ring the
// selected one in its overlay (components/Fft/usePlotMarkers.ts). Framework-free.
import { mapValueToPx } from '../../plotter/layoutMap';
import type { FftScene } from './scene';

/** A pinned marker's place on the scene (CSS px of the canvas). */
export interface PinnedPlace {
  id: string;
  px: number;
  py: number;
}

/** How near a pinned marker (CSS px) a click selects it. */
export const PIN_HIT_PX = 8;

/** The pinned markers inside the plot area (the document's ids, without the figure's `pin-` prefix). */
export function pinnedPlaces(scene: FftScene): PinnedPlace[] {
  const { layout, sub } = scene;
  const out: PinnedPlace[] = [];
  for (const m of scene.figure.markers ?? []) {
    if (!m.id.startsWith('pin-')) continue;
    const yd = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(m.y, yd, sub.y, sub.height, true);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    if (px < sub.x - 0.5 || px > sub.x + sub.width + 0.5 || py < sub.y - 0.5 || py > sub.y + sub.height + 0.5) continue;
    out.push({ id: m.id.slice(4), px, py });
  }
  return out;
}

/** The pinned marker nearest (`x`, `y`) within PIN_HIT_PX, or null. */
export function pinnedAt(places: readonly PinnedPlace[], x: number, y: number): string | null {
  let best: string | null = null;
  let d = PIN_HIT_PX;
  for (const p of places) {
    const e = Math.hypot(p.px - x, p.py - y);
    if (e <= d) {
      best = p.id;
      d = e;
    }
  }
  return best;
}
