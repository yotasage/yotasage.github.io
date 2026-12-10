// FFT U1c-2c (P48): traces sent from the plotter, out of FftTool (O1b, O1d-1, O1e, O3c). The send the plotter stored
// in IndexedDB under the URL's id when it opened this tab, then the channel, on which an FFT tab already open receives
// every later send (lib/waveforms/fftChannel.ts). Both are taken by the analysis worker, so the clone of a large send
// is undone there and the page gets its own copy moved to it; without a worker (or once it stopped, E37) the page
// takes them itself. Each send adds a dataset after the saved session is back.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ParsedDataset } from '../../lib/fft/types';
import type { CheckedHandoff } from '../../lib/waveforms/fftChannel';
import { fftWaits } from '../../lib/fft/waits';
import type { WaitHandle, WaitWhat } from '../../lib/waits/registry';
import type * as ReceivePage from '../../lib/fft/data/receivePage';
import { adoptDataset, listenInWorker } from '../../lib/fft/worker/client';
import { MAX_ARRAY_BYTES } from '../../lib/waveforms/limits';
import { metaOf } from '../../lib/fft/state/doc';
import type { FftStore } from '../../lib/fft/state/store';
import { dispatchOpen, pageHolds } from './session';
import type { ReceivedNote } from './FftNotes';
import type { TFunc } from '../../lib/ui/i18n';

/**
 * The page's part of receiving a send from the plotter, loaded when a send is there (P2; lib/fft/data/receivePage.ts).
 * One promise, so sends are added in the order they came.
 */
let receivePage: Promise<typeof ReceivePage> | null = null;
function loadReceive(): Promise<typeof ReceivePage> {
  // @ts-expect-error TS2835: TypeScript wants an extension Turbopack does not resolve (CLAUDE.md).
  receivePage ??= import('../../lib/fft/data/receivePage') as Promise<typeof ReceivePage>;
  return receivePage;
}

export interface FftReceiveDeps {
  store: FftStore;
  restored: { promise: Promise<void> };
  listNow: () => ParsedDataset[];
  keep: (list: ParsedDataset[]) => void;
  remember: (list: ParsedDataset[]) => void;
  setParseError: (e: string | null) => void;
  t: TFunc;
}

/** The trace(s) received last with where they came from (`received`, O1b; O1e: several) and the sends so far. */
export function useFftReceive({ store, restored, listNow, keep, remember, setParseError, t }: FftReceiveDeps) {
  const [received, setReceived] = useState<ReceivedNote | null>(null);
  // O3c: the wait "Receiving C3 from the plotter (80 MB)" while a send is checked and kept (lib/fft/waits.ts).
  const recvWait = useRef<WaitHandle | null>(null);
  const beginReceive = useCallback((what: WaitWhat) => {
    const prev = recvWait.current;
    recvWait.current = fftWaits.begin(what, prev ? { startedAt: prev.current.startedAt } : {});
    prev?.end();
  }, []);
  const endReceive = useCallback(() => {
    recvWait.current?.end();
    recvWait.current = null;
  }, []);
  /** Sends received since the page opened (the harness's `data-sends`). */
  const [sends, setSends] = useState(0);
  const recvRef = useRef(0);
  // O1e: every send adds a dataset (named after its traces and range); `replace` replaces the one received last.
  // Received datasets are kept within the byte budget, the oldest dropped first (the note says how many), in the same
  // undo entry. P1a: from the worker, `ds` is the metadata only (its samples are held there under `key`).
  const addReceived = useCallback(async (p: CheckedHandoff, ds: ParsedDataset, key: number | null) => {
    if (key !== null) adoptDataset(ds, key);
    const { handoffNote, keepReceived } = await loadReceive();
    await restored.promise;
    endReceive();
    const now = listNow();
    const r = keepReceived(now, ds, p.replace, MAX_ARRAY_BYTES);
    const kept = new Set(r.next.map((d) => d.id));
    keep([ds]);
    dispatchOpen(store, { type: 'openDataset', meta: metaOf(ds, 'received'), drop: now.filter((d) => !kept.has(d.id)).map((d) => d.id) });
    setParseError(null);
    if (pageHolds(ds)) remember([ds]);
    setReceived({ ...handoffNote(p, ds.rows), dropped: r.dropped });
    setSends((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Without a worker the page receives itself: every sample is scanned (finite, min and max) in slices (O1d-1).
  const receiveHandoff = useCallback(async (p: CheckedHandoff) => {
    const token = ++recvRef.current;
    performance.mark?.('fft-handoff-receive');
    beginReceive({ kind: 'receive', name: p.sourceLabel, bytes: p.columns.reduce((a, c) => a + c.byteLength, 0) });
    const { datasetFromHandoff, pause, scanColumnsSteps } = await loadReceive();
    if (token !== recvRef.current) return;
    const slices = p.columns.reduce((a, c) => a + Math.ceil(c.length / (1 << 20)), 0) || 1;
    const g = scanColumnsSteps(p);
    let r = g.next();
    let k = 0;
    while (!r.done) {
      recvWait.current?.progress(Math.min(0.95, ++k / slices));
      await pause();
      if (token !== recvRef.current) return;
      r = g.next();
    }
    endReceive();
    if (!r.value) {
      setParseError(t('fft.received.bad'));
      return;
    }
    void addReceived(p, datasetFromHandoff(p, r.value), null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('handoff');
    const id = token && /^[A-Za-z0-9_-]{1,64}$/.test(token) && token !== '1' ? token : null;
    if (id) {
      performance.mark?.('fft-handoff-receive');
      // O3c: the send the plotter stored is being taken; its name and size follow when the worker has it.
      beginReceive({ kind: 'receive' });
    }
    // E37: when the worker dies, the page listens itself from then on.
    let stopLocal: (() => void) | null = null;
    let unmounted = false;
    const inWorker = listenInWorker(
      {
        reading: (n, name, bytes) => {
          performance.mark?.('fft-handoff-receive');
          beginReceive({ kind: 'receive', name, bytes: bytes ?? n * 8 });
        },
        progress: (done) => recvWait.current?.progress(done),
        done: (p, ds, key) => void addReceived(p, ds, key),
        bad: () => {
          endReceive();
          setParseError(t('fft.received.bad'));
        },
        lost: () => {
          void loadReceive().then(({ listenFftHandoff }) => {
            if (!unmounted) stopLocal = listenFftHandoff((p) => void receiveHandoff(p), { hello: false, seen: id });
          });
        },
      },
      !!token,
      id,
    );
    const stop = () => {
      unmounted = true;
      stopLocal?.();
    };
    if (inWorker) return stop;
    void loadReceive().then(({ ackTaken, checkHandoffPayload, listenFftHandoff, takeHandoff }) => {
      if (unmounted) return;
      if (id) {
        void takeHandoff(id).then((raw) => {
          const p = raw ? checkHandoffPayload(raw) : null;
          if (!p) {
            endReceive();
            return;
          }
          ackTaken(id);
          void receiveHandoff(p);
        });
      }
      stopLocal = listenFftHandoff((p) => void receiveHandoff(p), { hello: !!token, seen: id });
    });
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { received, sends };
}
