// Web Serial ports as the bench core's ports, over the serial monitor's `SerialLink` as it is (D32). One life of a
// port is one `SerialLink`: when the link is lost it is closed and never resumed, so the bench alone decides what
// is opened again and every reopened port is identified first (D39, D47). Bytes go through a `LinkFeed`
// (links.ts) with the arrival stamp `SerialLink` gives them (`stamp()` right after `reader.read()`). No
// `connectCommands` are sent: opening a port sends nothing. Signals are polled every `SIGNAL_POLL_MS` (D53: never
// 0). A close is raced against `CLOSE_RACE_MS`; a port whose close does not return is frozen and never opened
// again (D48).
//
// Only ports of the instruments' USB vendor are listed: the serial monitor's boards are granted to the same site
// and must never get a `*IDN?`.

import { SerialLink, type LinkEvent, type SerialPortLike } from '../../serial/port';
import { DEFAULT_SETTINGS, hex4 } from '../../serial/portRules';
import { realClock, type Clock } from '../clock';
import { LinkFeed } from '../links';
import type { PortHandle, PortSource, RxError } from '../worker/ports';
import type { Transport } from './transport';

/** Rohde & Schwarz (the HMC8012 is `0aad:00ff`, the HMC8042 `0aad:0135`). */
export const INSTRUMENT_VENDOR = 0x0aad;
/** The filters the page hands to `navigator.serial.requestPort`. */
export const REQUEST_FILTERS: readonly { usbVendorId: number }[] = [{ usbVendorId: INSTRUMENT_VENDOR }];
/** `SerialLink`'s default is 1000; raised, as `getSignals()` is untested on these ports (notes-B1a-R0.md §8). */
export const SIGNAL_POLL_MS = 5000;
export const CLOSE_RACE_MS = 2000;

export interface SerialApi extends EventTarget {
  getPorts(): Promise<SerialPortLike[]>;
}

export interface SerialPortsOptions {
  clock?: Clock;
  signalPollMs?: number;
  closeRaceMs?: number;
  /** USB vendors whose ports are listed. */
  vendors?: readonly number[];
}

export class SerialPortHandle implements PortHandle {
  readonly simulated = false;
  frozen = false;
  /** The browser said it went away (X2): a close that does not return then is no frozen port (F4: a pulled hub). */
  left = false;
  /** Times it was opened. */
  opens = 0;
  /** BL556: told of each receive error (the scan sets it). */
  rxErrors: ((e: RxError) => void) | null = null;
  private link: SerialLink | null = null;
  /** The close of the last life, raced: resolves when the port may be opened again (or is frozen). */
  private closing: Promise<void> | null = null;
  private closes = new WeakMap<SerialLink, Promise<void>>();

  constructor(
    readonly port: SerialPortLike,
    readonly id: string,
    readonly label: string,
    readonly usb: string,
    private readonly clock: Clock,
    private readonly signalPollMs: number,
    private readonly closeRaceMs: number,
  ) {}

  async open(): Promise<Transport> {
    if (this.closing !== null) await this.closing;
    if (this.frozen) throw new Error('The port did not close: power-cycle the instrument, then reload the page.');
    if (this.link !== null) throw new Error('The port is already open in this tool.');
    let link: SerialLink | null = null;
    let lostEarly: string | null = null;
    const feed = new LinkFeed({
      send: (bytes) => (link === null ? Promise.reject(new Error('The link is closed.')) : link.send(bytes)),
      close: () => (link === null ? Promise.resolve() : this.shut(link)),
    });
    const onEvent = (e: LinkEvent): void => {
      // BL556: a receive error leaves the link open (`SerialLink` reads on with a new reader); it is only told on.
      if (e.type === 'error' && this.rxErrors !== null) this.rxErrors({ name: e.kind, t: this.clock.now(), message: e.message });
      if (e.type !== 'lost') return;
      const l = link;
      if (l === null) {
        lostEarly = e.message;
        return;
      }
      feed.lost(e.message);
      // After `SerialLink` has finished losing the port (it sets its retry timers after this event): close it, so
      // it never resumes by itself.
      queueMicrotask(() => void this.shut(l));
    };
    this.opens++;
    link = await SerialLink.open(this.port, { settings: DEFAULT_SETTINGS, signalPollMs: this.signalPollMs, onChunk: feed.chunk, onEvent });
    this.link = link;
    if (lostEarly !== null) {
      await this.shut(link);
      throw new Error(lostEarly);
    }
    return feed.next();
  }

