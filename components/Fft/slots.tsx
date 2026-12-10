// U1b: the FFT page's parts that read the plot choices from the store, so a plot choice re-renders only them (P48), and
// the notes above the workbench.
import { memo, useCallback, useEffect } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { AnalysisResult, PlotTabId, PlotThemeId, ResolvedWindowKind, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import type { PlotChoices } from '../../lib/fft/state/doc';
import { selectPlot, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import PlotStage, { type PlotHosts } from './PlotStage';
import type { CompareOverlays, CompareRow } from './useFftAnalysis';
import type { DockHost } from './dock';
import { CompareDock } from './lazy';
import { into } from './portal';
import { loadScene } from './useScene';
import styles from '../../styles/Fft.module.css';

interface PlotSlotProps {
  store: FftStore;
  result: AnalysisResult;
  references: BibEntry[];
  /** U1c-1: the studio shell's places for the plot's tabs, readout, exports and the dock (Undo and Redo are its own). */
  hosts?: PlotHosts;
  /** U1c-3a: the Compare overlays, drawn while the plot choice `compare` is on. */
  overlays?: CompareOverlays;
}

/** PlotStage with the plot choices from the store: a plot choice re-renders only this (P48). */
export const PlotSlot = memo(function PlotSlot({ store, result, references, hosts, overlays }: PlotSlotProps) {
  const p = useFftStore(store, selectPlot);
  const set = useCallback((patch: Partial<PlotChoices>) => store.dispatch({ type: 'plot', patch }), [store]);
  // U8c-2: Show ▾ "Reset label places" while a callout is moved on Spectrum or Integrated noise (one entry, both tabs).
  // The document has no `labels` when none is moved (doc.ts `filterLabels`, `sanitizeLabels`).
  const moved = useFftStore(store, (s) => !!s.history.present.labels);
  const flip = (k: 'showMarkers' | 'showIdealFloor' | 'showNoiseFloor' | 'windowed' | 'windowAtF0') => () => set({ [k]: !store.getState().history.present.plot[k] });
  return (
    <PlotStage
      result={result}
      plotTab={p.tab}
      yUnit={p.yUnit}
      scale={p.scale}
      onChangeScale={(scale: SpectrumScale) => set({ scale })}
      xScale={p.xScale}
      plotTheme={p.theme}
      showMarkers={p.showMarkers}
      showIdealFloor={p.showIdealFloor}
      showNoiseFloor={p.showNoiseFloor}
      onChangePlotTab={(tab: PlotTabId) => set({ tab })}
      onChangeYUnit={(yUnit: YAxisUnit) => set({ yUnit })}
      onChangeXScale={(xScale) => set({ xScale })}
      onChangePlotTheme={(theme: PlotThemeId) => set({ theme })}
      onToggleMarkers={flip('showMarkers')}
      onToggleIdealFloor={flip('showIdealFloor')}
      onToggleNoiseFloor={flip('showNoiseFloor')}
      labelsMoved={moved}
      onResetLabels={() => void loadScene().then((m) => store.dispatch(m.labelEdit({ type: 'labels', label: { key: 'fft.undo.labelsReset' } })))}
      windowView={p.windowView}
      windowCompare={p.windowCompare}
      windowed={p.windowed}
      windowAtF0={p.windowAtF0}
      onChangeWindowView={(windowView) => set({ windowView })}
      onChangeWindowCompare={(windowCompare: ResolvedWindowKind | null) => set({ windowCompare })}
      onToggleWindowed={flip('windowed')}
      onToggleWindowAtF0={flip('windowAtF0')}
      references={references}
      hosts={hosts}
      overlays={p.compare ? overlays : undefined}
    />
  );
});

/**
 * U1c-3a: the Compare dock tab's place. Says whether the tab is seen (its rows are then analysed) and, while it is,
 * puts the lazily loaded CompareDock into the dock.
 */
export function CompareSlot({ dock, rows, onSeen }: { dock: DockHost | undefined; rows: CompareRow[]; onSeen: (seen: boolean) => void }) {
  const seen = !!dock?.shown && dock.tab === 'compare';
  useEffect(() => onSeen(seen), [seen, onSeen]);
  return seen && dock?.el ? into(dock.el, <CompareDock rows={rows} />) : null;
}

/** A note above the workbench with a way to dismiss it and (X2c-1) an action of its own. */
export function Note({ id, text, onDismiss, dismiss, action }: { id: string; text: string; onDismiss: () => void; dismiss: string; action?: { label: string; onClick: () => void; testId: string } }) {
  return (
    <div className={styles.receivedBanner} role="status" data-testid={id}>
      {text}{' '}
      {action && (
        <>
          <button type="button" className={styles.btn} onClick={action.onClick} data-testid={action.testId}>
            {action.label}
          </button>{' '}
        </>
      )}
      <button type="button" className={styles.btn} onClick={onDismiss}>
        {dismiss}
      </button>
    </div>
  );
}
