// FFT & Spectrum Analyzer page: one store (U1a, U1b) and its consumers, composed into the studio shell (U1c). U1c-2c
// (P48): the samples, the start, opening data, the plotter's sends, the analysis, Snap and Coherent setup and the
// saved setups are hooks and components of their own (./useFft*.ts, ./useCoherent.tsx, ./useSavedSetups.ts); this
// file reads only the datasets and the signal's kind from the store and holds the result and the notes. U1c-3a (D22):
// Compare is the dock's Compare tab and overlays on the one plot, no longer a workspace.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { AnalysisResult, ParsedDataset } from '../../lib/fft/types';
import { BUILTIN_PRESETS, generateBuiltinPreset, type BuiltinPresetId } from '../../lib/fft/data/presets';
import { defaultDoc, type FftWorkspace } from '../../lib/fft/state/doc';
import { applyDocAction, createFftState, createFftStore, type FftState } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { analysisSummary } from '../../lib/fft/layout';
import SetupPanel from './setup/SetupPanel';
import ResultsAndChecks from './ResultsAndChecks';
import { FftStoreContext } from './fftStore';
import { CompareSlot, Note, PlotSlot } from './slots';
import { presetMeta, useKeptFiles } from './session';
import { useI18n } from '../../lib/ui/i18n';
import type { ExampleCardItem } from '../UI/ExamplesGallery';
import { ExamplesGallery, TheoryWorkspace } from './lazy';
import { FftWaitBar } from './FftWait';
import FftShell from './FftShell';
import { LostNotice } from './FftNotes';
import { useFftData, useWorkerLost } from './useFftData';
import { useFftSession } from './useFftSession';
import { useSavedSetups } from './useSavedSetups';
import { useFftOpen } from './useFftOpen';
import { useFftReceive } from './useFftReceive';
import { AnalysisRunner, useCompareResults } from './useFftAnalysis';
import type { DockHost } from './dock';
import { CoherentOverlay, useCoherent } from './useCoherent';
import styles from '../../styles/Fft.module.css';

export type FftWorkspaceId = FftWorkspace;

export interface FftToolProps {
  workspace: FftWorkspaceId;
  onWorkspaceChange: (ws: FftWorkspaceId) => void;
  references: BibEntry[];
}

/** The first state: the 12-bit ADC example open, its setup and signal (D18), no history. */
function initialState(ds: ParsedDataset): FftState {
  return createFftState({ doc: applyDocAction(defaultDoc(), { type: 'openDataset', meta: presetMeta(ds, 'adc-12bit') }) });
}

const selectKind = (s: FftState) => s.history.present.signal.kind;
const selectCompareOn = (s: FftState) => s.history.present.plot.compare;

export default function FftTool({ workspace, onWorkspaceChange, references }: FftToolProps) {
  const { t } = useI18n();
  const initialDs = useMemo(() => generateBuiltinPreset('adc-12bit'), []);
  const store = useMemo(() => createFftStore(initialState(initialDs)), [initialDs]);
  const kind = useFftStore(store, selectKind);
  const compareOn = useFftStore(store, selectCompareOn);
  // U1c-3a: the dock as the shell last gave it, so an old session or link in Compare opens its tab.
  const dockRef = useRef<DockHost | undefined>(undefined);
  const onOpenCompare = useCallback(() => dockRef.current?.show('compare'), []);
  const { dataRef, keep, bump, listNow, datasets, activeDs, compareIds } = useFftData(store, initialDs);
  const { kv, remember, notKept, setNotKept, storageFull, setStorageFull } = useKeptFiles(store);
  const presets = useSavedSetups(store, t);
  const { ready, restored, saved, sessionNote, setSessionNote, linkNote, setLinkNote } = useFftSession({
    store, dataRef, bump, initialDs, kv, setStorageFull, workspace, onWorkspaceChange, onOpenCompare, t,
  });
  const open = useFftOpen({ store, dataRef, keep, remember, restored, t });
  const { received, sends } = useFftReceive({ store, restored, listNow, keep, remember, setParseError: open.setParseError, t });

  // P31 (P1b): the example is analysed once, in the worker, after the page has started and the saved session is back.
  const [result, setResult] = useState<AnalysisResult | null>(null);
  /** An analysis of the setup in use is running (the "Coherent setup…" panel shows the wait). */
  const [analysing, setAnalysing] = useState(false);
  // P1b: the plot the result is shown in, so the worker posts its reduced series with the result.
  const plotColsRef = useRef(760);

  const coh = useCoherent(store, result, activeDs);
  const activeId = activeDs?.id ?? null;
  // U1c-3a: the other datasets are analysed while the overlays are on or the Compare dock tab is seen.
  const [compareSeen, setCompareSeen] = useState(false);
  const compare = useCompareResults(workspace === 'analyzer' && (compareOn || compareSeen), datasets, compareIds, activeId, result);
  const { lost, setLost } = useWorkerLost(store, listNow, keep);

  const dismiss = t('fft.wait.dismiss');
  // data-* on the shell: the analysis shown, for the harness (O1d-1: a received record against the same file opened here).
  const shellData = {
    result: result?.datasetName ?? '',
    full: result?.timePlot.fullCount,
    'tone-hz': result?.tone.refinedFreqHz,
    'tone-dbv': result?.tone.dbv,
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
    <AnalysisRunner store={store} dataset={activeDs} ready={ready} columnsRef={plotColsRef} onResult={setResult} onAnalysing={setAnalysing} />
    <FftShell
      workspace={workspace}
      onWorkspaceChange={onWorkspaceChange}
      dataset={activeDs?.name}
      data={shellData}
      onPointerDownCapture={coh.onPointerDownCapture}
      summary={result ? analysisSummary(result.conditions, result.tone, t as (k: string, p?: Record<string, string | number>) => string) : null}
      received={workspace === 'analyzer' ? received : null}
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
          {coh.coherentOpen && activeDs && result && workspace === 'analyzer' && (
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
            {result ? (
              <PlotSlot store={store} result={result} columnsRef={plotColsRef} references={references} hosts={hosts} overlays={compare.overlays} />
            ) : (
              <div className={styles.firstWait} aria-busy="true" data-testid="fft-first">
                {t('fft.wait.first')}
              </div>
            )}
            <CompareSlot dock={hosts.dock} rows={compare.rows} onSeen={setCompareSeen} />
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
            onOpenCoherent={coh.openCoherent}
          />
        ) : null,
        };
      }}
      page={
        workspace === 'examples' ? (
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
              open.onLoadPreset(id);
              onWorkspaceChange('analyzer');
            }}
          />
        ) : workspace === 'theory' ? (
          <TheoryWorkspace references={references} />
        ) : null
      }
    />
    </FftStoreContext.Provider>
  );
}
