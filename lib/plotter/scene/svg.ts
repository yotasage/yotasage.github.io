/**
 * The display list as SVG (E2a): every item of list.ts as the canvas (canvas.ts) paints it, in figure units (CSS px).
 * Rectangles and paths keep their fill-then-stroke order and their own alpha (`fill-opacity`, `stroke-opacity`, as
 * the canvas applies `globalAlpha` to each paint), rounded rectangles are the quadratic corners of `roundedRectPath`
 * with a drop shadow as one shared `feDropShadow` filter, text is escaped through `xmlText`/`xmlAttr` (rich text as
 * `<tspan>`s of the parsed runs, never markup; `maxWidth` as `textLength` only when the text is wider), markers are
 * the shapes of `drawMarker` in one path per item, images are PNG data URIs (the only `href`s), and clip groups are
 * `<clipPath>`s with ids unique in the file. Colours pass `parseColour` (X3, F33); numbers are rounded to 0.01 and
 * never `NaN` or infinite. Runs of text with the same font and colour share one `<g>`.
 */
import { parseColour, xmlAttr, xmlText } from '../escape';
import { parseScientificRichText } from '../richText';
import { fontCss } from './figure';
import type { DLImage, DLMarkers, DLPath, DLRoundRect, DLStroke, DLText, DisplayItem, DisplayList } from './list';
import { type Steps, base64Steps, encodePngSteps, runSteps } from './steps';
import type { SvgPubFonts } from '../fonts/svg';

export interface SvgOptions {
  /** Width of `text` in a CSS `font`, the measure the figure was laid out with (for `maxWidth`). */
  measure: (text: string, font: string) => number;
  /** Prefix of the ids of clip paths and filters (several SVGs in one page). Default `p`. */
  idPrefix?: string;
  /** E3a: the publication font, embedded as `@font-face` rules of the glyphs used, its family names written as its own. */
  fonts?: SvgPubFonts;
  /** E3b: the printed size, as `width`/`height` attributes in points (the viewBox stays in figure units). */
  sizePt?: { w: number; h: number };
}

/** A coordinate: rounded to 0.01, finite, never in exponent form. */
export function svgNum(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(Math.max(-1e7, Math.min(1e7, v)) * 100) / 100;
  return r === 0 ? '0' : String(r);
}
const n = svgNum;

const ANCHOR = { left: '', center: ' text-anchor="middle"', right: ' text-anchor="end"' } as const;
const BASELINE = { top: ' dominant-baseline="text-before-edge"', middle: ' dominant-baseline="central"', bottom: ' dominant-baseline="text-after-edge"' } as const;
const FALLBACK = '#808080';

/** A closed rounded rectangle as `roundedRectPath` draws it (quadratic corners). */
function roundedRectD(x: number, y: number, w: number, h: number, r: number): string {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  return (
    `M${n(x + q)} ${n(y)}L${n(x + w - q)} ${n(y)}Q${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + q)}` +
    `L${n(x + w)} ${n(y + h - q)}Q${n(x + w)} ${n(y + h)} ${n(x + w - q)} ${n(y + h)}` +
    `L${n(x + q)} ${n(y + h)}Q${n(x)} ${n(y + h)} ${n(x)} ${n(y + h - q)}` +
    `L${n(x)} ${n(y + q)}Q${n(x)} ${n(y)} ${n(x + q)} ${n(y)}Z`
  );
}

function pathD(it: DLPath): string {
  const xy = it.xy;
  const count = xy.length >> 1;
  let d = '';
  if (it.segments) {
    for (let i = 0; i + 1 < count; i += 2) d += `M${n(xy[2 * i])} ${n(xy[2 * i + 1])}L${n(xy[2 * i + 2])} ${n(xy[2 * i + 3])}`;
    return d;
  }
  const starts = it.starts;
  let next = 1;
  for (let i = 0; i < count; i++) {
    if (i === 0 || (starts && next < starts.length && starts[next] === i)) {
      if (i > 0) next++;
      d += `M${n(xy[2 * i])} ${n(xy[2 * i + 1])}`;
    } else d += `L${n(xy[2 * i])} ${n(xy[2 * i + 1])}`;
  }
  return it.close && d ? `${d}Z` : d;
}

