/**
 * Send to FFT across tabs (O1 item 6): the plotter stays open and the FFT tool gets the trace in its own tab. The
 * owner's exception to the plotter's install rule "window.open only for downloads" (architecture.md §11 rule 4).
 *
 * - The FFT tool listens on the `BroadcastChannel` `ys-fft-handoff` (same origin, this device only) and answers a
 *   `ping` with a `pong` naming its tab. The plotter pings when the visitor asks to send; a tab that answers within
 *   `PING_MS` gets the samples in a `data` message (a structured clone of a Float64Array) and answers `ack`: no new tab.
 * - Else the plotter writes the payload to `sessionStorage` (the old path, copied into a tab `window.open` makes) and
 *   opens `/fft/main?handoff=1` in the named target `ys-fft`, so a second send reuses that tab. The opened FFT tool
 *   reads the storage copy and also says `hello`; a plotter with a send under `PENDING_MS` old answers it with the
 *   data, which covers a browser that does not copy the storage and a named tab that was navigated.
 * - Without `BroadcastChannel` only the storage path is left. Nothing goes in the URL.
 *
 * The receiver checks every message like a file import (`checkHandoffPayload`): kinds, ids, string lengths, 8 to
 * 65 536 finite samples, a finite positive rate. Framework-free; the plotter's half is `FftSender`, the FFT tool's
 * `listenFftHandoff`.
 */

import { FFT_HANDOFF_STORAGE_KEY, MAX_HANDOFF_SAMPLES, type FftHandoffPayload } from './handoff';

export const FFT_CHANNEL = 'ys-fft-handoff';
/** The named target of `window.open`, so every send reuses one FFT tab. */
export const FFT_TARGET = 'ys-fft';
export const FFT_URL = '/fft/main?handoff=1';
/** How long the plotter waits for an open FFT tab to answer. */
export const PING_MS = 150;
/** How long it waits for that tab to take the data before it opens one instead. */
export const ACK_MS = 1500;
/** How long a send opened in a new tab is kept for that tab's `hello`. */
export const PENDING_MS = 60_000;

