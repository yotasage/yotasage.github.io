/**
 * The display list on a Canvas 2D context (E1): the data core's frames, the page's fallback and the PNG export draw
 * through this. State is assigned only when it changes (fonts are parsed on every assignment in Chromium), and the
 * known state goes with save/restore.
 */
import { drawRichTextCanvas } from '../richText';
import { type Ctx2D, type ScratchCanvas, drawMarker, makeScratchCanvas, roundedRectPath } from '../render/ctx';
import { fontCss } from './figure';
import type { DLPath, DLStroke, DisplayItem, DisplayList } from './list';
import type { Steps } from './steps';

type StateKey = 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'globalAlpha' | 'font' | 'textAlign' | 'textBaseline' | 'dash';

/** The eye's persistence raster (an OffscreenCanvas where there is one; see `makeScratchCanvas`). */
let scratch: ScratchCanvas | null = null;

/** Whether this context can draw the display list's images (a scratch canvas can be made for it). */
export function canvasHasImages(ctx: Ctx2D): boolean {
  return Boolean((scratch ??= makeScratchCanvas(ctx, 300, 150)));
}

class Painter {
  private known: Partial<Record<StateKey, unknown>> = {};
  private stack: Partial<Record<StateKey, unknown>>[] = [];
  constructor(private ctx: Ctx2D) {}

  set(key: Exclude<StateKey, 'dash'>, v: unknown): void {
    if (this.known[key] === v) return;
    (this.ctx as unknown as Record<string, unknown>)[key] = v;
    this.known[key] = v;
  }
  forget(...keys: StateKey[]): void {
    for (const k of keys) delete this.known[k];
  }
  dash(d: readonly number[] | undefined): void {
    const key = d && d.length > 0 ? d.join(',') : '';
    if (this.known.dash === key) return;
    this.ctx.setLineDash(d && d.length > 0 ? (d as number[]) : []);
    this.known.dash = key;
  }
  stroke(s: DLStroke): void {
    this.set('strokeStyle', s.color);
    this.set('lineWidth', s.width);
    this.dash(s.dash);
  }
  save(): void {
    this.ctx.save();
    this.stack.push({ ...this.known });
  }
  restore(): void {
    this.ctx.restore();
    this.known = this.stack.pop() ?? {};
  }

  path(it: DLPath): void {
    const ctx = this.ctx;
    const xy = it.xy;
    const n = xy.length >> 1;
    ctx.beginPath();
    if (it.segments) {
      for (let i = 0; i + 1 < n; i += 2) {
        ctx.moveTo(xy[2 * i], xy[2 * i + 1]);
        ctx.lineTo(xy[2 * i + 2], xy[2 * i + 3]);
      }
    } else {
      const starts = it.starts;
      let next = 1;
      for (let i = 0; i < n; i++) {
        if (i === 0 || (starts && next < starts.length && starts[next] === i)) {
          if (i > 0) next++;
          ctx.moveTo(xy[2 * i], xy[2 * i + 1]);
        } else ctx.lineTo(xy[2 * i], xy[2 * i + 1]);
      }
      if (it.close) ctx.closePath();
    }
    this.set('globalAlpha', it.alpha ?? 1);
    if (it.fill) {
      this.set('fillStyle', it.fill);
      ctx.fill();
    }
    if (it.stroke) {
      this.stroke(it.stroke);
      ctx.stroke();
    }
  }