function markersD(it: DLMarkers): string {
  const r = Math.max(2, it.size);
  const xy = it.xy;
  let d = '';
  for (let i = 0; i + 1 < xy.length; i += 2) {
    const cx = xy[i];
    const cy = xy[i + 1];
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
    switch (it.shape) {
      case 'circle':
        d += `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
        break;
      case 'square':
        d += `M${n(cx - r)} ${n(cy - r)}h${n(2 * r)}v${n(2 * r)}h${n(-2 * r)}Z`;
        break;
      case 'triangle':
        d += `M${n(cx)} ${n(cy - r * 1.15)}L${n(cx + r)} ${n(cy + r * 0.9)}L${n(cx - r)} ${n(cy + r * 0.9)}Z`;
        break;
      case 'diamond':
        d += `M${n(cx)} ${n(cy - r * 1.15)}L${n(cx + r * 1.15)} ${n(cy)}L${n(cx)} ${n(cy + r * 1.15)}L${n(cx - r * 1.15)} ${n(cy)}Z`;
        break;
      case 'cross':
        d += `M${n(cx - r)} ${n(cy - r)}L${n(cx + r)} ${n(cy + r)}M${n(cx + r)} ${n(cy - r)}L${n(cx - r)} ${n(cy + r)}`;
        break;
    }
  }
  return d;
}

const alphaOf = (a: number | undefined) => (a === undefined || !(a < 1) ? 1 : a > 0 ? a : 0);

class SvgWriter {
  private body: string[] = [];
  private defs: string[] = [];
  private clips = 0;
  private filters = new Map<string, string>();
  private colours = new Map<string, string>();
  /** The open text group's key (font, colour, alpha), '' when none is open. */
  private textKey = '';

  constructor(private o: SvgOptions, private prefix: string) {}

  colour(c: string): string {
    let v = this.colours.get(c);
    if (v === undefined) {
      v = parseColour(c) ? xmlAttr(c.trim()) : FALLBACK;
      this.colours.set(c, v);
    }
    return v;
  }

  paint(fill: string | undefined, stroke: DLStroke | undefined, alpha: number): string {
    let s = fill ? ` fill="${this.colour(fill)}"` : ' fill="none"';
    if (fill && alpha < 1) s += ` fill-opacity="${n(alpha)}"`;
    if (stroke) {
      s += ` stroke="${this.colour(stroke.color)}" stroke-width="${n(stroke.width)}"`;
      if (stroke.dash && stroke.dash.length > 0 && stroke.dash.some((v) => v > 0)) s += ` stroke-dasharray="${stroke.dash.map(n).join(' ')}"`;
      if (alpha < 1) s += ` stroke-opacity="${n(alpha)}"`;
    }
    return s;
  }

  closeText(): void {
    if (this.textKey) {
      this.body.push('</g>');
      this.textKey = '';
    }
  }

  shadow(sh: NonNullable<DLRoundRect['shadow']>): string {
    const key = `${sh.color}|${sh.blur}|${sh.offsetY}`;
    let id = this.filters.get(key);
    if (!id) {
      id = `${this.prefix}s${this.filters.size}`;
      this.filters.set(key, id);
      this.defs.push(
        `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="${n(sh.offsetY)}" stdDeviation="${n(sh.blur / 2)}" flood-color="${this.colour(sh.color)}"/></filter>`
      );
    }
    return id;
  }

  rrect(it: DLRoundRect): void {
    const a = alphaOf(it.alpha);
    if (a <= 0 || !(it.fill || it.stroke)) return;
    const d = roundedRectD(it.x, it.y, it.w, it.h, it.r);
    if (it.shadow && it.fill) {
      this.body.push(`<path d="${d}"${this.paint(it.fill, undefined, a)} filter="url(#${this.shadow(it.shadow)})"/>`);
      if (it.stroke) this.body.push(`<path d="${d}"${this.paint(undefined, it.stroke, a)}/>`);
    } else this.body.push(`<path d="${d}"${this.paint(it.fill, it.stroke, a)}/>`);
  }

  text(it: DLText): void {
    if (!it.text) return;
    const a = alphaOf(it.alpha);
    if (a <= 0) return;
    const css = fontCss(it.font);
    this.o.fonts?.note(it.text, it.font);
    const key = `${css}|${it.color}|${a}`;
    if (key !== this.textKey) {
      this.closeText();
      const f = it.font;
      this.body.push(
        `<g font-family="${xmlAttr(this.o.fonts ? this.o.fonts.family(f.family) : f.family)}" font-size="${n(f.size)}" font-weight="${xmlAttr(f.weight)}" fill="${this.colour(it.color)}"${a < 1 ? ` fill-opacity="${n(a)}"` : ''}>`
      );
      this.textKey = key;
    }
    let attrs = `x="${n(it.x)}" y="${n(it.y)}"${ANCHOR[it.align] ?? ''}${BASELINE[it.baseline] ?? ''}`;
    if (it.rotate) attrs += ` transform="rotate(${n((it.rotate * 180) / Math.PI)} ${n(it.x)} ${n(it.y)})"`;
    let content: string;
    if (it.rich) {
      const base = it.font.size;
      let cur = 0;
      content = '';
      for (const run of parseScientificRichText(it.text)) {
        const off = run.script === 'sub' ? base * 0.24 : run.script === 'sup' ? -base * 0.34 : 0;
        const dy = off - cur;
        cur = off;
        const ra = (dy !== 0 ? ` dy="${n(dy)}"` : '') + (run.script !== 'normal' ? ` font-size="${n(Math.max(7.5, base * 0.72))}"` : '');
        content += ra ? `<tspan${ra}>${xmlText(run.text)}</tspan>` : xmlText(run.text);
      }
    } else {
      if (it.maxWidth !== undefined && it.maxWidth > 0 && this.o.measure(it.text, css) > it.maxWidth) {
        attrs += ` textLength="${n(it.maxWidth)}" lengthAdjust="spacingAndGlyphs"`;
      }
      content = xmlText(it.text);
    }
    this.body.push(`<text ${attrs}>${content}</text>`);
  }

  markers(it: DLMarkers): void {
    const a = alphaOf(it.alpha);
    if (a <= 0 || it.shape === 'none' || it.xy.length < 2) return;
    const d = markersD(it);
    if (!d) return;
    const paint = it.shape === 'cross' ? this.paint(undefined, { color: it.color, width: 1.4, dash: it.dash }, a) : this.paint(it.color, undefined, a);
    this.body.push(`<path d="${d}"${paint}/>`);
  }

  *image(it: DLImage): Steps<void> {
    const a = alphaOf(it.alpha);
    if (a <= 0 || it.width <= 0 || it.height <= 0 || it.pixels.length < it.width * it.height * 4) return;
    const uri = `data:image/png;base64,${yield* base64Steps(yield* encodePngSteps(it.pixels, it.width, it.height))}`;
    this.body.push(
      `<image x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}" preserveAspectRatio="none"${a < 1 ? ` opacity="${n(a)}"` : ''} href="${uri}"/>`
    );
  }

  /** The items in paint order, one step each (E2d: the job yields between them). */
  *items(list: readonly DisplayItem[]): Steps<void> {
    for (const it of list) {
      if (it.k !== 'text') this.closeText();
      switch (it.k) {
        case 'rect': {
          // A clear is the transparent figure's background: the SVG is transparent where nothing is drawn.
          const a = alphaOf(it.alpha);
          if (it.clear || a <= 0 || !(it.fill || it.stroke)) break;
          const x = it.w < 0 ? it.x + it.w : it.x;
          const y = it.h < 0 ? it.y + it.h : it.y;
          this.body.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(Math.abs(it.w))}" height="${n(Math.abs(it.h))}"${this.paint(it.fill, it.stroke, a)}/>`);
          break;
        }
        case 'path': {
          const a = alphaOf(it.alpha);
          if (a <= 0 || !(it.fill || it.stroke)) break;
          const d = pathD(it);
          if (d) this.body.push(`<path d="${d}"${this.paint(it.fill, it.stroke, a)}/>`);
          break;
        }
        case 'rrect':
          this.rrect(it);
          break;
        case 'text':
          this.text(it);
          break;
        case 'markers':
          this.markers(it);
          break;
        case 'image':
          yield* this.image(it);
          break;
        case 'clip': {
          if (it.items.length === 0) break;
          const id = `${this.prefix}c${this.clips++}`;
          const x = it.w < 0 ? it.x + it.w : it.x;
          const y = it.h < 0 ? it.y + it.h : it.y;
          this.defs.push(`<clipPath id="${id}"><rect x="${n(x)}" y="${n(y)}" width="${n(Math.abs(it.w))}" height="${n(Math.abs(it.h))}"/></clipPath>`);
          this.body.push(`<g clip-path="url(#${id})">`);
          yield* this.items(it.items);
          this.closeText();
          this.body.push('</g>');
          break;
        }
      }
      yield;
    }
  }

  *finish(list: DisplayList): Steps<string> {
    yield* this.items(list.items);
    this.closeText();
    const w = n(list.width);
    const h = n(list.height);
    const pt = this.o.sizePt;
    const size = pt && pt.w > 0 && pt.h > 0 ? `width="${n(pt.w)}pt" height="${n(pt.h)}pt"` : `width="${w}" height="${h}"`;
    const head = `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${w} ${h}" stroke-miterlimit="10" xml:space="preserve">`;
    if (this.o.fonts) {
      const style = yield* this.o.fonts.style();
      if (style) this.defs.unshift(`<style>${style}</style>`);
    }
    const defs = this.defs.length ? `<defs>\n${this.defs.join('\n')}\n</defs>` : '';
    return [head, defs, ...this.body, '</svg>'].filter(Boolean).join('\n');
  }
}

/** The SVG document of a display list, as steps (E2d). */
export function displayListSvgSteps(list: DisplayList, opts: SvgOptions): Steps<string> {
  return new SvgWriter(opts, (opts.idPrefix ?? 'p').replace(/[^\w-]/g, '') || 'p').finish(list);
}

/** The SVG document of a display list. */
export function displayListSvg(list: DisplayList, opts: SvgOptions): string {
  return runSteps(displayListSvgSteps(list, opts));
}
