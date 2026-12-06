import { useCallback, useRef, useState } from 'react';
import type { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import type { InteractionTool } from '../../lib/plotter/types';
import type { SidebarTabId } from './TracesPanel';
import type { AnalysisTab } from './useAnalysisResults';

export interface ToastMsg {
  id: number;
  text: string;
  warn?: boolean;
}

/**
 * The page's own UI state (U1a, out of PlotterTool.tsx): the canvas selection, the side panels, the active canvas tool
 * and fullscreen (lifted from PlotCanvasStage so the toolbar region can live anywhere), busy and error lines, toasts and
 * which dialog is open. No document state: that is usePlotterSession's.
 */
export function usePlotterUi() {
  const [selectedItems, setSelectedItems] = useState<SelectedCanvasItem[]>([]);
  const [sidebarTab, setSidebarTab] = useState<SidebarTabId>('traces');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  // The Inspector shows the selected trace once the visitor picked one (U2a); a canvas item or clearing ends it.
  const [traceInspected, setTraceInspected] = useState(false);
  const [tool, setTool] = useState<InteractionTool>('cursors');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const itemTextInputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  // The Analysis dock's tab (U3b: lifted so the status line's tab buttons open the closed dock on a tab).
  const [dockTab, setDockTab] = useState<AnalysisTab>('measurements');
  const [copiedPng, setCopiedPng] = useState(false);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dataTableOpen, setDataTableOpen] = useState(false);
  const [csvModal, setCsvModal] = useState({ open: false, rawText: '', filename: 'data.csv' });

  const selectedItem = selectedItems[selectedItems.length - 1] ?? null;

  const pushToast = useCallback((text: string, warn = false) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, text, warn }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), 3000);
  }, []);

  const handleSelectCanvasItem = useCallback((item: SelectedCanvasItem | null, additive = false) => {
    setTraceInspected(false);
    if (!item) { setSelectedItems([]); return; }
    setSelectedItems((prev) => {
      if (!additive) return [item];
      const exists = prev.some((x) => x.kind === item.kind && x.id === item.id);
      return exists ? prev.filter((x) => !(x.kind === item.kind && x.id === item.id)) : [...prev, item];
    });
    setRightCollapsed(false);
  }, []);

  return {
    selectedItems, setSelectedItems, selectedItem, handleSelectCanvasItem,
    sidebarTab, setSidebarTab, leftCollapsed, setLeftCollapsed, rightCollapsed, setRightCollapsed, traceInspected, setTraceInspected,
    tool, setTool, isFullscreen, setIsFullscreen, itemTextInputRef,
    isBusy, setIsBusy, parseError, setParseError, calcError, setCalcError, dockTab, setDockTab, copiedPng, setCopiedPng,
    toasts, pushToast,
    exportOpen, setExportOpen, shortcutsOpen, setShortcutsOpen, paletteOpen, setPaletteOpen, dataTableOpen, setDataTableOpen,
    csvModal, setCsvModal,
  };
}

export type PlotterUi = ReturnType<typeof usePlotterUi>;
