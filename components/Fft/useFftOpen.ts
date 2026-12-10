// FFT U1c-2c (P48): opening data, out of FftTool: files (A3, D12: through the plotter's readers in the analysis
// worker, header and data pairs read as one), pasted text, the built-in examples and choosing a dataset. Each is one
// undo entry (`openDataset`, `selectDataset`); an opened dataset is a shown Compare row (U1c-3a: Compare's "+ preset"
// chips are gone, P3). The files are kept for the next visit (`remember`); X1b-1b: a recent file opens through the same
// read (`onOpenRecent`). X1c: a failed read is shown by the stage's error card (./start/ReadErrorCard.tsx), each with what
// it can do next: the readers' fixes, "Read as raw samples" and "Choose" the missing half of a pair, each a read again.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ParsedDataset } from '../../lib/fft/types';
import type { BuiltinPresetId } from '../../lib/fft/data/presets';
import type { OpenUnit, ReadFix, ReadProblem } from '../../lib/fft/data/open';
import type { ImportFixId } from '../../lib/waveforms/stream/csv';
import type { RawSampleOptions } from '../../lib/waveforms/stream/raw';
import { ReadFailed } from '../../lib/fft/worker/client';
import { metaOf, type DatasetSource } from '../../lib/fft/state/doc';
import type { DocAction, FftStore } from '../../lib/fft/state/store';
import { dispatchOpen, loadOpen, loadPresetGen, presetMeta, readWaited, type KeptSource } from './session';
import { whenIdle } from './lazy';
import type { TFunc } from '../../lib/ui/i18n';

export interface FftOpenDeps {
  store: FftStore;
  dataRef: { readonly current: Map<string, ParsedDataset> };
  keep: (list: ParsedDataset[]) => void;
  remember: (list: ParsedDataset[], sources?: readonly (KeptSource | undefined)[]) => void;
  /** Resolved when the saved session is back (files opened before it wait for it). */
  restored: { promise: Promise<void> };
  /** X2c-1: a waiting settings link's own open (./useFftSession): true when it dispatched the open with the link. */
  linkOpen: (a: Extract<DocAction, { type: 'openDataset' }>, list: readonly ParsedDataset[]) => Promise<boolean>;
  /** X2c-1: the read options a waiting link names for a file (the sender's raw samples, delimiter, decimal comma). */
  linkFix: (file: File) => ReadFix | undefined;
  t: TFunc;
}

/** A3 (P23), X1c: a failed read as the error card shows it, with what it can do next (each reads the file again). */
export interface ReadProblemView extends ReadProblem {
  /** Reads it again with one of the readers' fixes. */
  fix?: (id: ImportFixId) => void;
  /** The file itself (not pasted text): the raw-samples form's size, and the half of a pair already given. */
  source?: File;
  /** "Read as raw samples" (when `raw`): reads it again with the form's settings, which a recent file keeps. */
  readRaw?: (raw: RawSampleOptions) => Promise<void>;
  /** The `pair` problem: reads it with the file it needs, picked by the visitor. */
  pairWith?: (picked: File) => Promise<void>;
}

