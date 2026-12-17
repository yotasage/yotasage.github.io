// Which bytes go where (plan D39 as amended by review 2). A link that was opened, reopened or resumed is nobody's
// until `*IDN?` has said who is on it: its bytes go to a fresh session that only identifies, never into a driver or
// a file. Then the serial number, not the port, binds it. A driver lives on one session, a session on one
// transport, and neither is ever used again after its link ended, so a meter that comes back on another port
// cannot feed the driver of the one that was there before.
//
// E3 plugs a `SerialLink` in through `LinkFeed`: `chunk` is its `onChunk`, `lost` its `lost` event, and `next()`
// gives the transport of each new life of the port (after open and after every resume).

import type { Clock } from './clock';
import type { ConnectOptions } from './drivers/identify';
import { connect } from './drivers/identify';
import type { Identity, Instrument } from './drivers/identify';
import type { ScpiSession } from './scpi/session';
import type { CloseInfo, Transport, TransportSink } from './transport/transport';

export interface FeedPort {
  send(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

/** One port with fixed callbacks, many lives. Bytes reach only the transport of the current life; what arrives
 * between a loss and the next `next()` is dropped. */
export class LinkFeed {
  private current: FeedTransport | null = null;

  constructor(private readonly port: FeedPort) {}

  /** For `SerialLink`'s `onChunk`. */
  readonly chunk = (bytes: Uint8Array, t: number): void => {
    const c = this.current;
    if (c !== null && c.sink !== null) c.sink.data(bytes, t);
  };

  /** For `SerialLink`'s `lost` event (and its `failed` state): the current life is over. */
  lost(message: string): void {
    const c = this.current;
    this.current = null;
    if (c !== null) c.end({ lost: true, message });
  }

  /** A new life: call after the port opened and after every resume. An earlier life still open is ended first. */
  next(): Transport {
    this.lost('The link was opened again.');
    const t = new FeedTransport(this.port, () => {
      if (this.current === t) this.current = null;
    });
    this.current = t;
    return t;
  }
}

class FeedTransport implements Transport {
  open = true;
  sink: TransportSink | null = null;

  constructor(
    private readonly port: FeedPort,
    private readonly released: () => void,
  ) {}

  attach(sink: TransportSink | null): void {
    this.sink = sink;
  }

  send(bytes: Uint8Array): Promise<void> {
    return this.open ? this.port.send(bytes) : Promise.reject(new Error('The link is closed.'));
  }

  async close(message = 'closed'): Promise<void> {
    if (!this.open) return;
    this.open = false;
    this.released();
    const sink = this.sink;
    this.sink = null;
    // The port's own close may never return on a frozen device: the session keeps the time.
    await this.port.close();
    if (sink !== null) sink.closed({ lost: false, message });
  }

  end(info: CloseInfo): void {
    if (!this.open) return;
    this.open = false;
    const sink = this.sink;
    this.sink = null;
    if (sink !== null) sink.closed(info);
  }
}

export interface Bound {
  /** `<model>:<serial>`. */
  key: string;
  identity: Instrument;
  session: ScpiSession;
  /** What the owner called the link (a port's name): for messages only, never for binding. */
  label: string;
}

export interface RouterOptions extends Omit<ConnectOptions, 'onEnded'> {
  clock: Clock;
  /** The link holds this instrument: make its driver on `bound.session` and feed the instrument's own panel and
   * files, found by `bound.key`. */
  onBound(bound: Bound): void;
  /** The instrument's link ended. `frozen`: its port did not close (power-cycle the instrument, reload the page);
   * the same transport is never adopted again. */
  onUnbound(bound: Bound, info: CloseInfo, frozen: boolean): void;
  /** C6: the visitor removed (hid) this instrument: its link is not bound. The session gives the front panel back
   * (`SYST:LOC`, as every session's end) and is closed; nothing else is sent. */
  refuse?(identity: Instrument): boolean;
}

/** C6: how long the `SYST:LOC` of a refused (hidden) instrument is given. */
export const REFUSE_LOC_MS = 500;

export type Adopted =
  | { kind: 'bound'; bound: Bound }
  /** The same instrument already has a live link; this session was closed. */
  | { kind: 'duplicate'; identity: Instrument; label: string }
  /** Streaming, silent or unknown: the session stays open on the identify list for the owner to close. */
  | { kind: 'other'; identity: Exclude<Identity, Instrument>; session: ScpiSession; label: string }
  /** C6: a hidden instrument (`refuse`): given `SYST:LOC` and closed, never bound. */
  | { kind: 'hidden'; identity: Instrument; session: ScpiSession; label: string }
  /** G3: not one of the instruments asked for (reconnect after a reload, `skip`): given `SYST:LOC` and closed, never
   * bound; "Connect all" opens it again. */
  | { kind: 'skipped'; identity: Instrument; session: ScpiSession; label: string };

/** Binds links to instruments by serial number. */
export class LinkRouter {
  private readonly byKey = new Map<string, Bound>();
  private readonly frozen = new WeakSet<Transport>();

  constructor(private readonly options: RouterOptions) {}

  /** The instrument's live link, if it has one. */
  get(key: string): Bound | undefined {
    return this.byKey.get(key);
  }

  get keys(): string[] {
    return Array.from(this.byKey.keys());
  }

  /** Takes a link nobody owns yet, finds out who is on it and binds it. Until this resolves the link's bytes go
   * only to the identifying session. */
  /** `skip` (G3): an instrument it returns true for is given its keys back and closed, as a hidden one is. */
  async adopt(transport: Transport, label: string, before?: ConnectOptions['before'], skip?: (identity: Instrument) => boolean): Promise<Adopted> {
    if (this.frozen.has(transport)) throw new Error('This link is frozen: power-cycle the instrument, then reload the page.');
    let bound: Bound | null = null;
    let ended: { info: CloseInfo; frozen: boolean } | null = null;
    const { session, identity } = await connect(transport, {
      ...this.options,
      before,
      onEnded: (info, frozen) => {
        ended = { info, frozen };
        if (frozen) this.frozen.add(transport);
        if (bound !== null && this.byKey.get(bound.key) === bound) {
          this.byKey.delete(bound.key);
          this.options.onUnbound(bound, info, frozen);
        }
      },
    });
    if (identity.kind !== 'instrument') return { kind: 'other', identity, session, label };
    if (this.options.refuse?.(identity) === true) {
      // As a driver's stop ends a session (D36): the keys back; a generic instrument's list has no SYST:LOC, so it
      // gets nothing but the `*IDN?` it was asked.
      if (identity.driver !== 'generic' && session.open) await session.write('SYST:LOC', { timeoutMs: REFUSE_LOC_MS, priority: true }).catch(() => {});
      await session.close('removed by the visitor');
      return { kind: 'hidden', identity, session, label };
    }
    if (skip !== undefined && skip(identity)) {
      if (identity.driver !== 'generic' && session.open) await session.write('SYST:LOC', { timeoutMs: REFUSE_LOC_MS, priority: true }).catch(() => {});
      await session.close('not asked for: reconnect after a reload');
      return { kind: 'skipped', identity, session, label };
    }
    if (this.byKey.has(identity.key)) {
      await session.close('The instrument already has a link.');
      return { kind: 'duplicate', identity, label };
    }
    if (ended !== null || !session.open) throw new Error(`The link to ${identity.key} ended while it was identified.`);
    bound = { key: identity.key, identity, session, label };
    this.byKey.set(bound.key, bound);
    this.options.onBound(bound);
    return { kind: 'bound', bound };
  }
}
