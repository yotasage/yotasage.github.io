/**
 * K19a (BL488): the drawn figure of a stack (stack.ts): each part built by its family's builder (`chart`, look.ts'
 * `chartOf`) at its share of the height, then placed under the one above. The parts' margins are measured on a first
 * build, so the plots fill the height the margins leave: the top part keeps its margin above (at least the letter's
 * room), each later part's plot starts `STACK_GAP` under the plot above (with a shared x axis the upper parts' x tick
 * labels and x label are left out: the bottom part's name the axis for all; without one the upper part keeps them),
 * and the bottom part keeps its margin below. One background, the panels renamed (`stackPanelId`) and moved, the
 * traces merged by id (`traceIdIn`), and the letters (a), (b) over each part's top plot at its left edge, where
 * matplotlib and TikZ put a panel's title. frameLook.ts then puts the Export tab's look on it as on any chart.
 * Plain TypeScript; the Export tab only.
 */
import { textItem, type DisplayItem } from '../../plotter/scene/list';
import { font } from '../chart/theme';
import type { ChartPanel, PlacedText } from '../plot/frame';
import { moved, type Built, type StackTrace } from '../plot/frameLook';
import type { FigureInput } from './pyspec/index';
import { LETTER_PX, LETTER_ROOM, STACK_GAP, legendAs, partInput, partTitle, stackPanelId, stackTitled, traceIdIn, unionX, viewX, type StackInput } from './stack';

const TOL = 0.75;

/** The plots' top and bottom in a built part. */
function plotSpan(b: Built): { top: number; bottom: number } {
  let top = Infinity;
  let bottom = -Infinity;
  for (const p of b.panels) {
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y + p.h);
  }
  return Number.isFinite(top) ? { top, bottom } : { top: 0, bottom: b.list.height };
}

/** Whether `it` is an x tick label or the x label under the lowest plots (centred, hanging from its top, below `bottom`;
 *  the label at a plot's middle), and not a text of something else drawn there (the Runs map's scale). */
const underText = (it: DisplayItem, bottom: number, panels: readonly ChartPanel[]): boolean =>
  it.k === 'text' && !it.rotate && it.align === 'center' && it.baseline === 'top' && it.y > bottom - TOL && (it.y <= bottom + 8 || (it.y < bottom + 32 && panels.some((p) => Math.abs(it.x - p.x - p.w / 2) < 1)));

/** The lowest point of an item (a text by its size). */
function lowest(it: DisplayItem): number {
  if (it.k === 'text') return it.rotate ? it.y : it.baseline === 'top' ? it.y + it.font.size * 1.1 : it.baseline === 'middle' ? it.y + it.font.size * 0.55 : it.y;
  if (it.k === 'path' || it.k === 'markers') {
    let m = -Infinity;
    for (let i = 1; i < it.xy.length; i += 2) if (it.xy[i] > m) m = it.xy[i];
    return m;
  }
  return it.y + it.h;
}

/** K27b (BL593): how far below its plots a part draws something it keeps with a shared x axis (the Runs map's scale). */
function keptUnder(b: Built, height: number): number {
  const { bottom } = plotSpan(b);
  let m = bottom;
  b.list.items.forEach((it, j) => {
    if ((j === 0 && it.k === 'rect') || underText(it, bottom, b.panels)) return;
    m = Math.max(m, Math.min(height, lowest(it)));
  });
  return m - bottom > 2 ? m - bottom : 0;
}

