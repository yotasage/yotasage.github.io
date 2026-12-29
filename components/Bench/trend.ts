// Instrument control: the trend core of the cards' trends (step C7a, from the Opus redesign's `trend.ts`).
// `TrendCore` keeps the last minute of every instrument's readings (a meter's reading; a supply's U1, I1, U2, I2) from
// the live values on the `LiveBus`, per instrument and not per canvas, so a card drawn later starts from what is held.
// `TrendView` draws one card's trend panel (`TrendPanel.tsx`) on canvases with no React render per reading: the card
// asks for a frame on its live path, and every view asked for is drawn in one animation frame, only while it is in
// sight. Stale, paused and lost are drawn as Opus's: the line dashed and grey, without its dot. C7b: a supply's volts
// and amperes each have a lane of their own (volts above, amperes below), so a flat line never hides the other, and
// a panel with figures (Detailed) gets the minute's min, max, mean and rate written on the same draw. C7c: each
// instrument's rings hold its own length (`setSpans`, from the settings: a minute to a day), and a span with more
// readings than the plot has pixel columns is drawn as one min–max pair per column (`TrendRing.columns`), so a short
// drop or spike over an hour still shows. BL567: a card's two trends (under the display, on the turned side) have a
// length each; the rings keep the longer and each `TrendView` draws its own window (`configure`'s `spanMs`) from them.

import { FixedFormat, type ReadingFormat, type Units } from '../../lib/bench/view/format';
import { TREND_GAP_MS, TREND_SPAN_MS, TrendRing } from '../../lib/trend/ring';
import type { TFunc } from '../../lib/ui/i18n';
import type { LiveBus } from './live';