  items(list: readonly DisplayItem[]): void {
    const ctx = this.ctx;
    for (const it of list) {
      switch (it.k) {
        case 'rect':
          if (it.clear) {
            ctx.clearRect(it.x, it.y, it.w, it.h);
            break;
          }
          this.set('globalAlpha', it.alpha ?? 1);
          if (it.fill) {
            this.set('fillStyle', it.fill);
            ctx.fillRect(it.x, it.y, it.w, it.h);
          }
          if (it.stroke) {
            this.stroke(it.stroke);
            if (it.fill) ctx.strokeRect(it.x, it.y, it.w, it.h);
            else {
              ctx.beginPath();
              ctx.rect(it.x, it.y, it.w, it.h);
              ctx.stroke();
            }
          }
          break;
        case 'path':
          this.path(it);
          break;
        case 'rrect':
          this.set('globalAlpha', it.alpha ?? 1);
          if (it.fill) {
            if (it.shadow) {
              this.save();
              ctx.shadowColor = it.shadow.color;
              ctx.shadowBlur = it.shadow.blur;
              ctx.shadowOffsetY = it.shadow.offsetY;
            }
            this.set('fillStyle', it.fill);
            roundedRectPath(ctx, it.x, it.y, it.w, it.h, it.r);
            ctx.fill();
            if (it.shadow) this.restore();
          }
          if (it.stroke) {
            this.stroke(it.stroke);
            if (!it.fill || it.shadow) roundedRectPath(ctx, it.x, it.y, it.w, it.h, it.r);
            ctx.stroke();
          }
          break;
        case 'text': {
          if (it.rotate) {
            this.save();
            ctx.translate(it.x, it.y);
            ctx.rotate(it.rotate);
          }
          const x = it.rotate ? 0 : it.x;
          const y = it.rotate ? 0 : it.y;
          this.set('globalAlpha', it.alpha ?? 1);
          this.set('fillStyle', it.color);
          this.set('textBaseline', it.baseline);
          if (it.rich) {
            drawRichTextCanvas(ctx, it.text, x, y, it.font.size, it.font.weight, it.font.family, it.align);
            this.forget('font');
          } else {
            this.set('font', fontCss(it.font));
            this.set('textAlign', it.align);
            if (it.maxWidth !== undefined) ctx.fillText(it.text, x, y, it.maxWidth);
            else ctx.fillText(it.text, x, y);
          }
          if (it.rotate) this.restore();
          break;
        }
        case 'markers': {
          this.set('globalAlpha', it.alpha ?? 1);
          this.dash(it.dash);
          const xy = it.xy;
          for (let i = 0; i + 1 < xy.length; i += 2) drawMarker(ctx, it.shape, xy[i], xy[i + 1], it.size, it.color);
          this.forget('fillStyle', 'strokeStyle', 'lineWidth');
          break;
        }
        case 'image': {
          if (!canvasHasImages(ctx) || !scratch || typeof ImageData === 'undefined') break;
          if (scratch.width !== it.width || scratch.height !== it.height) {
            scratch.width = it.width;
            scratch.height = it.height;
          }
          const octx = (scratch as OffscreenCanvas).getContext('2d') as Ctx2D | null;
          if (!octx) break;
          const data = octx.createImageData(it.width, it.height);
          data.data.set(it.pixels);
          octx.putImageData(data, 0, 0);
          this.set('globalAlpha', it.alpha ?? 1);
          ctx.drawImage(scratch, it.x, it.y, it.w, it.h);
          break;
        }
        case 'clip':
          this.save();
          ctx.beginPath();
          ctx.rect(it.x, it.y, it.w, it.h);
          ctx.clip();
          this.items(it.items);
          this.restore();
          break;
      }
    }
  }
}

/** `drawDisplayList` as steps (E2d, the PNG export in the data worker): one item per step, clip groups kept open
 *  across steps (nothing else draws on an export's canvas meanwhile). */
export function* drawDisplayListSteps(ctx: Ctx2D, list: DisplayList): Steps<void> {
  const p = new Painter(ctx);
  const one: DisplayItem[] = [];
  function* walk(items: readonly DisplayItem[]): Steps<void> {
    for (const it of items) {
      if (it.k === 'clip') {
        p.save();
        ctx.beginPath();
        ctx.rect(it.x, it.y, it.w, it.h);
        ctx.clip();
        yield* walk(it.items);
        p.restore();
      } else {
        one[0] = it;
        p.items(one);
        yield;
      }
    }
  }
  p.save();
  yield* walk(list.items);
  p.restore();
}

/** Draw a display list on `ctx` (in figure units; the caller's transform maps them to device pixels). */
export function drawDisplayList(ctx: Ctx2D, list: DisplayList): void {
  const p = new Painter(ctx);
  p.save();
  p.items(list.items);
  p.restore();
}
