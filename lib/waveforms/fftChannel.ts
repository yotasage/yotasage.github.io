/**
 * Send to FFT across tabs (O1 item 6; O1d-1 item 7): the plotter stays open and the FFT tool gets the trace in its own
 * tab. The owner's exception to the plotter's install rule "window.open only for downloads" (architecture.md §11
 * rule 4).
 *
 * - The FFT tool listens on the `BroadcastChannel` `ys-fft-handoff` (same origin, this device only) and answers a
 *   `ping` with a `pong` naming its tab. The plotter pings when the visitor asks to send; a tab that answers within
 *   `PING_MS` gets the samples in a `data` message (a structured clone of the typed array, every sample) and answers
 *   `ack` as soon as the message passes the structural check: no new tab.
 * - Else the plotter stores the payload in IndexedDB under a random id (handoffStore.ts, 60 s) and opens
 *   `/fft/main?handoff=<id>` in the named target `ys-fft`, so a second send reuses that tab; the opened FFT tool takes
 *   the record. Without IndexedDB the plotter keeps the send `PENDING_MS` for the new tab's `hello` and answers it
 *   with the data. Nothing but the opaque id goes in the URL; nothing goes to sessionStorage.
 *
 * The receiver checks every message like a file import: kinds, ids, string lengths, the samples' type (Float32Array
 * or Float64Array) and count (8 to `MAX_HANDOFF_SAMPLES`, the plotter's byte budget at 8 bytes each), a finite
 * positive rate (`checkHandoffPayload`, cheap); then every sample finite, in slices (`scanHandoffSteps`).
 * Framework-free; the plotter's half is `FftSender`, the FFT tool's `listenFftHandoff`.
 */

import { MAX_HANDOFF_COLUMNS, MAX_HANDOFF_SAMPLES, MIN_HANDOFF_SAMPLES, type FftHandoffPayload, type HandoffReduction, type HandoffSamples } from './handoffBase';

export const FFT_CHANNEL = 'ys-fft-handoff';
/**
 * The channel a `data` message goes on (O1e): the receiving tab's own, so no other tab (and not the plotter page's
 * sender) undoes the structured clone of its samples, which for 10 M samples is a 50–80 ms task on whichever thread
 * reads the message.
 */
export const dataChannel = (tab: string): string => `${FFT_CHANNEL}:${tab}`;

/** Posts `data` for `to` on that tab's own channel (opened, posted, closed: a message posted before close is delivered). */
export function postData(Ctor: ChannelCtor | null, to: string, payload: WirePayload): void {
  if (!Ctor) return;
  try {
    const ch = new Ctor(dataChannel(to));
    ch.postMessage({ v: 1, kind: 'data', to, payload });
    ch.close();
  } catch {
    /* the tab's hello or the store covers it */
  }
}
/** The named target of `window.open`, so every send reuses one FFT tab. */
export const FFT_TARGET = 'ys-fft';
/** The FFT tool's address for a send stored under `id` (an opaque token), or with no id (`hello` only). */
export function fftUrl(id: string | null): string {
  return `/fft/main?handoff=${id ?? '1'}`;
}
/** How long the plotter waits for an open FFT tab to answer. */
export const PING_MS = 150;
/** How long it waits for that tab to take the data before it opens one instead, plus `ACK_BYTES_PER_MS` of samples. */
export const ACK_MS = 1500;
export const ACK_BYTES_PER_MS = 50_000;
/** How long a send opened in a new tab is kept for that tab's `hello`. */
export const PENDING_MS = 60_000;
/** O3c: how long the plotter's "Opening the FFT tool…" waits for the new tab to say it took the send. */
export const TAKEN_MS = 30_000;

