// FFT & Spectrum Analyzer page: one store (U1a, U1b) and its consumers, composed into the studio shell (U1c). U1c-2c
// (P48): the samples, the start, opening data, the plotter's sends, the analysis, Snap and Coherent setup and the
// saved setups are hooks and components of their own (./useFft*.ts, ./useCoherent.tsx, ./useSavedSetups.ts); this
// file reads only the datasets and the signal's kind from the store and holds the result and the notes. U1c-3a (D22):
// Compare is the dock's Compare tab and overlays on the one plot, no longer a workspace. U1c-3b (D22): the examples are
// in the Datasets section only and Theory is a panel over the Results pane (TheoryDrawer), opened from the title bar and
// from each metric's "i"; the Analyzer is the only workspace.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { AnalysisResult, ParsedDataset } from '../../lib/fft/types';
import { generateBuiltinPreset } from '../../lib/fft/data/presets';
import { defaultDoc } from '../../lib/fft/state/doc';
import { applyDocAction, createFftState, createFftStore, type FftState } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { analysisSummary } from '../../lib/fft/layout';
import SetupPanel from './setup/SetupPanel';
import { expandSetupSection } from './setup/Section';
import { flashWhen } from './flashRow';
import ResultsAndChecks from './ResultsAndChecks';
import { FftStoreContext } from './fftStore';
import { CompareSlot, Note, PlotSlot } from './slots';
import CursorReadout from './CursorReadout';
import MarkersTab from './MarkersTab';
import { presetMeta, useKeptFiles } from './session';
import { useI18n } from '../../lib/ui/i18n';
import TheoryDrawer from './TheoryDrawer';
import { FftWaitBar } from './FftWait';
import FftShell from './FftShell';
import { LostNotice } from './FftNotes';
import { useFftData, useWorkerLost } from './useFftData';
import { useFftSession } from './useFftSession';
import { useSavedSetups } from './useSavedSetups';
import { useFftOpen } from './useFftOpen';
import { useFftReceive } from './useFftReceive';
import { preloadSceneWhenIdle } from './useScene';
import { HeadlineStrip, preloadHeadlineStrip, StripSlot } from './lazy';
import { AnalysisRunner, useCompareResults } from './useFftAnalysis';
import type { DockHost } from './dock';
import { CoherentOverlay, useCoherent } from './useCoherent';
import { useCommitCount } from './commitCount';
import { loadStrip } from '../../lib/fft/strip';
import styles from '../../styles/Fft.module.css';

export interface FftToolProps {
  /** For the Theory panel's citations (getStaticProps, pages/fft/main.tsx). */
  references: BibEntry[];
}

/** The first state: the 12-bit ADC example open, its setup and signal (D18), no history; U4d-1: the visitor's strip. */
function initialState(ds: ParsedDataset): FftState {
  const doc = { ...defaultDoc(), strip: loadStrip(typeof localStorage === 'undefined' ? null : localStorage) };
  return createFftState({ doc: applyDocAction(doc, { type: 'openDataset', meta: presetMeta(ds, 'adc-12bit') }) });
}

