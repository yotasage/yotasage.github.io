// FFT & Spectrum Analyzer page: one store (U1a, U1b) and its consumers, composed into the studio shell (U1c). U1c-2c
// (P48): the samples, the start, opening data, the plotter's sends, the analysis, Snap and Coherent setup and the
// saved setups are hooks and components of their own (./useFft*.ts, ./useCoherent.tsx, ./useSavedSetups.ts); this
// file reads only the datasets and the signal's kind from the store and holds the result and the notes. U1c-3a (D22):
// Compare is the dock's Compare tab and overlays on the one plot, no longer a workspace. U1c-3b (D22): the examples are
// in the Datasets section only. U7 (D40): Theory is a tab in the title bar ("Analyzer · Theory") with a full-width view
// over the analyzer (./theoryTab.tsx, ./TheoryView.tsx), also opened from each metric's "i". X1b-1a (ux.md §6): the page
// starts with no dataset; with none (a first visit, or a session with nothing left) the stage shows the start screen
// (./start/StartScreen.tsx, lazy), which the title bar's Start button also shows over the work (Continue, Escape).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { AnalysisResult } from '../../lib/fft/types';
import { defaultDoc } from '../../lib/fft/state/doc';
import { createFftState, createFftStore, type FftState } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { analysisSummary } from '../../lib/fft/layout';
import SetupPanel from './setup/SetupPanel';
import { expandSetupSection } from './setup/Section';
import { PASTE_OPEN } from './setup/DatasetsSection';
import { flashWhen } from './flashRow';
import ResultsAndChecks from './ResultsAndChecks';
import { FftStoreContext } from './fftStore';
import { CompareSlot, Note, PlotSlot } from './slots';
import MarkersTab from './MarkersTab';
import { useKeptFiles } from './session';
import { referencedDatasetIds } from '../../lib/fft/state/history';
import { useI18n } from '../../lib/ui/i18n';
import { useTheoryTab } from './theoryTab';
import { FftWaitBar } from './FftWait';
import FftShell from './FftShell';
import { useFftData, useWorkerLost } from './useFftData';
import { useFftSession } from './useFftSession';
import { useSavedSetups } from './useSavedSetups';
import { useFftOpen } from './useFftOpen';
import { useOpenAnywhere } from './useOpenAnywhere';
import { keyAttrs, runKey, useFftKeys, useKeyActions, useMac } from './useFftKeys';
import { Y_UNITS } from './PlotToolbar';
import { OPEN_ACCEPT } from '../../lib/fft/data/accept';
import { useFftReceive } from './useFftReceive';
import { preloadSceneWhenIdle } from './useScene';
import { CursorReadout, fftCommands, HeadlineStrip, LostNotice, preloadFftCommands, preloadCursorReadout, preloadHeadlineStrip, preloadStartScreen, ReadErrorCard, StartScreen, StripSlot, TheoryView } from './lazy';
import { usePageCommands, type PageCommandGroup } from '../../lib/ui/commandPalette';
import { AnalysisRunner, useCompareResults } from './useFftAnalysis';
import type { DockHost } from './dock';
import { CoherentOverlay, useCoherent } from './useCoherent';
import { useCommitCount } from './commitCount';
import { loadStrip, toggleMeter } from '../../lib/fft/strip';
import { FFT_STORAGE_KEYS } from '../../lib/fft/state/session';
import type { BuiltinPresetId } from '../../lib/fft/data/presets';
import styles from '../../styles/Fft.module.css';

export interface FftToolProps {
  /** For the Theory's citations (getStaticProps, pages/fft/main.tsx). */
  references: BibEntry[];
}

/** The first state: no dataset (X1b-1a: the start screen), the default setup, no history; U4d-1: the visitor's strip. */
function initialState(): FftState {
  return createFftState({ doc: { ...defaultDoc(), strip: loadStrip(typeof localStorage === 'undefined' ? null : localStorage) } });
}

const NO_METRICS: AnalysisResult['metrics'] = [];
const selectKind = (s: FftState) => s.history.present.signal.kind;
const selectCompareOn = (s: FftState) => s.history.present.plot.compare;
const selectStripCollapsed = (s: FftState) => !!s.history.present.strip.collapsed;
const selectStripRef = (s: FftState) => !!s.history.present.strip.reference;

