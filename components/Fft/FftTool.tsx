// Main orchestrator for the FFT / Spectrum Analyzer workbench. U1b: the document (setup, signal, plot choices, the
// datasets' metadata) lives in the store (lib/fft/state/store.ts) with labelled undo; the page keeps the samples by id
// while the history refers to them, the analysis and its notes. Panels read their own slices (./fftStore.tsx).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { AnalysisResult, ParsedDataset, Setup, SignalDef } from '../../lib/fft/types';
import { BUILTIN_PRESETS, generateBuiltinPreset, type BuiltinPresetId } from '../../lib/fft/data/presets';
import { fixFor, OPEN_ACCEPT, openText, pairFiles, readProblem, type OpenUnit, type ReadFix } from '../../lib/fft/data/open';
import type { CheckedHandoff } from '../../lib/waveforms/fftChannel';
import { fftWaits } from '../../lib/fft/waits';
import type { WaitHandle, WaitWhat } from '../../lib/waits/registry';
import type { HandoffNote } from '../../lib/fft/data/handoff';
import type * as ReceivePage from '../../lib/fft/data/receivePage';
import { adoptDataset, dropDataset, heldOnlyByWorker, listenInWorker, onWorkerLost, readFileAsync, ReadFailed, runAnalysisAsync, WorkerLost } from '../../lib/fft/worker/client';
import { MAX_ARRAY_BYTES } from '../../lib/waveforms/limits';
import { deleteUserPreset, loadSavedPresets, parseSimSetupQuery, saveUserPreset, type SavedUserPreset } from '../../lib/fft/state/settings';
import { defaultDoc, defaultSetupFor, defaultSignalFor, metaOf, type DatasetSource, type FftWorkspace, type PlotChoices } from '../../lib/fft/state/doc';
import { referencedDatasetIds } from '../../lib/fft/state/history';
import { applyDocAction, createFftState, createFftStore, selectActivePreset, selectSetup, selectSignal, type FftState } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { restoreSession, startAutosave, type Autosaver, type Restored } from '../../lib/fft/state/autosave';
import { FFT_STORAGE_KEYS } from '../../lib/fft/state/session';
import { decodeLink, encodeLink } from '../../lib/fft/state/link';
import DataPanel, { type ReadProblemView } from './DataPanel';
import SetupPanel from './SetupPanel';
import ResultsAndChecks from './ResultsAndChecks';
import { FftStoreContext, useSliderGestures, useUndoKeys } from './fftStore';
import { CompareSlot, Note, PlotSlot } from './slots';
import { clearAddress, linkDoc, pageHolds, presetMeta, restoredDoc, restoredNote, useKeptFiles } from './session';
import { useI18n } from '../../lib/ui/i18n';
import type { ExampleCardItem } from '../UI/ExamplesGallery';
import { CoherentSetup, ExamplesGallery, TheoryWorkspace } from './lazy';
import { FftWaitBar } from './FftWait';
import styles from '../../styles/Fft.module.css';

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

export type FftWorkspaceId = FftWorkspace;

export interface FftToolProps {
  workspace: FftWorkspaceId;
  onWorkspaceChange: (ws: FftWorkspaceId) => void;
  wideView: boolean;
  references: BibEntry[];
}

/** The analysis client's panel of a dataset's Compare entry. */
function comparePanel(ds: ParsedDataset): string {
  return `compare:${ds.id}`.slice(0, 64).replace(/[^A-Za-z0-9:._-]/g, '_');
}

/** The first state: the 12-bit ADC example open, its setup and signal (D18), no history. */
function initialState(ds: ParsedDataset): FftState {
  return createFftState({ doc: applyDocAction(defaultDoc(), { type: 'openDataset', meta: presetMeta(ds, 'adc-12bit') }) });
}

const selectDatasetsDoc = (s: FftState) => s.history.present.datasets;
const selectFollowed = (s: FftState) => s.history.present.followed;

