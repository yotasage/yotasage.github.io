// U2b-2 (P49): the plot stage's props, split from ./PlotStage.
import type { ReactNode } from 'react';
import type { AnalysisResult, PlotTabId, PlotThemeId, ResolvedWindowKind, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import type { BibEntry } from '../../lib/bibtex';
import type { DockHost } from './dock';
import type { CompareOverlays } from './useFftAnalysis';

export type WindowViewId = 'shape' | 'response';

export interface PlotHosts {
  toolbar: HTMLElement | null;
  readout: HTMLElement | null;
  exports: HTMLElement | null;
  /** U5a: on a phone, the top bar's place for the plot view menu (null elsewhere: the views are tabs in the toolbar). */
  views?: HTMLElement | null;
  /** U1c-2b: the dock, whose Window figures tab shows the window's figure strip. */
  dock?: DockHost;
  /** U3c: opens the Results pane (a measurement chip opens its row there). */
  showResults?: () => void;
  /** X2d-1: opens the Data & Setup pane (an automatic choice's chip shows its field there). */
  showSetup?: () => void;
}

export interface PlotStageProps {
  result: AnalysisResult;
  plotTab: PlotTabId;
  yUnit: YAxisUnit;
  /** D6: dBFS, dBV and dBm as tone level or power per bin (ASD and NSD are always density). */
  scale: SpectrumScale;
  onChangeScale: (s: SpectrumScale) => void;
  xScale: 'linear' | 'log';
  plotTheme: PlotThemeId;
  showMarkers: boolean;
  showIdealFloor: boolean;
  showNoiseFloor: boolean;
  onChangePlotTab: (tab: PlotTabId) => void;
  onChangeYUnit: (u: YAxisUnit) => void;
  onChangeXScale: (s: 'linear' | 'log') => void;
  onChangePlotTheme: (th: PlotThemeId) => void;
  onToggleMarkers: () => void;
  onToggleIdealFloor: () => void;
  onToggleNoiseFloor: () => void;
  /** U8c-2 (D42): a callout is moved (Show ▾ offers "Reset label places", which puts every one back on both tabs). */
  labelsMoved?: boolean;
  onResetLabels?: () => void;
  /** The Window tab's view, its compare window (null: none), the Time tab's windowed overlay and the Spectrum tab's
   * "Window at f0" curve (plan docs/plotter/fft-window.md). */
  windowView: WindowViewId;
  windowCompare: ResolvedWindowKind | null;
  windowed: boolean;
  windowAtF0: boolean;
  onChangeWindowView: (v: WindowViewId) => void;
  onChangeWindowCompare: (k: ResolvedWindowKind | null) => void;
  onToggleWindowed: () => void;
  onToggleWindowAtF0: () => void;
  /** references.bib entries, for the figure strip's source (Harris 1978). */
  references: BibEntry[];
  /** U1b: the Undo and Redo buttons at the end of the toolbar (U1c moves them to the studio's toolbar). */
  toolbarEnd?: ReactNode;
  /**
   * U1c-1: the studio shell's places for the parts that are not the plot: the plot tabs and choices go to the toolbar
   * row, the hover readout to the status line, the figure exports to the toolbar row and the Window figures to the
   * dock (U1c-2b). Without it (or a place still null) each part stays around the canvas.
   */
  hosts?: PlotHosts;
  /** U1c-3a: the Compare overlays drawn over the Spectrum view (none while Compare's toggle is off). */
  overlays?: CompareOverlays;
}
