// The values strip's live drawing (S5c3, D167): outside React's tree, as the Ports panel's lights (D119). React draws
// each tile's frame once per change of the tiles; this board takes every `values` event from the client (S5p's
// `TileStats.observe` for each tile of that logger, so "since start" misses nothing the 512-sample ring held) and
// writes the value, unit, age, stale mark, min/max/mean of the window and the sparkline into the frame's parts at most
// four times a second, and only what changed. Counter tiles read their port's mirror (lines, bytes) into a RateMeter.
import type { SerialClient } from '../../lib/serial/client';
import type { ValueTrack } from '../../lib/logging/valueTrack';
import type { SourceMirror } from '../../lib/serial/mirror';
import {
  ageParts, countOf, formatValue, RateMeter, sparkPath, TileStats, tileView, windowOf, type PortTileSpec, type StripTileSpec as TileSpec, type TileView,
} from '../../lib/serial/page/tiles';
import type { TFunc } from '../../lib/ui/i18n';

export const PAINT_MS = 250;
export const SPARK_W = 80;
export const SPARK_H = 20;

type Part = 'value' | 'unit' | 'age' | 'min' | 'max' | 'mean' | 'spark' | 'note';

interface Rt {
  spec: TileSpec;
  key: number | null;
  stats: TileStats | null;
  rate: RateMeter | null;
  el: HTMLElement | null;
  parts: Partial<Record<Part, Element>>;
  /** Last written texts and attributes, so a paint writes only what changed. */
  shown: Record<string, string>;
  dirty: boolean;
  /** W1 (R34, D651): the most characters the value and unit parts showed, kept as their least width (`ch`). */
  wide: Partial<Record<Part, number>>;
}

/** The line clock (D8): the times in a ValueTrack are `performance.timeOrigin + performance.now()` of the worker. */
export const lineNow = (): number => performance.timeOrigin + performance.now();

export class TileBoard {
  t: TFunc = (k) => k;
  comma = false;
  locale = 'en';
  /** The worker key of a value tile's watch (V2a, D561: the plan's feed, then `lo.placedKey`), or null. */
  resolve: (t: PortTileSpec) => number | null = () => null;
  /** What a tile with no value yet says (no match yet, waits for its port, no such value). */
  noteOf: (t: PortTileSpec) => string = () => '';
  /** A counter tile's mirror (by port key or source id). */
  mirrorOf: (source: string) => SourceMirror | null = () => null;
  /** Paints done and their total ms (the harness reads them). */
  readonly perf = { paints: 0, ms: 0, max: 0, observed: 0 };

  private client: SerialClient | null = null;
  private off: (() => void) | null = null;
  private readonly rt = new Map<string, Rt>();
  private byKey = new Map<number, Rt[]>();
  private timer = 0;

  setClient(c: SerialClient | null): void {
    if (c === this.client) return;
    this.off?.();
    this.off = null;
    this.client = c;
    if (c) this.off = c.on('values', this.onValues);
  }

  /** The tiles in the strip (keeps each tile's statistics while its port and value stay). */
  setTiles(list: readonly TileSpec[]): void {
    const seen = new Set<string>();
    for (const spec of list) {
      seen.add(spec.id);
      const old = this.rt.get(spec.id);
      const same = old && old.spec.kind === spec.kind && (spec.kind === 'value'
        ? old.spec.kind === 'value' && old.spec.port === spec.port && old.spec.value === spec.value
        : old.spec.kind === 'counter' && old.spec.source === spec.source && old.spec.counts === spec.counts);
      if (old && same) {
        old.spec = spec;
        old.dirty = true;
        old.shown = {};
        continue;
      }
      this.rt.set(spec.id, {
        spec, key: null, stats: spec.kind === 'value' ? new TileStats(spec.value) : null, rate: spec.kind === 'counter' ? new RateMeter(2000) : null,
        el: old?.el ?? null, parts: old?.parts ?? {}, shown: {}, dirty: true, wide: {},
      });
    }
    for (const id of [...this.rt.keys()]) if (!seen.has(id)) this.rt.delete(id);
  }

