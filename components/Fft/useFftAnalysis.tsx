// FFT U1c-2c (P48): the analysis, out of FftTool. `AnalysisRunner` is the one consumer of the setup and the signal
// that starts the worker's jobs, so a setting re-renders it (it draws nothing) rather than the page; the page hears
// only `analysing` and the result. `useCompareResults` analyses the other datasets while Compare is wanted (U1c-3a: its
// overlays are on or its dock tab is seen).
import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { AnalysisResult, ParsedDataset } from '../../lib/fft/types';
import { fftWaits } from '../../lib/fft/waits';
import { runAnalysisAsync, WorkerLost } from '../../lib/fft/worker/client';
import { defaultSetupFor, defaultSignalFor, metaOf } from '../../lib/fft/state/doc';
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

/** A row of the Compare dock tab: a listed dataset, its result (null while it is analysed), analysed or shown. */
export interface CompareRow {
  ds: ParsedDataset;
  result: AnalysisResult | null;
  /** The analysed dataset: the plot's own spectrum. */
  active: boolean;
  /** In `datasets.compareIds`: drawn over the analysed one while the overlays are on. */
  shown: boolean;
  /** Its colour on the plot: 0 the analysed one (the primary's), k the k-th overlay's (figureParts COMPARE_COLOURS), or -1 when it is not drawn. */
  colour: number;
}

/** The overlays on the plot: the other shown datasets' results with their analysis panels, in the list's order. */
export interface CompareOverlays {
  results: AnalysisResult[];
  panels: string[];
}

export const NO_OVERLAYS: CompareOverlays = Object.freeze({ results: [], panels: [] }) as unknown as CompareOverlays;

/**
 * Compare (U1c-3a, D22): while `want` (the overlays are on or the Compare dock tab is seen), every listed dataset but
 * the analysed one is analysed with its own defaults (as the Compare workspace did, P44: N2 gives them one shared
 * setup) through the analysis client on its own panel (in the worker when large: the page may hold only its metadata,
 * D13), each with its wait (lib/fft/waits.ts, shown past 150 ms on the status line and the wait bar). Gives the dock
 * tab's rows and the plot's overlays (the shown ones; the same object while they do not change, so the memoised plot
 * does not re-render for an analysis of the active dataset).
 */
export function useCompareResults(
  want: boolean,
  datasets: ParsedDataset[],
  compareIds: readonly string[],
  activeId: string | null,
  result: AnalysisResult | null,
) {
  const [others, setOthers] = useState<ReadonlyMap<ParsedDataset, AnalysisResult>>(new Map());
  const running = useRef(new Set<ParsedDataset>());
  useEffect(() => {
    if (!want) return;
    for (const ds of datasets) {
      if (ds.id === activeId || others.has(ds) || running.current.has(ds)) continue;
      running.current.add(ds);
      const meta = metaOf(ds, 'file');
      const setup = defaultSetupFor(meta);
      const wait = fftWaits.begin({ kind: 'analysis', name: ds.name, model: setup.estimator, samples: Math.min(setup.n, ds.rows) });
      runAnalysisAsync(ds, defaultSignalFor(meta), setup, (done, count) => wait.progress(done, count), comparePanel(ds))
        .then((r) => setOthers((m) => new Map(m).set(ds, r)))
        .catch(() => undefined)
        .finally(() => {
          wait.end();
          running.current.delete(ds);
        });
    }
  }, [want, datasets, activeId, others]);
  // A dataset taken off the list lets go of its result.
  useEffect(() => {
    if ([...others.keys()].every((d) => datasets.includes(d))) return;
    setOthers((m) => new Map([...m].filter(([d]) => datasets.includes(d))));
  }, [datasets, others]);

  const overlays = useMemo(() => {
    if (!want) return NO_OVERLAYS;
    const results: AnalysisResult[] = [];
    const panels: string[] = [];
    for (const ds of datasets) {
      if (ds.id === activeId || !compareIds.includes(ds.id)) continue;
      const r = others.get(ds);
      if (!r) continue;
      results.push(r);
      panels.push(comparePanel(ds));
    }
    return results.length ? { results, panels } : NO_OVERLAYS;
  }, [want, datasets, compareIds, activeId, others]);

  const rows = useMemo(() => {
    if (!want) return [] as CompareRow[];
    let k = 0;
    return datasets.map((ds): CompareRow => {
      const active = ds.id === activeId;
      const shown = !active && compareIds.includes(ds.id);
      const r = active ? result : (others.get(ds) ?? null);
      return { ds, result: r, active, shown, colour: active ? 0 : shown && r ? ++k : -1 };
    });
  }, [want, datasets, compareIds, activeId, result, others]);
  return { overlays, rows };
}
