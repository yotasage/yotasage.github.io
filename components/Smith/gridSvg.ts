// The grid layer of the Smith chart: draws a Grid of lib/smith/grid.ts into its own <svg>, imperatively (no React
// children), and rebuilds the DOM only when gridFor returns a new grid (a new density level, a window that left what
// the grid covers, or new options). Every other view change sets one transform.
//
// Coordinates: the grid's user units are pixels at the grid's own k (grid.k = levelK(level)), with the origin at the
// centre of the window it was built for and y pointing down (Γ's y is flipped here, the arcs' flags already include
// the flip). The view transform is then a uniform scale k / grid.k and a translation, so strokes
// (vector-effect: non-scaling-stroke) keep their width and text grows by at most K_SPAN (1.34) before the next level.

import { ARC_CX, ARC_CY, ARC_EX, ARC_EY, ARC_R, ARC_STRIDE, ARC_SWEEP, ARC_SX, ARC_SY, ARC_TURNS } from '../../lib/smith/geometry';
import {
  CLS_MAJOR, FAM_AXIS, FAM_RIM, FAM_RING, FAM_X, Grid, GridOptions, GridWindow, LBL_B, LBL_G, LBL_R, LBL_X, MODE_Z, gridFor, scaleLayout,
  GRID_DEFAULTS,
} from '../../lib/smith/grid';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The paths of the layer, one per kind of line; `data-part` on each is what the styles select. */
export const PART_NAMES = ['axis', 'z-major', 'z-minor', 'y-major', 'y-minor', 'scale'] as const;
const P_AXIS = 0, P_Z_MAJOR = 1, P_Z_MINOR = 2, P_Y_MAJOR = 3, P_Y_MINOR = 4, P_SCALE = 5;

/** Label kinds (`data-kind`): z for r and x, y for g and b, scale for the perimeter scales. */
const kindOf = (kind: number): string => (kind === LBL_R || kind === LBL_X ? 'z' : kind === LBL_G || kind === LBL_B ? 'y' : 'scale');

/** An arc flatter than this (sagitta in px at grid.k) is drawn as a straight segment: SVG engines compute the
 * centre of an `A` command in single precision, which puts the arcs of very large circles off their ends. */
const FLAT_PX = 0.02;

/** Room the chart needs outside the unit circle for the perimeter scales, in px, with label rows `linePx` deep. */
export const scaleRoom = (linePx: number): number => scaleLayout(GRID_DEFAULTS.fontPx, linePx).outer;

/** From this zoom (k over fitK) lines are also labelled inside the field (grid.ts's inner labels, BL48). */
export const INNER_ZOOM = 1.5;

/** k (px per unit Γ) at which the whole chart, its scales (`roomPx`) and a small margin fit a box of w × h px. */
export const fitK = (w: number, h: number, roomPx: number, marginPx = 6): number => Math.max(24, Math.min(w, h) / 2 - roomPx - marginPx);

// The rows of labels outside the rim are spaced by the line box of the font they are drawn in (BL726): a label's box
// (getBBox) is the font's ascent and descent together, 14 px for JetBrains Mono at 11 px where the rings were laid
// out for 13 (Consolas), so the two rows of wavelengths lay 1 px into each other. The box is measured on a canvas,
// which gives the same two numbers as the SVG text without any layout: once per font (the CSS font of a label, read
// once per layer) and kept. While one of its web fonts is still on its way the number is the fallback font's and is
// not kept: ChartView asks again when the browser says fonts have come. Never in a frame or a rebuild.
const lines = new Map<string, number>();
let ruler: CanvasRenderingContext2D | null | undefined;

/** The CSS font of the grid's labels: of a <text> in `svg`, by the styles' rule for them. One style read. */
function labelFont(svg: SVGSVGElement): string {
  const probe = document.createElementNS(SVG_NS, 'text');
  svg.appendChild(probe);
  const cs = getComputedStyle(probe), font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  probe.remove();
  return font;
}

