// Main orchestrator for the FFT / Spectrum Analyzer workbench.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type {
  AnalysisResult,
  ParsedDataset,
  PlotTabId,
  PlotThemeId,
  ResolvedWindowKind,
  Setup,
  SignalDef,
  SpectrumScale,
  YAxisUnit,
} from '../../lib/fft/types';
import { BUILTIN_PRESETS, generateBuiltinPreset, type BuiltinPresetId } from '../../lib/fft/data/presets';
import { fixFor, OPEN_ACCEPT, openText, pairFiles, readProblem, type OpenUnit, type ReadFix } from '../../lib/fft/data/open';
import { createDefaultSetup } from '../../lib/fft/metrics/analyze';
import type { CheckedHandoff } from '../../lib/waveforms/fftChannel';
import { fftWaits } from '../../lib/fft/waits';
import type { WaitHandle, WaitWhat } from '../../lib/waits/registry';
import type { HandoffNote } from '../../lib/fft/data/handoff';
import type * as ReceivePage from '../../lib/fft/data/receivePage';
import { adoptDataset, dropDataset, heldOnlyByWorker, listenInWorker, onWorkerLost, readFileAsync, ReadFailed, runAnalysisAsync, WorkerLost } from '../../lib/fft/worker/client';
import { MAX_ARRAY_BYTES } from '../../lib/waveforms/limits';
import {
  DEFAULT_SPECTRUM_SCALE,
  decodeSettingsHash,
  deleteUserPreset,
  encodeSettingsHash,
  loadSavedPresets,
  parseSimSetupQuery,
  saveUserPreset,
  type SavedUserPreset,
} from '../../lib/fft/state/settings';
import DataPanel, { type ReadProblemView } from './DataPanel';
import SetupPanel, { type FollowedValue } from './SetupPanel';
import PlotStage, { type WindowViewId } from './PlotStage';
import ResultsAndChecks from './ResultsAndChecks';
import { useI18n } from '../../lib/ui/i18n';
import type { ExampleCardItem } from '../UI/ExamplesGallery';
import { CoherentSetup, CompareWorkspace, ExamplesGallery, TheoryWorkspace } from './lazy';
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

export type FftWorkspaceId = 'analyzer' | 'compare' | 'examples' | 'theory';

export interface FftToolProps {
  workspace: FftWorkspaceId;
  onWorkspaceChange: (ws: FftWorkspaceId) => void;
  wideView: boolean;
  references: BibEntry[];
}

function defaultSignalFor(ds: ParsedDataset): SignalDef {
  return {
    kind: ds.defaultKind,
    timeCol: ds.defaultTimeCol,
    colA: ds.defaultSigACol,
    colB: ds.defaultSigBCol,
    gain: 1,
    offset: 0,
    unit: ds.columns[ds.defaultSigACol]?.unit === 'A' ? 'A' : 'V',
  };
}

/** The analysis client's panel of a dataset's Compare entry. */
function comparePanel(ds: ParsedDataset): string {
  return `compare:${ds.id}`.slice(0, 64).replace(/[^A-Za-z0-9:._-]/g, '_');
}

/** Records longer than this are averaged (Welch) over every sample by default instead of one FFT of the first ones. */
const LONG_RECORD = 65536;

/** D18: fs and N that followed the opened data, each with the visitor's own value before it. */
type Followed = { fs?: FollowedValue; n?: FollowedValue };

/**
 * D18: the setup for a dataset being opened or chosen. The fields the visitor chose (`owned`) are kept; the rest are
 * the dataset's defaults. fs and N follow the data (fs only when the data has one; Start goes back to 0), and the
 * visitor's own fs and N come back as chips with a way back.
 */
function carrySetup(ds: ParsedDataset, cur: Setup, owned: ReadonlySet<keyof Setup>): { next: Setup; followed: Followed } {
  const base = defaultSetupFor(ds);
  const next: Setup = { ...base };
  const keep = next as unknown as Record<string, unknown>;
  for (const k of owned) if (k !== 'fs' && k !== 'n' && k !== 'start') keep[k] = cur[k];
  const followed: Followed = {};
  if (owned.has('fs')) {
    if (ds.defaultFs == null) next.fs = cur.fs;
    else if (cur.fs !== base.fs) followed.fs = { own: cur.fs };
  }
  const ownN = Math.min(cur.n, ds.rows);
  if (owned.has('n') && ownN !== base.n && ownN >= 16) followed.n = { own: ownN };
  return { next, followed };
}

