// A simulated link to a simulated instrument, on an injected clock: no real timers. Replies come after a latency,
// can be split over chunks, the link can drop, writes can freeze, and bytes can arrive unasked.

import type { Clock } from '../clock';
import { prng } from '../clock';
import type { CloseInfo, Transport, TransportSink } from './transport';

/** The instrument end. `command` gets one line without its terminator and returns the reply without terminator, or
 * `null` for no reply. `emit`, set by the transport, sends raw text unasked (a meter left streaming). */
export interface SimDevice {
  emit: ((text: string) => void) | null;
  command(line: string, t: number): string | null;
  /** A new command came before the last reply was read: the reply is lost (`-410`). */
  interrupted?(): void;
}

export interface SimTransportOptions {
  /** Reply latency in ms: a number, or a function of a random source in [0, 1). Default 2. */
  latency?: number | ((rand: () => number) => number);
  seed?: number;
  /** Share of replies cut in two chunks at a random place (also between the text and its LF). Default 0. */
  split?: number;
  /** Time between the chunks of a split reply, ms. Default 1. */
  splitGapMs?: number;
}

/** The round trips measured over the instruments' virtual COM ports: median 2 to 3 ms, 5 % up to 9 ms, 1 % up to
 * 41 ms (notes-B1a-R0.md §1). */
export function measuredLatency(rand: () => number): number {
  const u = rand();
  if (u < 0.9) return 1.8 + 1.6 * rand();
  if (u < 0.99) return 4 + 5 * rand();
  return 9 + 32 * rand();
}

function bytesOf(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

export class SimTransport implements Transport {
  open = true;
  /** Lines handed to the device. */
  lines = 0;
  private sink: TransportSink | null = null;
  private readonly rand: () => number;
  private readonly latency: (rand: () => number) => number;
  private readonly split: number;
  private readonly gap: number;
  private rx = '';
  private frozen = false;
  private hung = false;
  private muted = false;
  private pending: (() => void)[] = [];
  private nextSplit: number[] | null = null;
  private closedTold = false;

  constructor(
    private readonly clock: Clock,
    private readonly device: SimDevice,
    options: SimTransportOptions = {},
  ) {
    const l = options.latency ?? 2;
    this.latency = typeof l === 'number' ? () => l : l;
    this.rand = prng(options.seed ?? 1);
    this.split = options.split ?? 0;
    this.gap = options.splitGapMs ?? 1;
    device.emit = (text) => this.emit(text);
  }

  attach(sink: TransportSink | null): void {
    this.sink = sink;
  }

  send(bytes: Uint8Array): Promise<void> {
    if (!this.open) return Promise.reject(new Error('The link is closed.'));
    if (this.frozen) return new Promise<void>(() => {});
    let rx = this.rx;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b === 10) {
        const line = rx;
        rx = '';
        this.line(line);
      } else if (b !== 13) rx += String.fromCharCode(b);
    }
    this.rx = rx;
    return Promise.resolve();
  }

  close(message = 'closed'): Promise<void> {
    if (this.hung) return new Promise<void>(() => {});
    this.end({ lost: false, message });
    return Promise.resolve();
  }

  /** The link goes away (cable pulled, instrument switched off). */
  drop(message = 'The device was lost.'): void {
    this.end({ lost: true, message });
  }

  /** The USB cable or hub pulled as Chrome shows it (R1, F4): the read fails with the browser's text and the
   * close never returns, as on a frozen port; the port's `present` is the test's to clear. */
  pull(message = 'An unknown system error has occurred.'): void {
    this.hung = true;
    this.end({ lost: true, message });
  }

  /** The instrument takes every line and answers none (until `mute(false)`). */
  mute(on = true): void {
    this.muted = on;
  }

  /** From now on a write never finishes (the HMC8042's frozen USB interface, hmc8042.md rule 12). */
  freezeWrites(on = true): void {
    this.frozen = on;
  }

  /** The frozen USB interface in full: writes never finish and `close()` never returns. */
  hang(): void {
    this.frozen = true;
    this.hung = true;
  }

  /** Bytes that arrive unasked, now. */
  emit(text: string): void {
    if (this.open && this.sink !== null) this.sink.data(bytesOf(text), this.clock.now());
  }

  /** Cuts the next reply (with its LF) at these offsets, whatever `split` says. */
  splitNext(at: number[]): void {
    this.nextSplit = at;
  }

  private line(line: string): void {
    this.lines++;
    if (this.pending.length > 0) {
      for (const cancel of this.pending) cancel();
      this.pending.length = 0;
      if (this.device.interrupted) this.device.interrupted();
    }
    const reply = this.device.command(line, this.clock.now());
    if (reply === null || this.muted) return;
    const text = reply + '\n';
    let cuts = this.nextSplit;
    this.nextSplit = null;
    if (cuts === null && this.split > 0 && this.rand() < this.split) cuts = [1 + Math.floor(this.rand() * (text.length - 1))];
    let at = this.latency(this.rand);
    if (cuts === null) {
      this.deliver(text, at);
      return;
    }
    let from = 0;
    for (const cut of cuts) {
      if (cut <= from || cut >= text.length) continue;
      this.deliver(text.slice(from, cut), at);
      from = cut;
      at += this.gap;
    }
    this.deliver(text.slice(from), at);
  }

  private deliver(text: string, delay: number): void {
    const pending = this.pending;
    const cancel = this.clock.timer(delay, () => {
      const i = pending.indexOf(cancel);
      if (i >= 0) pending.splice(i, 1);
      if (this.open && this.sink !== null) this.sink.data(bytesOf(text), this.clock.now());
    });
    pending.push(cancel);
  }

  private end(info: CloseInfo): void {
    if (!this.open) return;
    this.open = false;
    for (const cancel of this.pending) cancel();
    this.pending.length = 0;
    this.device.emit = null;
    if (!this.closedTold) {
      this.closedTold = true;
      if (this.sink !== null) this.sink.closed(info);
    }
  }
}

