// Instrument control: the trend core of the card experiments (step C7a, from the Opus redesign's `trend.ts`).
// `TrendCore` keeps the last minute of every instrument's readings (a meter's reading; a supply's U1, I1, U2, I2) from
// the live values on the `LiveBus`, per instrument and not per canvas, so a card drawn later starts from what is held.
// `TrendView` draws one card's trend panel (`TrendPanel.tsx`) on canvases with no React render per reading: the card
// asks for a frame on its live path, and every view asked for is drawn in one animation frame, only while it is in
// sight. Stale, paused and lost are drawn as Opus's: the line dashed and grey, without its dot.

import { FixedFormat, type ReadingFormat, type Units } from '../../lib/bench/view/format';
import { TREND_GAP_MS, TREND_SPAN_MS, TrendRing } from '../../lib/trend/ring';
import type { TFunc } from '../../lib/ui/i18n';
import type { LiveBus } from './live';

export class TrendCore {
  private readonly byKey = new Map<string, TrendRing[]>();
  private seen: unknown = null;

  constructor(private readonly bus: LiveBus) {
    bus.listen(() => this.take());
    this.take();
  }

  /** Every new live map (the 1 s tick sends the same one again): each instrument's newest reading, once. */
  private take(): void {
    const live = this.bus.live;
    if (live === this.seen) return;
    this.seen = live;
    for (const l of live.values()) {
      if (!(l.t > 0)) continue;
      const ch = l.channels;
      const n = ch === null ? 1 : ch.length;
      let rings = this.byKey.get(l.key);
      if (rings === undefined || rings.length !== n) {
        rings = [];
        for (let i = 0; i < n; i++) rings.push(new TrendRing());
        this.byKey.set(l.key, rings);
      }
      if (ch === null) rings[0].push(l.t, typeof l.value === 'number' ? l.value : NaN);
      else for (let i = 0; i < n; i++) rings[i].push(l.t, ch[i] === null || ch[i] === '' ? NaN : Number(ch[i]));
    }
  }

  /** A meter's one ring, or a supply's U1, I1, U2, I2; undefined before its first reading. */
  rings(key: string): readonly TrendRing[] | undefined {
    return this.byKey.get(key);
  }
}

const cores = new WeakMap<LiveBus, TrendCore>();

/** The page's one core (made on first use; the Instruments view makes it as it mounts, so the minute starts there). */
export function trendCore(bus: LiveBus): TrendCore {
  let c = cores.get(bus);
  if (c === undefined) cores.set(bus, (c = new TrendCore(bus)));
  return c;
}

// ---- drawing ---------------------------------------------------------------------------------------------------------

const pending = new Set<TrendView>();
let frame = 0;

function flush(): void {
  frame = 0;
  const now = Date.now();
  const views = [...pending];
  pending.clear();
  for (const v of views) v.draw(now);
}

interface Plot {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  /** hi and lo of the first series, of the second (a supply's amperes), and the plot's message. */
  labels: (HTMLElement | null)[];
  last: string[];
}

const range = new Float64Array(2);
const LABELS = ['hiA', 'loA', 'hiB', 'loB', 'msg'];
/** Between two draws without a new reading the line moves on with the time: four times a second is smooth enough. */
const REDRAW_MS = 250;

export class TrendView {
  kind: 'meter' | 'supply' = 'meter';
  /** Paused, lost, gone or old: dashed and grey. Set by the card's live path before `request`. */
  stale = false;
  private reading: ReadingFormat | null = null;
  private volts = new FixedFormat('V', 3, 'si');
  private amps = new FixedFormat('A', 4, 'si');
  private units: Units | null = null;
  private t: TFunc | null = null;
  private active = false;
  private visible = typeof IntersectionObserver === 'undefined';
  private el: HTMLElement | null = null;
  private plots: Plot[] = [];
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver | null = null;
  private dirty = true;
  private drawnAt = 0;
  private drawnT = 0;
  private drawnStale = false;
  private colors = ['', '', ''];
  private colorsAt = 0;

  constructor(private readonly core: TrendCore, private readonly key: string) {}

  /** After every render of the card: what it shows and whether its panel is the side in front (Flip) or open (Fold). */
  configure(kind: 'meter' | 'supply', reading: ReadingFormat | null, units: Units, t: TFunc, active: boolean): void {
    this.kind = kind;
    if (reading !== this.reading || t !== this.t) this.dirty = true;
    this.reading = reading;
    if (units !== this.units) {
      this.units = units;
      this.volts = new FixedFormat('V', 3, units);
      this.amps = new FixedFormat('A', 4, units);
      this.dirty = true;
    }
    if (t !== this.t) for (const p of this.plots) p.last.fill('\u0000');
    this.t = t;
    if (active !== this.active) {
      this.active = active;
      this.dirty = true;
    }
  }