const MAX_LABEL = 200;
const MAX_UNIT = 32;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** What was sent, as the FFT tool shows it (the plotter's words, its X unit). */
export type HandoffRange = 'view' | 'all' | 'ab' | 'typed';

export interface HandoffInfo {
  trace: string;
  /** In view, the whole trace, between cursors A and B, or typed in the plotter's Send dialog (O1d-2). */
  range: HandoffRange;
  from: number;
  to: number;
  xUnit: string;
  /** Samples in the range before resampling. */
  inRange: number;
}

/** A payload as it travels (over the channel or in IndexedDB). */
export interface WirePayload extends FftHandoffPayload {
  sendId?: string;
  info?: HandoffInfo;
}

/** A checked payload (the FFT tool reads only these). */
export interface CheckedHandoff {
  sendId: string | null;
  createdAt: number;
  sourceLabel: string;
  unit: string;
  sampleRateHz: number;
  /** As received (not yet scanned for non-finite values: `scanHandoffSteps`); the first column. */
  samples: HandoffSamples;
  /** Every column, `samples` first (O1e; one for a version 2 payload), all as long. */
  columns: HandoffSamples[];
  /** The columns' names (`sourceLabel` for a single column). */
  names: string[];
  /** The first two columns are a differential pair (P, N). */
  pair: boolean;
  /** Columns mapped onto the first trace's grid (not on its time base), and whether any was low-pass filtered first. */
  mapped: number;
  filtered: boolean;
  /** Replace the dataset received last instead of adding one. */
  replace: boolean;
  reduction: HandoffReduction;
  filled: number;
  info: HandoffInfo | null;
}

export type ChannelMsg =
  | { v: 1; kind: 'ping'; id: string }
  | { v: 1; kind: 'pong'; id: string; tab: string }
  | { v: 1; kind: 'hello'; tab: string }
  | { v: 1; kind: 'data'; to: string; payload: WirePayload }
  | { v: 1; kind: 'ack'; id: string; tab: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** A short text: strings only, control characters dropped, cut to `max`. */
function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string' || v.length > max * 8) return null;
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max);
}

function checkInfo(v: unknown): HandoffInfo | null {
  if (!isObj(v)) return null;
  const trace = text(v.trace, MAX_LABEL);
  const xUnit = text(v.xUnit, MAX_UNIT);
  if (trace === null || xUnit === null || (v.range !== 'view' && v.range !== 'all' && v.range !== 'ab' && v.range !== 'typed')) return null;
  if (!fin(v.from) || !fin(v.to) || !fin(v.inRange) || v.inRange < 0 || v.inRange > Number.MAX_SAFE_INTEGER) return null;
  return { trace, range: v.range, from: v.from, to: v.to, xUnit, inRange: Math.round(v.inRange) };
}

function checkReduction(v: unknown): HandoffReduction | null {
  if (!isObj(v)) return null;
  if (v.kind === 'none') return { kind: 'none' };
  if ((v.kind === 'decimated' || v.kind === 'resampled') && fin(v.factor) && Number.isInteger(v.factor) && v.factor >= 1 && v.factor <= MAX_HANDOFF_SAMPLES) {
    if (v.kind === 'decimated' && v.factor < 2) return null;
    return { kind: v.kind, factor: v.factor };
  }
  return null;
}

/** A column as it may arrive: a Float32Array or Float64Array of `n` samples (any `n` of 8 … the budget when null) whose buffer holds nothing else of size. */
function column(v: unknown, n: number | null): v is HandoffSamples {
  if (!(v instanceof Float64Array || v instanceof Float32Array)) return false;
  if (n === null ? v.length < MIN_HANDOFF_SAMPLES || v.length > MAX_HANDOFF_SAMPLES : v.length !== n) return false;
  return v.buffer.byteLength <= v.byteLength + 64;
}

/**
 * A payload from IndexedDB or the channel, checked like a file import (the cheap part): version 2 or 3, the samples a
 * Float32Array or Float64Array of 8 to `MAX_HANDOFF_SAMPLES` whose buffer holds nothing else of size, version 3's
 * further columns (fewer than `MAX_HANDOFF_COLUMNS`, each as long, on a buffer of its own, every column together within
 * the budget) and their names, a finite rate in (0, 1e15], the reduction, texts cut to their length; `null` when
 * anything is off. The samples are not copied (a structured clone is the receiver's own); `scanHandoffSteps` checks
 * they are finite.
 */
