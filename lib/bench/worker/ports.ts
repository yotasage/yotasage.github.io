// What the bench core opens: a port is anything that gives a new `Transport` for each of its lives. Web Serial
// ports (transport/webserial.ts) and simulated ones (sim/bench.ts) both are; the core never sees which.

import type { Clock } from '../clock';
import type { Transport, TransportSink, CloseInfo } from '../transport/transport';

export interface PortHandle {
  /** Unique among the ports of the worker's life; the label a link is adopted under. */
  readonly id: string;
  /** For the page and the events file. */
  readonly label: string;
  /** `0aad:00ff`, or '' when it has no USB ids. */
  readonly usb: string;
  readonly simulated: boolean;
  /** Its close did not return while it was still there (D48): never opened again. */
  readonly frozen: boolean;
  /** It went away (unplugged: the browser's `disconnect`, or gone from the list); X2 tells lost from frozen by it. */
  readonly left?: boolean;
  /** Opens the port for a new life. Rejects when it cannot be opened (in use, gone, frozen). */
  open(): Promise<Transport>;
  /** C6: the key (`<model>:<serial>`) of the instrument on it when it is known without asking (a simulated port):
   * a hidden one is never opened. Undefined for a real port, which is known only by its `*IDN?`. */
  readonly known?: string;
  /** C6: gives up the browser's permission for the port (Web Serial `SerialPort.forget()`), called only while it is
   * not open. Resolves false when the browser has no such call (the permission stays). */
  forget?(): Promise<boolean>;
  /** BL556: told of each receive error of the port (a Web Serial port's Break, Framing, Parity, Buffer overrun);
   * set by the scan when it first lists the port. A simulated port has none. */
  rxErrors?: ((e: RxError) => void) | null;
}

/** BL556: a receive error the link went on after (`SerialLink`'s `error` event). */
export interface RxError {
  /** `BreakError`, `FramingError`, `ParityError`, `BufferOverrunError` or `UnknownError`. */
  name: string;
  /** On the bench's clock. */
  t: number;
  /** The browser's text. */
  message: string;
}

export interface PortSource {
  /** The ports that are there now. The same port is the same object every time. */
  list(): Promise<PortHandle[]>;
  /** Calls `fn` when a port came or went; returns a function that stops it. */
  watch(fn: () => void): () => void;
  /** Stops its timers (a simulated bench's instruments). */
  dispose?(): void;
}

/** A transport that also measures the time from a send to the first byte after it. */
export class Metered implements Transport, TransportSink {
  /** ms: the last round trip and the largest. */
  last = 0;
  max = 0;
  private sentAt = -1;
  private sink: TransportSink | null = null;

  constructor(
    private readonly inner: Transport,
    private readonly clock: Clock,
  ) {
    inner.attach(this);
  }

  get open(): boolean {
    return this.inner.open;
  }

  attach(sink: TransportSink | null): void {
    this.sink = sink;
  }

  send(bytes: Uint8Array): Promise<void> {
    this.sentAt = this.clock.now();
    return this.inner.send(bytes);
  }

  close(message?: string): Promise<void> {
    return this.inner.close(message);
  }

  data(bytes: Uint8Array, t: number): void {
    const s = this.sentAt;
    if (s >= 0) {
      this.sentAt = -1;
      const d = t - s;
      this.last = d;
      if (d > this.max) this.max = d;
    }
    const sink = this.sink;
    if (sink !== null) sink.data(bytes, t);
  }

  closed(info: CloseInfo): void {
    const sink = this.sink;
    if (sink !== null) sink.closed(info);
  }
}

/** Resolves with the promise's value, or rejects with `message` after `ms` on `clock`. The promise goes on. */
export function withTimeout<T>(clock: Clock, promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cancel = clock.timer(ms, () => reject(new Error(message)));
    promise.then(
      (v) => {
        cancel();
        resolve(v);
      },
      (e) => {
        cancel();
        reject(e);
      },
    );
  });
}
