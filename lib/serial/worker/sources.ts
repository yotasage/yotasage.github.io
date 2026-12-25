// The sources the worker core reads (S4b): a built-in simulated device run in the worker (S1), or a real port opened
// through S4a's PortManager and SerialLink. Both hand chunks to the core with their D8 time and report state and
// events in the protocol's words; the core never sees which kind it reads.

import { deviceById, run, realClock, type DeviceRun } from '../devices/index';
import { stamp, type LinkEvent, type LinkOptions, type SerialLink } from '../port';
import type { PortManager } from '../ports';
import { DEFAULT_SETTINGS, type LineSettings } from '../portRules';
import type { SourceCounters, SourceEvent, SourceSpec, SourceState } from './protocol';

export { stamp };

/** Where a source delivers. */
export interface SourceHost {
  chunk(bytes: Uint8Array, t: number): void;
  event(e: SourceEvent): void;
  state(s: SourceState): void;
}

export interface Source {
  /** Opens; resolves once reading (or once the page must choose, state `ask`). */
  start(): Promise<void>;
  send(bytes: Uint8Array): Promise<void>;
  signals(s: { dtr?: boolean; rts?: boolean; brk?: boolean }): Promise<void>;
  choose(i: number): Promise<void>;
  /** D16: look for the device again after the page's Reconnect. */
  rescan(): Promise<void>;
  /** Holds break for `ms`; `onSet` runs once break is on. */
  sendBreak(ms: number, onSet?: () => void): Promise<void>;
  clearQueue(): void;
  close(): Promise<void>;
  /** Fills the port's share of the counters. */
  count(c: SourceCounters): void;
  /** BL669 (D726): another spec for a port that waits for its device; false when it does not wait (ports only). */
  retune?(spec: Extract<SourceSpec, { kind: 'port' }>): boolean;
}

const notFound = (what: string) => Object.assign(new Error(what), { name: 'NotFoundError' });

/** A built-in simulated device in the worker, under the real clock, from time 0 at each open (notes-S1.md). */
export class DeviceSource implements Source {
  private dev: DeviceRun | null = null;
  private rx = 0;
  private tx = 0;
  private lastRx = 0;
  private lastTx = 0;
  private losses = 0;
  private lostAt = 0;

  constructor(private readonly spec: Extract<SourceSpec, { kind: 'device' }>, private readonly host: SourceHost) {}

  async start(): Promise<void> {
    const entry = deviceById(this.spec.device);
    if (!entry) throw notFound(`There is no simulated device “${this.spec.device}”.`);
    const host = this.host;
    host.state({ kind: 'opening' });
    this.dev = run(entry.program, {
      clock: realClock(),
      seed: this.spec.seed ?? entry.seed,
      lineEnd: entry.lineEnd,
      output: (bytes) => {
        const t = stamp();
        this.rx += bytes.length;
        this.lastRx = t;
        host.chunk(bytes, t);
      },
      note: (text) => host.event({ type: 'note', text, t: stamp() }),
      event: (e) => {
        const t = stamp();
        if (e.kind === 'unplug') {
          this.losses++;
          this.lostAt = t;
          host.event({ type: 'lost', t, message: 'The device has been lost.' });
          host.state({ kind: 'waiting', since: t, reconnect: false });
        } else {
          host.event({ type: 'gap', from: this.lostAt, to: t });
          host.state({ kind: 'open', since: t });
        }
      },
    });
    // Chromium raises DTR and RTS while opening (architecture §4); the simulated port does the same.
    this.dev.setSignals({ dtr: true, rts: true });
    host.state({ kind: 'open', since: stamp() });
  }

  async send(bytes: Uint8Array): Promise<void> {
    if (!this.dev || this.dev.stopped) throw new Error('The port is not open.');
    this.dev.input(bytes);
    this.tx += bytes.length;
    this.lastTx = stamp();
  }

  async signals(s: { dtr?: boolean; rts?: boolean; brk?: boolean }): Promise<void> {
    if (!this.dev) throw new Error('The port is not open.');
    const o: { dtr?: boolean; rts?: boolean; break?: boolean } = {};
    if (s.dtr !== undefined) o.dtr = s.dtr;
    if (s.rts !== undefined) o.rts = s.rts;
    if (s.brk !== undefined) o.break = s.brk;
    this.dev.setSignals(o);
  }

  async choose(): Promise<void> {
    throw new Error('A simulated device has nothing to choose.');
  }

  async rescan(): Promise<void> {}

  async sendBreak(ms: number, onSet?: () => void): Promise<void> {
    await this.signals({ brk: true });
    onSet?.();
    await new Promise((r) => setTimeout(r, ms));
    if (this.dev) await this.signals({ brk: false });
  }

  clearQueue(): void {}

  async close(): Promise<void> {
    this.dev?.stop();
    this.dev = null;
    this.host.state({ kind: 'closed' });
  }

  count(c: SourceCounters): void {
    c.rxBytes = this.rx;
    c.txBytes = this.tx;
    c.lastRx = this.lastRx;
    c.lastTx = this.lastTx;
    c.losses = this.losses;
    c.rxChunks = 0;
    if (this.dev) {
      const s = this.dev.signals();
      c.dtr = s.dtr;
      c.rts = s.rts;
      c.brk = s.break;
    }
  }
}

