// Instrument control: the live numbers' way round React, and the page's number formats.
// The worker sends numbers up to ten times a second; they are written straight into elements marked `data-live`
// (empty in React's tree, so React never touches their text), and only when the text changed.

import type { LiveView } from '../../lib/bench/worker/protocol';

export class LiveBus {
  live: ReadonlyMap<string, LiveView> = new Map();
  private readonly fns = new Set<() => void>();

  /** The client's newest map (a new object whenever a number moved). */
  push(live: ReadonlyMap<string, LiveView>): void {
    if (live === this.live) return;
    this.live = live;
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

  /** After every render: the elements may be new (and empty). */
  collect(root: HTMLElement | null): void {
    this.nodes.clear();
    this.last.clear();
    if (root === null) return;
    const found = root.querySelectorAll<HTMLElement>('[data-live]');
    for (let i = 0; i < found.length; i++) this.nodes.set(found[i].dataset.live as string, found[i]);
  }

  has(name: string): boolean {
    return this.nodes.has(name);
  }

  set(name: string, text: string): void {
    if (this.last.get(name) === text) return;
    const node = this.nodes.get(name);
    if (node === undefined) return;
    this.last.set(name, text);
    node.textContent = text;
  }
}

const UNITS: Readonly<Record<string, string>> = {
  VOLT: 'V', 'VOLT:AC': 'V', CURR: 'A', 'CURR:AC': 'A', RES: 'Ω', FRES: 'Ω', CONT: 'Ω', DIOD: 'V', FREQ: 'Hz',
  CAP: 'F', TEMP: '°C',
};

/** The unit of a meter function (`FUNC?` without quotes); '' where it is not known. */
export function unitOf(func: string): string {
  return UNITS[func.toUpperCase()] ?? '';
}

/** A reading with seven significant digits, plain where that reads well. */
export function fmtValue(v: number): string {
  if (v === 0) return '0.000000';
  const a = Math.abs(v);
  if (a < 1e-3 || a >= 1e9) return v.toExponential(6);
  const digits = 6 - Math.floor(Math.log10(a));
  return v.toFixed(digits < 0 ? 0 : digits > 9 ? 9 : digits);
}

/** A range or set value: as short as it can be said (0.0005, not 5.000e-4; below a millionth JavaScript's own 5e-9). */
export function fmtShort(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return v.toExponential(3);
  return String(Number(v.toPrecision(7)));
}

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