/** The line box of `font` in px (0 where the browser cannot say), kept once every font it needs has come. */
function measureLine(font: string): number {
  const kept = lines.get(font);
  if (kept !== undefined) return kept;
  if (ruler === undefined) ruler = document.createElement('canvas').getContext('2d');
  if (!ruler) return 0;
  ruler.font = font;
  const m = ruler.measureText('0'), line = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
  let own = true;
  try { own = document.fonts.check(font); } catch { /* A font string the set does not take: nothing to wait for. */ }
  if (!(line > 0)) return 0;
  if (own) lines.set(font, line);
  return line;
}

export class GridLayer {
  readonly svg: SVGSVGElement;
  readonly root: SVGGElement;
  readonly paths: SVGPathElement[] = [];
  readonly labels: SVGGElement;
  grid: Grid | null = null;
  /** Where the grid's user units sit: Γ = (x / kq + ox, oy − y / kq). */
  ox = 0; oy = 0; kq = 1;
  /** Time of the last rebuild: the grid's data and the DOM writes, in ms; number of rebuilds. */
  buildMs = 0; domMs = 0; builds = 0;
  /** The label font's line box, and the room the scales take outside the rim with it (px at the grid's k). */
  linePx = 0; roomPx = scaleRoom(0);
  private font = '';
  private options: GridOptions = { mode: MODE_Z };
  private view: GridWindow = { x0: 0, y0: 0, x1: 0, y1: 0 };

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    this.root = document.createElementNS(SVG_NS, 'g');
    for (const name of PART_NAMES) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('data-part', name);
      this.paths.push(p);
      this.root.appendChild(p);
    }
    this.labels = document.createElementNS(SVG_NS, 'g');
    this.root.appendChild(this.labels);
    svg.replaceChildren(this.root);
  }

  /**
   * Measures the label font (see measureLine: a map lookup once the font is known). True when the scales' room
   * changed: the next update then builds the grid again, and who fits the chart to its box has to fit it again.
   */
  measure(): boolean {
    if (!this.font) this.font = labelFont(this.svg);
    const line = measureLine(this.font);
    if (line === this.linePx) return false;
    this.linePx = line;
    this.roomPx = scaleRoom(line);
    return true;
  }

  /**
   * Shows the chart centred on Γ = (cx, cy) at k px per unit Γ in a box of w × h px. Returns whether the grid was
   * rebuilt. Cheap when the density level and the covered window stay: one setAttribute.
   */
  update(cx: number, cy: number, k: number, w: number, h: number, mode: number): boolean {
    if (!(w > 0 && h > 0 && k > 0)) return false;
    const hw = w / (2 * k), hh = h / (2 * k), v = this.view;
    v.x0 = cx - hw; v.x1 = cx + hw; v.y0 = cy - hh; v.y1 = cy + hh;
    const inner = k >= INNER_ZOOM * fitK(w, h, this.roomPx), o = this.options;
    if (o.mode !== mode || o.inner !== inner || o.linePx !== this.linePx) this.options = { mode, inner, linePx: this.linePx };
    const g = gridFor(v, k, this.grid, this.options);
    const rebuilt = g !== this.grid;
    if (rebuilt) this.draw(g);
    const s = k / this.kq;
    this.root.setAttribute('transform', `matrix(${s} 0 0 ${s} ${w / 2 + (this.ox - cx) * k} ${h / 2 - (this.oy - cy) * k})`);
    return rebuilt;
  }

  /**
   * Whether the grid already built can still be shown, stretched, for this view: for the frames of a gesture, which
   * stretch the layer as a whole and call update when it ends. False when there is no grid, the mode differs, the
   * scale is more than 2× off the grid's or part of the chart in view lies outside what the grid holds.
   */
  holds(cx: number, cy: number, k: number, w: number, h: number, mode: number): boolean {
    const g = this.grid;
    if (!g || this.options.mode !== mode || !(w > 0 && h > 0 && k > 0)) return false;
    const s = k / this.kq;
    if (s < 0.5 || s > 2) return false;
    // Only the chart and its scale ring need to be held: the view clipped to their square.
    const R = 1 + (this.roomPx + 2) / this.kq, hw = w / (2 * k), hh = h / (2 * k), c = g.covers;
    const x0 = Math.max(cx - hw, -R), x1 = Math.min(cx + hw, R), y0 = Math.max(cy - hh, -R), y1 = Math.min(cy + hh, R);
    return !(x0 < x1 && y0 < y1 && (x0 < c.x0 || x1 > c.x1 || y0 < c.y0 || y1 > c.y1));
  }

  private draw(g: Grid): void {
    const t0 = performance.now();
    this.grid = g;
    const ox = (g.view.x0 + g.view.x1) / 2, oy = (g.view.y0 + g.view.y1) / 2, kq = g.k;
    this.ox = ox; this.oy = oy; this.kq = kq;
    const arcs = g.arcs, fam = g.family, cls = g.cls, flags = g.flags;
    let dAxis = '', dZMaj = '', dZMin = '', dYMaj = '', dYMin = '', dScale = '';
    for (let a = 0, o = 0; a < g.count; a++, o += ARC_STRIDE) {
      const f = fam[a];
      const sx = (arcs[o + ARC_SX] - ox) * kq, sy = (oy - arcs[o + ARC_SY]) * kq;
      let seg: string;
      if (f === FAM_AXIS) {
        seg = `M${sx} ${sy}L${(arcs[o + ARC_EX] - ox) * kq} ${(oy - arcs[o + ARC_EY]) * kq}`;
      } else if (arcs[o + ARC_TURNS]) {
        // a full circle: two half circles through the point opposite S
        const r = arcs[o + ARC_R] * kq, px = 2 * (arcs[o + ARC_CX] - ox) * kq - sx, py = 2 * (oy - arcs[o + ARC_CY]) * kq - sy;
        seg = `M${sx} ${sy}A${r} ${r} 0 0 1 ${px} ${py}A${r} ${r} 0 0 1 ${sx} ${sy}`;
      } else {
        const r = arcs[o + ARC_R] * kq, ex = (arcs[o + ARC_EX] - ox) * kq, ey = (oy - arcs[o + ARC_EY]) * kq;
        if (r * (1 - Math.cos(0.5 * arcs[o + ARC_SWEEP])) < FLAT_PX) seg = `M${sx} ${sy}L${ex} ${ey}`;
        else seg = `M${sx} ${sy}A${r} ${r} 0 ${flags[a] >> 1} ${flags[a] & 1} ${ex} ${ey}`;
      }
      if (f === FAM_RING) dScale += seg;
      else if (f === FAM_RIM || f === FAM_AXIS) dAxis += seg;
      else if (f <= FAM_X) { if (cls[a] === CLS_MAJOR) dZMaj += seg; else dZMin += seg; }
      else if (cls[a] === CLS_MAJOR) dYMaj += seg; else dYMin += seg;
    }
    const t = g.ticks;
    for (let i = 0, o = 0; i < g.tickCount; i++, o += 4) {
      dScale += `M${(t[o] - ox) * kq} ${(oy - t[o + 1]) * kq}L${(t[o + 2] - ox) * kq} ${(oy - t[o + 3]) * kq}`;
    }
    const p = this.paths;
    p[P_AXIS].setAttribute('d', dAxis);
    p[P_Z_MAJOR].setAttribute('d', dZMaj);
    p[P_Z_MINOR].setAttribute('d', dZMin);
    p[P_Y_MAJOR].setAttribute('d', dYMaj);
    p[P_Y_MINOR].setAttribute('d', dYMin);
    p[P_SCALE].setAttribute('d', dScale);

    const frag = document.createDocumentFragment();
    for (const l of g.labels) {
      const el = document.createElementNS(SVG_NS, 'text');
      const x = (l.x - ox) * kq, y = (oy - l.y) * kq;
      el.setAttribute('x', String(x));
      el.setAttribute('y', String(y));
      if (l.rotate) el.setAttribute('transform', `rotate(${l.rotate} ${x} ${y})`);
      el.setAttribute('data-kind', kindOf(l.kind));
      if (l.inner) el.setAttribute('data-inner', '');
      el.textContent = l.text;
      frag.appendChild(el);
    }
    this.labels.replaceChildren(frag);

    this.builds++;
    this.buildMs = g.buildMs;
    this.domMs = performance.now() - t0;
    const ds = this.svg.dataset;
    ds.level = String(g.level);
    ds.kq = String(kq);
    ds.ox = String(ox);
    ds.oy = String(oy);
    ds.builds = String(this.builds);
    ds.buildMs = String(this.buildMs);
    ds.domMs = String(this.domMs);
  }
}
