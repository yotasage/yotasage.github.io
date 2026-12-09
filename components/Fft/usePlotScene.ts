// U2b-2 (P49): the plot's scene, split from ./PlotStage. U2a-3a: what the plot shows, drawn through the plotter's scene
// (lib/fft/plot/scene.ts through ./useScene; every bin, the plotter's pyramid reduces), in the site's shade or the
// chosen look. U2b-1: the tab's stored view (the store's `view.limits`, outside undo) applied by `sceneWithView`, kept
// for a new result while it makes sense. U2b-2: the hidden series (`view.hidden`) and the page's own legend. U3c: the
// pinned markers (`view.pinned`), drawn by the figure. U8c (D42): the tab's moved callouts (`view.labels`), so a session
// file or a test store shows them and the exports draw them. U8d (D43): the document's notes (`view.notes`), likewise.
import { useCallback, useMemo, useRef } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { useTheme } from '../../lib/ui/theme';
import type { FftView, FigureWords, PinnedMark } from '../../lib/fft/plot/figureParts';
import type { PlotArea } from '../../lib/fft/plot/scene';
import type { LabelOffset, ViewLimits } from '../../lib/fft/state/doc';
import { marksOn } from '../../lib/fft/state/marks';
import type { FftState } from '../../lib/fft/state/store';
import type { SiteShade } from '../../lib/plotter/types';
import { useScene } from './useScene';
import { useFft } from './fftStore';
import type { PlotStageProps } from './plotStageTypes';

const NO_HIDDEN: string[] = [];
const selectHidden = (s: FftState) => s.view.hidden ?? NO_HIDDEN;
const selectMarkers = (s: FftState) => s.history.present.markers;
const selectGrid = (s: FftState) => s.history.present.binGrid;
// U8d (D43): the document's notes (the list itself; the figure picks the ones this view shows).
const selectNotes = (s: FftState) => s.history.present.notes;

/** U3c: a pinned marker's shown name: its own, or "M<n>" from its id. */
export const markerName = (m: { id: string; name?: string }): string => m.name ?? m.id.toUpperCase();

export function usePlotScene(props: PlotStageProps, canvasW: number, canvasH: number) {
  const { result, plotTab, yUnit, scale, xScale, plotTheme, showMarkers, showIdealFloor, showNoiseFloor, windowView, windowCompare, windowed, windowAtF0, overlays } = props;
  const { t } = useI18n();
  const compareSpec = useMemo(
    () => (windowCompare ? { kind: windowCompare, params: result.setup.windowParams } : null),
    [windowCompare, result.setup.windowParams],
  );
  const onSpectrum = plotTab === 'spectrum';
  const compare = onSpectrum && overlays && overlays.results.length > 0 ? overlays.results : undefined;
  const hidden = useFft(selectHidden);
  // U3c: the pinned markers on this result's grid (the same frequency after a new fs or N; those beyond it left out).
  const docMarkers = useFft(selectMarkers);
  const binGrid = useFft(selectGrid);
  const gridDf = result.spectrum.df;
  const gridBins = result.spectrum.power.length;
  const pinned = useMemo<PinnedMark[] | undefined>(() => {
    if (docMarkers.length === 0) return undefined;
    const on = marksOn({ markers: docMarkers, binGrid, cursors: { active: 'a' } }, { df: gridDf, bins: gridBins }).markers;
    return on.map((m) => ({ id: m.id, bin: m.bin, label: markerName(m) }));
  }, [docMarkers, binGrid, gridDf, gridBins]);

  // U8c: the tab's moved callouts (the stored record itself, so it is stable between edits).
  const labels = useFft(
    useCallback(
      (s: FftState): Readonly<Record<string, LabelOffset>> | undefined =>
        plotTab === 'spectrum' || plotTab === 'intnoise' ? s.history.present.labels?.[plotTab] : undefined,
      [plotTab],
    ),
  );

  const notes = useFft(selectNotes);

  // The view without limits; `sceneWithView` applies the stored ones.
  const baseView = useMemo<FftView>(
    () => ({
      tab: plotTab,
      yUnit,
      scale,
      xScale,
      xLim: null,
      yLim: null,
      markers: showMarkers,
      idealFloor: showIdealFloor,
      noiseFloor: showNoiseFloor,
      windowView,
      windowCompare: compareSpec,
      windowed,
      windowAtF0,
      compare,
      hidden,
      pageLegend: true,
      pinned,
      labels,
      notes,
    }),
    [plotTab, yUnit, scale, xScale, showMarkers, showIdealFloor, showNoiseFloor, windowView, compareSpec, windowed, windowAtF0, compare, hidden, pinned, labels, notes],
  );
  const words = t as unknown as FigureWords;
  const { scene: sceneMod, failed } = useScene();
  const { theme: siteTheme } = useTheme();
  const shade: SiteShade = siteTheme === 'hc' ? 'hc' : siteTheme === 'dark';
  const plotArea = useRef<PlotArea | null>(null);
  const stored = useFft(useCallback((s: FftState): ViewLimits | null => s.view.limits[plotTab] ?? null, [plotTab]));
  const scene = useMemo(
    () => (sceneMod ? sceneMod.sceneWithView(result, baseView, stored, words, canvasW, canvasH, sceneMod.plotStyle(plotTheme), plotArea.current) : null),
    [sceneMod, result, baseView, stored, words, canvasW, canvasH, plotTheme],
  );
  if (scene) plotArea.current = scene.plot;
  // The view as shown (the exports draw it too): the stored limits this result keeps.
  const view = useMemo<FftView>(
    () => (scene?.limits ? { ...baseView, xLim: scene.limits.x, yLim: scene.limits.y } : baseView),
    [baseView, scene?.limits],
  );
  const legend = useMemo(() => (scene && sceneMod ? sceneMod.sceneLegend(scene, shade) : null), [scene, sceneMod, shade]);

  return { baseView, scene, view, legend, sceneMod, failed, shade, words, hidden, plotArea };
}