  /** React's ref callback for a tile's frame (parts are `[data-f=<part>]` inside it). */
  bind(id: string, el: HTMLElement | null): void {
    const r = this.rt.get(id);
    if (!r) return;
    r.el = el;
    r.parts = {};
    r.shown = {};
    if (el) for (const p of el.querySelectorAll('[data-f]')) r.parts[p.getAttribute('data-f') as Part] = p;
    r.dirty = true;
  }

  start(): void {
    if (this.timer) return;
    this.timer = window.setInterval(() => this.paint(), PAINT_MS);
  }

  dispose(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
    this.off?.();
    this.off = null;
  }

  /** Statistics and the value as the tile shows them (the harness's handle). */
  view(id: string, now = lineNow()): (TileView & { samples: { time: number; num: number }[]; n: number }) | null {
    const r = this.rt.get(id);
    if (!r || r.spec.kind !== 'value') return null;
    const track = this.track(r);
    const v = tileView(r.spec, track, r.stats, now, this.comma);
    const samples: { time: number; num: number }[] = [];
    if (track) {
      const c = track.columns.indexOf(r.spec.value), k = track.columns.length, cap = track.capacity;
      const from = now - windowOf(r.spec), count = countOf(r.spec);
      for (let i = 0; i < track.count; i++) {
        const j = (track.head - 1 - i + cap) % cap;
        if (track.times[j] < from && i >= count) break;
        samples.unshift({ time: track.times[j], num: track.values[j * k + c] });
      }
    }
    return { ...v, samples, n: r.stats?.n ?? 0 };
  }

  private onValues = (key: number, track: ValueTrack): void => {
    // a logger placed since the last paint has no tiles here yet: the next paint's relink catches up on its ring
    const list = this.byKey.get(key);
    if (!list) return;
    for (const r of list) {
      if (r.stats?.observe(track)) this.perf.observed++;
      r.dirty = true;
    }
  };

  private track(r: Rt): ValueTrack | undefined {
    return r.key === null ? undefined : this.client?.values.get(r.key);
  }

  /** Brings the tiles' worker keys in line (an edited logger is a new worker logger, D154), catching up on its ring. */
  private relink(): void {
    const next = new Map<number, Rt[]>();
    for (const r of this.rt.values()) {
      if (r.spec.kind !== 'value') continue;
      const key = this.resolve(r.spec);
      if (key !== r.key) {
        r.key = key;
        r.dirty = true;
      }
      if (key === null) continue;
      let l = next.get(key);
      if (!l) next.set(key, (l = []));
      l.push(r);
      const tr = this.client?.values.get(key);
      if (tr && r.stats?.observe(tr)) this.perf.observed++;
    }
    this.byKey = next;
  }

  /** Writes what changed (also called by the strip right after React drew new frames). */
  paint(force = false): void {
    if (!force && typeof document !== 'undefined' && document.hidden) return;
    const t0 = performance.now();
    // keys are cheap to look up; a logger placed or replaced since the last paint is found here
    this.relink();
    const now = lineNow();
    for (const r of this.rt.values()) {
      if (!r.el) continue;
      if (r.spec.kind === 'counter') this.paintCounter(r, r.spec);
      else this.paintValue(r, r.spec, now);
      r.dirty = false;
    }
    const ms = performance.now() - t0;
    this.perf.paints++;
    this.perf.ms += ms;
    if (ms > this.perf.max) this.perf.max = ms;
  }

  private put(r: Rt, part: Part, text: string): void {
    if (r.shown[part] === text) return;
    r.shown[part] = text;
    const el = r.parts[part];
    if (el) el.textContent = text;
    if ((part === 'value' || part === 'unit') && el) {
      // the part grows to the widest text it showed and never shrinks while the tile stays (no jitter as a value
      // flickers between lengths); a new frame (bind) gets the width again as `shown` starts empty
      const w = Math.max(text.length, r.wide[part] ?? 0);
      r.wide[part] = w;
      const css = `${Math.min(w, 20)}ch`;
      const k = `@w${part}`;
      if (r.shown[k] !== css) {
        r.shown[k] = css;
        (el as HTMLElement).style.minWidth = css;
      }
      if (part === 'value') {
        const tip = text.length > 20 ? text : '';
        if (r.shown['@tip'] !== tip) {
          r.shown['@tip'] = tip;
          if (tip) el.setAttribute('title', tip);
          else el.removeAttribute('title');
        }
      }
    }
  }