/** X1b-1a: a saved session to restore (else the page will be empty and the start screen's chunk is fetched at once). */
function hasSession(): boolean {
  try {
    return !!window.localStorage.getItem(FFT_STORAGE_KEYS.session);
  } catch {
    return false;
  }
}

/**
 * U4c-1 (P2, D37): the f₀ row's coherence line points at the coherence home: Data & Setup opens, the Record section
 * opens, and the home is scrolled to and flashed (as a chip's row, D35).
 */
function showCoherence(showSetup: () => void): void {
  showSetup();
  expandSetupSection('record');
  void flashWhen(() => document.querySelector<HTMLElement>('[data-testid=fft-coherence]'));
}

export default function FftTool({ references }: FftToolProps) {
  const { t } = useI18n();
  useCommitCount('FftTool');
  // U2a-3a: the plot's scene chunk, fetched when the page is idle after its first paint.
  // U4d-1: the headline strip's chunk is fetched at once (the first result draws it), the scene's when idle.
  // X1b-1a: the start screen's chunk at once when there is no session to restore.
  useEffect(() => {
    if (!hasSession()) preloadStartScreen();
    preloadHeadlineStrip();
    // R1a (B-JS): the cursors' readout is a chunk of its own, fetched at once.
    preloadCursorReadout();
    const palette = preloadFftCommands();
    const scene = preloadSceneWhenIdle();
    return () => (palette(), scene());
  }, []);
  const store = useMemo(() => createFftStore(initialState()), []);
  const kind = useFftStore(store, selectKind);
  const compareOn = useFftStore(store, selectCompareOn);
  const stripCollapsed = useFftStore(store, selectStripCollapsed);
  // U4d-2b: a strip with a reference dataset wants the other datasets analysed, as Compare does.
  const stripRef = useFftStore(store, selectStripRef);
  // U1c-3a: the dock as the shell last gave it, so an old session or link in Compare opens its tab.
  const dockRef = useRef<DockHost | undefined>(undefined);
  const onOpenCompare = useCallback(() => dockRef.current?.show('compare'), []);
  // U7 (D40): the Theory tab (null while the Analyzer shows): the metric whose part it shows (or null, the top).
  const { theory, open: openTheory, close: closeTheory, onOpenTheory, onTab } = useTheoryTab(store);
  const { dataRef, keep, bump, listNow, datasets, activeDs, compareIds } = useFftData(store);
  const { kv, remember, thumb, fixOf, notKept, setNotKept, storageFull, setStorageFull } = useKeptFiles(store);
  const presets = useSavedSetups(store, t, fixOf);
  const { ready, restored, saved, sessionNote, setSessionNote, linkNote, setLinkNote, pendingLink, linkOffer, linkAnyway, forgetLink, linkOpen, linkFix } = useFftSession({
    store, dataRef, bump, kv, setStorageFull, onOpenCompare, onOpenTheory, t,
  });
  const open = useFftOpen({ store, dataRef, keep, remember, restored, linkOpen, linkFix, t });
  const { received, sends } = useFftReceive({ store, restored, listNow, keep, remember, setParseError: open.setParseError, t });

  // P31 (P1b): the example is analysed once, in the worker, after the page has started and the saved session is back.
  const [result, setResult] = useState<AnalysisResult | null>(null);
  /** An analysis of the setup in use is running (the "Coherent setup…" panel shows the wait). */
  const [analysing, setAnalysing] = useState(false);
  // P1b: the plot the result is shown in, so the worker posts its reduced series with the result.

  const coh = useCoherent(store, result, activeDs);
  // X2b-1a: the page's one key router (lib/fft/keys.ts); the parts register their rows' actions.
  useFftKeys(store);
  // X2b-1b: 6 turns the meter view on or off, here on the first load so it answers before the strip's chunk is there.
  useKeyActions({ 'strip.meter': () => (result ? toggleMeter(store) : false) });
  const mac = useMac();
  const meterKeys = keyAttrs('strip.meter', mac);
  const activeId = activeDs?.id ?? null;
  // U1c-3a: the other datasets are analysed while the overlays are on or the Compare dock tab is seen.
  const [compareSeen, setCompareSeen] = useState(false);
  const compare = useCompareResults(compareOn || compareSeen || stripRef, datasets, compareIds, activeId, result);
  const { lost, setLost } = useWorkerLost(store, listNow);

  // X1b-1a: the start screen, on an empty page or asked for by the Start button over the work (no forced mode: Continue
  // or Escape goes back, and opening anything from it ends it).
  const [asked, setAsked] = useState(false);
  const empty = ready && datasets.length === 0;
  const startShown = empty || asked;
  useEffect(() => setAsked(false), [activeId]);
  useEffect(() => {
    if (datasets.length === 0) setResult(null);
  }, [datasets.length]);
  // X1b-1b: a file's first result gives its recent entry a thumbnail (once per file opened on this page).
  useEffect(() => {
    if (result && activeDs && result.datasetName === activeDs.name) thumb(activeDs.id, result);
  }, [result, activeDs, thumb]);
  const hostsRef = useRef<{ showSetup: () => void } | null>(null);
  const onContinue = useCallback(() => setAsked(false), []);
  const onStartExample = useCallback(async (id: BuiltinPresetId) => {
    await open.onLoadPreset(id);
    setAsked(false);
  }, [open]);
  const onStartFiles = useCallback((files: File[]) => void open.onUploadFiles(files), [open]);
  const startRecent = useMemo(
    () => ({ kv: () => kv().ready, keep: () => referencedDatasetIds(store.getState().history), onOpen: open.onOpenRecent }),
    [kv, store, open.onOpenRecent],
  );
  const onStartPaste = useCallback(() => {
    hostsRef.current?.showSetup();
    expandSetupSection('datasets');
    window.dispatchEvent(new Event(PASTE_OPEN));
  }, []);
  // X1b-2: drop anywhere (with its overlay), paste outside fields and Ctrl+O (the page's own file input).
  const dropRef = useRef<HTMLDivElement | null>(null);
  const pickRef = useRef<HTMLInputElement | null>(null);
  useOpenAnywhere(dropRef, pickRef, { onFiles: onStartFiles, onText: open.onPasteText });

  // X2b-2: the FFT's group in the site's palette (./fftCommands.ts, loaded when idle; nothing until then).
  usePageCommands(() => fftCommands()?.fftCommandGroup({
    t, mac, store, away: theory != null, result: !!result, onStart: () => setAsked(true), onExample: (id) => void onStartExample(id), onTab,
    onCopyLink: () => void presets.onCopySettingsLink(), run: runKey, yUnits: Y_UNITS, shown: result, dispatch: store.dispatch,
  }) as PageCommandGroup);

  const dismiss = t('fft.wait.dismiss');
  // data-* on the shell: the analysis shown, for the harness (O1d-1: a received record against the same file opened here).
  const shellData = {
    result: result?.datasetName ?? '',
    full: result?.timePlot.fullCount,
    'tone-hz': result?.tone.refinedFreqHz,
    'tone-dbv': result?.tone.dbv,
    'tone-bin': result?.tone.bin,
    'tone-f': result?.tone.freqHz,
    df: result?.spectrum.df,
    ms: result ? Math.round(result.computeMs) : undefined,
    kind,
    cm: result?.timePlot.cm ? '1' : '0',
    received: datasets.filter((d) => d.id.startsWith('handoff-')).length,
    sends,
    active: activeDs?.name ?? '',
    n: result?.setup.n,
    estimator: result?.setup.estimator,
    window: result?.setup.window,
    analysing: analysing || !ready ? '1' : '0',
    start: startShown ? '1' : '0',
  };
  return (
    <FftStoreContext.Provider value={store}>
    <AnalysisRunner store={store} dataset={activeDs} ready={ready} onResult={setResult} onAnalysing={setAnalysing} />
    <FftShell
      dataset={activeDs?.name}
      data={shellData}
      onPointerDownCapture={coh.onPointerDownCapture}
      summary={result ? analysisSummary(result.conditions, result.tone, t as (k: string, p?: Record<string, string | number>) => string) : null}
      received={received}
      saved={saved}
      notes={
        <>
          {lost && (
            <LostNotice
              lost={lost}
              onDismiss={() => setLost(null)}
              onFiles={(files) => {
                setLost(null);
                void open.onUploadFiles(files);
              }}
            />
          )}
          {sessionNote && <Note id="fft-session-note" text={sessionNote} onDismiss={() => setSessionNote(null)} dismiss={dismiss} />}
          {linkNote && (
            <Note
              id="fft-link-note"
              text={linkNote}
              onDismiss={() => setLinkNote(null)}
              dismiss={dismiss}
              action={linkOffer && activeDs ? { label: t('fft.link.anyway'), onClick: linkAnyway, testId: 'fft-link-anyway' } : undefined}
            />
          )}
          {notKept.length > 0 && (
            <Note id="fft-not-kept" text={t('fft.session.notKept', { list: notKept.join(', ') })} onDismiss={() => setNotKept([])} dismiss={dismiss} />
          )}
          {storageFull && <Note id="fft-storage-full" text={t('fft.session.full')} onDismiss={() => setStorageFull(false)} dismiss={dismiss} />}
        </>
      }
      overlays={
        <>
          {coh.coherentOpen && activeDs && result && (
            <CoherentOverlay
              store={store}
              dataset={activeDs}
              result={result}
              analysing={analysing}
              onApply={coh.applyCoherentN}
              onCancel={coh.cancelCoherent}
              onDone={coh.doneCoherent}
            />
          )}
          <FftWaitBar />
          <div ref={dropRef} className={styles.dropAll} hidden aria-hidden="true" data-testid="fft-drop-all">
            <p>{t('fft.shell.dropAll')}</p>
          </div>
          <input
            ref={pickRef}
            type="file"
            multiple
            accept={OPEN_ACCEPT}
            hidden
            data-testid="fft-open-file"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) onStartFiles(files);
            }}
          />
        </>
      }
      regions={(hosts) => {
        dockRef.current = hosts.dock;
        hostsRef.current = hosts;
        return {
        left: (
          <SetupPanel
            datasets={datasets}
            dataset={activeDs}
            result={result}
            parseError={open.parseError}
            onSelectDataset={open.onSelectDataset}
            onUploadFiles={open.onUploadFiles}
            onPasteText={open.onPasteText}
            onLoadPreset={open.onLoadPreset}
            onSnapIntegerCycles={coh.onSnap}
            onOpenCoherent={coh.openCoherent}
            presetNote={presets.presetNote}
            onDismissPresetNote={presets.dismissPresetNote}
          />
        ),
        stage: (
          <>
            {/* X1b-1a: the work under the start screen keeps its place and state, inert while the screen shows. */}
            <div className={styles.contents} inert={startShown || undefined} data-stage-work="">
            {result && (
              <StripSlot collapsed={stripCollapsed}>
                <HeadlineStrip store={store} result={result} hosts={hosts} rows={compare.rows} meterKeys={meterKeys} />
              </StripSlot>
            )}
            {result ? (
              <PlotSlot store={store} result={result} references={references} hosts={hosts} overlays={compare.overlays} />
            ) : datasets.length === 0 ? null : (
              <div className={styles.firstWait} aria-busy="true" data-testid="fft-first">
                {t('fft.wait.first')}
              </div>
            )}
            <CompareSlot dock={hosts.dock} rows={compare.rows} onSeen={setCompareSeen} />
            {result && <CursorReadout store={store} result={result} readout={hosts.readout} dock={hosts.dock} />}
            {result && <MarkersTab store={store} result={result} readout={hosts.readout} dock={hosts.dock} />}
            </div>
            {startShown && (
              <StartScreen
                session={empty ? null : (activeDs?.name ?? '')}
                onContinue={onContinue}
                onFiles={onStartFiles}
                onPaste={onStartPaste}
                onText={open.onPasteText}
                onExample={onStartExample}
                recent={startRecent}
                link={pendingLink}
                onForgetLink={forgetLink}
              />
            )}
            {/* X1c: a failed read, over the start screen or the plot (one home, whichever way the file came). */}
            {open.readProblems.length > 0 && <ReadErrorCard problems={open.readProblems} onDismiss={open.dismissProblems} />}
          </>
        ),
        right: result ? (
          <ResultsAndChecks
            result={result}
            savedPresets={presets.savedPresets}
            onCopySettingsLink={presets.onCopySettingsLink}
            onSaveUserPreset={presets.onSaveUserPreset}
            onLoadUserPreset={presets.onLoadUserPreset}
            onDeleteUserPreset={presets.onDeleteUserPreset}
            dock={hosts.dock}
            onShowCoherence={() => showCoherence(hosts.showSetup)}
            onSnap={coh.onSnap}
            onInfo={openTheory}
          />
        ) : null,
        };
      }}
      onTab={onTab}
      onStart={() => setAsked(true)}
      theory={theory && <TheoryView references={references} metrics={result?.metrics ?? NO_METRICS} theory={theory} onBack={closeTheory} />}
    />
    </FftStoreContext.Provider>
  );
}
