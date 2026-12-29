// Instrument control: the live numbers' way round React, and the page's number formats.
// The worker sends numbers up to ten times a second; they are written straight into elements marked `data-live`
// (empty in React's tree, so React never touches their text), and only when the text changed.

import { LiveNow } from '../../lib/bench/view/livenow';
import type { LiveView } from '../../lib/bench/worker/protocol';

export class LiveBus {
  live: ReadonlyMap<string, LiveView> = new Map();
  /** Now on the scale of the readings' times: what their ages and the trends count from, never `Date.now()`. */
  readonly clock = new LiveNow();
  private readonly fns = new Set<() => void>();

  /** The client's newest map (a new object whenever a number moved). */
  push(live: ReadonlyMap<string, LiveView>): void {
    if (live === this.live) return;
    this.live = live;
    this.clock.take(live.values());
    this.emit();
  }

  /** Also called by the page's 1 s tick, so ages and elapsed times count on without a message. */
  emit(): void {
    for (const fn of this.fns) fn();
  }

  listen(fn: () => void): () => void {
    this.fns.add(fn);
    return () => {
      this.fns.delete(fn);
    };
  }
}

/** Writes texts into the `data-live` elements under a root, each only when it changed. */
export class LiveWriter {
  private nodes = new Map<string, HTMLElement>();
  private last = new Map<string, string>();
  private root: HTMLElement | null = null;

  /** After every render: the elements may be new (and empty). */
  collect(root: HTMLElement | null): void {
    this.nodes.clear();
    this.last.clear();
    this.root = root;
    if (root === null) return;
    const found = root.querySelectorAll<HTMLElement>('[data-live]');
    for (let i = 0; i < found.length; i++) this.nodes.set(found[i].dataset.live as string, found[i]);
  }

  has(name: string): boolean {
    return this.nodes.has(name);
  }

  /** An attribute on the root itself (a state the panel's CSS reads), set or removed only when it changed. */
  flag(attr: string, on: boolean): void {
    const k = `@${attr}`;
    const v = on ? '1' : '';
    if (this.last.get(k) === v || this.root === null) return;
    this.last.set(k, v);
    if (on) this.root.setAttribute(attr, '');
    else this.root.removeAttribute(attr);
  }

  /** A live element's title (its reason on hover), set or removed only when it changed (BL566b: SENSOR?). */
  title(name: string, text: string): void {
    const k = `title:${name}`;
    if (this.last.get(k) === text) return;
    const node = this.nodes.get(name);
    if (node === undefined) return;
    this.last.set(k, text);
    if (text === '') node.removeAttribute('title');
    else node.title = text;
  }

  set(name: string, text: string): void {
    if (this.last.get(name) === text) return;
    const node = this.nodes.get(name);
    if (node === undefined) return;
    this.last.set(name, text);
    node.textContent = text;
  }
}

export { fmtQuantity, fmtReading, fmtShort, fmtValue, rangeDecimals, readingWidth, unitOf } from '../../lib/bench/view/format';

export function fmtBytes(n: number): string {
  if (!(n >= 0)) return '–';
  if (n < 1000) return `${Math.round(n)} B`;
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e4 ? 2 : 1)} kB`;
  if (n < 1e9) return `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)} MB`;
  return `${(n / 1e9).toFixed(2)} GB`;
}

const two = (n: number): string => (n < 10 ? `0${n}` : String(n));

/** `h:mm:ss` from milliseconds. */
export function fmtDuration(ms: number): string {
  const s = ms > 0 ? Math.floor(ms / 1000) : 0;
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

export function fmtCount(n: number): string {
  return n < 10000 ? String(n) : n.toLocaleString('en-US').replace(/,/g, ' ');
}