const NO_METRICS: AnalysisResult['metrics'] = [];
const selectKind = (s: FftState) => s.history.present.signal.kind;
const selectCompareOn = (s: FftState) => s.history.present.plot.compare;
const selectStripCollapsed = (s: FftState) => !!s.history.present.strip.collapsed;
const selectStripRef = (s: FftState) => !!s.history.present.strip.reference;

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
  useEffect(() => {
    preloadHeadlineStrip();
    return preloadSceneWhenIdle();
  }, []);
  const initialDs = useMemo(() => generateBuiltinPreset('adc-12bit'), []);
  const store = useMemo(() => createFftStore(initialState(initialDs)), [initialDs]);
  const kind = useFftStore(store, selectKind);
  const compareOn = useFftStore(store, selectCompareOn);
  const stripCollapsed = useFftStore(store, selectStripCollapsed);
  // U4d-2b: a strip with a reference dataset wants the other datasets analysed, as Compare does.
  const stripRef = useFftStore(store, selectStripRef);
  // U1c-3a: the dock as the shell last gave it, so an old session or link in Compare opens its tab.
  const dockRef = useRef<DockHost | undefined>(undefined);
  const onOpenCompare = useCallback(() => dockRef.current?.show('compare'), []);
  // U1c-3b: the Theory panel (null while closed): the metric whose part it shows (or null, the top) and a count that
  // changes on every opening; what opened it gets the focus back when it closes.
  const [theory, setTheory] = useState<{ at: string | null; nonce: number } | null>(null);
  const [theoryWide, setTheoryWide] = useState(false);
  const theoryOpener = useRef<HTMLElement | null>(null);
  const theoryCount = useRef(0);
  const openTheory = useCallback((at: string | null, opener: HTMLElement | null) => {
    theoryOpener.current = opener;
    setTheory({ at, nonce: ++theoryCount.current });
  }, []);
  const closeTheory = useCallback(() => {
    setTheory(null);
    const o = theoryOpener.current;
    theoryOpener.current = null;
    if (o?.isConnected) o.focus();
  }, []);
  const onOpenTheory = useCallback(() => openTheory(null, null), [openTheory]);
  const { dataRef, keep, bump, listNow, datasets, activeDs, compareIds } = useFftData(store, initialDs);
  const { kv, remember, notKept, setNotKept, storageFull, setStorageFull } = useKeptFiles(store);
  const presets = useSavedSetups(store, t);
  const { ready, restored, saved, sessionNote, setSessionNote, linkNote, setLinkNote } = useFftSession({
    store, dataRef, bump, initialDs, kv, setStorageFull, onOpenCompare, onOpenTheory, t,
  });
  const open = useFftOpen({ store, dataRef, keep, remember, restored, t });
  const { received, sends } = useFftReceive({ store, restored, listNow, keep, remember, setParseError: open.setParseError, t });

  // P31 (P1b): the example is analysed once, in the worker, after the page has started and the saved session is back.
  const [result, setResult] = useState<AnalysisResult | null>(null);
  /** An analysis of the setup in use is running (the "Coherent setup…" panel shows the wait). */
  const [analysing, setAnalysing] = useState(false);
  // P1b: the plot the result is shown in, so the worker posts its reduced series with the result.

  const coh = useCoherent(store, result, activeDs);
  const activeId = activeDs?.id ?? null;
  // U1c-3a: the other datasets are analysed while the overlays are on or the Compare dock tab is seen.
  const [compareSeen, setCompareSeen] = useState(false);
  const compare = useCompareResults(compareOn || compareSeen || stripRef, datasets, compareIds, activeId, result);
  const { lost, setLost } = useWorkerLost(store, listNow, keep);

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
          {linkNote && <Note id="fft-link-note" text={linkNote} onDismiss={() => setLinkNote(null)} dismiss={dismiss} />}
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
        </>
      }
      regions={(hosts) => {
        dockRef.current = hosts.dock;
        return {
        left: (
          <SetupPanel
            datasets={datasets}
            dataset={activeDs}
            result={result}
            parseError={open.parseError}
            readProblems={open.readProblems}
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
            {result && (
              <StripSlot collapsed={stripCollapsed}>
                <HeadlineStrip store={store} result={result} hosts={hosts} rows={compare.rows} />
              </StripSlot>
            )}
            {result ? (
              <PlotSlot store={store} result={result} references={references} hosts={hosts} overlays={compare.overlays} />
            ) : (
              <div className={styles.firstWait} aria-busy="true" data-testid="fft-first">
                {t('fft.wait.first')}
              </div>
            )}
            <CompareSlot dock={hosts.dock} rows={compare.rows} onSeen={setCompareSeen} />
            {result && <CursorReadout store={store} result={result} readout={hosts.readout} dock={hosts.dock} />}
            {result && <MarkersTab store={store} result={result} readout={hosts.readout} dock={hosts.dock} />}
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
      theoryOpen={theory !== null}
      onTheory={(opener) => (theory ? closeTheory() : openTheory(null, opener))}
      panel={
        theory && (
          <TheoryDrawer
            references={references}
            metrics={result?.metrics ?? NO_METRICS}
            at={theory.at}
            nonce={theory.nonce}
            wide={theoryWide}
            onWide={setTheoryWide}
            onClose={closeTheory}
          />
        )
      }
    />
    </FftStoreContext.Provider>
  );
}
