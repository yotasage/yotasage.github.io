// The capture windows' ring (G7, docs/debug-log/retention.md "Capture windows"): the SCPI trace's raw tuples
// (tuple.ts) kept in memory for the longest window a capture may reach back (Mark now: 5 minutes), so a trigger can
// write the 30 s before it. Framework-free.
//
// Struct of arrays: times and latencies in Float64Arrays, the kind in a Uint8Array, the key, command and reply text as
// string references in plain arrays. A push copies six fields and allocates nothing (the tap's tuple object dies
// young; only its strings stay). A reply text equal to the key's last one is stored as that one's reference, so the
// ~87 % of replies that repeat (an HMC8012 polled 38 times a second, reading 5 times) keep one string, not one each.
// The ring starts small and doubles while its oldest tuple is still needed (younger than `keepMs`, or not yet
// formatted by an open capture: `hold`), up to `maxTuples`; past that the oldest is overwritten and `overwritten`
// counts it. Sequence numbers (`seq`) count every tuple ever pushed; the ring holds `first` ≤ seq < `end`.

import type { TraceKind, TraceTuple } from './tuple';

const KINDS: readonly TraceKind[] = ['send', 'reply', 'timeout'];
const KIND_CODE: Readonly<Record<TraceKind, number>> = { send: 0, reply: 1, timeout: 2 };

export interface TupleRingOptions {
  /** Keep at least this much time (default 5 min 10 s: Mark now's 5 minutes and a margin). */
  keepMs?: number;
  /** Starting room, a power of two (default 16 384: ~55 s of four meters at 38 polls a second). */
  initial?: number;
  /** The most it grows to, a power of two (default 2^19 = 524 288: 29 min at R4's 304 tuples a second, 5 min at
   * 1 700 a second; ~12 MB of arrays plus the reply strings). */
  maxTuples?: number;
}

export class TupleRing {
  /** G9a: changes with the capture windows' settings. */
  keepMs: number;
  readonly maxTuples: number;
  private cap: number;
  private mask: number;
  private ts: Float64Array;
  private mss: Float64Array;
  private kinds: Uint8Array;
  private keys: string[];
  private cmds: string[];
  private texts: string[];
  private readonly lastText = new Map<string, string>();
  private head = 0;
  private tail = 0;
  /** Tuples overwritten while still younger than keepMs or held (the ring at maxTuples). */
  overwritten = 0;
  /** The lowest seq an open capture still needs (Infinity when none): the ring grows rather than overwrite it. */
  hold = Infinity;

  constructor(opts: TupleRingOptions = {}) {
    this.keepMs = opts.keepMs ?? 310_000;
    this.maxTuples = pow2(opts.maxTuples ?? 1 << 19);
    this.cap = Math.min(pow2(opts.initial ?? 1 << 14), this.maxTuples);
    this.mask = this.cap - 1;
    this.ts = new Float64Array(this.cap);
    this.mss = new Float64Array(this.cap);
    this.kinds = new Uint8Array(this.cap);
    this.keys = new Array<string>(this.cap).fill('');
    this.cmds = new Array<string>(this.cap).fill('');
    this.texts = new Array<string>(this.cap).fill('');
  }

  /** The oldest seq held. */
  get first(): number {
    return this.head;
  }

  /** One past the newest seq. */
  get end(): number {
    return this.tail;
  }

  get size(): number {
    return this.tail - this.head;
  }

  /** The room allocated now (tuples). */
  get capacity(): number {
    return this.cap;
  }

  push(u: TraceTuple): void {
    if (this.tail - this.head === this.cap) this.full(u.t);
    const i = this.tail & this.mask;
    this.ts[i] = u.t;
    this.mss[i] = u.ms;
    this.kinds[i] = KIND_CODE[u.kind];
    this.keys[i] = u.key;
    this.cmds[i] = u.cmd;
    let text = u.text;
    if (text !== '') {
      const last = this.lastText.get(u.key);
      if (last === text) text = last;
      else this.lastText.set(u.key, text);
    }
    this.texts[i] = text;
    this.tail++;
  }

  /** The time of a seq held. */
  tAt(seq: number): number {
    return this.ts[seq & this.mask];
  }

  /** Copies a seq held into `into` (no allocation) and returns it. */
  read(seq: number, into: TraceTuple): TraceTuple {
    const i = seq & this.mask;
    into.t = this.ts[i];
    into.ms = this.mss[i];
    into.kind = KINDS[this.kinds[i]];
    into.key = this.keys[i];
    into.cmd = this.cmds[i];
    into.text = this.texts[i];
    return into;
  }

  /** The first seq held whose time is at or after `t` (`end` when none), by bisection: the taps push in time order
   * but for a few ms between instruments, so callers start a little earlier and skip what is before. */
  seqAt(t: number): number {
    let lo = this.head;
    let hi = this.tail;
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if (this.ts[mid & this.mask] < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Forgets a key's reply text reference (an instrument removed). */
  forget(key: string): void {
    this.lastText.delete(key);
  }

  /** Bytes the arrays take (8 + 8 + 1 + three 4-byte references a tuple, as V8 with pointer compression; strings
   * not counted). */
  arrayBytes(): number {
    return this.cap * (8 + 8 + 1 + 3 * 4);
  }

  private full(tNew: number): void {
    const needed = this.tAt(this.head) >= tNew - this.keepMs || this.head >= this.hold;
    if (needed && this.cap < this.maxTuples) {
      this.grow();
      return;
    }
    if (needed) this.overwritten++;
    const i = this.head & this.mask;
    this.keys[i] = this.cmds[i] = this.texts[i] = '';
    this.head++;
  }

  private grow(): void {
    const cap = this.cap * 2;
    const mask = cap - 1;
    const ts = new Float64Array(cap);
    const mss = new Float64Array(cap);
    const kinds = new Uint8Array(cap);
    const keys = new Array<string>(cap).fill('');
    const cmds = new Array<string>(cap).fill('');
    const texts = new Array<string>(cap).fill('');
    for (let s = this.head; s < this.tail; s++) {
      const a = s & this.mask;
      const b = s & mask;
      ts[b] = this.ts[a];
      mss[b] = this.mss[a];
      kinds[b] = this.kinds[a];
      keys[b] = this.keys[a];
      cmds[b] = this.cmds[a];
      texts[b] = this.texts[a];
    }
    this.cap = cap;
    this.mask = mask;
    this.ts = ts;
    this.mss = mss;
    this.kinds = kinds;
    this.keys = keys;
    this.cmds = cmds;
    this.texts = texts;
  }
}

function pow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}
