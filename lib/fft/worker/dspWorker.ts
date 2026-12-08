// The FFT tool's analysis worker (P1a, D13; architecture.md §4): every message is checked (protocol.ts `checkRequest`),
// datasets are held once in the core (core.ts), analyses and tone fits run as sliced jobs that a cancel or a newer
// analysis of the same panel stops at the next slice (E34), results go back with their power transferred (E33), and
// reduced series, queries and band powers are answered between slices from each panel's last result.

import { ackTaken, checkHandoffPayload, listenFftHandoff, SCAN_SLICE, scanColumnsSteps, type CheckedHandoff } from '../../waveforms/fftChannel';
import { takeHandoff } from '../../waveforms/handoffStore';
import { datasetFromHandoff } from '../data/handoff';
import type { AnalysisCount } from '../dsp/progress';
import { FftCore, JobQueue, messageTurn, NOT_HELD, resultWire } from './core';
import { checkRequest, refusedIds, type HandoffReply, type Reply, type Request } from './protocol';

/** O3c: an analysis's share is posted at most this often (and at the end of each count). */
const PROGRESS_MS = 40;

const core = new FftCore();
const jobs = new JobQueue(messageTurn());

function post(m: Reply | HandoffReply, transfer: Transferable[] = []): void {
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
}

function failure(err: Error): { code: 'notHeld' | 'failed'; error: string } {
  return { code: err.message === NOT_HELD ? 'notHeld' : 'failed', error: err.message || 'Analysis failed' };
}

/** Received datasets are held under negative keys, so they never meet the page's own. */
let recvKey = 0;
let listening = false;

/**
 * A checked plotter send (O1e): every column scanned, the dataset held, and only its metadata sent to the page (D13:
 * the page keeps no copy; it names the dataset by `key`).
 */
function receive(p: CheckedHandoff): void {
  const bytes = p.columns.reduce((s, c) => s + c.byteLength, 0);
  post({ t: 'handoff', phase: 'reading', samples: p.samples.length * p.columns.length, name: p.sourceLabel, bytes });
  const slices = p.columns.reduce((s, c) => s + Math.ceil(c.length / SCAN_SLICE), 0) || 1;
  const g = scanColumnsSteps(p);
  let r = g.next();
  let k = 0;
  let at = performance.now();
  while (!r.done) {
    k++;
    const now = performance.now();
    if (now - at >= PROGRESS_MS) {
      at = now;
      post({ t: 'handoff', phase: 'progress', done: Math.min(0.95, (0.95 * k) / slices) });
    }
    r = g.next();
  }
  const scans = r.value;
  if (!scans) return post({ t: 'handoff', phase: 'bad' });
  const key = --recvKey;
  const ds = datasetFromHandoff(p, scans);
  core.hold(key, ds);
  const none = new Float64Array(0);
  post({ t: 'handoff', phase: 'done', key, p: { ...p, samples: none, columns: [] }, meta: { ...ds, data: [] } });
}

function handle(msg: Request): void {
  switch (msg.t) {
    case 'open':
      core.hold(msg.key, msg.ds);
      return;
    case 'drop':
      core.drop(msg.key);
      return;
    case 'receive': {
      if (listening) return;
      listening = true;
      const take = msg.take;
      if (take) {
        void takeHandoff(take).then((raw) => {
          const p = raw ? checkHandoffPayload(raw) : null;
          if (!p) return;
          // O3c: the plotter that opened this tab ends its "Opening the FFT tool…".
          ackTaken(take);
          receive(p);
        });
      }
      listenFftHandoff(receive, { hello: msg.hello, seen: take });
      return;
    }
    case 'analyse': {
      const job = msg.job;
      let last = -Infinity;
      jobs.submit({
        id: job,
        panel: msg.panel,
        steps: core.analyse(msg.key, msg.panel, msg.signal, msg.setup),
        progress: (done: number, count?: AnalysisCount) => {
          const now = performance.now();
          if (now - last < PROGRESS_MS && !(count && count.n === count.of)) return;
          last = now;
          post({ t: 'progress', job, done, ...(count ? { count } : {}) });
        },
        done: (result) => {
          const { wire, transfer } = resultWire(result);
          post({ t: 'result', job, result: wire }, transfer);
        },
        failed: (err) => post({ t: 'error', job, ...failure(err) }),
        cancelled: () => post({ t: 'cancelled', job }),
      });
      return;
    }
    case 'fit': {
      const job = msg.job;
      const { key, signal, setup } = msg;
      jobs.submit({
        id: job,
        panel: '',
        steps: (function* () {
          yield;
          return core.fit(key, signal, setup);
        })(),
        done: (fit) => post({ t: 'fitted', job, fit }),
        failed: (err) => post({ t: 'error', job, ...failure(err) }),
        cancelled: () => post({ t: 'cancelled', job }),
      });
      return;
    }
    case 'cancel':
      jobs.cancel(msg.job);
      return;
    case 'series': {
      const s = core.series(msg.panel, msg.unit, msg.scale, msg.view, msg.columns);
      if (!s) return post({ t: 'error', req: msg.req, code: 'failed', error: 'No result for this panel yet' });
      const x = s.x.slice();
      const lo = s.lo.slice();
      const hi = s.hi.slice();
      const peak = s.peak.slice();
      // Copies, transferred (the core keeps its cached series).
      return post({ t: 'series', req: msg.req, x, lo, hi, peak, exact: s.exact }, [x.buffer, lo.buffer, hi.buffer, peak.buffer]);
    }
    case 'query': {
      const q = core.query(msg.panel, msg.f, msg.unit, msg.scale, msg.view, msg.columns);
      if (!q) return post({ t: 'error', req: msg.req, code: 'failed', error: 'No result for this panel yet' });
      return post({ t: 'query', req: msg.req, ...q });
    }
    case 'bandPower': {
      const b = core.bandPower(msg.panel, msg.f1, msg.f2);
      if (!b) return post({ t: 'error', req: msg.req, code: 'failed', error: 'No result for this panel yet' });
      return post({ t: 'bandPower', req: msg.req, ...b });
    }
  }
}

self.onmessage = (ev: MessageEvent<unknown>) => {
  const msg = checkRequest(ev.data);
  if (!msg) {
    post({ t: 'error', ...refusedIds(ev.data), code: 'bad', error: 'Refused: not a valid request' });
    return;
  }
  handle(msg);
};