export class TrendCore {
  private readonly byKey = new Map<string, TrendRing[]>();
  private seen: unknown = null;
  private spanOf: (key: string) => number = () => TREND_SPAN_MS;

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
        const span = this.spanOf(l.key);
        for (let i = 0; i < n; i++) rings.push(new TrendRing(span));
        this.byKey.set(l.key, rings);
      }
      if (ch === null) rings[0].push(l.t, typeof l.value === 'number' ? l.value : NaN);
      else for (let i = 0; i < n; i++) rings[i].push(l.t, ch[i] === null || ch[i] === '' ? NaN : Number(ch[i]));
    }
  }

  /** C7c: how long each instrument's readings are kept (ms, by key): its own length or the tool's (BL567: the longer
   * of its two trends', `trendKeepMinutes`). A shorter one drops the older readings at once and frees their memory;
   * a longer one keeps what is held and fills on. */
  setSpans(spanOf: (key: string) => number): void {
    this.spanOf = spanOf;
    for (const [key, rings] of this.byKey) {
      const ms = spanOf(key);
      for (const r of rings) r.setSpan(ms);
    }
  }

  /** The memory every ring holds, in bytes (the harness and the notes' figures). */
  get bytes(): number {
    let b = 0;
    for (const rings of this.byKey.values()) for (const r of rings) b += r.bytes;
    return b;
  }

  /** Now on the scale of the readings' times. */
  now(): number {
    return this.bus.clock.now();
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
  const views = [...pending];
  pending.clear();
  for (const v of views) v.draw();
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
const figs = new Float64Array(6);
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
  private look = '';
  private spanMs = TREND_SPAN_MS;
  /** Detailed's figures (`data-tf` cells: min0, max0, mean0, … per series, and rate) with the text last written. */
  private figs: { el: HTMLElement; last: string }[] = [];
  private figByName = new Map<string, number>();

  constructor(private readonly core: TrendCore, private readonly key: string) {}

  /** After every render of the card: what it shows and whether its panel is the side in front (Flip) or open (Fold). */
  configure(kind: 'meter' | 'supply', reading: ReadingFormat | null, units: Units, t: TFunc, active: boolean, look = '', spanMs = TREND_SPAN_MS): void {
    this.kind = kind;
    if (spanMs !== this.spanMs) {
      this.spanMs = spanMs;
      this.dirty = true;
    }
    if (look !== this.look) {
      // The Screen look's panel has the display's colours: read them again at the next draw.
      this.look = look;
      this.colorsAt = 0;
      this.dirty = true;
    }
    if (reading !== this.reading || t !== this.t) this.dirty = true;
    this.reading = reading;
    if (units !== this.units) {
      this.units = units;
      this.volts = new FixedFormat('V', 3, units);
      this.amps = new FixedFormat('A', 4, units);
      this.dirty = true;
    }
    if (t !== this.t) {
      for (const p of this.plots) p.last.fill('\u0000');
      for (const f of this.figs) f.last = '\u0000';
    }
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
    this.figs = [];
    this.figByName.clear();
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
    const cells = el.querySelectorAll<HTMLElement>('[data-tf]');
    for (let i = 0; i < cells.length; i++) {
      this.figByName.set(cells[i].dataset.tf as string, this.figs.length);
      this.figs.push({ el: cells[i], last: '\u0000' });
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

  draw(): void {
    if (!this.active || !this.visible || this.el === null || this.t === null) return;
    const now = this.core.now();
    const rings = this.core.rings(this.key);
    const newest = rings === undefined ? 0 : rings[0].lastT;
    // C7c: without a new reading a long span moves less than a pixel in 250 ms: it is drawn again when it has moved one.
    const idle = Math.max(REDRAW_MS, this.plots.length > 0 && this.plots[0].w > 6 ? this.spanMs / (this.plots[0].w - 6) : 0);
    if (!this.dirty && newest === this.drawnT && this.stale === this.drawnStale && now - this.drawnAt < idle) return;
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
    const span = this.spanMs;
    const start = end - span;
    const t = this.t;
    for (let i = 0; i < this.plots.length; i++) {
      const p = this.plots[i];
      const ctx = sized(p);
      if (ctx === null) continue;
      let any = false;
      const n = this.kind === 'meter' ? 1 : 2;
      // A supply's lanes: volts above, amperes below, with room between them for the middle labels when there are.
      const mid = p.h / 2;
      const gap = p.labels[1] !== null ? 7 : 2;
      for (let s = 0; s < n; s++) {
        const ring = rings === undefined ? undefined : rings[this.kind === 'meter' ? 0 : i * 2 + s];
        let hi = '';
        let lo = '';
        if (ring !== undefined && ring.range(start, range)) {
          any = true;
          const y0 = n === 1 ? 2 : s === 0 ? 1 : mid + gap;
          const y1 = n === 1 ? p.h - 2 : s === 0 ? mid - gap : p.h - 1;
          // A supply's lane spans at least five counts of its display (1 mV, 0.1 mA) or 0.5 % of the value, so a
          // flat output is a flat line in the middle of its lane and a real drop (a load pulling a CV output down)
          // shows as a step; a meter's line keeps its own lowest to highest.
          const least = n === 1 ? 0 : Math.max(s === 0 ? 0.005 : 0.0005, Math.abs(range[1]) * 0.005);
          line(ctx, ring, start, span, p.w, y0, y1, range[0], range[1], least, this.stale ? this.colors[2] : this.colors[s], this.stale);
          hi = this.label(s, range[1]);
          lo = this.label(s, range[0]);
        }
        text(p, s * 2, hi);
        text(p, s * 2 + 1, lo);
      }
      text(p, 4, any ? '' : t('bench.trend.none'));
    }
    if (this.figs.length > 0) this.figures(rings, start);
  }

  /** Detailed's figures from the same buffer: per series min, max and mean of the minute, and the first series' rate. */
  private figures(rings: readonly TrendRing[] | undefined, start: number): void {
    const n = this.kind === 'meter' ? 1 : rings === undefined ? 4 : rings.length;
    for (let s = 0; s < n; s++) {
      const ring = rings === undefined ? undefined : rings[s];
      if (ring !== undefined) ring.stats(start, figs);
      const ok = ring !== undefined && figs[1] > 0;
      const series = this.kind === 'meter' ? 0 : s % 2;
      this.fig(`min${s}`, ok ? this.label(series, figs[2]) : '–');
      this.fig(`max${s}`, ok ? this.label(series, figs[3]) : '–');
      this.fig(`mean${s}`, ok ? this.label(series, figs[4]) : '–');
      if (s === 0) {
        const rate = ring !== undefined ? figs[5] : NaN;
        this.fig('rate', rate === rate ? `${rate.toFixed(rate < 10 ? 2 : 1)} /s` : '–');
      }
    }
  }

  private fig(name: string, s: string): void {
    const i = this.figByName.get(name);
    if (i === undefined) return;
    const f = this.figs[i];
    if (f.last === s) return;
    f.last = s;
    f.el.textContent = s;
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

// Scratch for a long span's columns (one per pixel), grown as a wider plot needs.
let colN = 0;
let cLo = new Float64Array(0);
let cHi = new Float64Array(0);
let cFirst = new Float64Array(0);
let cLast = new Float64Array(0);
let cBrk = new Uint8Array(0);

function scratch(n: number): void {
  if (n <= colN) return;
  colN = Math.max(n, colN * 2, 512);
  cLo = new Float64Array(colN);
  cHi = new Float64Array(colN);
  cFirst = new Float64Array(colN);
  cLast = new Float64Array(colN);
  cBrk = new Uint8Array(colN);
}

/** One series of the window from `start` (`span` long), oldest to newest, scaled to its own [lo, hi] (widened to
 * `least` about its middle) in the lane from `y0` (top) to `y1` (bottom); a pause of more than 3 s or a NaN breaks the
 * line; the newest reading gets a dot while it is live. Up to two readings a pixel column it is drawn reading by
 * reading (as C7a, C7b); with more, one min–max pair per column (C7c), joined from each column's last reading to the
 * next one's first, so a short drop or spike over an hour still shows and the cost does not grow with the length. */
function line(ctx: CanvasRenderingContext2D, ring: TrendRing, start: number, span: number, w: number, y0: number, y1: number, lo: number, hi: number, least: number, color: string, stale: boolean): void {
  if (hi - lo < least) {
    const c = (hi + lo) / 2;
    lo = c - least / 2;
    hi = c + least / 2;
  }
  const pad = (hi - lo) * 0.12 || Math.max(Math.abs(hi) * 1e-6, 1e-12);
  const a = lo - pad;
  const b = hi + pad;
  const sx = (w - 6) / span;
  const sy = (y1 - y0) / (b - a);
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.setLineDash(stale ? [3, 4] : []);
  ctx.globalAlpha = stale ? 0.55 : 1;
  ctx.beginPath();
  let lastX = NaN;
  let lastY = NaN;
  const n = ring.within(start);
  const cols = Math.max(1, Math.round(w - 6));
  if (n > cols * 2) {
    scratch(cols);
    ring.columns(start, start + span, cols, cLo, cHi, cFirst, cLast, cBrk);
    const cw = (w - 6) / cols;
    let pen = false;
    for (let c = 0; c < cols; c++) {
      const l = cLo[c];
      if (l !== l) {
        if (cBrk[c] !== 0) pen = false;
        continue;
      }
      const x = (c + 0.5) * cw + 1;
      const yf = y1 - (cFirst[c] - a) * sy;
      if (pen && cBrk[c] === 0) ctx.lineTo(x, yf);
      else ctx.moveTo(x, yf);
      // The column's lowest and highest only where they span a pixel or more (fewer points to stroke).
      const yl = y1 - (l - a) * sy;
      const yh = y1 - (cHi[c] - a) * sy;
      if (yl - yh >= 1) {
        ctx.lineTo(x, yl);
        ctx.lineTo(x, yh);
      }
      ctx.lineTo(x, y1 - (cLast[c] - a) * sy);
      pen = true;
    }
    const v0 = ring.v(0);
    if (v0 === v0) {
      lastX = (ring.t(0) - start) * sx + 1;
      lastY = y1 - (v0 - a) * sy;
    }
  } else {
    let pen = false;
    let prevT = 0;
    for (let k = n - 1; k >= 0; k--) {
      const t = ring.t(k);
      const v = ring.v(k);
      if (v !== v || (pen && t - prevT > TREND_GAP_MS)) pen = false;
      if (v === v) {
        lastX = (t - start) * sx + 1;
        lastY = y1 - (v - a) * sy;
        if (pen) ctx.lineTo(lastX, lastY);
        else ctx.moveTo(lastX, lastY);
        pen = true;
      }
      prevT = t;
    }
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
