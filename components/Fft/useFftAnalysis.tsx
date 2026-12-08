// FFT U1c-2c (P48): the analysis, out of FftTool. `AnalysisRunner` is the one consumer of the setup and the signal
// that starts the worker's jobs, so a setting re-renders it (it draws nothing) rather than the page; the page hears
// only `analysing` and the result. `useCompareResults` analyses Compare's other datasets while Compare is open.
import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { AnalysisResult, ParsedDataset } from '../../lib/fft/types';
import { fftWaits } from '../../lib/fft/waits';
import { runAnalysisAsync, WorkerLost } from '../../lib/fft/worker/client';
import { defaultSetupFor, defaultSignalFor, metaOf, type FftWorkspace } from '../../lib/fft/state/doc';
import { selectSetup, selectSignal, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';

export interface AnalysisRunnerProps {
  store: FftStore;
  /** The analysed dataset (its samples, or the metadata of one the worker holds). */
  dataset: ParsedDataset | undefined;
  /** The saved session is back (P31: the example is analysed once, after the page started). */
  ready: boolean;
  /** P1b: the plot's width in columns, so the worker posts its reduced series with the result (PlotStage keeps it). */
  columnsRef: MutableRefObject<number>;
  onResult: (r: AnalysisResult) => void;
  onAnalysing: (on: boolean) => void;
}

/**
 * Runs the analysis whenever the dataset, the signal or the setup changes, in the worker for large N (P1b). The newest
 * request wins: an older one's result is dropped and its wait ended (the client cancels its job, AnalysisCancelled).
 */
export const AnalysisRunner = memo(function AnalysisRunner({ store, dataset, ready, columnsRef, onResult, onAnalysing }: AnalysisRunnerProps) {
  const setup = useFftStore(store, selectSetup);
  const signal = useFftStore(store, selectSignal);
  const reqIdRef = useRef(0);
  useEffect(() => {
    if (!dataset || !ready) return;
    const reqId = ++reqIdRef.current;
    let cancelled = false;
    onAnalysing(true);
    // O3c: "Computing the Welch spectrum of C3" with its segments (or the FFT's stages), share and time left; shown
    // only past 150 ms (lib/fft/waits.ts). A newer setup ends it (the worker then runs the new one after it).
    const wait = fftWaits.begin({ kind: 'analysis', name: dataset.name, model: setup.estimator, samples: Math.min(setup.n, dataset.rows) });
    const pl = store.getState().history.present.plot;
    const hint = { unit: pl.yUnit, scale: pl.scale, log: pl.xScale === 'log', columns: Math.max(1, Math.min(16384, Math.round(columnsRef.current))) };
    runAnalysisAsync(dataset, signal, setup, (done, count) => wait.progress(done, count), 'main', hint)
      .then((res) => {
        if (!cancelled && reqId === reqIdRef.current) onResult(res);
      })
      .catch((err: unknown) => {
        // A newer setting replaced it (AnalysisCancelled), or the worker died with the only copy of the data (E37).
        // (The notice of the lost files says it, P1b.)
        if (err instanceof WorkerLost && reqId === reqIdRef.current) onAnalysing(false);
      })
      .finally(() => {
        wait.end();
        if (reqId === reqIdRef.current) onAnalysing(false);
      });
    return () => {
      cancelled = true;
      wait.end();
    };
  }, [dataset, signal, setup, ready, store, columnsRef, onResult, onAnalysing]);
  return null;
});

/** The analysis client's panel of a dataset's Compare entry. */
function comparePanel(ds: ParsedDataset): string {
  return `compare:${ds.id}`.slice(0, 64).replace(/[^A-Za-z0-9:._-]/g, '_');
}

/**
 * Compare's results (computed when the Compare workspace is open). P1a: each other dataset through the analysis client
 * as its own panel, with its own defaults (in the worker when large: the page may hold only its metadata, D13); the
 * analysed one is the page's result.
 */
export function useCompareResults(
  workspace: FftWorkspace,
  datasets: ParsedDataset[],
  compareIds: readonly string[],
  activeId: string | null,
  result: AnalysisResult | null,
) {
  const [others, setOthers] = useState<ReadonlyMap<ParsedDataset, AnalysisResult>>(new Map());
  const running = useRef(new Set<ParsedDataset>());
  useEffect(() => {
    if (workspace !== 'compare') return;
    const selected = datasets.filter((d) => compareIds.includes(d.id) && d.id !== activeId && !others.has(d) && !running.current.has(d));
    for (const ds of selected) {
      running.current.add(ds);
      const meta = metaOf(ds, 'file');
      runAnalysisAsync(ds, defaultSignalFor(meta), defaultSetupFor(meta), undefined, comparePanel(ds))
        .then((r) => setOthers((m) => new Map(m).set(ds, r)))
        .catch(() => undefined)
        .finally(() => running.current.delete(ds));
    }
  }, [workspace, datasets, compareIds, activeId, others]);
  return useMemo(() => {
    if (workspace !== 'compare') return { results: [] as AnalysisResult[], panels: [] as string[] };
    const results: AnalysisResult[] = [];
    const panels: string[] = [];
    for (const ds of datasets.filter((d) => compareIds.includes(d.id))) {
      const r = ds.id === activeId ? result : others.get(ds);
      if (!r) continue;
      results.push(r);
      panels.push(ds.id === activeId ? 'main' : comparePanel(ds));
    }
    return { results, panels };
  }, [workspace, datasets, compareIds, activeId, result, others]);
}
