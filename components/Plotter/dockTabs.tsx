import type { ReactNode } from 'react';
import { IconBinary, IconCalculator, IconChart, IconRuler, IconSliders, IconTableProperties } from './PlotterIcons';
import type { AnalysisTab } from './useAnalysisResults';

/**
 * The Analysis dock's tabs (U3b): the open dock's tab strip (AnalysisPanel.tsx) and the closed dock's tab buttons on
 * the status line (PlotterStatusLine.tsx) read this one list, so the two always name the same tabs.
 */
export const DOCK_TABS: readonly { id: AnalysisTab; label: string; icon: ReactNode; testId: string }[] = [
  { id: 'measurements', label: 'plotter.tab.measurements', icon: <IconRuler size={13} />, testId: 'plotter-tab-measurements' },
  { id: 'matrix', label: 'plotter.studio.compareAll', icon: <IconTableProperties size={13} />, testId: 'plotter-tab-matrix' },
  { id: 'stats', label: 'plotter.tab.stats', icon: <IconChart size={13} />, testId: 'plotter-tab-stats' },
  { id: 'calc', label: 'plotter.tab.calc', icon: <IconCalculator size={13} />, testId: 'plotter-tab-calc' },
  { id: 'packets', label: 'plotter.tab.packets', icon: <IconBinary size={13} />, testId: 'plotter-tab-packets' },
  { id: 'code', label: 'plotter.tab.code', icon: <IconSliders size={13} />, testId: 'plotter-tab-code' },
];
