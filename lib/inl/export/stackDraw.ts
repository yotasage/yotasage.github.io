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
import type { ChartPanel, ChartTrace } from '../plot/frame';
import { moved, type Built } from '../plot/frameLook';
import type { FigureInput } from './pyspec/index';
import { LETTER_PX, LETTER_ROOM, STACK_GAP, partInput, partTitle, stackPanelId, stackTitled, traceIdIn, unionX, viewX, type StackInput } from './stack';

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

/** Whether `it` is an x tick label or the x label under the plots (centred, hanging from its top, below `bottom`). */
const underText = (it: DisplayItem, bottom: number): boolean => it.k === 'text' && !it.rotate && it.align === 'center' && it.baseline === 'top' && it.y > bottom - TOL;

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
  if (!s.shareX) for (let i = 0; i < n - 1; i++) fixed += bottoms[i];
  const room = Math.max(20 * n, H - fixed);
  const plotH = shares.map((sh) => (room * sh) / total);

  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: W, h: H, fill: th.bg }];
  const panels: ChartPanel[] = [];
  const traces: ChartTrace[] = [];
  const taken = new Map<string, string>();
  const letters: DisplayItem[] = [];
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
      if (drop && underText(it, span.bottom)) return;
      items.push(dy ? moved(it, 0, dy) : it);
    });
    const ids = new Map(b.panels.map((p) => [p.id, stackPanelId(part, p.id)]));
    b.panels.forEach((p, j) => {
      const q: ChartPanel = { ...p, id: ids.get(p.id) as string, y: p.y + dy };
      if (p.xFrom) q.xFrom = ids.get(p.xFrom) ?? p.xFrom;
      if (s.shareX && i > 0 && j === 0) q.xFrom = panels[0].id;
      panels.push(q);
    });
    for (const t of b.traces) {
      const id = traceIdIn(taken, part, t.id, t.label);
      if (traces.some((q) => q.id === id)) continue;
      traces.push({ ...t, id, panel: ids.get(t.panel) ?? t.panel });
    }
    const lt = partTitle(s, part);
    if (lt && b.panels[0]) {
      const p = b.panels[0];
      letters.push(textItem(lt, p.x, p.y + dy - 4, font(th.sans, LETTER_PX, '700'), th.ink, 'left', 'bottom'));
    }
    plotTop = span.bottom + dy + (s.shareX ? gap : bottoms[i] + gap);
  }
  return { list: { width: W, height: H, items: [...items, ...letters] }, traces, panels };
}