  private attr(r: Rt, name: string, value: string | null): void {
    const k = `@${name}`;
    if (r.shown[k] === (value ?? '\u0000')) return;
    r.shown[k] = value ?? '\u0000';
    if (value === null) r.el?.removeAttribute(name);
    else r.el?.setAttribute(name, value);
  }

  private paintValue(r: Rt, spec: PortTileSpec, now: number): void {
    const t = this.t;
    const track = this.track(r);
    const v = tileView(spec, track, r.stats, now, this.comma);
    this.attr(r, 'data-state', v.state);
    this.attr(r, 'data-stale', v.stale ? '' : null);
    if (v.state === 'none') {
      this.put(r, 'value', '–');
      this.put(r, 'unit', spec.unit);
      this.put(r, 'age', '');
      this.put(r, 'note', this.noteOf(spec));
      for (const p of ['min', 'max', 'mean'] as const) this.put(r, p, '–');
      this.spark(r, '');
      return;
    }
    this.put(r, 'note', '');
    if (v.state === 'text') {
      this.put(r, 'value', v.raw);
      this.put(r, 'unit', spec.unit);
    } else {
      this.put(r, 'value', v.value?.text ?? '');
      const unit = `${v.value?.prefix ?? ''}${spec.unit}`;
      this.put(r, 'unit', unit);
      this.put(r, 'min', v.minText || '–');
      this.put(r, 'max', v.maxText || '–');
      this.put(r, 'mean', v.meanText || '–');
    }
    const a = ageParts(v.age);
    const age = a.unit === 'now' ? t('serialValues.age.now') : t(`serialValues.age.${a.unit}`, { n: a.n });
    this.put(r, 'age', v.stale ? `${age} · ${t('serialValues.stale')}` : age);
    if (r.dirty || r.shown.spark === undefined || r.shown['@spark-at'] !== String(Math.floor(now / 1000))) {
      r.shown['@spark-at'] = String(Math.floor(now / 1000));
      const c = track ? track.columns.indexOf(spec.value) : -1;
      this.spark(r, track && v.state === 'number' && !spec.hide?.includes('spark') ? sparkPath(track, c, now, SPARK_W, SPARK_H, windowOf(spec), countOf(spec)) : '');
    }
  }

  private spark(r: Rt, d: string): void {
    if (r.shown.spark === d) return;
    r.shown.spark = d;
    r.parts.spark?.setAttribute('d', d);
  }

  private paintCounter(r: Rt, spec: Extract<TileSpec, { kind: 'counter' }>): void {
    const m = this.mirrorOf(spec.source);
    const total = !m ? NaN : spec.counts === 'bytes' ? m.counters?.rxBytes ?? 0 : m.end;
    this.attr(r, 'data-state', total === total ? 'number' : 'none');
    if (total !== total) {
      this.put(r, 'value', '–');
      this.put(r, 'unit', this.t('serialValues.perS'));
      this.put(r, 'age', '');
      return;
    }
    r.rate?.push(performance.now(), total);
    const rate = r.rate?.rate ?? 0;
    const f = formatValue(rate >= 100 ? Math.round(rate) : Math.round(rate * 100) / 100, { decimals: rate >= 100 ? 0 : null, si: false, comma: this.comma });
    this.put(r, 'value', f ? grouped(f.text) : '0');
    this.put(r, 'unit', this.t('serialValues.perS'));
    this.put(r, 'age', total === 1 ? this.t(`serialValues.total.${spec.counts}1`) : this.t(`serialValues.total.${spec.counts}`, { n: total.toLocaleString(this.locale === 'nb' ? 'nb-NO' : 'en-GB') }));
  }
}

/** Thousands grouped with a thin space (15 000), as the status line counts. */
function grouped(text: string): string {
  const m = /^([−-]?)(\d+)(.*)$/.exec(text);
  if (!m || m[2].length < 5) return text;
  return `${m[1]}${m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${m[3]}`;
}
