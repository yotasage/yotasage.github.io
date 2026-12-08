// FFT U1c-2c (P48): opening data, out of FftTool: files (A3, D12: through the plotter's readers in the analysis
// worker, header and data pairs read as one), pasted text, the built-in examples, choosing a dataset and an example
// added to Compare. Each is one undo entry (`openDataset`, `selectDataset`, `apply`); the files are kept for the next
// visit (`remember`).
import { useCallback, useRef, useState } from 'react';
import type { ParsedDataset } from '../../lib/fft/types';
import { generateBuiltinPreset, type BuiltinPresetId } from '../../lib/fft/data/presets';
import { fixFor, openText, pairFiles, readProblem, type OpenUnit, type ReadFix } from '../../lib/fft/data/open';
import { fftWaits } from '../../lib/fft/waits';
import { readFileAsync, ReadFailed } from '../../lib/fft/worker/client';
import { metaOf, type DatasetSource } from '../../lib/fft/state/doc';
import type { FftStore } from '../../lib/fft/state/store';
import type { ReadProblemView } from './setup/SetupPanel';
import { presetMeta } from './session';
import type { TFunc } from '../../lib/ui/i18n';

export interface FftOpenDeps {
  store: FftStore;
  dataRef: { readonly current: Map<string, ParsedDataset> };
  keep: (list: ParsedDataset[]) => void;
  remember: (list: ParsedDataset[]) => void;
  /** Resolved when the saved session is back (files opened before it wait for it). */
  restored: { promise: Promise<void> };
  t: TFunc;
}

/** The read problems and the parse error the Datasets section shows, and the open actions. */
export function useFftOpen({ store, dataRef, keep, remember, restored, t }: FftOpenDeps) {
  const dispatch = store.dispatch;
  const [parseError, setParseError] = useState<string | null>(null);
  // A3 (P23): failed reads with their line, column and the readers' fixes (each re-reads that file with the fix).
  const [readProblems, setReadProblems] = useState<ReadProblemView[]>([]);
  const readUnitsRef = useRef<((units: OpenUnit[], fix?: ReadFix) => Promise<void>) | null>(null);

  /** Opens datasets (the first active) as one undo entry; the files are kept for the next visit. */
  const openDatasets = useCallback((list: ParsedDataset[], source: DatasetSource) => {
    if (list.length === 0) return;
    keep(list);
    const [first, ...more] = list;
    dispatch({ type: 'openDataset', meta: metaOf(first, source), more: more.map((d) => metaOf(d, source)) });
    setParseError(null);
    remember(list);
  }, [dispatch, keep, remember]);

  const onLoadPreset = useCallback(
    (id: BuiltinPresetId) => {
      const pid = `preset-${id}`;
      setParseError(null);
      if (store.getState().history.present.datasets.list.some((m) => m.id === pid)) {
        dispatch({ type: 'selectDataset', id: pid });
        return;
      }
      const ds = dataRef.current.get(pid) ?? generateBuiltinPreset(id);
      keep([ds]);
      dispatch({ type: 'openDataset', meta: presetMeta(ds, id) });
    },
    [store, dispatch, keep, dataRef],
  );

  const readUnits = useCallback(
    async (units: OpenUnit[], fix?: ReadFix) => {
      setParseError(null);
      const parsed: ParsedDataset[] = [];
      const problems: ReadProblemView[] = [];
      for (let i = 0; i < units.length; i++) {
        const unit = units[i];
        const f = unit.file;
        // O3c: "Reading X (40 MB)" with the bytes read of the file's, cancellable (× on the wait).
        const abort = { aborted: false };
        const wait = fftWaits.begin(
          { kind: 'read', name: f.name, bytes: f.size + (unit.companion?.size ?? 0), index: i + 1, count: units.length },
          { cancel: () => void (abort.aborted = true) },
        );
        try {
          const uid = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          // P1b: read in the analysis worker, which keeps the dataset (the page gets its columns only when small).
          const ds = await readFileAsync(unit, uid, {
            onBytes: (read, total) => wait.progress(total > 0 ? read / total : null, { n: read, of: total, unit: 'bytes' }),
            signal: abort,
          }, fix);
          parsed.push(ds);
        } catch (err) {
          const p = !abort.aborted && err instanceof ReadFailed ? err.problem : readProblem(abort.aborted ? Object.assign(new Error('cancelled'), { code: 'cancelled' }) : err, f.name);
          problems.push({ ...p, retry: p.fixes.length > 0 ? (id) => void readUnitsRef.current?.([unit], { ...fix, ...fixFor(id) }) : undefined });
        } finally {
          wait.end();
        }
      }
      setReadProblems(problems);
      await restored.promise;
      openDatasets(parsed, 'file');
    },
    [openDatasets, restored],
  );
  readUnitsRef.current = readUnits;

  const onUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setReadProblems([]);
      await readUnits(await pairFiles(Array.from(files)));
    },
    [readUnits],
  );

  const onPasteText = useCallback(
    (text: string) => {
      setParseError(null);
      setReadProblems([]);
      const name = `${t('fft.data.pasted')} (${new Date().toLocaleTimeString()})`;
      const read = (fix?: ReadFix) => {
        const uid = `paste-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        openText(text, name, uid, fix).then(
          (ds) => {
            setReadProblems([]);
            openDatasets([ds], 'file');
          },
          (err) => {
            const p = readProblem(err, name);
            setReadProblems([{ ...p, retry: p.fixes.length > 0 ? (id) => read({ ...fix, ...fixFor(id) }) : undefined }]);
          },
        );
      };
      read();
    },
    [openDatasets, t],
  );

  const onSelectDataset = useCallback((id: string) => {
    setParseError(null);
    dispatch({ type: 'selectDataset', id });
  }, [dispatch]);

  const onAddPresetToCompare = useCallback(
    (id: BuiltinPresetId) => {
      const pid = `preset-${id}`;
      const d = store.getState().history.present.datasets;
      if (d.list.some((m) => m.id === pid)) {
        if (!d.compareIds.includes(pid)) dispatch({ type: 'compare', ids: [...d.compareIds, pid] });
        return;
      }
      // Added to Compare without becoming the analysed dataset: one entry (the list and Compare).
      const ds = dataRef.current.get(pid) ?? generateBuiltinPreset(id);
      keep([ds]);
      const meta = presetMeta(ds, id);
      dispatch({ type: 'apply', doc: { datasets: { ...d, list: [...d.list, meta], compareIds: [...d.compareIds, pid] } }, label: { key: 'fft.undo.open', params: { name: meta.name } } });
    },
    [store, dispatch, keep, dataRef],
  );

  return { parseError, setParseError, readProblems, onUploadFiles, onPasteText, onLoadPreset, onSelectDataset, onAddPresetToCompare };
}