export function checkHandoffPayload(raw: unknown): CheckedHandoff | null {
  if (!isObj(raw) || (raw.version !== 2 && raw.version !== 3)) return null;
  const s = raw.samples;
  if (!column(s, null)) return null;
  const columns: HandoffSamples[] = [s];
  if (raw.version === 3 && raw.more !== undefined) {
    const more = raw.more;
    if (!Array.isArray(more) || more.length >= MAX_HANDOFF_COLUMNS || s.length * (more.length + 1) > MAX_HANDOFF_SAMPLES) return null;
    const bufs = new Set<ArrayBufferLike>([s.buffer]);
    for (const c of more) {
      if (!column(c, s.length) || bufs.has(c.buffer)) return null;
      bufs.add(c.buffer);
      columns.push(c);
    }
  }
  const rate = raw.sampleRateHz;
  if (!fin(rate) || rate <= 0 || rate > 1e15) return null;
  const sourceLabel = text(raw.sourceLabel, MAX_LABEL);
  const unit = raw.unit === undefined ? 'V' : text(raw.unit, MAX_UNIT);
  if (sourceLabel === null || unit === null) return null;
  let names = [sourceLabel];
  if (raw.version === 3 && raw.names !== undefined) {
    if (!Array.isArray(raw.names) || raw.names.length !== columns.length) return null;
    names = [];
    for (const v of raw.names) {
      const t = text(v, MAX_LABEL);
      if (t === null) return null;
      names.push(t);
    }
  } else if (columns.length > 1) names = columns.map((_, k) => (k === 0 ? sourceLabel : `Column ${k + 1}`));
  const v3 = raw.version === 3;
  const pair = v3 && raw.pair === true && columns.length >= 2;
  const mapped = v3 && raw.mapped !== undefined ? raw.mapped : 0;
  if (!fin(mapped) || mapped < 0 || mapped >= columns.length || !Number.isInteger(mapped)) return null;
  const reduction = checkReduction(raw.reduction);
  if (!reduction) return null;
  const filled = raw.filled === undefined ? 0 : raw.filled;
  if (!fin(filled) || filled < 0 || filled > s.length * columns.length) return null;
  const createdAt = fin(raw.createdAt) ? raw.createdAt : 0;
  if (raw.sendId !== undefined && !isId(raw.sendId)) return null;
  const info = raw.info === undefined ? null : checkInfo(raw.info);
  if (raw.info !== undefined && !info) return null;
  return {
    sendId: (raw.sendId as string | undefined) ?? null,
    createdAt,
    sourceLabel,
    unit: unit || 'V',
    sampleRateHz: rate,
    samples: s,
    columns,
    names,
    pair,
    mapped,
    filtered: v3 && raw.filtered === true && mapped > 0,
    replace: v3 && raw.replace === true,
    reduction,
    filled: Math.round(filled),
    info,
  };
}

/** Samples scanned per slice of `scanHandoffSteps` (≈ 1–2 ms). */
export const SCAN_SLICE = 1 << 20;

/**
 * Every sample of a checked payload finite, in slices: the samples as a Float64Array (a Float32Array converted, a
 * Float64Array kept) with their min and max, or null at the first non-finite value.
 */
export function* scanHandoffSteps(samples: HandoffSamples): Generator<void, ColumnScan | null> {
  const n = samples.length;
  const values = samples instanceof Float64Array ? samples : new Float64Array(n);
  let min = Infinity;
  let max = -Infinity;
  for (let s = 0; s < n; s += SCAN_SLICE) {
    const e = Math.min(n, s + SCAN_SLICE);
    for (let i = s; i < e; i++) {
      const v = samples[i];
      if (v - v !== 0) return null;
      values[i] = v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (e < n) yield;
  }
  return { values, min, max };
}

/** A column's scan: its samples as a Float64Array with their min and max. */
export interface ColumnScan {
  values: Float64Array;
  min: number;
  max: number;
}

/** Every column of a checked payload scanned (`scanHandoffSteps`), sliced; null at the first non-finite value. */
export function* scanColumnsSteps(p: CheckedHandoff): Generator<void, ColumnScan[] | null> {
  const out: ColumnScan[] = [];
  for (const c of p.columns) {
    const r = yield* scanHandoffSteps(c);
    if (!r) return null;
    out.push(r);
  }
  return out;
}

/** `checkHandoffPayload` and `scanColumnsSteps` at once (tests); `values` the first column's. */
export function checkHandoffFull(raw: unknown): (CheckedHandoff & { values: Float64Array; scans: ColumnScan[] }) | null {
  const p = checkHandoffPayload(raw);
  if (!p) return null;
  const g = scanColumnsSteps(p);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value ? { ...p, values: r.value[0].values, scans: r.value } : null;
  }
}

