/**
 * Send to FFT's relay (O1d-1): the structured clone of 10 M samples for a `BroadcastChannel` message or an IndexedDB
 * record takes about 100 ms on the thread that makes it, so the plotter page hands the payload (its buffer
 * transferred, no copy) to a small worker of its own, which posts it to the FFT tab, stores it for a new tab, or keeps
 * it for that tab's `hello`. `FftSender` (fftChannel.ts) drives it through a `Carrier`; without workers it uses its
 * own channel (`localCarrier` there). Framework-free: `RelayCore` is the worker's logic (tests drive it directly),
 * handoffRelay.worker.ts its entry, `relayCarrier` the page's half.
 */

import { checkChannelMsg, FFT_CHANNEL, type Carrier, type ChannelCtor, type ChannelLike, type WirePayload } from './fftChannel';
import { putHandoff } from './handoffStore';

/** Page → relay. */
export type RelayRequest =
  | { op: 'hold'; id: string; wire: WirePayload }
  | { op: 'post'; id: string; to: string }
  | { op: 'store'; id: string; req: number }
  | { op: 'pend'; id: string; until: number }
  | { op: 'drop'; id: string };

/** Relay → page: the answer to a `store`. */
export interface RelayReply {
  req: number;
  ok: boolean;
}

export interface RelayEnv {
  Channel?: ChannelCtor | null;
  store?: (id: string, wire: WirePayload) => Promise<boolean>;
  now?: () => number;
}

/** The relay's logic: the payloads it holds by send id, posted, stored or kept for a `hello` until a time. */
export class RelayCore {
  private held = new Map<string, { wire: WirePayload; until: number | null }>();
  private ch: ChannelLike | null = null;
  private readonly Channel: ChannelCtor | null;
  private readonly store: (id: string, wire: WirePayload) => Promise<boolean>;
  private readonly now: () => number;

  constructor(env: RelayEnv = {}) {
    this.Channel = env.Channel === undefined ? (typeof BroadcastChannel === 'function' ? (BroadcastChannel as unknown as ChannelCtor) : null) : env.Channel;
    this.store = env.store ?? putHandoff;
    this.now = env.now ?? Date.now;
  }

  private channel(): ChannelLike | null {
    if (this.ch || !this.Channel) return this.ch;
    try {
      this.ch = new this.Channel(FFT_CHANNEL);
    } catch {
      return null;
    }
    this.ch.onmessage = (ev) => {
      const m = checkChannelMsg(ev.data);
      if (!m) return;
      if (m.kind === 'ack') {
        if (this.held.get(m.id)?.until !== null) this.held.delete(m.id);
      } else if (m.kind === 'hello') {
        const t = this.now();
        for (const [id, h] of this.held) {
          if (h.until === null) continue;
          if (t > h.until) this.held.delete(id);
          else this.ch?.postMessage({ v: 1, kind: 'data', to: m.tab, payload: h.wire });
        }
      }
    };
    return this.ch;
  }

  /** One request; a `store` resolves to its reply, the others to null. */
  async handle(r: RelayRequest): Promise<RelayReply | null> {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string') return null;
    switch (r.op) {
      case 'hold':
        this.held.set(r.id, { wire: r.wire, until: null });
        return null;
      case 'post': {
        const h = this.held.get(r.id);
        if (h) this.channel()?.postMessage({ v: 1, kind: 'data', to: r.to, payload: h.wire });
        return null;
      }
      case 'store': {
        const h = this.held.get(r.id);
        let ok = false;
        if (h) {
          try {
            ok = await this.store(r.id, h.wire);
          } catch {
            ok = false;
          }
          if (ok) this.held.delete(r.id);
        }
        return { req: r.req, ok };
      }
      case 'pend': {
        const h = this.held.get(r.id);
        if (h && this.channel()) h.until = r.until;
        else this.held.delete(r.id);
        return null;
      }
      case 'drop':
        this.held.delete(r.id);
        return null;
      default:
        return null;
    }
  }

  close(): void {
    this.ch?.close();
    this.ch = null;
    this.held.clear();
  }
}

/** The part of a Worker the page's carrier uses (tests pass an in-process one). */
export interface RelayPort {
  postMessage(msg: RelayRequest, transfer?: Transferable[]): void;
  onmessage: ((ev: { data: unknown }) => void) | null;
  terminate?: () => void;
}

/** The page's half: a `Carrier` over the relay worker; the payload's buffer is transferred on `hold`. */
export function relayCarrier(port: RelayPort): Carrier & { close(): void } {
  let seq = 0;
  const waiting = new Map<number, (ok: boolean) => void>();
  port.onmessage = (ev) => {
    const d = ev.data as RelayReply | null;
    if (!d || typeof d !== 'object' || typeof d.req !== 'number') return;
    const w = waiting.get(d.req);
    if (w) {
      waiting.delete(d.req);
      w(d.ok === true);
    }
  };
  return {
    hold(id, wire) {
      port.postMessage({ op: 'hold', id, wire }, [wire.samples.buffer as ArrayBuffer]);
    },
    post(id, to) {
      port.postMessage({ op: 'post', id, to });
    },
    store(id) {
      const req = ++seq;
      return new Promise<boolean>((resolve) => {
        waiting.set(req, resolve);
        port.postMessage({ op: 'store', id, req });
      });
    },
    pend(id, until) {
      port.postMessage({ op: 'pend', id, until });
    },
    drop(id) {
      port.postMessage({ op: 'drop', id });
    },
    close() {
      for (const w of waiting.values()) w(false);
      waiting.clear();
      port.terminate?.();
    },
  };
}
