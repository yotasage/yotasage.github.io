// The serial monitor's ports in one context (the worker, or the page as the fallback): which granted port a request
// means (the one new to the context's set, architecture §1), opening links, reconnect by D16 on `connect` events and
// after the page's Reconnect, `disconnect` handed to the link in use, and reopening the saved ports after a reload
// (D27). The rules themselves are the pure functions of portRules.ts.

import { SerialLink, type LinkHost, type LinkOptions, type SerialPortLike } from './port';
import { assignSaved, pickReconnect, pickRequested, sameIds, type Candidate, type Pick, type PortIds } from './portRules';

/** `navigator.serial` as used here (getPorts and the connect and disconnect events; requestPort is the page's). */
export interface SerialLike extends EventTarget {
  getPorts(): Promise<SerialPortLike[]>;
}

export type OpenResult = { kind: 'open'; link: SerialLink } | { kind: 'ask'; ports: SerialPortLike[] } | { kind: 'none' };

/** One saved port to reopen (D27): its IDs, a key equal for interchangeable entries, and how to open it. */
export interface ReopenEntry {
  ids: PortIds;
  sameAs: string;
  options: LinkOptions;
}

export type ReopenResult = OpenResult | { kind: 'failed'; error: unknown };

export class PortManager implements LinkHost {
  readonly links = new Set<SerialLink>();
  private readonly busy = new Set<SerialPortLike>();
  private readonly seen = new WeakSet<SerialPortLike>();
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly serial: SerialLike) {
    serial.addEventListener('connect', this.onConnect);
    serial.addEventListener('disconnect', this.onDisconnect);
  }

  /** Marks the ports granted now as seen, so the next request's port is the new one. Call once at start. */
  async prime(): Promise<void> {
    for (const p of await this.serial.getPorts()) this.seen.add(p);
  }

  /** The granted, connected ports with what the rules need; marks them seen afterwards (`markSeen`). */
  async candidates(): Promise<Candidate<SerialPortLike>[]> {
    const ports = await this.serial.getPorts();
    return ports.filter((p) => p.connected !== false).map((port) => ({ port, ids: port.getInfo(), busy: this.busy.has(port), seen: this.seen.has(port) }));
  }

  private markSeen(cands: readonly Candidate<SerialPortLike>[]): void {
    for (const c of cands) this.seen.add(c.port);
  }

  /** The port the page's `requestPort()` resolved with, by the IDs it posted (architecture §1). */
  async pick(ids: PortIds): Promise<Pick<SerialPortLike>> {
    const cands = await this.candidates();
    this.markSeen(cands);
    return pickRequested(cands, ids);
  }

  /** Opens `port` as a link of this manager. See SerialLink.open (D17's `confirmTouch`). */
  async open(port: SerialPortLike, options: LinkOptions, confirmTouch = false): Promise<SerialLink> {
    const link = await SerialLink.open(port, options, this, confirmTouch);
    this.links.add(link);
    return link;
  }

  /** `pick` then `open`. */
  async openRequested(ids: PortIds, options: LinkOptions, confirmTouch = false): Promise<OpenResult> {
    const p = await this.pick(ids);
    if (p.kind !== 'one') return p;
    return { kind: 'open', link: await this.open(p.port, options, confirmTouch) };
  }

  /** D27: reopens what the saved entries can still reach; one result per entry. The 1200 guard is never confirmed here. */
  async reopen(entries: readonly ReopenEntry[]): Promise<ReopenResult[]> {
    const cands = await this.candidates();
    this.markSeen(cands);
    const picks = assignSaved(entries, cands);
    const out: ReopenResult[] = [];
    for (let i = 0; i < entries.length; i++) {
      const p = picks[i];
      if (p.kind !== 'one') {
        out.push(p);
        continue;
      }
      try {
        out.push({ kind: 'open', link: await this.open(p.port, entries[i].options) });
      } catch (error) {
        out.push({ kind: 'failed', error });
      }
    }
    return out;
  }

  // --- LinkHost ------------------------------------------------------------------------------------------------------

  claim(port: SerialPortLike): boolean {
    if (this.busy.has(port)) return false;
    this.busy.add(port);
    this.seen.add(port);
    return true;
  }

  release(port: SerialPortLike): void {
    this.busy.delete(port);
  }

  detach(link: SerialLink): void {
    this.links.delete(link);
  }

  rescan(link: SerialLink): Promise<void> {
    return this.scan(link.ids, true);
  }

  // --- D16 -----------------------------------------------------------------------------------------------------------

  /** Looks for the ports lost links wait for, one scan at a time. */
  scan(ids: PortIds, preferFresh: boolean): Promise<void> {
    const run = async () => {
      const waiting = [...this.links].filter((l) => (l.state.kind === 'waiting' || l.state.kind === 'ask') && sameIds(l.ids, ids));
      if (waiting.length === 0) return;
      const cands = await this.candidates();
      const p = pickReconnect(cands, ids, waiting.length, preferFresh);
      this.markSeen(cands);
      if (p.kind === 'one') await waiting[0].resume(p.port).catch(() => {});
      else if (p.kind === 'ask') for (const l of waiting) l.ask(p.ports);
    };
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => {});
    return next;
  }

  private readonly onConnect = (e: Event): void => {
    const port = portOf(e);
    if (port) void this.scan(port.getInfo(), false).catch(() => {});
  };

  private readonly onDisconnect = (e: Event): void => {
    const port = portOf(e);
    if (!port) return;
    for (const l of this.links) l.disconnected(port);
  };

  /** Closes every link and stops listening. */
  async dispose(): Promise<void> {
    this.serial.removeEventListener('connect', this.onConnect);
    this.serial.removeEventListener('disconnect', this.onDisconnect);
    await Promise.all([...this.links].map((l) => l.close()));
  }
}

function portOf(e: Event): SerialPortLike | null {
  const p = ((e as { port?: unknown }).port ?? e.target) as SerialPortLike | null;
  return p && typeof (p as { getInfo?: unknown }).getInfo === 'function' ? p : null;
}
