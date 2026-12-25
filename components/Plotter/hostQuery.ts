/**
 * Queries the page asks the data core (P3c2, notes-P3a.md §2 "Hover at most once per animation frame"): `hover`
 * (HUD samples, snap, hit test), `cursors` (the cursors' samples and the cursor table) and `minimap` (P3c3a). The core keeps one pending
 * query of each type and answers the newest, so a lane keeps at most one in flight; each consumer has one waiting
 * request, which a newer one of the same consumer replaces (the replaced one resolves with null). Streams (pointer
 * moves) send from an animation frame; awaited asks (a click) go as soon as the lane is free.
 */
import { PROTOCOL_VERSION, type Reply } from '../../lib/plotter/worker/protocol';
import type { CursorState } from '../../lib/plotter/types';
import type { DataHost } from '../../lib/plotter/worker/host';
import type { PlotHostLink } from './usePlotHost';

type LaneType = 'hover' | 'cursors' | 'minimap';
type ReplyTypeOf<T extends LaneType> = T extends 'cursors' ? 'cursorSamples' : T;
type ReplyOf<T extends LaneType> = Extract<Reply, { type: ReplyTypeOf<T> }>;

/** A reply lost this long (a broken worker) frees the lane. */
const LOST_MS = 3000;

interface Waiting<T extends LaneType> {
  msg: Record<string, unknown>;
  resolve: (r: ReplyOf<T> | null) => void;
  /** Sent from the next animation frame rather than at once. */
  perFrame: boolean;
}

let seqs = 0;

export class QueryLane<T extends LaneType> {
  private inFlight: { seq: number; resolve: (r: ReplyOf<T> | null) => void } | null = null;
  private readonly waiting = new Map<string, Waiting<T>>();
  private host: DataHost | null = null;
  private off: (() => void) | null = null;
  private raf = 0;
  private awaitingHost = false;
  private lost: ReturnType<typeof setTimeout> | null = null;
  private readonly unbusy: () => void;

  constructor(private readonly link: PlotHostLink, private readonly type: T) {
    this.unbusy = link.addBusy(() => this.busy());
  }

  /** Asks the core (`msg` without `v`, `type`, `seq`); resolves with the reply, or null when superseded or lost. */
  ask(consumer: string, msg: Record<string, unknown>, perFrame = false): Promise<ReplyOf<T> | null> {
    return new Promise((resolve) => {
      this.waiting.get(consumer)?.resolve(null);
      this.waiting.set(consumer, { msg, resolve, perFrame });
      if (perFrame) this.frameSoon();
      else this.pump(false);
    });
  }

  busy(): boolean {
    return !!this.inFlight || this.waiting.size > 0;
  }

  dispose(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.free(null);
    for (const w of this.waiting.values()) w.resolve(null);
    this.waiting.clear();
    this.off?.();
    this.off = null;
    this.unbusy();
  }

  private frameSoon(): void {
    if (this.raf || typeof requestAnimationFrame === 'undefined') return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.pump(true);
    });
  }

  private pump(fromFrame: boolean): void {
    if (this.inFlight) return;
    const host = this.link.host;
    if (!host) {
      // No host yet (the page mounts before the worker is ready, or it is being reopened): send once it is open.
      if (!this.awaitingHost && this.waiting.size > 0) {
        this.awaitingHost = true;
        void this.link.whenHost().then(() => {
          this.awaitingHost = false;
          this.pump(false);
        });
      }
      return;
    }
    let pick: [string, Waiting<T>] | null = null;
    for (const entry of this.waiting) {
      if (!entry[1].perFrame || fromFrame) {
        pick = entry;
        break;
      }
    }
    if (!pick) {
      if (this.waiting.size > 0) this.frameSoon();
      return;
    }
    this.waiting.delete(pick[0]);
    if (host !== this.host) {
      this.off?.();
      this.host = host;
      const replyType = (this.type === 'cursors' ? 'cursorSamples' : this.type) as ReplyTypeOf<T>;
      this.off = host.on(replyType, (m) => {
        if (this.inFlight && (m as { seq: number }).seq === this.inFlight.seq) this.free(m as ReplyOf<T>);
      });
    }
    // The datasets and document go first (a minimap may be asked for in the commit that changed them).
    if (this.type === 'minimap') this.link.sync();
    const seq = ++seqs;
    this.inFlight = { seq, resolve: pick[1].resolve };
    this.lost = setTimeout(() => this.free(null), LOST_MS);
    host.post({ ...pick[1].msg, v: PROTOCOL_VERSION, type: this.type, seq });
  }

  private free(reply: ReplyOf<T> | null): void {
    if (this.lost) clearTimeout(this.lost);
    this.lost = null;
    const f = this.inFlight;
    this.inFlight = null;
    f?.resolve(reply);
    if (this.waiting.size > 0) this.pump(false);
  }
}

/** What the `cursors` query asks for A and B; `rows`: also every visible analog trace's values. */
export const cursorAsk = (c: CursorState, activeTraceId: string | null, rows: boolean) => ({
  a: c.a, b: c.b, aTraceId: c.aTraceId ?? null, bTraceId: c.bTraceId ?? null, aRun: c.aRun, bRun: c.bRun, snapMode: c.snapMode ?? 'free', activeTraceId, rows,
});