const encoder = new TextEncoder();

/** A real port (or the harness's fake) opened through S4a's PortManager in this context. */
export class PortSource implements Source {
  private link: SerialLink | null = null;
  private asked: { choose(i: number): Promise<SerialLink> } | null = null;

  constructor(
    private spec: Extract<SourceSpec, { kind: 'port' }>,
    private readonly ports: PortManager,
    private readonly host: SourceHost,
  ) {}

  options(): LinkOptions {
    const s = this.spec;
    const settings: LineSettings = { ...DEFAULT_SETTINGS, ...s.settings } as LineSettings;
    return {
      settings,
      dtr: s.dtr,
      rts: s.rts,
      pacing: s.pacing ? { charDelay: s.pacing.char, lineDelay: s.pacing.line } : undefined,
      connectCommands: (s.connectCommands ?? []).map((c) => (typeof c === 'string' ? encoder.encode(c) : c)),
      connectDelay: s.connectDelay,
      onChunk: this.host.chunk,
      onEvent: (e: LinkEvent) => {
        if (e.type === 'state') this.host.state(e.state as SourceState);
        else this.host.event(e as SourceEvent);
      },
    };
  }

  async start(): Promise<void> {
    const s = this.spec;
    this.host.state({ kind: 'opening' });
    const r = await this.ports.openRequested({ usbVendorId: s.usbVendorId, usbProductId: s.usbProductId }, this.options(), !!s.confirmTouch);
    if (r.kind === 'open') {
      this.link = r.link;
      return;
    }
    if (r.kind === 'ask') {
      const ports = r.ports;
      this.asked = { choose: (i) => this.ports.open(ports[i], this.options(), !!s.confirmTouch) };
      this.host.state({ kind: 'ask', since: stamp(), choices: ports.length });
      return;
    }
    this.host.state({ kind: 'closed' });
    throw notFound('No granted port has those USB IDs.');
  }

  /** D27: a link `PortManager.reopen` opened for this source, or the ports it must choose from. */
  adopt(r: { kind: 'open'; link: SerialLink } | { kind: 'ask'; ports: unknown[] }): void {
    if (r.kind === 'open') {
      this.link = r.link;
      return;
    }
    const ports = r.ports as Parameters<PortManager['open']>[0][];
    this.asked = { choose: (i) => this.ports.open(ports[i], this.options(), false) };
    this.host.state({ kind: 'ask', since: stamp(), choices: ports.length });
  }

  /** The page's answer to `ask`: at open (which granted port), or at a reconnect (the link's own choices). */
  async choose(i: number): Promise<void> {
    if (this.asked) {
      this.link = await this.asked.choose(i);
      this.asked = null;
      return;
    }
    if (!this.link) throw new Error('There is nothing to choose.');
    await this.link.choose(i);
  }

  async rescan(): Promise<void> {
    if (this.link) await this.link.rescan();
  }

  /**
   * BL669 (D726): the profile changed while the port waits for its device (lost, or the page must choose between two):
   * the open that comes uses `spec`. False when the port does not wait; the page then closes and opens it as before.
   */
  retune(spec: Extract<SourceSpec, { kind: 'port' }>): boolean {
    if (spec.confirmTouch) return false;
    const old = this.spec;
    this.spec = spec;
    let ok = false;
    try {
      ok = this.link ? this.link.retune(this.options()) : this.asked !== null;
    } finally {
      if (!ok) this.spec = old;
    }
    return ok;
  }

  async sendBreak(ms: number, onSet?: () => void): Promise<void> {
    if (!this.link) throw new Error('The port is not open.');
    await this.link.sendBreak(ms, onSet);
  }

  clearQueue(): void {
    this.link?.clearQueue();
  }

  async send(bytes: Uint8Array): Promise<void> {
    if (!this.link) throw new Error('The port is not open.');
    await this.link.send(bytes);
  }

  async signals(s: { dtr?: boolean; rts?: boolean; brk?: boolean }): Promise<void> {
    if (!this.link) throw new Error('The port is not open.');
    await this.link.setSignals(s);
  }

  async close(): Promise<void> {
    const l = this.link;
    this.link = null;
    this.asked = null;
    if (l) await l.close();
    this.host.state({ kind: 'closed' });
  }

  count(c: SourceCounters): void {
    const k = this.link?.counters;
    if (!k) return;
    c.rxBytes = k.rxBytes;
    c.txBytes = k.txBytes;
    c.lastRx = k.lastRx;
    c.lastTx = k.lastTx;
    c.breaks = k.breaks;
    c.framing = k.framing;
    c.parity = k.parity;
    c.overruns = k.overruns;
    c.unknown = k.unknown;
    c.losses = k.losses;
    c.reconnects = k.reconnects;
    c.rxChunks = k.rxChunks;
    const l = this.link!;
    c.queued = l.queued;
    c.dtr = l.out.dtr;
    c.rts = l.out.rts;
    c.brk = l.out.brk;
  }
}