export default function FftTool({ workspace, onWorkspaceChange, wideView, references }: FftToolProps) {
  const { t } = useI18n();
  const initialDs = useMemo(() => generateBuiltinPreset('adc-12bit'), []);
  const store = useMemo(() => createFftStore(initialState(initialDs)), [initialDs]);
  const dispatch = store.dispatch;
  const setup = useFftStore(store, selectSetup);
  const signal = useFftStore(store, selectSignal);
  const dsDoc = useFftStore(store, selectDatasetsDoc);
  const followed = useFftStore(store, selectFollowed);
  const activePresetId = useFftStore(store, selectActivePreset);

  // The samples by id (the store holds metadata only): kept while any undo entry refers to them (ux.md §3).
  const dataRef = useRef<Map<string, ParsedDataset> | null>(null);
  dataRef.current ??= new Map([[initialDs.id, initialDs]]);
  const [dataVersion, bump] = useReducer((n: number) => n + 1, 0);
  const keep = useCallback((list: ParsedDataset[]) => {
    for (const ds of list) dataRef.current!.set(ds.id, ds);
    bump();
  }, []);
  /** The listed datasets whose samples the page has, now (not as of the last render). */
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

  // E38's note on a loaded saved setup; U1b's notes on the restored session, the kept files and the link.
  const [presetNote, setPresetNote] = useState<string | null>(null);
  const [sessionNote, setSessionNote] = useState<string | null>(null);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  // A3 (P23): failed reads with their line, column and the readers' fixes (each re-reads that file with the fix).
  const [readProblems, setReadProblems] = useState<ReadProblemView[]>([]);
  const readUnitsRef = useRef<((units: OpenUnit[], fix?: ReadFix) => Promise<void>) | null>(null);
  const [savedPresets, setSavedPresets] = useState<SavedUserPreset[]>([]);

  const { kv, remember, notKept, setNotKept, storageFull, setStorageFull } = useKeptFiles(store);

  // P31 (P1b): the example is analysed once, in the worker, after the page has started and the saved session is back.
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [ready, setReady] = useState(false);
  const restored = useMemo(() => {
    let done!: () => void;
    const promise = new Promise<void>((r) => (done = r));
    return { promise, done };
  }, []);
  // P1b: the plot the result is shown in, so the worker posts its reduced series with the result (PlotStage keeps
  // the width up to date).
  const plotColsRef = useRef(760);

  // The trace(s) the plotter sent last, shown above the workbench with where they came from (O1b; O1e: several).
  const [received, setReceived] = useState<(HandoffNote & { dropped: number }) | null>(null);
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
    dispatch({ type: 'openDataset', meta: metaOf(ds, 'received'), drop: now.filter((d) => !kept.has(d.id)).map((d) => d.id) });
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

  // D21 (P25): the saved session back (its files from IndexedDB, the examples made again), then a `#s=` link and the
  // `?fs=&f0=&n=` bridge over it, then the autosave on; the analysis waits for this.
  useEffect(() => {
    let cancelled = false;
    let saver: Autosaver | null = null;
    const flush = () => saver?.flush();
    setSavedPresets(loadSavedPresets());
    const takeRestored = (r: Restored) => {
      dispatch({ type: 'load', doc: restoredDoc(r, dataRef.current!, initialDs), view: r.state.view, ui: r.state.ui });
      bump();
      setSessionNote(restoredNote(r, t));
      if (r.state.ui.workspace !== 'analyzer') onWorkspaceChange(r.state.ui.workspace);
    };
    const takeLink = () => {
      const link = decodeLink(window.location.hash);
      const q = parseSimSetupQuery(window.location.search);
      if (link) {
        const { doc, note } = linkDoc(store.getState().history.present, link, dataRef.current!, t);
        dispatch({ type: 'apply', doc, label: { key: 'fft.undo.link' } });
        bump();
        setLinkNote(note);
      }
      if (q.fs || q.f0 || q.n) {
        const cur = store.getState().history.present.setup;
        dispatch({
          type: 'setup',
          patch: { fs: q.fs ?? undefined, f0Hint: q.f0 ?? undefined, n: q.n ? Math.min(cur.n, Math.max(16, Math.round(q.n))) : undefined },
        });
      }
      if (link || q.fs || q.f0 || q.n) clearAddress();
    };
    void (async () => {
      try {
        let has = false;
        try {
          has = !!window.localStorage.getItem(FFT_STORAGE_KEYS.session);
        } catch {
          /* storage blocked: nothing to restore */
        }
        if (has) {
          const r = await restoreSession(window.localStorage, await kv().ready);
          if (!cancelled && r.ok === true) takeRestored(r.restored);
        }
      } catch {
        /* a session that cannot be read is left alone; the page starts fresh */
      }
      if (cancelled) return;
      takeLink();
      try {
        saver = startAutosave(store, { storage: window.localStorage, onError: (why) => why === 'quota' && setStorageFull(true) });
      } catch {
        saver = null;
      }
      window.addEventListener('pagehide', flush);
      setReady(true);
      restored.done();
      kv(); // opened now, so a file opened later is copied into it at once
    })();
    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', flush);
      saver?.flush();
      saver?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The workspace is the page's (ToolHeader's tabs); the store keeps it for the session.
  useEffect(() => {
    dispatch({ type: 'ui', patch: { workspace } });
  }, [dispatch, workspace]);

  // A trace from the plotter (O1b, O1d-1): the send stored in IndexedDB under the URL's id when the plotter opened
  // this tab, then the channel, on which an FFT tab already open receives every later send
  // (lib/waveforms/fftChannel.ts). O1e: both are taken by the analysis worker, so the clone of a large send is undone
  // there and the page gets its own copy moved to it; without a worker the page takes them itself. Each send adds a
  // dataset (after the saved session is back).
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

  // Run analysis whenever active dataset, signal, or setup changes (Worker-backed for large N)
  const reqIdRef = useRef(0);
  /** An analysis of the setup in use is running (the "Coherent setup…" panel shows the wait). */
  const [analysing, setAnalysing] = useState(false);
  useEffect(() => {
    if (!activeDs || !ready) return;
    const reqId = ++reqIdRef.current;
    let cancelled = false;
    setAnalysing(true);
    // O3c: "Computing the Welch spectrum of C3" with its segments (or the FFT's stages), share and time left; shown
    // only past 150 ms (lib/fft/waits.ts). A newer setup ends it (the worker then runs the new one after it).
    const wait = fftWaits.begin({ kind: 'analysis', name: activeDs.name, model: setup.estimator, samples: Math.min(setup.n, activeDs.rows) });
    const pl = store.getState().history.present.plot;
    const hint = { unit: pl.yUnit, scale: pl.scale, log: pl.xScale === 'log', columns: Math.max(1, Math.min(16384, Math.round(plotColsRef.current))) };
    runAnalysisAsync(activeDs, signal, setup, (done, count) => wait.progress(done, count), 'main', hint)
      .then((res) => {
        if (!cancelled && reqId === reqIdRef.current) {
          setResult(res);
        }
      })
      .catch((err: unknown) => {
        // A newer setting replaced it (AnalysisCancelled), or the worker died with the only copy of the data (E37).
        // (The notice of the lost files says it, P1b.)
        if (err instanceof WorkerLost && reqId === reqIdRef.current) setAnalysing(false);
      })
      .finally(() => {
        wait.end();
        if (reqId === reqIdRef.current) setAnalysing(false);
      });
    return () => {
      cancelled = true;
      wait.end();
    };
  }, [activeDs, signal, setup, ready, store]);

  /** Opens datasets (the first active) as one undo entry; the files are kept for the next visit. */
  const openDatasets = useCallback((list: ParsedDataset[], source: DatasetSource) => {
    if (list.length === 0) return;
    keep(list);
    const [first, ...more] = list;
    dispatch({ type: 'openDataset', meta: metaOf(first, source), more: more.map((d) => metaOf(d, source)) });
    setParseError(null);
    remember(list);
  }, [dispatch, keep, remember]);

  const handleLoadPreset = useCallback(
    (id: BuiltinPresetId) => {
      const pid = `preset-${id}`;
      setParseError(null);
      if (store.getState().history.present.datasets.list.some((m) => m.id === pid)) {
        dispatch({ type: 'selectDataset', id: pid });
        return;
      }
      const ds = dataRef.current!.get(pid) ?? generateBuiltinPreset(id);
      keep([ds]);
      dispatch({ type: 'openDataset', meta: presetMeta(ds, id) });
    },
    [store, dispatch, keep],
  );

  // A3 (D12): every file through the plotter's readers (lib/fft/data/open.ts); header and data pairs read as one.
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

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setReadProblems([]);
      await readUnits(await pairFiles(Array.from(files)));
    },
    [readUnits],
  );

  const handlePasteText = useCallback(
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

  const handleSelectDataset = useCallback((id: string) => {
    setParseError(null);
    dispatch({ type: 'selectDataset', id });
  }, [dispatch]);

  // The last dataset stays (the page always has one to analyse).
  const handleRemoveDataset = useCallback((id: string) => {
    if (store.getState().history.present.datasets.list.length > 1) dispatch({ type: 'removeDataset', id });
  }, [store, dispatch]);

  const handleToggleCompare = useCallback((id: string) => {
    const ids = store.getState().history.present.datasets.compareIds;
    dispatch({ type: 'compare', ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
  }, [store, dispatch]);

  /** A change from the Setup panel: its changed fields become the visitor's; a typed fs or N ends its chip (D18). */
  const changeSetup = useCallback((next: Setup) => {
    const cur = store.getState().history.present.setup;
    const patch: Partial<Setup> = {};
    for (const k of Object.keys(next) as (keyof Setup)[]) if (next[k] !== cur[k]) (patch as Record<string, unknown>)[k] = next[k];
    dispatch({ type: 'setup', patch });
  }, [store, dispatch]);
  const changeSignal = useCallback((next: SignalDef) => dispatch({ type: 'signal', patch: next }), [dispatch]);
  /** A chip's way back: the visitor's own fs or N again (which ends the chip, as typing it would). */
  const restoreOwn = useCallback((field: 'fs' | 'n') => dispatch({ type: 'followBack', field }), [dispatch]);

  const handleSnapIntegerCycles = useCallback(() => {
    if (!result || !activeDs) return;
    const f0 = result.tone.refinedFreqHz;
    if (!Number.isFinite(f0) || f0 <= 0) return;
    const s = store.getState().history.present.setup;
    const targetCycles = Math.max(1, Math.round((f0 * s.n) / s.fs));
    const idealN = Math.round((targetCycles * s.fs) / f0);
    const n = Math.max(16, Math.min(activeDs.rows - s.start, idealN));
    dispatch({ type: 'setup', patch: { n }, label: { key: 'fft.undo.snap', params: { n } } });
  }, [result, activeDs, store, dispatch]);

  // "Coherent setup…" (BL227): a gesture from opening to Done (one entry) or Cancel (none); each choice is used at once.
  const [coherentOpen, setCoherentOpen] = useState(false);
  const coherentRef = useRef(false);
  const openCoherent = useCallback(() => {
    if (coherentRef.current) return;
    coherentRef.current = true;
    dispatch({ type: 'begin', label: { key: 'fft.undo.coherent' } });
    setCoherentOpen(true);
  }, [dispatch]);
  const applyCoherentN = useCallback(
    (n: number) => dispatch({ type: 'setup', patch: { estimator: 'dft', n, window: 'auto' } }),
    [dispatch],
  );
  const endCoherent = useCallback((how: 'commit' | 'cancel') => {
    coherentRef.current = false;
    dispatch({ type: how });
    setCoherentOpen(false);
  }, [dispatch]);
  const cancelCoherent = useCallback(() => endCoherent('cancel'), [endCoherent]);
  const doneCoherent = useCallback(() => endCoherent('commit'), [endCoherent]);

  // ux.md §3: Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y on the page; a slider's drag is one entry (./fftStore.tsx).
  useUndoKeys(store, coherentRef);
  const onPointerDownCapture = useSliderGestures(store, coherentRef);

  // P27: the link carries everything but the samples (lib/fft/state/link.ts); P51: copied only, the address is left alone.
  const handleCopySettingsLink = useCallback(async () => {
    try {
      const s = store.getState();
      const { hash, dropped } = encodeLink(s.history.present, s.view);
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(url);
      return { ok: true, dropped };
    } catch {
      return { ok: false, dropped: [] };
    }
  }, [store]);

  const handleSaveUserPreset = useCallback((name: string) => {
    const { setup: su, plot } = store.getState().history.present;
    setSavedPresets(saveUserPreset(name, { v: 1, setup: su, yUnit: plot.yUnit, scale: plot.scale, xScale: plot.xScale, plotTheme: plot.theme }));
  }, [store]);

  // A saved setup chosen explicitly restores everything it holds (D18), checked on loading (E38): one undo entry.
  const handleLoadUserPreset = useCallback((preset: SavedUserPreset) => {
    const doc = store.getState().history.present;
    const st = preset.settings;
    const plot: PlotChoices = { ...doc.plot };
    if (st.yUnit) plot.yUnit = st.yUnit;
    if (st.scale) plot.scale = st.scale;
    if (st.xScale) plot.xScale = st.xScale;
    if (st.plotTheme) plot.theme = st.plotTheme;
    const owned = [...new Set([...doc.owned, ...(Object.keys(st.setup) as (keyof Setup)[])])];
    dispatch({ type: 'apply', doc: { setup: { ...doc.setup, ...st.setup }, owned, followed: {}, plot }, label: { key: 'fft.undo.preset', params: { name: preset.name } } });
    setPresetNote(
      preset.dropped && preset.dropped.length > 0
        ? t('fft.preset.dropped', { name: preset.name, fields: preset.dropped.join(', ') })
        : null,
    );
  }, [store, dispatch, t]);

  const handleDeleteUserPreset = useCallback((id: string) => {
    setSavedPresets(deleteUserPreset(id));
  }, []);

  // Multi-dataset comparison results (computed lazily when Compare workspace is open). P1a: each through the analysis
  // client as its own panel (in the worker when large: the page may hold only a dataset's metadata, D13).
  const compareIds = dsDoc.compareIds;
  const activeId = activeDs?.id ?? null;
  const [compareOthers, setCompareOthers] = useState<ReadonlyMap<ParsedDataset, AnalysisResult>>(new Map());
  const compareRunning = useRef(new Set<ParsedDataset>());
  useEffect(() => {
    if (workspace !== 'compare') return;
    const selected = datasets.filter((d) => compareIds.includes(d.id) && d.id !== activeId && !compareOthers.has(d) && !compareRunning.current.has(d));
    for (const ds of selected) {
      compareRunning.current.add(ds);
      const meta = metaOf(ds, 'file');
      runAnalysisAsync(ds, defaultSignalFor(meta), defaultSetupFor(meta), undefined, comparePanel(ds))
        .then((r) => setCompareOthers((m) => new Map(m).set(ds, r)))
        .catch(() => undefined)
        .finally(() => compareRunning.current.delete(ds));
    }
  }, [workspace, datasets, compareIds, activeId, compareOthers]);
  const compareResults = useMemo(() => {
    if (workspace !== 'compare') return { results: [] as AnalysisResult[], panels: [] as string[] };
    const results: AnalysisResult[] = [];
    const panels: string[] = [];
    for (const ds of datasets.filter((d) => compareIds.includes(d.id))) {
      const r = ds.id === activeId ? result : compareOthers.get(ds);
      if (!r) continue;
      results.push(r);
      panels.push(ds.id === activeId ? 'main' : comparePanel(ds));
    }
    return { results, panels };
  }, [workspace, datasets, compareIds, activeId, result, compareOthers]);

  // P1b (E37): when the worker stops, the datasets only it held are taken off the list and named in a notice with a
  // way to open them again; the rest stay and run on the page. The history starts again (its entries would name data
  // that is gone).
  const [lost, setLost] = useState<{ files: string[]; sent: number } | null>(null);
  const reopenRef = useRef<HTMLInputElement>(null);
  // P2: also when the worker stops while idle (no job lost), which left a file only it held on the list, unusable.
  useEffect(() => onWorkerLost(() => {
    const gone = listNow().filter((d) => heldOnlyByWorker(d));
    if (gone.length === 0) return;
    setLost({ files: gone.filter((d) => !d.id.startsWith('handoff-')).map((d) => d.name), sent: gone.filter((d) => d.id.startsWith('handoff-')).length });
    let doc = store.getState().history.present;
    for (const d of gone) doc = applyDocAction(doc, { type: 'removeDataset', id: d.id });
    if (doc.datasets.list.length === 0) {
      const ds = generateBuiltinPreset('adc-12bit');
      keep([ds]);
      doc = applyDocAction(doc, { type: 'openDataset', meta: presetMeta(ds, 'adc-12bit') });
    }
    dispatch({ type: 'load', doc });
  }), [listNow, store, dispatch, keep]);

  const handleAddPresetToCompare = useCallback(
    (id: BuiltinPresetId) => {
      const pid = `preset-${id}`;
      const d = store.getState().history.present.datasets;
      if (d.list.some((m) => m.id === pid)) {
        if (!d.compareIds.includes(pid)) dispatch({ type: 'compare', ids: [...d.compareIds, pid] });
        return;
      }
      // Added to Compare without becoming the analysed dataset: one entry (the list and Compare).
      const ds = dataRef.current!.get(pid) ?? generateBuiltinPreset(id);
      keep([ds]);
      const meta = presetMeta(ds, id);
      dispatch({ type: 'apply', doc: { datasets: { ...d, list: [...d.list, meta], compareIds: [...d.compareIds, pid] } }, label: { key: 'fft.undo.open', params: { name: meta.name } } });
    },
    [store, dispatch, keep],
  );

  const dismiss = t('fft.wait.dismiss');
  // data-* on the shell: the analysis shown, for the harness (O1d-1: a received record against the same file opened here).
  return (
    <FftStoreContext.Provider value={store}>
    <div
      className={`${styles.shell} ${wideView ? styles.shellWide : ''}`}
      data-testid="fft-shell"
      data-result={result?.datasetName ?? ''}
      data-full={result?.timePlot.fullCount}
      data-tone-hz={result?.tone.refinedFreqHz}
      data-tone-dbv={result?.tone.dbv}
      data-df={result?.spectrum.df}
      data-ms={result ? Math.round(result.computeMs) : undefined}
      data-kind={signal.kind}
      data-cm={result?.timePlot.cm ? '1' : '0'}
      data-received={datasets.filter((d) => d.id.startsWith('handoff-')).length}
      data-sends={sends}
      data-active={activeDs?.name ?? ''}
      data-n={result?.setup.n}
      data-estimator={result?.setup.estimator}
      data-window={result?.setup.window}
      data-analysing={analysing || !ready ? '1' : '0'}
      onPointerDownCapture={onPointerDownCapture}
    >
      {lost && (
        <div className={styles.receivedBanner} role="alert" data-testid="fft-worker-lost">
          {lost.files.length > 0 &&
            (lost.files.length === 1
              ? t('fft.wait.lost', { list: lost.files[0] })
              : t('fft.wait.lostMany', { n: lost.files.length, list: lost.files.join(', ') }))}
          {lost.sent > 0 && ` ${t('fft.wait.lostSent')}`} {t('fft.wait.lostRest')}{' '}
          {lost.files.length > 0 && (
            <button type="button" className={styles.btn} data-testid="fft-open-again" onClick={() => reopenRef.current?.click()}>
              {t('fft.wait.openAgain')}
            </button>
          )}{' '}
          <button type="button" className={styles.btn} onClick={() => setLost(null)}>
            {dismiss}
          </button>
          <input
            ref={reopenRef}
            type="file"
            multiple
            hidden
            accept={OPEN_ACCEPT}
            onChange={(e) => {
              const files = e.currentTarget.files;
              if (files && files.length > 0) {
                setLost(null);
                void handleUploadFiles(files);
              }
              e.currentTarget.value = '';
            }}
          />
        </div>
      )}
      {sessionNote && <Note id="fft-session-note" text={sessionNote} onDismiss={() => setSessionNote(null)} dismiss={dismiss} />}
      {linkNote && <Note id="fft-link-note" text={linkNote} onDismiss={() => setLinkNote(null)} dismiss={dismiss} />}
      {notKept.length > 0 && (
        <Note id="fft-not-kept" text={t('fft.session.notKept', { list: notKept.join(', ') })} onDismiss={() => setNotKept([])} dismiss={dismiss} />
      )}
      {storageFull && <Note id="fft-storage-full" text={t('fft.session.full')} onDismiss={() => setStorageFull(false)} dismiss={dismiss} />}
      {coherentOpen && activeDs && result && workspace === 'analyzer' && (
        <CoherentSetup
          dataset={activeDs}
          signal={signal}
          setup={setup}
          result={result}
          analysing={analysing}
          onApply={applyCoherentN}
          onCancel={cancelCoherent}
          onDone={doneCoherent}
        />
      )}
      {received && workspace === 'analyzer' && (
        <div className={styles.receivedBanner} role="status" data-testid="fft-received">
          {t('fft.received', {
            ...received.params,
            range: t(`fft.received.${received.range}` as const),
            what: t(`fft.received.${received.kind}`, received.params),
          })}
          {received.filled && ` (${t('fft.received.filled', { n: received.filled })})`}
          {received.names.length > 0 && ` ${t('fft.received.columns', { names: received.names.join(', ') })}`}
          {received.pair && ` ${t('fft.received.pair', received.pair)}`}
          {received.mapped && ` ${t(received.mapped.filtered ? 'fft.received.mappedFiltered' : 'fft.received.mapped', { n: received.mapped.n, first: received.mapped.first })}`}
          {received.dropped > 0 && ` ${t('fft.received.dropped', { n: String(received.dropped) })}`}
        </div>
      )}
      <FftWaitBar />
      {workspace === 'analyzer' && (
        <div className={styles.workbenchGrid}>
          <aside className={styles.sidebar}>
            <DataPanel
              datasets={datasets}
              activeId={activeId ?? ''}
              compareIds={compareIds}
              signal={signal}
              activePresetId={activePresetId}
              parseError={parseError}
              readProblems={readProblems}
              onSelectDataset={handleSelectDataset}
              onRemoveDataset={handleRemoveDataset}
              onToggleCompare={handleToggleCompare}
              onUploadFiles={handleUploadFiles}
              onPasteText={handlePasteText}
              onLoadPreset={handleLoadPreset}
              onChangeSignal={changeSignal}
            />
            <SetupPanel
              setup={setup}
              maxRows={activeDs?.rows ?? 16384}
              result={result}
              onChange={changeSetup}
              onSnapIntegerCycles={handleSnapIntegerCycles}
              onOpenCoherent={openCoherent}
              followed={followed}
              onUseOwn={restoreOwn}
              presetNote={presetNote}
              onDismissPresetNote={() => setPresetNote(null)}
            />
          </aside>

          <main className={styles.mainColumn}>
            {result ? (
              <>
                <PlotSlot store={store} result={result} columnsRef={plotColsRef} references={references} onOpenCoherent={openCoherent} />
                <ResultsAndChecks
                  result={result}
                  savedPresets={savedPresets}
                  onCopySettingsLink={handleCopySettingsLink}
                  onSaveUserPreset={handleSaveUserPreset}
                  onLoadUserPreset={handleLoadUserPreset}
                  onDeleteUserPreset={handleDeleteUserPreset}
                />
              </>
            ) : (
              <div className={styles.card} style={{ minHeight: 480, display: 'grid', placeItems: 'center' }} aria-busy="true" data-testid="fft-first">
                {t('fft.wait.first')}
              </div>
            )}
          </main>
        </div>
      )}

      {workspace === 'compare' && (
        <CompareSlot store={store} results={compareResults.results} panels={compareResults.panels} onAdd={handleAddPresetToCompare} />
      )}

      {workspace === 'examples' && (
        <ExamplesGallery<BuiltinPresetId>
          title={t('ex.fft.title')}
          subtitle={t('ex.fft.lead')}
          items={BUILTIN_PRESETS.map(
            (p): ExampleCardItem<BuiltinPresetId> => ({
              id: p.id,
              tag: p.badge,
              code: p.id,
              title: p.label,
              description: p.summary,
            }),
          )}
          defaultActionLabel={t('ex.fft.action')}
          onSelect={(id) => {
            handleLoadPreset(id);
            onWorkspaceChange('analyzer');
          }}
        />
      )}

      {workspace === 'theory' && <TheoryWorkspace references={references} />}
    </div>
    </FftStoreContext.Provider>
  );
}
