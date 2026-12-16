// FFT U1c-2c (P48): the samples by id, out of FftTool. The store holds the datasets' metadata only; the page keeps
// their samples here while any undo entry refers to them (ux.md §3), lets go of the rest in the page core and the
// worker (P1a, D13), and takes off the list the datasets only a stopped worker held (P1b, E37).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ParsedDataset } from '../../lib/fft/types';
import { dropDataset, heldOnlyByWorker, onWorkerLost } from '../../lib/fft/worker/client';
import { referencedDatasetIds } from '../../lib/fft/state/history';
import { applyDocAction, type FftState, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';

const selectDatasetsDoc = (s: FftState) => s.history.present.datasets;

/**
 * The samples: `dataRef` (id → dataset; X1b-1a: empty at the start, the page shows the start screen), `keep` (adds and re-renders), `bump` (re-renders
 * after the map was changed in place), `listNow` (the listed datasets the page has, as of now, not the last render),
 * and the listed `datasets`, the analysed `activeDs` and Compare's ids as of this render. Reads only the datasets.
 */
export function useFftData(store: FftStore) {
  const dsDoc = useFftStore(store, selectDatasetsDoc);
  const dataRef = useRef<Map<string, ParsedDataset> | null>(null);
  dataRef.current ??= new Map();
  const [dataVersion, bump] = useReducer((n: number) => n + 1, 0);
  const keep = useCallback((list: ParsedDataset[]) => {
    for (const ds of list) dataRef.current!.set(ds.id, ds);
    bump();
  }, []);
  const listNow = useCallback(
    () => store.getState().history.present.datasets.list.map((m) => dataRef.current!.get(m.id)).filter((d): d is ParsedDataset => !!d),
    [store],
  );
  const datasets = useMemo(
    () => dsDoc.list.map((m) => dataRef.current!.get(m.id)).filter((d): d is ParsedDataset => !!d),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dsDoc.list, dataVersion],
  );
  const activeDs = useMemo(
    () => (dsDoc.activeId ? dataRef.current!.get(dsDoc.activeId) : undefined) ?? datasets[0],
    [dsDoc.activeId, datasets],
  );
  // A dataset no undo entry refers to any more is let go by the page core and the worker (P1a, D13).
  useEffect(() => {
    let last = store.getState().history;
    return store.subscribe(() => {
      const h = store.getState().history;
      if (h === last) return;
      last = h;
      const refs = referencedDatasetIds(h);
      let gone = false;
      for (const [id, ds] of dataRef.current!) {
        if (refs.has(id)) continue;
        dropDataset(ds);
        dataRef.current!.delete(id);
        gone = true;
      }
      if (gone) bump();
    });
  }, [store]);
  return { dataRef: dataRef as { readonly current: Map<string, ParsedDataset> }, keep, bump, listNow, datasets, activeDs, compareIds: dsDoc.compareIds };
}

/**
 * P1b (E37): when the worker stops, the datasets only it held are taken off the list and named in a notice with a way
 * to open them again; the rest stay and run on the page. The history starts again (its entries would name data that
 * is gone). P2: also when the worker stops while idle (no job lost), which left a file only it held on the list.
 * X1b-1a: with nothing left the page shows the start screen (it no longer opens the example).
 */
export function useWorkerLost(store: FftStore, listNow: () => ParsedDataset[]) {
  const [lost, setLost] = useState<{ files: string[]; sent: number } | null>(null);
  useEffect(() => onWorkerLost(() => {
    const gone = listNow().filter((d) => heldOnlyByWorker(d));
    if (gone.length === 0) return;
    setLost({ files: gone.filter((d) => !d.id.startsWith('handoff-')).map((d) => d.name), sent: gone.filter((d) => d.id.startsWith('handoff-')).length });
    let doc = store.getState().history.present;
    for (const d of gone) doc = applyDocAction(doc, { type: 'removeDataset', id: d.id });
    store.dispatch({ type: 'load', doc });
  }), [listNow, store]);
  return { lost, setLost };
}
