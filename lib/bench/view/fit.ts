// Instrument control: how wide a card (or a bench view's front) may be so that the first row is seen whole in the
// stage (BL568, the owner's answers of 2026-12-18). Framework-free. Everything on a card is sized in `cqw`, so its
// height is close to a·width + b; the page measures it (`fitWidth` takes a `measure` that lays the row out at a width
// and reads back the width it got and the tallest card's height) instead of assuming a and b, since they change with
// the size, the look and what is open. The zoom is a tool-level setting: a percentage of the fitted width, or null
// for Fit (the default; Auto brings it back).

/** The zoom's range and step, in percent of the fitted width. 50 % takes a fitted card (about 450 px on a laptop in
 * Detailed) to the readable minimum, 150 % to a card one and a half times the stage's height; past those the
 * minimum or the row's width decides anyway. A step of 5 % is about 20 px of a card: visible, and few enough stops
 * for the arrow keys. */
export const ZOOM_MIN = 50;
export const ZOOM_MAX = 150;
export const ZOOM_STEP = 5;

/** A stored zoom: a whole step within the range, else null (Fit). */
export function readZoom(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const z = Math.round(v / ZOOM_STEP) * ZOOM_STEP;
  return z >= ZOOM_MIN && z <= ZOOM_MAX ? z : null;
}

/** How many go in a row: as many as fit at `least` px with `gap` between, then evened out over the rows (four that do
 * not fit in one row are two and two, not three and one). */
export function columnsFor(count: number, room: number, least: number, gap: number): number {
  if (count <= 0) return 1;
  const most = Math.max(1, Math.floor((room + gap) / (Math.max(1, least) + gap)));
  const rows = Math.ceil(count / most);
  return Math.max(1, Math.ceil(count / rows));
}

/** The width of one of `cols` in a row `room` px wide. */
export function shareOf(room: number, cols: number, gap: number): number {
  return (room - (cols - 1) * gap) / Math.max(1, cols);
}

/** The row laid out at a width: the width it got (the row's room may give less) and the tallest card's height. */
export type Measure = (width: number) => { readonly w: number; readonly h: number };

/** The most measurements after the first two (a regula falsi; a card's height is nearly linear in its width, so the
 * first lands on it and the rest are for the steps a container query makes). */
const MORE = 4;

/**
 * The widest width in [lo, hi] whose tallest card is at most `room` px high: `hi` when it fits there (one
 * measurement, the common case with three or more in a row), `lo` when not even that fits (a sensible minimum
 * before a card that cannot be read; `hi` if `lo` is the taller), else found between them. Deterministic for the same layout: measured again it
 * gives the same width, so the page settles and never swings.
 */
export function fitWidth(measure: Measure, room: number, lo: number, hi: number): number {
  hi = Math.floor(hi);
  lo = Math.min(Math.floor(lo), hi);
  const top = measure(hi);
  if (top.h <= room) return hi;
  if (lo >= hi) return lo;
  const bottom = measure(lo);
  // Not even the narrowest fits: the narrowest, the nearest to fitting; unless the narrower is the taller (a bench
  // view's front flows under some width: display over keys), where narrowing only makes it worse.
  if (bottom.h > room) return bottom.h <= top.h ? lo : hi;
  // The bracket: `a` fits, `b` does not; Illinois' regula falsi keeps it from stalling at one end.
  let a = { w: bottom.w, h: bottom.h, at: lo };
  let b = { w: top.w, h: top.h, at: hi };
  let side = 0;
  for (let i = 0; i < MORE && b.at - a.at > 1; i++) {
    const slope = (b.h - a.h) / (b.w - a.w);
    let at = Number.isFinite(slope) && slope > 0 ? Math.floor(a.at + (room - a.h) / slope) : Math.floor((a.at + b.at) / 2);
    at = Math.min(b.at - 1, Math.max(a.at + 1, at));
    const m = measure(at);
    if (m.h <= room) {
      a = { w: m.w, h: m.h, at };
      if (room - m.h < 1) break;
      if (side === 1) b = { ...b, h: room + (b.h - room) / 2 };
      side = 1;
    } else {
      b = { w: m.w, h: m.h, at };
      if (side === -1) a = { ...a, h: room - (room - a.h) / 2 };
      side = -1;
    }
  }
  return a.at;
}

/** The card width the zoom asks for: `fit` (the fitted width) scaled by the zoom, within [lo, room]; Fit itself
 * when the zoom is null. */
export function zoomedWidth(fit: number, zoom: number | null, lo: number, room: number): number {
  if (zoom === null) return fit;
  return Math.floor(Math.min(Math.max(lo, room), Math.max(lo, (fit * zoom) / 100)));
}