  /** C6 (Remove's option): the site's permission for the port is given up; false where the browser has no
   * `forget()`. The port leaves `getPorts()`, so it is listed no more. */
  async forget(): Promise<boolean> {
    const port = this.port;
    if (typeof port.forget !== 'function') return false;
    await port.forget();
    this.left = true;
    return true;
  }

  /** The port left (the `disconnect` event): the link is told at once and not only by its failing read. */
  gone(): void {
    this.left = true;
    this.frozen = false;
    if (this.link !== null) this.link.disconnected(this.port);
  }

  private shut(link: SerialLink): Promise<void> {
    const before = this.closes.get(link);
    if (before !== undefined) return before;
    if (this.link === link) this.link = null;
    const done = link.close();
    this.closes.set(link, done);
    const raced = new Promise<void>((resolve) => {
      const cancel = this.clock.timer(this.closeRaceMs, () => {
        // A port that went away may never finish its close either; it is not frozen (F4).
        if (!this.left && this.port.connected !== false) this.frozen = true;
        resolve();
      });
      const end = (): void => {
        cancel();
        resolve();
      };
      done.then(end, end);
    });
    this.closing = raced;
    void raced.then(() => {
      if (this.closing === raced) this.closing = null;
    });
    // The caller (the session's own 2 s race) awaits the close itself.
    return done;
  }
}

/** The granted, plugged-in instrument ports of `navigator.serial` (in the worker: its own `getPorts()`; the page
 * only asks for the permission). */
export class SerialPorts implements PortSource {
  private readonly handles = new WeakMap<SerialPortLike, SerialPortHandle>();
  private readonly clock: Clock;
  private readonly vendors: readonly number[];
  private n = 0;

  constructor(
    private readonly serial: SerialApi,
    private readonly options: SerialPortsOptions = {},
  ) {
    this.clock = options.clock ?? realClock();
    this.vendors = options.vendors ?? [INSTRUMENT_VENDOR];
  }

  async list(): Promise<SerialPortHandle[]> {
    const out: SerialPortHandle[] = [];
    for (const port of await this.serial.getPorts()) {
      if (port.connected === false) continue;
      const ids = port.getInfo();
      const vendor = ids.usbVendorId;
      if (vendor === undefined || !this.vendors.includes(vendor)) continue;
      let h = this.handles.get(port);
      if (h !== undefined) h.left = false;
      if (h === undefined) {
        const usb = `${hex4(vendor)}:${hex4(ids.usbProductId ?? 0)}`;
        const n = ++this.n;
        h = new SerialPortHandle(port, `usb${n}`, `USB ${usb} (${n})`, usb, this.clock, Math.max(1000, this.options.signalPollMs ?? SIGNAL_POLL_MS), this.options.closeRaceMs ?? CLOSE_RACE_MS);
        this.handles.set(port, h);
      }
      out.push(h);
    }
    return out;
  }

  watch(fn: () => void): () => void {
    const onConnect = (): void => fn();
    const onDisconnect = (e: Event): void => {
      const h = e.target === null ? undefined : this.handles.get(e.target as SerialPortLike);
      if (h !== undefined) h.gone();
      fn();
    };
    this.serial.addEventListener('connect', onConnect);
    this.serial.addEventListener('disconnect', onDisconnect);
    return () => {
      this.serial.removeEventListener('connect', onConnect);
      this.serial.removeEventListener('disconnect', onDisconnect);
    };
  }
}