function defaultSetupFor(ds: ParsedDataset): Setup {
  // A long record (O1d-1: a trace the plotter sent whole, or a long file): Welch over all of it, with segments of about
  // LONG_RECORD samples at 50 % overlap (2 to 64 of them; spectrum.ts keeps long segments a power of two).
  const long = ds.rows > LONG_RECORD;
  return createDefaultSetup({
    fs: ds.defaultFs ?? 1e6,
    start: 0,
    n: ds.rows,
    ...(long ? { estimator: 'welch' as const, welchSegments: Math.max(2, Math.min(64, Math.round((2 * ds.rows) / LONG_RECORD - 1))) } : {}),
    fullScale: ds.defaultFullScale,
    bits: ds.defaultBits,
    band: ds.defaultBand,
    interleaveChannels: ds.defaultInterleaveChannels ?? 1,
    twoToneMode: ds.defaultTwoTone ?? false,
  });
}

export default function FftTool({ workspace, onWorkspaceChange, wideView, references }: FftToolProps) {
  const { t } = useI18n();
  const initialDs = useMemo(() => generateBuiltinPreset('adc-12bit'), []);
  const [datasets, setDatasets] = useState<ParsedDataset[]>([initialDs]);
  const [activeId, setActiveId] = useState<string>(initialDs.id);
  const [activePresetId, setActivePresetId] = useState<BuiltinPresetId | null>('adc-12bit');
  const [compareIds, setCompareIds] = useState<string[]>([initialDs.id]);

  const [signal, setSignal] = useState<SignalDef>(() => defaultSignalFor(initialDs));
  const [setup, setSetup] = useState<Setup>(() => defaultSetupFor(initialDs));

  const [plotTab, setPlotTab] = useState<PlotTabId>('spectrum');
  const [yUnit, setYUnit] = useState<YAxisUnit>('dBFS');
  // D6: dBFS, dBV and dBm as tone level (default) or power per bin; in the link and saved setups.
  const [scale, setScale] = useState<SpectrumScale>(DEFAULT_SPECTRUM_SCALE);
  // D18: the setup fields the visitor chose (kept when a dataset is opened), fs and N that followed the data since,
  // and E38's note on a loaded saved setup.
  const ownedRef = useRef<Set<keyof Setup>>(new Set());
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const [followed, setFollowed] = useState<Followed>({});
  const [presetNote, setPresetNote] = useState<string | null>(null);
  const own = useCallback((keys: Iterable<keyof Setup>) => {
    for (const k of keys) ownedRef.current.add(k);
  }, []);
  /** The setup for a dataset being made active (D18), with its chips. */
  const enterDataset = useCallback((ds: ParsedDataset) => {
    const r = carrySetup(ds, setupRef.current, ownedRef.current);
    setupRef.current = r.next;
    setSetup(r.next);
    setFollowed(r.followed);
  }, []);
  /** A change from the Setup panel: its changed fields become the visitor's; a typed fs or N ends its chip. */
  const changeSetup = useCallback((next: Setup) => {
    const cur = setupRef.current;
    const changed = (Object.keys(next) as (keyof Setup)[]).filter((k) => next[k] !== cur[k]);
    own(changed);
    if (changed.includes('fs') || changed.includes('n')) {
      setFollowed((f) => ({ fs: changed.includes('fs') ? undefined : f.fs, n: changed.includes('n') ? undefined : f.n }));
    }
    setupRef.current = next;
    setSetup(next);
  }, [own]);
  /** A chip's way back: the visitor's own fs or N again (which ends the chip, as typing it would). */
  const restoreOwn = useCallback((key: 'fs' | 'n') => {
    const v = followed[key];
    if (v) changeSetup({ ...setupRef.current, [key]: v.own });
  }, [followed, changeSetup]);
  const [xScale, setXScale] = useState<'linear' | 'log'>('linear');
  const [plotTheme, setPlotTheme] = useState<PlotThemeId>('mpl-grid');
  const [showMarkers, setShowMarkers] = useState(true);
  const [showIdealFloor, setShowIdealFloor] = useState(true);
  const [showNoiseFloor, setShowNoiseFloor] = useState(true);
  // Seeing the window (docs/plotter/fft-window.md): kept here with the other plot toggles, not in the settings link.
  const [windowView, setWindowView] = useState<WindowViewId>('shape');
  const [windowCompare, setWindowCompare] = useState<ResolvedWindowKind | null>(null);
  const [windowed, setWindowed] = useState(false);
  const [windowAtF0, setWindowAtF0] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  // A3 (P23): failed reads with their line, column and the readers' fixes (each re-reads that file with the fix).
  const [readProblems, setReadProblems] = useState<ReadProblemView[]>([]);
  const readUnitsRef = useRef<((units: OpenUnit[], fix?: ReadFix) => Promise<void>) | null>(null);
  const [savedPresets, setSavedPresets] = useState<SavedUserPreset[]>([]);

  // P31 (P1b): the example is analysed once, in the worker, after the page has started; until then the plot and the
  // results hold their place ("Analysing the example…").
  const [result, setResult] = useState<AnalysisResult | null>(null);
  // P1b: the plot the result is shown in, so the worker posts its reduced series with the result (PlotStage keeps
  // the width up to date).
  const plotColsRef = useRef(760);
  const plotRef = useRef({ yUnit: 'dBFS' as YAxisUnit, scale: DEFAULT_SPECTRUM_SCALE as SpectrumScale, log: false });
  plotRef.current = { yUnit, scale, log: xScale === 'log' };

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
  const datasetsRef = useRef(datasets);
  datasetsRef.current = datasets;
  // O1e: every send adds a dataset (named after its traces and range); `replace` replaces the one received last.
  // Received datasets are kept within the byte budget, the oldest dropped first (the note says how many).
  // P1a: from the worker, `ds` is the metadata only (its samples are held there under `key`).
  const addReceived = useCallback(async (p: CheckedHandoff, ds: ParsedDataset, key: number | null) => {
    if (key !== null) adoptDataset(ds, key);
    const { handoffNote, keepReceived } = await loadReceive();
    endReceive();
    const r = keepReceived(datasetsRef.current, ds, p.replace, MAX_ARRAY_BYTES);
    const ids = new Set(r.next.map((d) => d.id));
    datasetsRef.current = r.next;
    setDatasets(r.next);
    setCompareIds((prev) => [ds.id, ...prev.filter((id) => ids.has(id))]);
    setActiveId(ds.id);
    setActivePresetId(null);
    setSignal(defaultSignalFor(ds));
    enterDataset(ds);
    setReceived({ ...handoffNote(p, ds.rows), dropped: r.dropped });
    setSends((n) => n + 1);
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

  // Hydrate #s= hash, ?fs=&f0=&n= query bridge, and saved presets on mount
  useEffect(() => {
    setSavedPresets(loadSavedPresets());
    const fromHash = decodeSettingsHash(window.location.hash);
    if (fromHash) {
      own(Object.keys(fromHash.setup) as (keyof Setup)[]);
      setSetup((prev) => ({ ...prev, ...fromHash.setup }));
      if (fromHash.yUnit) setYUnit(fromHash.yUnit);
      if (fromHash.scale) setScale(fromHash.scale);
      if (fromHash.xScale) setXScale(fromHash.xScale);
      if (fromHash.plotTheme) setPlotTheme(fromHash.plotTheme);
    }
    const q = parseSimSetupQuery(window.location.search);
    if (q.fs || q.f0 || q.n) {
      own([...(q.fs ? (['fs'] as const) : []), ...(q.f0 ? (['f0Hint'] as const) : []), ...(q.n ? (['n'] as const) : [])]);
      setSetup((prev) => ({
        ...prev,
        fs: q.fs ?? prev.fs,
        f0Hint: q.f0 ?? prev.f0Hint,
        n: q.n ? Math.min(prev.n, Math.max(16, Math.round(q.n))) : prev.n,
      }));
    }
    // A trace from the plotter (O1b, O1d-1): the send stored in IndexedDB under the URL's id when the plotter opened
    // this tab, then the channel, on which an FFT tab already open receives every later send
    // (lib/waveforms/fftChannel.ts). O1e: both are taken by the analysis worker, so the clone of a large send is undone
    // there and the page gets its own copy moved to it; without a worker the page takes them itself. Each send adds a
    // dataset.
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

  const activeDs = useMemo(
    () => datasets.find((d) => d.id === activeId) ?? datasets[0],
    [datasets, activeId],
  );

  // Run analysis whenever active dataset, signal, or setup changes (Worker-backed for large N)
  const reqIdRef = useRef(0);
  /** An analysis of the setup in use is running (the "Coherent setup…" panel shows the wait). */
  const [analysing, setAnalysing] = useState(false);
  useEffect(() => {
    if (!activeDs) return;
    const reqId = ++reqIdRef.current;
    let cancelled = false;
    setAnalysing(true);
    // O3c: "Computing the Welch spectrum of C3" with its segments (or the FFT's stages), share and time left; shown
    // only past 150 ms (lib/fft/waits.ts). A newer setup ends it (the worker then runs the new one after it).
    const wait = fftWaits.begin({ kind: 'analysis', name: activeDs.name, model: setup.estimator, samples: Math.min(setup.n, activeDs.rows) });
    const pl = plotRef.current;
    const hint = { unit: pl.yUnit, scale: pl.scale, log: pl.log, columns: Math.max(1, Math.min(16384, Math.round(plotColsRef.current))) };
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
  }, [activeDs, signal, setup]);

  const activateDataset = useCallback((ds: ParsedDataset, presetId: BuiltinPresetId | null = null) => {
    setActiveId(ds.id);
    setActivePresetId(presetId);
    setSignal(defaultSignalFor(ds));
    enterDataset(ds);
    setParseError(null);
  }, [enterDataset]);

  const handleLoadPreset = useCallback(
    (id: BuiltinPresetId) => {
      const existing = datasets.find((d) => d.id === `preset-${id}`);
      if (existing) {
        activateDataset(existing, id);
        return;
      }
      const ds = generateBuiltinPreset(id);
      setDatasets((prev) => [...prev, ds]);
      setCompareIds((prev) => (prev.includes(ds.id) ? prev : [...prev, ds.id]));
      activateDataset(ds, id);
    },
    [datasets, activateDataset],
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
      if (parsed.length > 0) {
        setDatasets((prev) => [...prev, ...parsed]);
        setCompareIds((prev) => [...prev, ...parsed.map((d) => d.id)]);
        activateDataset(parsed[0], null);
      }
    },
    [activateDataset],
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
            setDatasets((prev) => [...prev, ds]);
            setCompareIds((prev) => [...prev, ds.id]);
            activateDataset(ds, null);
          },
          (err) => {
            const p = readProblem(err, name);
            setReadProblems([{ ...p, retry: p.fixes.length > 0 ? (id) => read({ ...fix, ...fixFor(id) }) : undefined }]);
          },
        );
      };
      read();
    },
    [activateDataset, t],
  );

  const handleSelectDataset = useCallback(
    (id: string) => {
      const ds = datasets.find((d) => d.id === id);
      if (!ds) return;
      const pid = id.startsWith('preset-') ? (id.slice('preset-'.length) as BuiltinPresetId) : null;
      activateDataset(ds, pid);
    },
    [datasets, activateDataset],
  );

  const handleRemoveDataset = useCallback(
    (id: string) => {
      setDatasets((prev) => {
        const next = prev.filter((d) => d.id !== id);
        if (next.length === 0) return prev;
        if (id === activeId) {
          const fallback = next[0];
          setActiveId(fallback.id);
          setSignal(defaultSignalFor(fallback));
          enterDataset(fallback);
        }
        return next;
      });
      setCompareIds((prev) => prev.filter((cid) => cid !== id));
    },
    [activeId, enterDataset],
  );

  const handleToggleCompare = useCallback((id: string) => {
    setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const handleSnapIntegerCycles = useCallback(() => {
    if (!result || !activeDs) return;
    const f0 = result.tone.refinedFreqHz;
    if (!Number.isFinite(f0) || f0 <= 0) return;
    const cyclesFloat = (f0 * setup.n) / setup.fs;
    const targetCycles = Math.max(1, Math.round(cyclesFloat));
    const idealN = Math.round((targetCycles * setup.fs) / f0);
    const clampedN = Math.max(16, Math.min(activeDs.rows - setup.start, idealN));
    changeSetup({ ...setupRef.current, n: clampedN });
  }, [result, activeDs, setup.n, setup.fs, setup.start, changeSetup]);

  // "Coherent setup…" (BL227): the setup when the panel opened, restored by Cancel; each choice is used at once.
  const [coherentFrom, setCoherentFrom] = useState<Setup | null>(null);
  const openCoherent = useCallback(() => setCoherentFrom((prev) => prev ?? setup), [setup]);
  const applyCoherentN = useCallback(
    (n: number) => {
      own(['estimator', 'n', 'window']);
      setFollowed((f) => ({ fs: f.fs }));
      setSetup((prev) => ({ ...prev, estimator: 'dft', n, window: 'auto' }));
    },
    [own],
  );
  const cancelCoherent = useCallback(() => {
    if (coherentFrom) setSetup(coherentFrom);
    setCoherentFrom(null);
  }, [coherentFrom]);
  const doneCoherent = useCallback(() => setCoherentFrom(null), []);

  const handleCopySettingsLink = useCallback(async () => {
    try {
      const hash = encodeSettingsHash({
        v: 1,
        setup,
        yUnit,
        scale,
        xScale,
        plotTheme,
      });
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      window.history.replaceState(null, '', hash);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      }
      return true;
    } catch {
      return false;
    }
  }, [setup, yUnit, scale, xScale, plotTheme]);

  const handleSaveUserPreset = useCallback(
    (name: string) => {
      const next = saveUserPreset(name, { v: 1, setup, yUnit, scale, xScale, plotTheme });
      setSavedPresets(next);
    },
    [setup, yUnit, scale, xScale, plotTheme],
  );

  // A saved setup chosen explicitly restores everything it holds (D18), checked on loading (E38).
  const handleLoadUserPreset = useCallback((preset: SavedUserPreset) => {
    own(Object.keys(preset.settings.setup) as (keyof Setup)[]);
    setFollowed({});
    setSetup((prev) => ({ ...prev, ...preset.settings.setup }));
    if (preset.settings.yUnit) setYUnit(preset.settings.yUnit);
    if (preset.settings.scale) setScale(preset.settings.scale);
    if (preset.settings.xScale) setXScale(preset.settings.xScale);
    if (preset.settings.plotTheme) setPlotTheme(preset.settings.plotTheme);
    setPresetNote(
      preset.dropped && preset.dropped.length > 0
        ? t('fft.preset.dropped', { name: preset.name, fields: preset.dropped.join(', ') })
        : null,
    );
  }, [own, t]);

  const handleDeleteUserPreset = useCallback((id: string) => {
    setSavedPresets(deleteUserPreset(id));
  }, []);

  // Multi-dataset comparison results (computed lazily when Compare workspace is open). P1a: each through the analysis
  // client as its own panel (in the worker when large: the page may hold only a dataset's metadata, D13).
  const [compareOthers, setCompareOthers] = useState<ReadonlyMap<ParsedDataset, AnalysisResult>>(new Map());
  const compareRunning = useRef(new Set<ParsedDataset>());
  useEffect(() => {
    if (workspace !== 'compare') return;
    const selected = datasets.filter((d) => compareIds.includes(d.id) && d.id !== activeId && !compareOthers.has(d) && !compareRunning.current.has(d));
    for (const ds of selected) {
      compareRunning.current.add(ds);
      runAnalysisAsync(ds, defaultSignalFor(ds), defaultSetupFor(ds), undefined, comparePanel(ds))
        .then((r) => setCompareOthers((m) => new Map(m).set(ds, r)))
        .catch(() => undefined)
        .finally(() => compareRunning.current.delete(ds));
    }
  }, [workspace, datasets, compareIds, activeId, compareOthers]);
  const compareResults = useMemo(() => {
    if (workspace !== 'compare') return { results: [] as AnalysisResult[], panels: [] as string[] };
    const selected = datasets.filter((d) => compareIds.includes(d.id));
    const results: AnalysisResult[] = [];
    const panels: string[] = [];
    for (const ds of selected) {
      const r = ds.id === activeId ? result : compareOthers.get(ds);
      if (!r) continue;
      results.push(r);
      panels.push(ds.id === activeId ? 'main' : comparePanel(ds));
    }
    return { results, panels };
  }, [workspace, datasets, compareIds, activeId, result, compareOthers]);

  // P1a (D13): a dataset no longer listed is let go by the worker and the page core; E37: the page is told when the
  // worker stops.
  const listedRef = useRef<ParsedDataset[]>(datasets);
  useEffect(() => {
    const now = new Set(datasets);
    for (const ds of listedRef.current) if (!now.has(ds)) dropDataset(ds);
    listedRef.current = datasets;
  }, [datasets]);
  // P1b (E37): when the worker stops, the datasets only it held are taken off the list and named in a notice with a
  // way to open them again; the rest stay and run on the page.
  const [lost, setLost] = useState<{ files: string[]; sent: number } | null>(null);
  const reopenRef = useRef<HTMLInputElement>(null);
  // P2: also when the worker stops while idle (no job lost), which left a file only it held on the list, unusable.
  useEffect(() => onWorkerLost(() => {
    const gone = datasetsRef.current.filter((d) => heldOnlyByWorker(d));
    if (gone.length === 0) return;
    const goneSet = new Set(gone);
    setLost({ files: gone.filter((d) => !d.id.startsWith('handoff-')).map((d) => d.name), sent: gone.filter((d) => d.id.startsWith('handoff-')).length });
    setDatasets((prev) => {
      const next = prev.filter((d) => !goneSet.has(d));
      return next.length > 0 ? next : [generateBuiltinPreset('adc-12bit')];
    });
    setCompareIds((prev) => prev.filter((id) => !gone.some((d) => d.id === id)));
    const active = datasetsRef.current.find((d) => d.id === activeIdRef.current);
    if (active && goneSet.has(active)) {
      const rest = datasetsRef.current.filter((d) => !goneSet.has(d));
      if (rest.length > 0) activateRef.current?.(rest[0]);
    }
  }), []);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const activateRef = useRef<((ds: ParsedDataset) => void) | null>(null);
  activateRef.current = activateDataset;

  const handleAddPresetToCompare = useCallback(
    (id: BuiltinPresetId) => {
      const existing = datasets.find((d) => d.id === `preset-${id}`);
      if (existing) {
        setCompareIds((prev) => (prev.includes(existing.id) ? prev : [...prev, existing.id]));
        return;
      }
      const ds = generateBuiltinPreset(id);
      setDatasets((prev) => [...prev, ds]);
      setCompareIds((prev) => (prev.includes(ds.id) ? prev : [...prev, ds.id]));
    },
    [datasets],
  );

  // data-* on the shell: the analysis shown, for the harness (O1d-1: a received record against the same file opened here).
  return (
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
      data-analysing={analysing ? '1' : '0'}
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
            {t('fft.wait.dismiss')}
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
      {coherentFrom && activeDs && result && workspace === 'analyzer' && (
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
              activeId={activeId}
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
              onChangeSignal={setSignal}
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
            <PlotStage
              columnsRef={plotColsRef}
              result={result}
              plotTab={plotTab}
              yUnit={yUnit}
              scale={scale}
              onChangeScale={setScale}
              xScale={xScale}
              plotTheme={plotTheme}
              showMarkers={showMarkers}
              showIdealFloor={showIdealFloor}
              showNoiseFloor={showNoiseFloor}
              onChangePlotTab={setPlotTab}
              onChangeYUnit={setYUnit}
              onChangeXScale={setXScale}
              onChangePlotTheme={setPlotTheme}
              onToggleMarkers={() => setShowMarkers((v) => !v)}
              onToggleIdealFloor={() => setShowIdealFloor((v) => !v)}
              onToggleNoiseFloor={() => setShowNoiseFloor((v) => !v)}
              windowView={windowView}
              windowCompare={windowCompare}
              windowed={windowed}
              windowAtF0={windowAtF0}
              onChangeWindowView={setWindowView}
              onChangeWindowCompare={setWindowCompare}
              onToggleWindowed={() => setWindowed((v) => !v)}
              onToggleWindowAtF0={() => setWindowAtF0((v) => !v)}
              references={references}
              onOpenCoherent={openCoherent}
            />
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
        <CompareWorkspace
          results={compareResults.results}
          panels={compareResults.panels}
          yUnit={yUnit}
          xScale={xScale}
          plotTheme={plotTheme}
          onChangeXScale={setXScale}
          onAddPresetToCompare={handleAddPresetToCompare}
        />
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
  );
}
