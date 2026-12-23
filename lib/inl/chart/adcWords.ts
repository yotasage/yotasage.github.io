/**
 * K28 (BL719, BL720): where the line's name ("end-point line") stands on the ADC's DNL panel: the first corner clear of
 * the bars, their error bars, the limits and the zero line (top right as before when it is), else over the panel's top
 * edge at its right, where nothing is drawn. The chart gives every free place in order (`FrameOutput.texts`), so a
 * legend put on the finished chart moves the name on to the next one (`textsClearOf`): on the page, in the drawn
 * figures and in the report. Python (`fit_corner`) and TikZ (tikzLayout.ts) follow the same order (`PyText.over`).
 */
import type { DisplayItem, DLText } from '../../plotter/scene/list';
import type { PlacedText, TextSpot } from '../plot/frame';
import { segmentMeets } from '../plot/fitText';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Whether an item drawn in the panel touches the box: paths (a filled one closed), points; shades and texts do not count. */
function touches(items: readonly DisplayItem[], b: Box): boolean {
  const x1 = b.x + b.w;
  const y1 = b.y + b.h;
  const seg = (xy: Float64Array, i: number, j: number) => segmentMeets(xy[i], xy[i + 1], xy[j], xy[j + 1], b.x, b.y, x1, y1);
  for (const it of items) {
    if (it.k === 'markers') {
      for (let i = 0; i + 1 < it.xy.length; i += 2) if (it.xy[i] > b.x - it.size && it.xy[i] < x1 + it.size && it.xy[i + 1] > b.y - it.size && it.xy[i + 1] < y1 + it.size) return true;
    } else if (it.k === 'path') {
      const { xy } = it;
      if (it.segments) {
        for (let i = 0; i + 3 < xy.length; i += 4) if (seg(xy, i, i + 2)) return true;
        continue;
      }
      const starts = it.starts ?? [0];
      for (let s = 0; s < starts.length; s++) {
        const a = 2 * starts[s];
        const e = s + 1 < starts.length ? 2 * starts[s + 1] : xy.length;
        for (let i = a; i + 3 < e; i += 2) if (seg(xy, i, i + 2)) return true;
        if (it.fill && e - a > 4 && seg(xy, e - 2, a)) return true;
      }
    }
  }
  return false;
}

const TIGHT = 1.2;
const boxOf = (t: Pick<DLText, 'font'>, w: number, s: TextSpot): Box => {
  const h = t.font.size * TIGHT;
  return { x: s.align === 'right' ? s.x - w : s.x, y: s.baseline === 'top' ? s.y : s.y - h, w, h };
};

/** The text `item` (`w` wide) at the first free place over plot `p`, whose data and guides are `items`; `taken`: a text of
 *  the chart's own is in the top left corner. */
export function placeText(item: DLText, w: number, p: Box, items: readonly DisplayItem[], taken = false): PlacedText {
  const l = p.x + 6;
  const r = p.x + p.w - 6;
  const spots: TextSpot[] = [];
  for (const s of [
    { x: r, y: p.y + 4, align: 'right', baseline: 'top' }, { x: l, y: p.y + 4, align: 'left', baseline: 'top' },
    { x: r, y: p.y + p.h - 4, align: 'right', baseline: 'bottom' }, { x: l, y: p.y + p.h - 4, align: 'left', baseline: 'bottom' },
  ] as TextSpot[]) {
    if (taken && s.align === 'left' && s.baseline === 'top') continue;
    const b = boxOf(item, w, s);
    if (!touches(items, { x: b.x - 1, y: b.y - 1, w: b.w + 2, h: b.h + 2 })) spots.push(s);
  }
  spots.push({ x: p.x + p.w, y: p.y - 1, align: 'right', baseline: 'bottom' });
  return { item: { ...item, ...spots[0] }, w, spots };
}

/** `items` with each of the chart's movable texts that box `L` (a legend) covers at its next free place. */
export function textsClearOf(items: readonly DisplayItem[], texts: readonly PlacedText[] | undefined, L: Box | null | undefined): DisplayItem[] {
  if (!L || !texts?.length) return items as DisplayItem[];
  return items.map((it) => {
    const t = texts.find((q) => q.item === it);
    const at = t?.spots.find((s) => {
      const b = boxOf(t.item, t.w, s);
      return !(b.x < L.x + L.w + 1 && L.x < b.x + b.w + 1 && b.y < L.y + L.h + 1 && L.y < b.y + b.h + 1);
    });
    return at && t ? { ...t.item, ...at } : it;
  });
}