/** A channel message checked by its kind; `null` for anything else (unknown kinds are ignored, never answered). */
export function checkChannelMsg(raw: unknown): ChannelMsg | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  switch (raw.kind) {
    case 'ping':
      return isId(raw.id) ? { v: 1, kind: 'ping', id: raw.id } : null;
    case 'pong':
      return isId(raw.id) && isId(raw.tab) ? { v: 1, kind: 'pong', id: raw.id, tab: raw.tab } : null;
    case 'hello':
      return isId(raw.tab) ? { v: 1, kind: 'hello', tab: raw.tab } : null;
    case 'ack':
      return isId(raw.id) && isId(raw.tab) ? { v: 1, kind: 'ack', id: raw.id, tab: raw.tab } : null;
    case 'data':
      // The payload is checked by the receiver it is addressed to (checkHandoffPayload), not by every tab.
      return isId(raw.to) && isObj(raw.payload) ? { v: 1, kind: 'data', to: raw.to, payload: raw.payload as unknown as WirePayload } : null;
    default:
      return null;
  }
}

/** A random id for a tab, a ping or a send. */
export function newId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, '').slice(0, 24);
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/** The part of `BroadcastChannel` used here (tests pass a fake bus). */
export interface ChannelLike {
  postMessage(msg: unknown): void;
  close(): void;
  onmessage: ((ev: { data: unknown }) => void) | null;
}
export type ChannelCtor = new (name: string) => ChannelLike;

function defaultChannel(): ChannelCtor | null {
  return typeof BroadcastChannel === 'function' ? (BroadcastChannel as unknown as ChannelCtor) : null;
}

/** How a send went: into an open FFT tab, a tab opened (or reused by name), or the browser blocked the new tab. */
export type SendOutcome = 'tab' | 'opened' | 'blocked';

/**
 * What moves a send's payload (O1d-1): held under its send id, posted to a tab, stored for a new tab, kept for a
 * `hello` until a time, dropped. The plotter page's is the relay worker (handoffRelay.ts `relayCarrier`, so the clone
 * of 10 M samples never runs on the page); without one `FftSender` uses its own channel and `store`.
 */
export interface Carrier {
  hold(id: string, wire: WirePayload): void;
  post(id: string, to: string): void;
  store(id: string): Promise<boolean>;
  pend(id: string, until: number): void;
  drop(id: string): void;
}

export interface SenderEnv {
  /** Moves the payloads (default: this sender's channel, `store` and its own `hello` answers). */
  carrier?: Carrier | null;
  Channel?: ChannelCtor | null;
  open: (url: string, target: string) => { closed?: boolean; focus?: () => void } | null;
  /** Stores a send for the tab about to open (IndexedDB, handoffStore.ts `putHandoff`); false when it cannot. */
  store?: ((id: string, payload: WirePayload) => Promise<boolean>) | null;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
}

/**
 * The plotter's half: one per page, its channel kept open (after the first send) to answer `hello` from the tab it
 * opened. `probe()` starts at the visitor's click, in parallel with the data core's copy, so the new tab still opens
 * inside the click's user activation.
 */
export class FftSender {
  private ch: ChannelLike | null = null;
  private pending: { payload: WirePayload; until: number } | null = null;
  private held = new Map<string, WirePayload>();
  private readonly carrier: Carrier;
  private win: { closed?: boolean; focus?: () => void } | null = null;
  private waiters = new Map<string, (tab: string) => void>();
  private opened: Promise<string | null> | null = null;
  private timers = new Map<unknown, () => void>();
  private readonly env: Required<Omit<SenderEnv, 'Channel' | 'store' | 'carrier'>> & { Channel: ChannelCtor | null; store: ((id: string, payload: WirePayload) => Promise<boolean>) | null };