  /** The panel's element after a render (null: none): its canvases and labels, watched for size and sight. */
  attach(el: HTMLElement | null): void {
    if (el === this.el) return;
    if (this.io !== null) this.io.disconnect();
    if (this.ro !== null) this.ro.disconnect();
    this.io = null;
    this.ro = null;
    this.el = el;
    this.plots = [];
    if (el === null) {
      pending.delete(this);
      return;
    }
    const canvases = el.querySelectorAll<HTMLCanvasElement>('canvas[data-trend-plot]');
    for (let i = 0; i < canvases.length; i++) {
      const box = canvases[i].parentElement as HTMLElement;
      this.plots.push({
        canvas: canvases[i],
        w: canvases[i].clientWidth,
        h: canvases[i].clientHeight,
        labels: LABELS.map((n) => box.querySelector<HTMLElement>(`[data-tl="${n}"]`)),
        last: LABELS.map(() => '\u0000'),
      });
    }
    this.colorsAt = 0;
    this.drawnAt = 0;
    this.dirty = true;
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver((entries) => {
        for (const e of entries) {
          const p = this.plots.find((q) => q.canvas === e.target);
          if (p !== undefined) {
            p.w = e.contentRect.width;
            p.h = e.contentRect.height;
          }
        }
        this.request(true);
      });
      for (const p of this.plots) this.ro.observe(p.canvas);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this.visible = false;
      this.io = new IntersectionObserver((entries) => {
        this.visible = entries[entries.length - 1].isIntersecting;
        if (this.visible) this.request(true);
      });
      this.io.observe(el);
    }
    this.request(true);
  }

  /** From the card's live path: a frame is asked for only while the panel is shown and in sight. */
  request(force = false): void {
    if (force) this.dirty = true;
    if (!this.active || !this.visible || this.el === null) return;
    pending.add(this);
    if (frame === 0) frame = requestAnimationFrame(flush);
  }

  draw(now: number): void {
    if (!this.active || !this.visible || this.el === null || this.t === null) return;
    const rings = this.core.rings(this.key);
    const newest = rings === undefined ? 0 : rings[0].lastT;
    if (!this.dirty && newest === this.drawnT && this.stale === this.drawnStale && now - this.drawnAt < REDRAW_MS) return;
    this.dirty = false;
    this.drawnT = newest;
    if (this.stale !== this.drawnStale || this.drawnAt === 0) this.el.toggleAttribute('data-stale', this.stale);
    this.drawnStale = this.stale;
    this.drawnAt = now;
    if (now - this.colorsAt > 2000 && this.plots.length > 0) {
      const cs = getComputedStyle(this.el);
      this.colors = [cs.getPropertyValue('--tr-a').trim() || cs.color, cs.getPropertyValue('--tr-b').trim() || cs.color, cs.getPropertyValue('--tr-s').trim() || cs.color];
      this.colorsAt = now;
    }
    const end = Math.max(now, newest);
    const start = end - TREND_SPAN_MS;
    const t = this.t;
    for (let i = 0; i < this.plots.length; i++) {
      const p = this.plots[i];
      const ctx = sized(p);
      if (ctx === null) continue;
      let any = false;
      const n = this.kind === 'meter' ? 1 : 2;
      for (let s = 0; s < n; s++) {
        const ring = rings === undefined ? undefined : rings[this.kind === 'meter' ? 0 : i * 2 + s];
        let hi = '';
        let lo = '';
        if (ring !== undefined && ring.range(start, range)) {
          any = true;
          line(ctx, ring, start, p.w, p.h, range[0], range[1], this.stale ? this.colors[2] : this.colors[s], this.stale);
          hi = this.label(s, range[1]);
          lo = this.label(s, range[0]);
        }
        text(p, s * 2, hi);
        text(p, s * 2 + 1, lo);
      }
      text(p, 4, any ? '' : t('bench.trend.none'));
    }
  }

  private label(series: number, v: number): string {
    if (this.kind === 'supply') return (series === 0 ? this.volts : this.amps).format(v.toFixed(series === 0 ? 3 : 4));
    const f = this.reading;
    if (f === null) return String(v);
    const s = f.format(v).trim();
    return `${s} ${f.unit}`;
  }
}

function text(p: Plot, i: number, s: string): void {
  if (p.last[i] === s) return;
  p.last[i] = s;
  const el = p.labels[i];
  if (el !== null) el.textContent = s;
}

/** The plot's canvas at the screen's pixels, cleared; null while it has no size. */
function sized(p: Plot): CanvasRenderingContext2D | null {
  if (p.w <= 0 || p.h <= 0) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pw = Math.round(p.w * dpr);
  const ph = Math.round(p.h * dpr);
  if (p.canvas.width !== pw || p.canvas.height !== ph) {
    p.canvas.width = pw;
    p.canvas.height = ph;
  }
  const ctx = p.canvas.getContext('2d');
  if (ctx === null) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, p.w, p.h);
  return ctx;
}

/** One series of the newest minute, oldest to newest, scaled to its own [lo, hi]; a pause of more than 3 s or a NaN
 * breaks the line; the newest reading gets a dot while it is live. */
function line(ctx: CanvasRenderingContext2D, ring: TrendRing, start: number, w: number, h: number, lo: number, hi: number, color: string, stale: boolean): void {
  const pad = (hi - lo) * 0.12 || Math.max(Math.abs(hi) * 1e-6, 1e-12);
  const a = lo - pad;
  const b = hi + pad;
  const sx = (w - 6) / TREND_SPAN_MS;
  const sy = (h - 4) / (b - a);
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.setLineDash(stale ? [3, 4] : []);
  ctx.globalAlpha = stale ? 0.55 : 1;
  ctx.beginPath();
  let pen = false;
  let prevT = 0;
  let lastX = NaN;
  let lastY = NaN;
  for (let k = ring.within(start) - 1; k >= 0; k--) {
    const t = ring.t(k);
    const v = ring.v(k);
    if (v !== v || (pen && t - prevT > TREND_GAP_MS)) pen = false;
    if (v === v) {
      lastX = (t - start) * sx + 1;
      lastY = h - 2 - (v - a) * sy;
      if (pen) ctx.lineTo(lastX, lastY);
      else ctx.moveTo(lastX, lastY);
      pen = true;
    }
    prevT = t;
  }
  ctx.stroke();
  if (!stale && lastX === lastX) {
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lastX, lastY, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
}
