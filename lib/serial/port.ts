// One serial port of the serial monitor (architecture §4), in a dedicated worker or, as the fallback, on the page:
// open with the buffer rule, read with recovery from the recoverable receive errors (counted, D29), wait for the
// device after a loss and take it back (D16, driven by ports.ts), the write queue with send pacing (D24) and commands
// on connect (D25), output and input signals (polled once a second, "not reported" as null), and close by cancelling
// the reader first. Chunks leave through `onChunk` with their D8 time stamp, the S2 pipeline's input.

import { isPaced, paceSchedule, waitUntil, type Pacing, NO_PACING } from './pacing';
import { bufferSizeFor, classifyReadError, isBootselTouch, type LineSettings, type PortIds, type ReceiveError } from './portRules';

// --- the parts of Web Serial used here (no DOM typings for it in TypeScript) --------------------------------------

export interface InputSignals {
  dataCarrierDetect: boolean;
  clearToSend: boolean;
  ringIndicator: boolean;
  dataSetReady: boolean;
}

export interface OutputSignals {
  dataTerminalReady?: boolean;
  requestToSend?: boolean;
  break?: boolean;
}

export interface SerialPortLike extends EventTarget {
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  /** Chromium 125+; absent elsewhere. */
  readonly connected?: boolean;
  open(options: LineSettings & { bufferSize: number }): Promise<void>;
  close(): Promise<void>;
  getInfo(): PortIds;
  setSignals(signals: OutputSignals): Promise<void>;
  getSignals(): Promise<InputSignals>;
  /** Gives up the site's permission for the port (Chromium 103+); absent elsewhere. Used by the bench's Remove (C6). */
  forget?(): Promise<void>;
}

/** `open()` refused: a Raspberry Pi board at 1200 baud reboots into BOOTSEL (D17); the page must confirm first. */
export class TouchGuardError extends Error {
  constructor() {
    super('Opening a Raspberry Pi board at 1200 baud reboots it into BOOTSEL; confirm to do it.');
    this.name = 'TouchGuardError';
  }
}

/** The port is open in another link of this tool. */
export class PortBusyError extends Error {
  constructor() {
    super('The port is already open in this tool.');
    this.name = 'PortBusyError';
  }
}

// --- state, events, counters ---------------------------------------------------------------------------------------

/**
 * `waiting`: the device was lost (D16); `reconnect` turns true when nothing came back within `reconnectHintMs` (an
 * ephemeral grant is erased on unplug, and the browser does not say which kind it had), so the page shows Reconnect.
 * `ask`: `choices` free granted ports match; `choose(i)` takes one. `failed`: the first open failed.
 */
export type LinkState =
  | { kind: 'closed' }
  | { kind: 'opening' }
  | { kind: 'open'; since: number }
  | { kind: 'waiting'; since: number; reconnect: boolean }
  | { kind: 'ask'; since: number; choices: number }
  | { kind: 'failed'; name: string; message: string };

export type LinkEvent =
  | { type: 'state'; state: LinkState }
  /** A recoverable receive error at time `t` (mark the line, D29); reading goes on with a new reader. */
  | { type: 'error'; kind: ReceiveError; t: number; message: string }
  /** The device is gone at `t`. */
  | { type: 'lost'; t: number; message: string }
  /** The port is back; nothing was read from `from` to `to` (a gap mark in the terminal and the logs). */
  | { type: 'gap'; from: number; to: number }
  /** Input signals, or null for "not reported" (getSignals fails, or all four have stayed false, D29). */
  | { type: 'signals'; signals: InputSignals | null };

/** Per-port counts and activity times (D29); times on the D8 clock. Read by S4b each frame. */
export class LinkCounters {
  breaks = 0;
  framing = 0;
  parity = 0;
  overruns = 0;
  unknown = 0;
  rxBytes = 0;
  rxChunks = 0;
  txBytes = 0;
  lastRx = 0;
  lastTx = 0;
  losses = 0;
  reconnects = 0;

  count(kind: ReceiveError): void {
    if (kind === 'BreakError') this.breaks++;
    else if (kind === 'FramingError') this.framing++;
    else if (kind === 'ParityError') this.parity++;
    else if (kind === 'BufferOverrunError') this.overruns++;
    else this.unknown++;
  }
}