  constructor(env: SenderEnv) {
    this.env = {
      Channel: env.Channel === undefined ? defaultChannel() : env.Channel,
      open: env.open,
      store: env.store ?? null,
      now: env.now ?? Date.now,
      setTimer: env.setTimer ?? ((fn, ms) => setTimeout(fn, ms)),
      clearTimer: env.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>)),
    };
    this.carrier = env.carrier ?? {
      hold: (id, wire) => void this.held.set(id, wire),
      post: (id, to) => {
        const w = this.held.get(id);
        if (w) postData(this.env.Channel, to, w);
      },
      store: async (id) => {
        const w = this.held.get(id);
        const ok = !!w && !!this.env.store && (await this.env.store(id, w));
        if (ok) this.held.delete(id);
        return ok;
      },
      pend: (id, until) => {
        const w = this.held.get(id);
        this.held.delete(id);
        if (w) this.pending = { payload: w, until };
      },
      drop: (id) => void this.held.delete(id),
    };
  }

  private channel(): ChannelLike | null {
    if (this.ch || !this.env.Channel) return this.ch;
    try {
      this.ch = new this.env.Channel(FFT_CHANNEL);
    } catch {
      return null;
    }
    this.ch.onmessage = (ev) => this.onMessage(ev.data);
    return this.ch;
  }

  private onMessage(raw: unknown): void {
    const m = checkChannelMsg(raw);
    if (!m) return;
    if (m.kind === 'pong' || m.kind === 'ack') {
      const w = this.waiters.get(m.id);
      if (w) {
        this.waiters.delete(m.id);
        w(m.tab);
      }
      if (m.kind === 'ack' && this.pending?.payload.sendId === m.id) this.pending = null;
    } else if (m.kind === 'hello' && this.pending) {
      if (this.env.now() > this.pending.until) this.pending = null;
      else postData(this.env.Channel, m.tab, this.pending.payload);
    }
  }

  /** Resolves `id`'s first answer (a pong's or an ack's tab) or null after `ms`. */
  private wait(id: string, ms: number): Promise<string | null> {
    return new Promise((resolve) => {
      const h = this.env.setTimer(() => {
        this.waiters.delete(id);
        this.timers.delete(h);
        resolve(null);
      }, ms);
      // O3c: `close` ends the waits still open (null), so no timer outlives the sender.
      this.timers.set(h, () => {
        this.env.clearTimer(h);
        this.waiters.delete(id);
        resolve(null);
      });
      this.waiters.set(id, (tab) => {
        this.env.clearTimer(h);
        this.timers.delete(h);
        resolve(tab);
      });
    });
  }

  /** Asks open FFT tabs to answer; the first one's tab id, or null (none within `PING_MS`, or no channel). */
  probe(): Promise<string | null> {
    const ch = this.channel();
    if (!ch) return Promise.resolve(null);
    const id = newId();
    const p = this.wait(id, PING_MS);
    ch.postMessage({ v: 1, kind: 'ping', id });
    return p;
  }

  /**
   * Sends `payload` (every sample, as the data core built it; not copied) to the tab `probe` found, else stores it for
   * a new FFT tab (IndexedDB) and opens that tab in the named target; without IndexedDB the send is kept for its
   * `hello`.
   */
  async send(payload: FftHandoffPayload & { info?: HandoffInfo }, probe: Promise<string | null>): Promise<SendOutcome> {
    const sendId = newId();
    const bytes = payload.samples.byteLength * (1 + (payload.more?.length ?? 0));
    // From here the carrier owns the samples (the relay worker takes their buffer).
    this.carrier.hold(sendId, { ...payload, sendId });
    const tab = await probe;
    if (tab && this.ch) {
      const acked = this.wait(sendId, ACK_MS + Math.ceil(bytes / ACK_BYTES_PER_MS));
      this.carrier.post(sendId, tab);
      if (await acked) {
        this.carrier.drop(sendId);
        // Focus only a tab this page opened and still holds (a named open with no URL could open a blank one).
        if (this.win && !this.win.closed) {
          try {
            this.win.focus?.();
          } catch {
            /* focus is up to the browser */
          }
        }
        return 'tab';
      }
    }
    let stored = false;
    try {
      stored = await this.carrier.store(sendId);
    } catch {
      stored = false;
    }
    if (!stored && this.channel()) this.carrier.pend(sendId, this.env.now() + PENDING_MS);
    else if (!stored) this.carrier.drop(sendId);
    // O3c: the new tab acks the send once it took it (from IndexedDB, `ackTaken`, or after its hello): `taken()`.
    const taken = this.channel() ? this.wait(sendId, TAKEN_MS) : Promise.resolve(null);
    const w = this.env.open(fftUrl(stored ? sendId : null), FFT_TARGET);
    if (!w) {
      this.opened = null;
      return 'blocked';
    }
    this.opened = taken;
    this.win = w;
    return 'opened';
  }

  /**
   * O3c: after a send that opened a tab, the tab's id once it has taken the send (checked it and begun to read it),
   * or null after `TAKEN_MS` or without a channel; the plotter says "Opening the FFT tool…" until then.
   */
  taken(): Promise<string | null> {
    return this.opened ?? Promise.resolve(null);
  }

  close(): void {
    this.ch?.close();
    this.ch = null;
    this.pending = null;
    this.held.clear();
    for (const end of [...this.timers.values()]) end();
    this.timers.clear();
    this.opened = null;
  }
}

