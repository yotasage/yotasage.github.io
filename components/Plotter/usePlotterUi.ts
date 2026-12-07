import { useCallback, useRef, useState } from 'react';
import type { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import type { InteractionTool } from '../../lib/plotter/types';
import type { SidebarTabId } from './TracesPanel';
import type { AnalysisTab, RangeScope } from './useAnalysisResults';
import type { PacketFocus } from './PacketTable';

export interface ToastMsg {
  id: number;
  text: string;
  warn?: boolean;
  /** Fading out (its last 150 ms, design.md §8). */
  leaving?: boolean;
}

/** A toast stays 3 s, then fades out over --pl-dur (150 ms, 0 with reduced motion) and is removed. */
const TOAST_STAY_MS = 3000;
const TOAST_OUT_MS = 150;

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
  // The phone layout (U5a), set by the shell: there a canvas selection offers the Inspector sheet instead of opening it.
  const phoneRef = useRef(false);
  const [isBusy, setIsBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  // The Analysis dock's tab (U3b: lifted so the status line's tab buttons open the closed dock on a tab).
  const [dockTab, setDockTab] = useState<AnalysisTab>('measurements');
  /** The measurement range of the dock and the chips on the plot (U4b). */
  const [rangeScope, setRangeScope] = useState<RangeScope>('full');
  const [copiedPng, setCopiedPng] = useState(false);
  /** N10: the packet table's row a click on a decoder's ribbon asks for (a new object per click). */
  const [packetFocus, setPacketFocus] = useState<PacketFocus | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  /** O1c: the dataset whose info dialog is open (null: closed). */
  const [infoDatasetId, setInfoDatasetId] = useState<string | null>(null);
  // A short note in the status line (X3a: the plain wheel's hint, D38), gone after 2 s.
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef(0);
  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2000);
  }, []);
  const [dataTableOpen, setDataTableOpen] = useState(false);
  const [csvModal, setCsvModal] = useState({ open: false, rawText: '', filename: 'data.csv' });

  const selectedItem = selectedItems[selectedItems.length - 1] ?? null;

  const pushToast = useCallback((text: string, warn = false) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    // At most two at a time (design.md §8): a third pushes the oldest out.
    setToasts((prev) => [...prev.slice(-1), { id, text, warn }]);
    window.setTimeout(() => setToasts((prev) => prev.map((item) => (item.id === id ? { ...item, leaving: true } : item))), TOAST_STAY_MS);
    window.setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), TOAST_STAY_MS + TOAST_OUT_MS);
  }, []);

  const handleSelectCanvasItem = useCallback((item: SelectedCanvasItem | null, additive = false) => {
    setTraceInspected(false);
    if (!item) { setSelectedItems([]); return; }
    setSelectedItems((prev) => {
      if (!additive) return [item];
      const exists = prev.some((x) => x.kind === item.kind && x.id === item.id);
      return exists ? prev.filter((x) => !(x.kind === item.kind && x.id === item.id)) : [...prev, item];
    });
    if (!phoneRef.current) setRightCollapsed(false);
  }, []);

  return {
    selectedItems, setSelectedItems, selectedItem, handleSelectCanvasItem,
    sidebarTab, setSidebarTab, leftCollapsed, setLeftCollapsed, rightCollapsed, setRightCollapsed, traceInspected, setTraceInspected,
    tool, setTool, isFullscreen, setIsFullscreen, phoneRef,
    isBusy, setIsBusy, parseError, setParseError, calcError, setCalcError, dockTab, setDockTab, rangeScope, setRangeScope, copiedPng, setCopiedPng,
    packetFocus, setPacketFocus,
    toasts, pushToast,
    exportOpen, setExportOpen, shortcutsOpen, setShortcutsOpen, infoDatasetId, setInfoDatasetId, notice, showNotice, dataTableOpen, setDataTableOpen,
    csvModal, setCsvModal,
  };
}

export type PlotterUi = ReturnType<typeof usePlotterUi>;
