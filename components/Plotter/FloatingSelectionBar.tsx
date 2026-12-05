import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUpLeft,
  ArrowUpRight,
  Copy,
  GripVertical,
  Trash2,
} from './StudioIcons';
import {
  resolveAnalogSubplot,
  resolveCursorDescriptor,
  updateCursorById,
} from '../../lib/plotter/cursors';
import { ExtremumDirection, ExtremumKind } from '../../lib/plotter/extrema';
import { PlotLayout, mapValueToPx } from '../../lib/plotter/layout';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import { CursorState, FigureConfig, resolvePlotTheme } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface FloatingSelectionBarProps {
  layout: PlotLayout<PageTrace> | null;
  figure: FigureConfig;
  cursors: CursorState;
  isSiteDark: boolean;
  selectedItem: SelectedCanvasItem | null;
  selectedCount: number;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onJumpMarkerExtremum: (markerId: string, direction: ExtremumDirection, kind: ExtremumKind) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
}

/**
 * Movable, slightly translucent floating action bar positioned clearly away from
 * the selected marker/cursor/annotation so it never obscures the mark on the trace.
 */
export default function FloatingSelectionBar({
  layout,
  figure,
  cursors,
  isSiteDark,
  selectedItem,
  selectedCount,
  onUpdateCursors,
  onJumpMarkerExtremum,
  onDuplicateSelected,
  onDeleteSelected,
}: FloatingSelectionBarProps) {
  const { t } = useI18n();
  const barRef = useRef<HTMLDivElement | null>(null);
  const [customPos, setCustomPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Reset custom dragged position when selection is cleared so next selection anchors smartly
  useEffect(() => {
    if (!selectedItem) setCustomPos(null);
  }, [selectedItem]);

  if (!layout || !selectedItem) return null;

  const estBarW = selectedItem.kind === 'marker' ? 420 : 220;
  const estBarH = 38;
  let defaultX = Math.max(8, (layout.width - estBarW) / 2);
  let defaultY = 12;
  let tag = '';
  let isMarker = false;
  let cursorDesc: ReturnType<typeof resolveCursorDescriptor> = null;

  if (selectedItem.kind === 'marker') {
    const m = figure.markers.find((x) => x.id === selectedItem.id);
    if (!m) return null;
    const sub = layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub) return null;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(m.y, yDom, sub.y, sub.height, true);
    // Keep clear of both the marker pin and its callout badge (default callout sits above the pin)
    const belowY = py + 34;
    const aboveY = py - 88;
    defaultY = belowY + estBarH <= layout.height - 8 ? belowY : Math.max(8, aboveY);
    defaultX = px - estBarW / 2;
    tag = m.label || 'Marker';
    isMarker = true;
  } else if (selectedItem.kind === 'annotation') {
    const ann = figure.annotations.find((x) => x.id === selectedItem.id);
    if (!ann) return null;
    const sub = layout.subplots.find((s) => s.index === ann.subplot) ?? layout.subplots[0];
    if (!sub) return null;
    const yDom = ann.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(ann.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(ann.y, yDom, sub.y, sub.height, true);
    defaultY = py + 36 + estBarH <= layout.height - 8 ? py + 36 : Math.max(8, py - 80);
    defaultX = px - estBarW / 2;
    tag = ann.text || (ann.kind === 'arrow' ? 'Arrow' : 'Note');
  } else if (selectedItem.kind === 'span') {
    const sp = figure.spans.find((x) => x.id === selectedItem.id);
    if (!sp) return null;
    const sub = layout.subplots.find((s) => s.index === sp.subplot) ?? layout.subplots[0];
    if (!sub) return null;
    const cx =
      sp.orientation === 'v'
        ? mapValueToPx(0.5 * (sp.min + sp.max), layout.xDomain, sub.x, sub.width)
        : sub.x + sub.width / 2;
    defaultX = cx - estBarW / 2;
    defaultY = Math.max(8, sub.y + sub.height - estBarH - 8);
    tag = sp.label || 'Span';
  } else if (selectedItem.kind === 'cursor') {
    const theme = resolvePlotTheme(figure.theme, isSiteDark);
    cursorDesc = resolveCursorDescriptor(cursors, selectedItem.id, layout, theme);
    if (!cursorDesc) return null;
    tag = cursorDesc.label || cursorDesc.id.toUpperCase();
    if (cursorDesc.orientation === 'v') {
      const first = layout.subplots[0];
      if (!first) return null;
      const px = mapValueToPx(cursorDesc.value, layout.xDomain, first.x, first.width);
      // Offset horizontally to the right (or left if near right edge) so the vertical cursor line stays clear
      defaultX = px + 22 + estBarW <= layout.width - 8 ? px + 22 : px - estBarW - 22;
      defaultY = first.y + 24;
    } else {
      const sub = resolveAnalogSubplot(layout, cursorDesc.subplot);
      if (!sub) return null;
      const dom = cursorDesc.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      const py = mapValueToPx(cursorDesc.value, dom, sub.y, sub.height, true);
      defaultX = sub.x + 14;
      defaultY = py + 24 + estBarH <= layout.height - 8 ? py + 24 : Math.max(8, py - 56);
    }
  }

  const barW = barRef.current?.offsetWidth || estBarW;
  const barH = barRef.current?.offsetHeight || estBarH;
  const clampX = (x: number) => Math.max(8, Math.min(Math.max(8, layout.width - barW - 8), x));
  const clampY = (y: number) => Math.max(8, Math.min(Math.max(8, layout.height - barH - 8), y));

  const leftPx = clampX(customPos ? customPos.x : defaultX);
  const topPx = clampY(customPos ? customPos.y : defaultY);

  const startDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: leftPx,
      origY: topPx,
    };
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture error
    }
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    setCustomPos({
      x: clampX(st.origX + (e.clientX - st.startClientX)),
      y: clampY(st.origY + (e.clientY - st.startClientY)),
    });
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  return (
    <div
      ref={barRef}
      className={`${studio.floatingBar} ${dragging ? studio.floatingBarDragging : ''}`}
      style={{ left: `${Math.round(leftPx)}px`, top: `${Math.round(topPx)}px` }}
      data-testid="plotter-floating-selection-bar"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <span
        className={studio.floatingDragHandle}
        title={t('plotter.studio.dragBar')}
        data-testid="plotter-floating-bar-handle"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <GripVertical size={13} />
        <span className={studio.floatingBarTag}>
          {selectedCount > 1
            ? t('plotter.studio.multiSelectCount').replace('{n}', String(selectedCount))
            : tag}
        </span>
      </span>

      {cursorDesc && selectedCount <= 1 && (
        <>
          <span className={studio.floatingBarSep} />
          <input
            type="color"
            aria-label="Cursor color"
            data-testid="plotter-float-cursor-color"
            className={studio.floatingColorInput}
            value={cursorDesc.color}
            onChange={(e) =>
              onUpdateCursors(updateCursorById(cursors, cursorDesc!.id, { color: e.target.value }))
            }
          />
        </>
      )}

      {isMarker && selectedCount <= 1 && (
        <>
          <span className={studio.floatingBarSep} />
          <button
            type="button"
            className={studio.floatingBtn}
            title={`${t('plotter.studio.peakLeft')} ([)`}
            data-testid="plotter-float-peak-left"
            onClick={() => onJumpMarkerExtremum(selectedItem.id, 'left', 'peak')}
          >
            <ArrowUpLeft size={13} /> {t('plotter.studio.peakLeft')}
          </button>
          <button
            type="button"
            className={studio.floatingBtn}
            title={`${t('plotter.studio.peakRight')} (])`}
            data-testid="plotter-float-peak-right"
            onClick={() => onJumpMarkerExtremum(selectedItem.id, 'right', 'peak')}
          >
            <ArrowUpRight size={13} /> {t('plotter.studio.peakRight')}
          </button>
          <button
            type="button"
            className={studio.floatingBtn}
            title={`${t('plotter.studio.pitLeft')} (Shift+[)`}
            data-testid="plotter-float-pit-left"
            onClick={() => onJumpMarkerExtremum(selectedItem.id, 'left', 'pit')}
          >
            <ArrowDownLeft size={13} /> {t('plotter.studio.pitLeft')}
          </button>
          <button
            type="button"
            className={studio.floatingBtn}
            title={`${t('plotter.studio.pitRight')} (Shift+])`}
            data-testid="plotter-float-pit-right"
            onClick={() => onJumpMarkerExtremum(selectedItem.id, 'right', 'pit')}
          >
            <ArrowDownRight size={13} /> {t('plotter.studio.pitRight')}
          </button>
        </>
      )}

      <span className={studio.floatingBarSep} />
      <button
        type="button"
        className={studio.floatingBtn}
        title={t('plotter.studio.duplicate')}
        data-testid="plotter-float-duplicate"
        onClick={onDuplicateSelected}
      >
        <Copy size={13} />
      </button>
      <button
        type="button"
        className={`${studio.floatingBtn} ${studio.floatingBtnDanger}`}
        title={t('plotter.annot.delete')}
        data-testid="plotter-float-delete"
        onClick={onDeleteSelected}
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}
