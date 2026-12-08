// U1b: the FFT page's parts that read the plot choices from the store, so a plot choice re-renders only them (P48), and
// the notes above the workbench.
import { memo, useCallback } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { AnalysisResult, PlotTabId, PlotThemeId, ResolvedWindowKind, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import type { BuiltinPresetId } from '../../lib/fft/data/presets';
import type { PlotChoices } from '../../lib/fft/state/doc';
import { selectPlot, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import PlotStage, { type PlotHosts } from './PlotStage';
import { CompareWorkspace } from './lazy';
import styles from '../../styles/Fft.module.css';

interface PlotSlotProps {
  store: FftStore;
  result: AnalysisResult;
  columnsRef: { current: number };
  references: BibEntry[];
  onOpenCoherent: () => void;
  /** U1c-1: the studio shell's places for the plot's tabs, tiles, readout and exports (Undo and Redo are its own). */
  hosts?: PlotHosts;
}

/** PlotStage with the plot choices from the store: a plot choice re-renders only this (P48). */
export const PlotSlot = memo(function PlotSlot({ store, result, columnsRef, references, onOpenCoherent, hosts }: PlotSlotProps) {
  const p = useFftStore(store, selectPlot);
  const set = useCallback((patch: Partial<PlotChoices>) => store.dispatch({ type: 'plot', patch }), [store]);
  const flip = (k: 'showMarkers' | 'showIdealFloor' | 'showNoiseFloor' | 'windowed' | 'windowAtF0') => () => set({ [k]: !store.getState().history.present.plot[k] });
  return (
    <PlotStage
      columnsRef={columnsRef}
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
      windowView={p.windowView}
      windowCompare={p.windowCompare}
      windowed={p.windowed}
      windowAtF0={p.windowAtF0}
      onChangeWindowView={(windowView) => set({ windowView })}
      onChangeWindowCompare={(windowCompare: ResolvedWindowKind | null) => set({ windowCompare })}
      onToggleWindowed={flip('windowed')}
      onToggleWindowAtF0={flip('windowAtF0')}
      references={references}
      onOpenCoherent={onOpenCoherent}
      hosts={hosts}
    />
  );
});

/** Compare with the plot choices from the store. */
export function CompareSlot({ store, results, panels, onAdd }: { store: FftStore; results: AnalysisResult[]; panels: string[]; onAdd: (id: BuiltinPresetId) => void }) {
  const p = useFftStore(store, selectPlot);
  return (
    <CompareWorkspace
      results={results}
      panels={panels}
      yUnit={p.yUnit}
      xScale={p.xScale}
      plotTheme={p.theme}
      onChangeXScale={(xScale) => store.dispatch({ type: 'plot', patch: { xScale } })}
      onAddPresetToCompare={onAdd}
    />
  );
}

/** A note above the workbench with a way to dismiss it. */
export function Note({ id, text, onDismiss, dismiss }: { id: string; text: string; onDismiss: () => void; dismiss: string }) {
  return (
    <div className={styles.receivedBanner} role="status" data-testid={id}>
      {text}{' '}
      <button type="button" className={styles.btn} onClick={onDismiss}>
        {dismiss}
      </button>
    </div>
  );
}
