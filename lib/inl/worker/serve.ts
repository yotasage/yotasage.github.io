/**
 * The core behind a message port (L5): the worker entry (inl.worker.ts) and the page's fallback (local.ts) both serve
 * an `InlCore` with this, so the page sees the same messages either way. Every request is checked (`checkRequest`,
 * security.md S4); a malformed one is answered with `error { malformed }` and never reaches the core. Requests run one
 * at a time in the order they came; `cancel` stops the running one at its next pause (within one slice) or drops a
 * queued one; `overview` (L6b) is answered at once, also between the slices of a running request. Results that
 * this port has already posted under the same key go out as `{ key, value: null }`
 * (protocol.ts `Keyed`), which the client fills in from what it holds.
 */

import { InlCancelled, InlCore, InlError, type CoreEnv, type JobControl } from './core';
import { checkRequest, PROTOCOL_VERSION, type AnalysePayload, type Keyed, type Reply, type Request } from './protocol';

/** The side of a message port the core is served on (a worker's `self`, a `MessageChannel` port, local.ts's pair). */
export interface Port {
  postMessage(msg: unknown, transfer?: Transferable[]): void;
  onmessage: ((ev: { data: unknown }) => void) | null;
}

/** Replaces the values this port has posted before by null and records the keys of this payload as posted. */
export function dedupe(payload: AnalysePayload, sent: Set<string>): AnalysePayload {
  const next = new Set<string>();
  const k = <T>(x: Keyed<T>): Keyed<T> => {
    next.add(x.key);
    return sent.has(x.key) ? { key: x.key, value: null } : x;
  };
  const out: AnalysePayload = {
    logs: payload.logs.map((l) => ({ ...l, mask: k(l.mask), steps: k(l.steps), levels: k(l.levels), linearity: k(l.linearity) })),
    pairs: payload.pairs.map((p) => ({ ...p, pair: k(p.pair), linearity: k(p.linearity) })),
    ...(payload.leftOut ? { leftOut: payload.leftOut } : {}),
    stats: payload.stats,
  };
  sent.clear();
  for (const key of next) sent.add(key);
  return out;
}

export function serveCore(port: Port, env: CoreEnv = {}): InlCore {
  const core = new InlCore(env);
  const queue: Request[] = [];
  const sent = new Set<string>();
  let running: { id: number; abort: { aborted: boolean } } | null = null;
  let looping = false;
  const post = (m: Reply) => port.postMessage(m);

  async function run(m: Request, abort: { aborted: boolean }): Promise<void> {
    const ctl = {
      signal: abort,
      onProgress: (p: Parameters<NonNullable<JobControl['onProgress']>>[0]) => post({ v: PROTOCOL_VERSION, type: 'progress', id: m.id, ...p }),
    };
    switch (m.type) {
      case 'open':
        post({ v: PROTOCOL_VERSION, type: 'result', id: m.id, stage: 'open', payload: await core.open(m.files, ctl, m.times) });
        return;
      case 'group':
        post({ v: PROTOCOL_VERSION, type: 'result', id: m.id, stage: 'group', payload: core.group(m.edits, m.times) });
        return;
      case 'close':
        post({ v: PROTOCOL_VERSION, type: 'result', id: m.id, stage: 'close', payload: core.close(m.parts) });
        return;
      case 'fixture':
        post({ v: PROTOCOL_VERSION, type: 'result', id: m.id, stage: 'open', payload: await core.fixture(m.name) });
        return;
      case 'adc':
        post({ v: PROTOCOL_VERSION, type: 'result', id: m.id, stage: 'adc', payload: core.adc(m) });
        return;
      case 'settling':
        post({ v: PROTOCOL_VERSION, type: 'result', id: m.id, stage: 'settling', payload: core.settling(m) });
        return;
      case 'analyse': {
        const payload = await core.analyse(m.settings, ctl);
        post({ v: PROTOCOL_VERSION, type: 'result', id: m.id, stage: 'analyse', payload: dedupe(payload, sent) });
        return;
      }
      default:
    }
  }

  async function loop(): Promise<void> {
    looping = true;
    while (queue.length) {
      const m = queue.shift()!;
      const abort = { aborted: false };
      running = { id: m.id, abort };
      try {
        await run(m, abort);
      } catch (e) {
        if (e instanceof InlCancelled) post({ v: PROTOCOL_VERSION, type: 'cancelled', id: m.id });
        else if (e instanceof InlError) post({ v: PROTOCOL_VERSION, type: 'error', id: m.id, code: e.code, detail: e.message.slice(0, 4000) });
        else post({ v: PROTOCOL_VERSION, type: 'error', id: m.id, code: 'failed', detail: (e instanceof Error ? e.message : String(e)).slice(0, 4000) });
      }
      running = null;
    }
    looping = false;
  }

  port.onmessage = (ev) => {
    const c = checkRequest(ev.data);
    if (c.ok === false) {
      post({ v: PROTOCOL_VERSION, type: 'error', id: c.id ?? -1, code: 'malformed', detail: c.why.slice(0, 4000) });
      return;
    }
    const m = c.msg;
    if (m.type === 'cancel') {
      if (running?.id === m.target) running.abort.aborted = true;
      else {
        const i = queue.findIndex((q) => q.id === m.target);
        if (i >= 0) {
          queue.splice(i, 1);
          post({ v: PROTOCOL_VERSION, type: 'cancelled', id: m.target });
        }
      }
      return;
    }
    if (m.type === 'overview') {
      // Answered at once, between the slices of a running analysis (pan and zoom never wait for one), arrays transferred.
      try {
        const payload = core.overview(m);
        const transfer: Transferable[] = [];
        for (const l of payload.lanes) for (const a of [l.min, l.max, l.flagged, l.t, l.v, l.gaps, l.parts]) if (a.byteLength) transfer.push(a.buffer as ArrayBuffer);
        port.postMessage({ v: PROTOCOL_VERSION, type: 'result', id: m.id, stage: 'overview', payload } satisfies Reply, transfer);
      } catch (e) {
        post({ v: PROTOCOL_VERSION, type: 'error', id: m.id, code: e instanceof InlError ? e.code : 'failed', detail: (e instanceof Error ? e.message : String(e)).slice(0, 4000) });
      }
      return;
    }
    queue.push(m);
    if (!looping) void loop();
  };
  post({ v: PROTOCOL_VERSION, type: 'ready' });
  return core;
}