/** The stack drawn at its input's size. */
export function stackBuilt(s: StackInput, chart: (fi: FigureInput) => Built): Built {
  const n = s.parts.length;
  const W = s.width;
  const H = s.height;
  const th = s.theme;
  const shares = s.parts.map((p) => (p.share > 0 ? p.share : 1));
  const total = shares.reduce((a, b) => a + b, 0);
  // A first build of each part at an even share: its margins, and its own x domain for the shared axis.
  const first0 = s.parts.map((_, i) => H * (shares[i] / total));
  let x = s.shareX ? viewX(s) : null;
  const probes = s.parts.map((_, i) => chart(partInput(s, i, W, Math.max(60, first0[i]), x)));
  if (s.shareX && !x) {
    x = unionX(probes.map((b) => (b.panels[0] ? [b.panels[0].x0, b.panels[0].x1] : null)));
  }
  const tops = probes.map((b) => plotSpan(b).top);
  const bottoms = probes.map((b, i) => Math.max(60, first0[i]) - plotSpan(b).bottom);
  const titled = stackTitled(s);
  const lift = titled ? Math.max(0, LETTER_ROOM - tops[0]) : 0;
  // K26b (BL597): apart, a part's title needs its room under the x label of the part above.
  const gap = s.shareX ? STACK_GAP.shared : STACK_GAP.apart + (titled ? LETTER_ROOM - 4 : 0);
  let fixed = lift + tops[0] + bottoms[n - 1] + (n - 1) * gap;
  const under = probes.map((b, i) => (s.shareX && i < n - 1 ? keptUnder(b, Math.max(60, first0[i])) : 0));
  for (let i = 0; i < n - 1; i++) fixed += s.shareX ? under[i] : bottoms[i];
  const room = Math.max(20 * n, H - fixed);
  const plotH = shares.map((sh) => (room * sh) / total);

  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: W, h: H, fill: th.bg }];
  const panels: ChartPanel[] = [];
  const traces: StackTrace[] = [];
  const named = new Map<string, string>();
  const taken = new Map<string, string>();
  const letters: DisplayItem[] = [];
  const texts: PlacedText[] = [];
  let plotTop = lift + tops[0];
  for (let i = 0; i < n; i++) {
    const part = s.parts[i];
    const h = tops[i] + plotH[i] + bottoms[i];
    const b = chart(partInput(s, i, W, h, x));
    const span = plotSpan(b);
    const dy = plotTop - span.top;
    const drop = s.shareX && i < n - 1;
    b.list.items.forEach((it, j) => {
      if (j === 0 && it.k === 'rect' && it.x === 0 && it.y === 0 && !it.stroke) return;
      if (drop && underText(it, span.bottom, b.panels)) return;
      const at = dy ? moved(it, 0, dy) : it;
      items.push(at);
      const t = b.texts?.find((q) => q.item === it);
      if (t && at.k === 'text') texts.push({ ...t, item: at, spots: t.spots.map((q) => ({ ...q, y: q.y + dy })) });
    });
    const ids = new Map(b.panels.map((p) => [p.id, stackPanelId(part, p.id)]));
    b.panels.forEach((p) => {
      const q: ChartPanel = { ...p, id: ids.get(p.id) as string, y: p.y + dy };
      if (p.xFrom) q.xFrom = ids.get(p.xFrom) ?? p.xFrom;
      if (s.shareX && i > 0) q.xFrom = panels[0].id;
      panels.push(q);
    });
    const before = new Map(named);
    for (const t of b.traces) {
      if (s.own) {
        // K27b (BL593): combined figures: each trace its part's own, named once in the legend where they are alike.
        const id = `${part.id}:${t.id}`;
        const st = s.style?.traces[id];
        const base = st?.label || t.label;
        const colour = st?.colour || t.colour;
        const name = legendAs(before, part.letter, base, colour, !!st?.label);
        if (name === base && !named.has(base)) named.set(base, colour.toLowerCase());
        traces.push({ ...t, id, label: name ?? t.label, panel: ids.get(t.panel) ?? t.panel, ...(name === null ? { unlisted: true } : {}) });
        continue;
      }
      const id = traceIdIn(taken, part, t.id, t.label);
      if (traces.some((q) => q.id === id)) continue;
      traces.push({ ...t, id, panel: ids.get(t.panel) ?? t.panel });
    }
    const lt = partTitle(s, part);
    if (lt && b.panels[0]) {
      const p = b.panels[0];
      letters.push(textItem(lt, p.x, p.y + dy - 4, font(th.sans, LETTER_PX, '700'), th.ink, 'left', 'bottom'));
    }
    plotTop = span.bottom + dy + gap + (s.shareX ? under[i] : bottoms[i]);
  }
  return { list: { width: W, height: H, items: [...items, ...letters] }, traces, panels, ...(texts.length ? { texts } : {}) };
}