export interface ReceiverEnv {
  Channel?: ChannelCtor | null;
}

/**
 * O3c: the FFT tool took the send `id` from IndexedDB (the URL's id) and it passed the structural check: the plotter
 * that opened this tab hears it (`FftSender.taken`) and ends its wait "Opening the FFT tool…".
 */
export function ackTaken(id: string, env: ReceiverEnv = {}): void {
  const Ctor = env.Channel === undefined ? defaultChannel() : env.Channel;
  if (!Ctor || !isId(id)) return;
  try {
    const ch = new Ctor(FFT_CHANNEL);
    ch.postMessage({ v: 1, kind: 'ack', id, tab: newId() });
    ch.close();
  } catch {
    /* the plotter's wait ends after TAKEN_MS */
  }
}

/**
 * The FFT tool's half: answers pings, takes `data` addressed to this tab (checked, each send once by its id) and
 * acks it; with `hello`, asks a plotter that just opened this tab for its send. Returns the closer.
 */
export function listenFftHandoff(onPayload: (p: CheckedHandoff) => void, opts: { hello: boolean; seen?: string | null }, env: ReceiverEnv = {}): () => void {
  const Ctor = env.Channel === undefined ? defaultChannel() : env.Channel;
  if (!Ctor) return () => {};
  let ch: ChannelLike;
  try {
    ch = new Ctor(FFT_CHANNEL);
  } catch {
    return () => {};
  }
  const tab = newId();
  const seen = new Set<string>();
  if (opts.seen) seen.add(opts.seen);
  const take = (raw: unknown) => {
    const m = checkChannelMsg(raw);
    if (!m || m.kind !== 'data' || m.to !== tab) return;
    const p = checkHandoffPayload(m.payload);
    if (!p) return;
    // Taken: the plotter need not open a tab. The samples are scanned by the receiver (`scanColumnsSteps`).
    if (p.sendId) ch.postMessage({ v: 1, kind: 'ack', id: p.sendId, tab });
    if (p.sendId && seen.has(p.sendId)) return;
    if (p.sendId) seen.add(p.sendId);
    onPayload(p);
  };
  // O1e: data arrives on this tab's own channel; the shared one carries the small messages (and data from an older plotter).
  let own: ChannelLike | null = null;
  try {
    own = new Ctor(dataChannel(tab));
    own.onmessage = (ev) => take(ev.data);
  } catch {
    own = null;
  }
  ch.onmessage = (ev) => {
    const m = checkChannelMsg(ev.data);
    if (!m) return;
    if (m.kind === 'ping') ch.postMessage({ v: 1, kind: 'pong', id: m.id, tab });
    else if (m.kind === 'data') take(ev.data);
  };
  if (opts.hello) ch.postMessage({ v: 1, kind: 'hello', tab });
  return () => {
    ch.close();
    own?.close();
  };
}