const MAX_LABEL = 200;
const MAX_UNIT = 32;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** What was sent, as the FFT tool shows it (the plotter's words, its X unit). */
export interface HandoffInfo {
  trace: string;
  range: 'view' | 'all';
  from: number;
  to: number;
  xUnit: string;
  /** Samples in the range before resampling. */
  inRange: number;
}

/** A payload as it travels: the stored form, or with its samples as a Float64Array over the channel. */
export interface WirePayload extends Omit<FftHandoffPayload, 'samples'> {
  samples: number[] | Float64Array;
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
  samples: Float64Array;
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
  if (trace === null || xUnit === null || (v.range !== 'view' && v.range !== 'all')) return null;
  if (!fin(v.from) || !fin(v.to) || !fin(v.inRange) || v.inRange < 0 || v.inRange > Number.MAX_SAFE_INTEGER) return null;
  return { trace, range: v.range, from: v.from, to: v.to, xUnit, inRange: Math.round(v.inRange) };
}

/**
 * A payload from storage or the channel, checked like a file import: version 1, 8 to 65 536 samples (an array of
 * numbers or a Float64Array, every one finite), a finite rate in (0, 1e15] Hz, texts cut to their length; `null`
 * when anything is off. The samples are always copied into a new Float64Array.
 */
export function checkHandoffPayload(raw: unknown): CheckedHandoff | null {
  if (!isObj(raw) || raw.version !== 1) return null;
  const s = raw.samples;
  let samples: Float64Array;
  if (s instanceof Float64Array) {
    if (s.length < 8 || s.length > MAX_HANDOFF_SAMPLES) return null;
    samples = new Float64Array(s);
  } else if (Array.isArray(s)) {
    if (s.length < 8 || s.length > MAX_HANDOFF_SAMPLES) return null;
    samples = new Float64Array(s.length);
    for (let i = 0; i < s.length; i++) {
      const x = s[i];
      if (typeof x !== 'number') return null;
      samples[i] = x;
    }
  } else return null;
  for (let i = 0; i < samples.length; i++) if (samples[i] - samples[i] !== 0) return null;
  const rate = raw.sampleRateHz;
  if (!fin(rate) || rate <= 0 || rate > 1e15) return null;
  const sourceLabel = text(raw.sourceLabel, MAX_LABEL);
  const unit = raw.unit === undefined ? 'V' : text(raw.unit, MAX_UNIT);
  if (sourceLabel === null || unit === null) return null;
  const createdAt = fin(raw.createdAt) ? raw.createdAt : 0;
  if (raw.sendId !== undefined && !isId(raw.sendId)) return null;
  const info = raw.info === undefined ? null : checkInfo(raw.info);
  if (raw.info !== undefined && !info) return null;
  return { sendId: (raw.sendId as string | undefined) ?? null, createdAt, sourceLabel, unit: unit || 'V', sampleRateHz: rate, samples, info };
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

export interface SenderEnv {
  Channel?: ChannelCtor | null;
  open: (url: string, target: string) => { closed?: boolean; focus?: () => void } | null;
  storage?: Pick<Storage, 'setItem'> | null;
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
  private win: { closed?: boolean; focus?: () => void } | null = null;
  private waiters = new Map<string, (tab: string) => void>();
  private readonly env: Required<Omit<SenderEnv, 'Channel' | 'storage'>> & { Channel: ChannelCtor | null; storage: Pick<Storage, 'setItem'> | null };

  constructor(env: SenderEnv) {
    this.env = {
      Channel: env.Channel === undefined ? defaultChannel() : env.Channel,
      open: env.open,
      storage: env.storage ?? null,
      now: env.now ?? Date.now,
      setTimer: env.setTimer ?? ((fn, ms) => setTimeout(fn, ms)),
      clearTimer: env.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>)),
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
      else this.ch?.postMessage({ v: 1, kind: 'data', to: m.tab, payload: this.pending.payload });
    }
  }

  /** Resolves `id`'s first answer (a pong's or an ack's tab) or null after `ms`. */
  private wait(id: string, ms: number): Promise<string | null> {
    return new Promise((resolve) => {
      const h = this.env.setTimer(() => {
        this.waiters.delete(id);
        resolve(null);
      }, ms);
      this.waiters.set(id, (tab) => {
        this.env.clearTimer(h);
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
   * Sends `payload` (its samples as stored, number[]) to the tab `probe` found, else opens the FFT tool in the named
   * tab with the payload in `sessionStorage` and kept for its `hello`.
   */
  async send(payload: FftHandoffPayload & { info?: HandoffInfo }, probe: Promise<string | null>): Promise<SendOutcome> {
    const sendId = newId();
    const wire: WirePayload = { ...payload, samples: Float64Array.from(payload.samples), sendId };
    const tab = await probe;
    const ch = this.ch;
    if (tab && ch) {
      const acked = this.wait(sendId, ACK_MS);
      ch.postMessage({ v: 1, kind: 'data', to: tab, payload: wire });
      if (await acked) {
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
    try {
      this.env.storage?.setItem(FFT_HANDOFF_STORAGE_KEY, JSON.stringify({ ...payload, sendId }));
    } catch {
      /* quota: the hello answer still carries it */
    }
    if (this.channel()) this.pending = { payload: wire, until: this.env.now() + PENDING_MS };
    const w = this.env.open(FFT_URL, FFT_TARGET);
    if (!w) return 'blocked';
    this.win = w;
    return 'opened';
  }

  close(): void {
    this.ch?.close();
    this.ch = null;
    this.pending = null;
  }
}

export interface ReceiverEnv {
  Channel?: ChannelCtor | null;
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
  ch.onmessage = (ev) => {
    const m = checkChannelMsg(ev.data);
    if (!m) return;
    if (m.kind === 'ping') ch.postMessage({ v: 1, kind: 'pong', id: m.id, tab });
    else if (m.kind === 'data' && m.to === tab) {
      const p = checkHandoffPayload(m.payload);
      if (!p) return;
      if (p.sendId) ch.postMessage({ v: 1, kind: 'ack', id: p.sendId, tab });
      if (p.sendId && seen.has(p.sendId)) return;
      if (p.sendId) seen.add(p.sendId);
      onPayload(p);
    }
  };
  if (opts.hello) ch.postMessage({ v: 1, kind: 'hello', tab });
  return () => ch.close();
}

/** The payload the plotter left in this tab's `sessionStorage` (removed once read), checked; null when none or bad. */
export function consumeCheckedHandoff(storage: Pick<Storage, 'getItem' | 'removeItem'> | null): CheckedHandoff | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(FFT_HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    storage.removeItem(FFT_HANDOFF_STORAGE_KEY);
    // 65 536 samples as JSON are under 2 MB; anything far larger is not ours.
    if (raw.length > 8 << 20) return null;
    return checkHandoffPayload(JSON.parse(raw));
  } catch {
    return null;
  }
}