export interface LinkOptions {
  settings: LineSettings;
  /** DTR and RTS after open; Chromium raises both while opening, so only `false` sends a `setSignals`. */
  dtr?: boolean;
  rts?: boolean;
  pacing?: Pacing;
  /** Sent after every open and reopen (D25), `connectDelay` ms after the port opened. */
  connectCommands?: readonly Uint8Array[];
  connectDelay?: number;
  onChunk: (bytes: Uint8Array, t: number) => void;
  onEvent?: (e: LinkEvent) => void;
  signalPollMs?: number;
  reconnectHintMs?: number;
}

/** What the port manager does for a link. */
export interface LinkHost {
  claim(port: SerialPortLike): boolean;
  release(port: SerialPortLike): void;
  detach(link: SerialLink): void;
  rescan(link: SerialLink): Promise<void>;
}

const ORIGIN = performance.timeOrigin;
/** The D8 clock: `performance.timeOrigin + performance.now()` in the reading context. */
export const stamp = (): number => ORIGIN + performance.now();

interface Job {
  bytes: Uint8Array;
  pacing: Pacing | null;
  resolve: () => void;
  reject: (e: unknown) => void;
}

const notOpen = () => new Error('The port is not open.');
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class SerialLink {
  readonly ids: PortIds;
  readonly settings: LineSettings;
  readonly counters = new LinkCounters();
  pacing: Pacing;
  connectCommands: readonly Uint8Array[];
  connectDelay: number;
  /** DTR, RTS and break as last set. */
  readonly out = { dtr: true, rts: true, brk: false };
  /** The last input signals; null is "not reported", undefined before the first poll. */
  inputs: InputSignals | null | undefined = undefined;

  private _state: LinkState = { kind: 'closed' };
  private _port: SerialPortLike | null = null;
  private gen = 0;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private loop: Promise<void> = Promise.resolve();
  private teardown: Promise<void> = Promise.resolve();
  private queue: Job[] = [];
  private queuedBytes = 0;
  private pumping = -1;
  private nextAt = 0;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private hintTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private reported = false;
  private lostAt = 0;
  private choices: SerialPortLike[] = [];

  private constructor(
    ids: PortIds,
    private readonly opts: LinkOptions,
    private readonly host: LinkHost | null,
  ) {
    this.ids = { ...ids };
    this.settings = { ...opts.settings };
    this.pacing = opts.pacing ?? NO_PACING;
    this.connectCommands = opts.connectCommands ?? [];
    this.connectDelay = opts.connectDelay ?? 0;
  }

  /**
   * Opens `port` and starts reading. Refuses a Raspberry Pi board at 1200 baud unless `confirmTouch` (D17). Rejects
   * with what `open()` rejected with (the link is then `failed` and not kept by the host).
   */
  static async open(port: SerialPortLike, options: LinkOptions, host: LinkHost | null = null, confirmTouch = false): Promise<SerialLink> {
    const ids = port.getInfo();
    if (isBootselTouch(ids, options.settings.baudRate) && !confirmTouch) throw new TouchGuardError();
    const link = new SerialLink(ids, options, host);
    try {
      await link.start(port, false);
    } catch (e) {
      host?.detach(link);
      throw e;
    }
    return link;
  }

  get state(): LinkState {
    return this._state;
  }

  /** The port in use (null while closed or waiting). */
  get port(): SerialPortLike | null {
    return this._port;
  }

  /** Bytes waiting in the write queue. */
  get queued(): number {
    return this.queuedBytes;
  }

  // --- open, lose, resume, close -----------------------------------------------------------------------------------

  private setState(state: LinkState): void {
    this._state = state;
    this.opts.onEvent?.({ type: 'state', state });
  }

  private async start(port: SerialPortLike, resuming: boolean): Promise<void> {
    await this.teardown;
    const gen = ++this.gen;
    const back = this._state;
    this.setState({ kind: 'opening' });
    if (this.host && !this.host.claim(port)) {
      this.afterFailedStart(gen, back, resuming, new PortBusyError());
      throw new PortBusyError();
    }
    try {
      await port.open({ ...this.settings, bufferSize: bufferSizeFor(this.settings) });
    } catch (e) {
      this.host?.release(port);
      this.afterFailedStart(gen, back, resuming, e);
      throw e;
    }
    if (gen !== this.gen) {
      await port.close().catch(() => {});
      this.host?.release(port);
      throw notOpen();
    }
    this._port = port;
    const dtr = this.opts.dtr !== false;
    const rts = this.opts.rts !== false;
    if (!dtr || !rts) await port.setSignals({ dataTerminalReady: dtr, requestToSend: rts }).catch(() => {});
    this.out.dtr = dtr;
    this.out.rts = rts;
    this.out.brk = false;
    const w = port.writable;
    this.writer = w ? w.getWriter() : null;
    this.nextAt = performance.now() + this.connectDelay;
    this.setState({ kind: 'open', since: stamp() });
    this.loop = this.readLoop(port, gen);
    this.startPolling(port, gen);
    for (const cmd of this.connectCommands) this.send(cmd).catch(() => {});
  }

  private afterFailedStart(gen: number, back: LinkState, resuming: boolean, e: unknown): void {
    if (gen !== this.gen) return;
    if (resuming) this.setState(back.kind === 'waiting' || back.kind === 'ask' ? back : { kind: 'waiting', since: this.lostAt, reconnect: false });
    else this.setState({ kind: 'failed', name: e instanceof Error ? e.name : 'Error', message: message(e) });
  }

  private async readLoop(port: SerialPortLike, gen: number): Promise<void> {
    const c = this.counters;
    const onChunk = this.opts.onChunk;
    for (;;) {
      if (gen !== this.gen) return;
      const readable = port.readable;
      if (readable === null) {
        this.lose(gen, 'The port has no stream to read.');
        return;
      }
      let reader: ReadableStreamDefaultReader<Uint8Array>;
      try {
        reader = readable.getReader();
      } catch (e) {
        this.lose(gen, message(e));
        return;
      }
      this.reader = reader;
      let failure: unknown = null;
      try {
        for (;;) {
          const r = await reader.read();
          if (r.done) break;
          const t = ORIGIN + performance.now();
          const v = r.value;
          c.rxBytes += v.byteLength;
          c.rxChunks++;
          c.lastRx = t;
          if (gen !== this.gen) break;
          try {
            onChunk(v, t);
          } catch (e) {
            queueMicrotask(() => {
              throw e;
            });
          }
        }
      } catch (e) {
        failure = e ?? new Error('read failed');
      } finally {
        if (this.reader === reader) this.reader = null;
        try {
          reader.releaseLock();
        } catch {
          // already released
        }
      }
      if (gen !== this.gen) return;
      if (failure === null) {
        this.lose(gen, 'The port stopped giving data.');
        return;
      }
      const kind = classifyReadError(failure);
      if (kind === 'lost') {
        this.lose(gen, message(failure));
        return;
      }
      c.count(kind);
      this.opts.onEvent?.({ type: 'error', kind, t: stamp(), message: message(failure) });
    }
  }

  /** The device is gone (a NetworkError, a disconnect): close, wait for it (D16). */
  private lose(gen: number, why: string): void {
    if (gen !== this.gen || this._state.kind !== 'open') return;
    const port = this._port;
    const t = stamp();
    this.lostAt = t;
    this.counters.losses++;
    const g = ++this.gen;
    this.teardown = port ? this.shut(port, new Error(`The device was lost: ${why}`)) : Promise.resolve();
    this._port = null;
    this.opts.onEvent?.({ type: 'lost', t, message: why });
    this.setState({ kind: 'waiting', since: t, reconnect: false });
    this.hintTimer = setTimeout(() => {
      this.hintTimer = null;
      if (g === this.gen && this._state.kind === 'waiting') this.setState({ ...this._state, reconnect: true });
    }, this.opts.reconnectHintMs ?? 3000);
    // Lost without leaving (a NetworkError while still plugged in): try the same port once more.
    if (port && port.connected !== false) {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (g === this.gen && this._state.kind === 'waiting' && port.connected !== false) this.resume(port).catch(() => {});
      }, 250);
    }
  }

  /** A `disconnect` of the port in use (ports.ts). */
  disconnected(port: SerialPortLike): void {
    if (port === this._port) this.lose(this.gen, 'The device was disconnected.');
  }

  /** Reopens on `port` with the same settings (D16); reports the gap. Retries a device that is still starting. */
  async resume(port: SerialPortLike, tries = 3): Promise<void> {
    const from = this.lostAt;
    this.clearTimers();
    for (let i = 0; ; i++) {
      try {
        await this.start(port, true);
        break;
      } catch (e) {
        if (i + 1 >= tries || e instanceof PortBusyError || this._state.kind === 'closed') throw e;
        await new Promise((r) => setTimeout(r, 300));
        if (this._state.kind !== 'waiting' && this._state.kind !== 'ask') throw e;
      }
    }
    this.choices = [];
    this.counters.reconnects++;
    this.opts.onEvent?.({ type: 'gap', from, to: stamp() });
  }

  /**
   * BL669 (D726): other settings for a link that waits for its device (`waiting`, `ask`); the open that brings the
   * device back uses them, and what `connectCommands` it sends. False, with nothing changed, in any other state: an
   * open port keeps its settings until it is closed and opened anew. Never 1200 baud on a Raspberry Pi board (D17).
   */
  retune(o: Pick<LinkOptions, 'settings' | 'dtr' | 'rts' | 'pacing' | 'connectCommands' | 'connectDelay'>): boolean {
    if (this._state.kind !== 'waiting' && this._state.kind !== 'ask') return false;
    if (isBootselTouch(this.ids, o.settings.baudRate)) throw new TouchGuardError();
    Object.assign(this.settings, o.settings);
    this.opts.dtr = o.dtr;
    this.opts.rts = o.rts;
    this.pacing = o.pacing ?? NO_PACING;
    this.connectCommands = o.connectCommands ?? [];
    this.connectDelay = o.connectDelay ?? 0;
    return true;
  }

  /** ports.ts: two or more free ports match (D16): the page asks. */
  ask(ports: SerialPortLike[]): void {
    if (this._state.kind !== 'waiting' && this._state.kind !== 'ask') return;
    this.choices = ports;
    this.setState({ kind: 'ask', since: this.lostAt, choices: ports.length });
  }

  /** The visitor's answer to `ask`: the `i`th choice. */
  choose(i: number): Promise<void> {
    const port = this.choices[i];
    if (this._state.kind !== 'ask' || !port) return Promise.reject(new Error('Nothing to choose.'));
    return this.resume(port);
  }

  /** After the page's Reconnect (`requestPort` with `requestFilter(ids)`): look again (D16). */
  rescan(): Promise<void> {
    return this.host ? this.host.rescan(this) : Promise.resolve();
  }

  /** Stops reading and writing and closes the port: the reader is cancelled first (research-platform §1). */
  async close(): Promise<void> {
    this.gen++;
    this.clearTimers();
    const port = this._port;
    this._port = null;
    this.choices = [];
    if (port) this.teardown = this.shut(port, new Error('The port was closed.'));
    await this.teardown;
    this.host?.detach(this);
    if (this._state.kind !== 'closed') this.setState({ kind: 'closed' });
  }

  private clearTimers(): void {
    for (const t of [this.hintTimer, this.retryTimer]) if (t !== null) clearTimeout(t);
    this.hintTimer = this.retryTimer = null;
    if (this.pollTimer !== null) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private async shut(port: SerialPortLike, why: Error): Promise<void> {
    if (this.pollTimer !== null) clearInterval(this.pollTimer);
    this.pollTimer = null;
    const reader = this.reader;
    this.reader = null;
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        // an errored stream
      }
      try {
        reader.releaseLock();
      } catch {
        // released by the loop
      }
    }
    await this.loop;
    const writer = this.writer;
    this.writer = null;
    if (writer) {
      try {
        writer.releaseLock();
      } catch {
        // already released
      }
    }
    this.dropQueue(why);
    try {
      await port.close();
    } catch {
      // lost ports may refuse; the browser frees them
    }
    this.host?.release(port);
  }

  // --- writing (D24, D25) --------------------------------------------------------------------------------------------

  /**
   * Queues `bytes` for the port; resolves when written, rejects when the port closes or is lost first. Senders never
   * interleave inside a write. `pacing` overrides the link's for this write.
   */
  send(bytes: Uint8Array, pacing?: Pacing): Promise<void> {
    if (this._state.kind !== 'open') return Promise.reject(notOpen());
    return new Promise<void>((resolve, reject) => {
      this.queue.push({ bytes, pacing: pacing ?? null, resolve, reject });
      this.queuedBytes += bytes.byteLength;
      if (this.pumping !== this.gen) void this.pump(this.gen);
    });
  }

  /** Drops what waits (the write in progress finishes). */
  clearQueue(): void {
    const rest = this.queue.splice(this.pumping === this.gen ? 1 : 0);
    for (const j of rest) {
      this.queuedBytes -= j.bytes.byteLength;
      j.reject(new Error('Sending was stopped.'));
    }
  }

  private dropQueue(why: Error): void {
    const all = this.queue;
    this.queue = [];
    this.queuedBytes = 0;
    for (const j of all) j.reject(why);
  }

  private async pump(gen: number): Promise<void> {
    this.pumping = gen;
    try {
      while (gen === this.gen && this.queue.length > 0) {
        const job = this.queue[0];
        try {
          await this.write(job, gen);
          job.resolve();
        } catch (e) {
          job.reject(e);
        }
        if (this.queue[0] === job) {
          this.queue.shift();
          this.queuedBytes -= job.bytes.byteLength;
        }
      }
    } finally {
      if (this.pumping === gen) this.pumping = -1;
    }
  }

  private async write(job: Job, gen: number): Promise<void> {
    const w = this.writer;
    if (!w) throw new Error('The port cannot be written to.');
    const alive = () => gen === this.gen;
    const p = job.pacing ?? this.pacing;
    const bytes = job.bytes;
    const c = this.counters;
    const base = Math.max(performance.now(), this.nextAt);
    if (!isPaced(p)) {
      if (base > performance.now()) await waitUntil(base, undefined, alive);
      if (!alive()) throw notOpen();
      await w.write(bytes);
      c.txBytes += bytes.byteLength;
      c.lastTx = stamp();
      return;
    }
    const s = paceSchedule(bytes, p);
    let from = 0;
    for (let k = 0; k < s.ends.length; k++) {
      const due = base + s.at[k];
      if (due > performance.now()) await waitUntil(due, undefined, alive);
      if (!alive()) throw notOpen();
      const end = s.ends[k];
      await w.write(bytes.subarray(from, end));
      c.txBytes += end - from;
      c.lastTx = stamp();
      from = end;
    }
    this.nextAt = base + s.after;
  }

  // --- signals -------------------------------------------------------------------------------------------------------

  /** Sets DTR, RTS and break (D4); what is left out stays. */
  async setSignals(s: { dtr?: boolean; rts?: boolean; brk?: boolean }): Promise<void> {
    const port = this._port;
    if (!port || this._state.kind !== 'open') throw notOpen();
    const o: OutputSignals = {};
    if (s.dtr !== undefined) o.dataTerminalReady = s.dtr;
    if (s.rts !== undefined) o.requestToSend = s.rts;
    if (s.brk !== undefined) o.break = s.brk;
    await port.setSignals(o);
    if (s.dtr !== undefined) this.out.dtr = s.dtr;
    if (s.rts !== undefined) this.out.rts = s.rts;
    if (s.brk !== undefined) this.out.brk = s.brk;
  }

  /** Holds break for `ms`; `onSet` runs once break is on (D124: the worker reports it at once). */
  async sendBreak(ms = 250, onSet?: () => void): Promise<void> {
    await this.setSignals({ brk: true });
    onSet?.();
    await waitUntil(performance.now() + ms);
    if (this._state.kind === 'open') await this.setSignals({ brk: false });
  }

  private startPolling(port: SerialPortLike, gen: number): void {
    const poll = async () => {
      let v: InputSignals | null;
      try {
        v = await port.getSignals();
      } catch {
        v = null;
      }
      if (gen !== this.gen) return;
      if (v !== null && !this.reported) {
        if (v.clearToSend || v.dataSetReady || v.dataCarrierDetect || v.ringIndicator) this.reported = true;
        else v = null;
      }
      const old = this.inputs;
      const same =
        old === v ||
        (old != null &&
          v !== null &&
          old.clearToSend === v.clearToSend &&
          old.dataSetReady === v.dataSetReady &&
          old.dataCarrierDetect === v.dataCarrierDetect &&
          old.ringIndicator === v.ringIndicator);
      if (same) return;
      this.inputs = v === null ? null : { dataCarrierDetect: v.dataCarrierDetect, clearToSend: v.clearToSend, ringIndicator: v.ringIndicator, dataSetReady: v.dataSetReady };
      this.opts.onEvent?.({ type: 'signals', signals: this.inputs });
    };
    void poll();
    this.pollTimer = setInterval(() => void poll(), this.opts.signalPollMs ?? 1000);
    // In Node (tests) a forgotten link must not keep the process alive; pages and workers have no unref.
    (this.pollTimer as unknown as { unref?: () => void }).unref?.();
  }
}