/** The read problems the error card shows, the parse error the Datasets section shows, and the open actions. */
export function useFftOpen({ store, dataRef, keep, remember, restored, linkOpen, linkFix, t }: FftOpenDeps) {
  const dispatch = store.dispatch;
  const [parseError, setParseError] = useState<string | null>(null);
  // A3 (P23): failed reads with their line, column and the readers' fixes (each re-reads that file with the fix).
  const [readProblems, setReadProblems] = useState<ReadProblemView[]>([]);
  const readUnitsRef = useRef<((units: OpenUnit[], fix?: ReadFix) => Promise<void>) | null>(null);
  // X2b-1b: the readers' dispatcher (./session `loadOpen`) is fetched when the page is idle, off the first load.
  useEffect(() => whenIdle(() => void loadOpen().catch(() => {})), []);
  /** The dispatcher, or null with the Datasets section's error when it could not be fetched. */
  const opener = useCallback(() => loadOpen().catch(() => (setParseError(t('fft.data.readerFailed')), null)), [t]);

  /**
   * Opens datasets (the first active) as one undo entry; the files are kept for the next visit. X2c-1: a waiting settings
   * link's file among them is opened with the link's settings, in the same entry.
   */
  const openDatasets = useCallback(async (list: ParsedDataset[], source: DatasetSource, sources?: KeptSource[]) => {
    if (list.length === 0) return;
    keep(list);
    const [first, ...more] = list;
    const a = { type: 'openDataset' as const, meta: metaOf(first, source), more: more.map((d) => metaOf(d, source)) };
    if (!(await linkOpen(a, list))) dispatchOpen(store, a);
    setParseError(null);
    remember(list, sources);
  }, [store, keep, remember, linkOpen]);

  // X1b-1a: the example's generator is fetched on first use (lib/fft/data/presetGen.ts, off the first load); a second
  // press while it comes selects the example the first one opened.
  const onLoadPreset = useCallback(
    async (id: BuiltinPresetId) => {
      const pid = `preset-${id}`;
      setParseError(null);
      const listed = () => store.getState().history.present.datasets.list.some((m) => m.id === pid);
      if (!listed() && !dataRef.current.has(pid)) {
        try {
          const gen = await loadPresetGen();
          if (!dataRef.current.has(pid)) dataRef.current.set(pid, gen(id));
        } catch {
          setParseError(t('fft.data.exampleFailed'));
          return;
        }
      }
      if (listed()) {
        dispatch({ type: 'selectDataset', id: pid });
        return;
      }
      const ds = dataRef.current.get(pid)!;
      keep([ds]);
      dispatchOpen(store, { type: 'openDataset', meta: presetMeta(ds, id) });
    },
    [store, dispatch, keep, dataRef, t],
  );

  const readUnits = useCallback(
    async (units: OpenUnit[], given?: ReadFix) => {
      setParseError(null);
      const m = await opener();
      if (!m) return;
      const { fixFor, pairFiles, readProblem } = m;
      const parsed: ParsedDataset[] = [];
      const kept: KeptSource[] = [];
      const problems: ReadProblemView[] = [];
      for (let i = 0; i < units.length; i++) {
        const unit = units[i];
        // X2c-1: a file a waiting link names is read as the link's sender read it, unless a fix was chosen here.
        const fix = given ?? linkFix(unit.file);
        const abort = { aborted: false };
        try {
          const uid = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          // P1b: read in the analysis worker, which keeps the dataset (the page gets its columns only when small).
          parsed.push(await readWaited(unit, uid, fix, { index: i + 1, count: units.length }, abort));
          kept.push({ file: unit.file, companion: unit.companion ?? null, fix });
        } catch (err) {
          const p = !abort.aborted && err instanceof ReadFailed ? err.problem : readProblem(abort.aborted ? Object.assign(new Error('cancelled'), { code: 'cancelled' }) : err, unit.file.name);
          const again = (more: ReadFix) => readUnitsRef.current?.([unit], { ...fix, ...more }) ?? Promise.resolve();
          problems.push({
            ...p,
            source: unit.file,
            fix: p.fixes.length > 0 ? (id) => void again(fixFor(id)) : undefined,
            readRaw: p.raw ? (raw) => again({ raw }) : undefined,
            pairWith: p.key === 'pair' ? async (picked) => readUnitsRef.current?.(await pairFiles([unit.file, picked]), given) : undefined,
          });
        }
      }
      setReadProblems(problems);
      await restored.promise;
      await openDatasets(parsed, 'file', kept);
    },
    [openDatasets, restored, opener, linkFix],
  );
  readUnitsRef.current = readUnits;

  const onUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setReadProblems([]);
      // A FileList is live: the input clears it once this returns, so it is copied before the first await.
      const list = Array.from(files);
      const m = await opener();
      if (m) await readUnits(await m.pairFiles(list));
    },
    [readUnits, opener],
  );

  /** Pasted text read under `name` (X1b-1b: a recent pasted text keeps its name); kept as a text file. */
  const readPasted = useCallback(
    (text: string, name: string, first?: ReadFix) => {
      setParseError(null);
      setReadProblems([]);
      const read = (fix?: ReadFix) => {
        const uid = `paste-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        void opener().then((m) => m?.openText(text, name, uid, fix).then(
          (ds) => {
            setReadProblems([]);
            void openDatasets([ds], 'file', [{ file: new File([text], 'pasted.txt', { type: 'text/plain' }), fix, pasted: true }]);
          },
          (err) => {
            const p = m.readProblem(err, name);
            setReadProblems([{ ...p, fix: p.fixes.length > 0 ? (id) => read({ ...fix, ...m.fixFor(id) }) : undefined }]);
          },
        ));
      };
      read(first);
    },
    [openDatasets],
  );
  const onPasteText = useCallback(
    (text: string) => readPasted(text, `${t('fft.data.pasted')} (${new Date().toLocaleTimeString()})`),
    [readPasted, t],
  );

  /** X1b-1b: a recent file read again (its companion and its fix kept), through the same read, wait and Cancel. */
  const onOpenRecent = useCallback(
    async (r: { file: File; companion: File | null; fix: ReadFix; pasted: boolean; name: string }) => {
      setReadProblems([]);
      if (r.pasted) readPasted(await r.file.text(), r.name, r.fix);
      else await readUnits([r.companion ? { file: r.file, companion: r.companion } : { file: r.file }], r.fix);
    },
    [readPasted, readUnits],
  );

  const onSelectDataset = useCallback((id: string) => {
    setParseError(null);
    dispatch({ type: 'selectDataset', id });
  }, [dispatch]);

  const dismissProblems = useCallback(() => setReadProblems([]), []);

  return { parseError, setParseError, readProblems, dismissProblems, onUploadFiles, onPasteText, onOpenRecent, onLoadPreset, onSelectDataset };
}
