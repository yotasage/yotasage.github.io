import { IconArrowDownLeft as ArrowDownLeft, IconArrowDownRight as ArrowDownRight, IconArrowUpLeft as ArrowUpLeft, IconArrowUpRight as ArrowUpRight } from './PlotterIcons';
import type { SendFft } from './useSendFft';
import { useEffect, useRef } from 'react';
import { ExtremumDirection, ExtremumKind } from '../../lib/plotter/extrema';
import { formatEng } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import {
  IconActivity,
  IconCopy,
  IconEyeOff,
  IconResetView,
  IconPin,
  IconSparkles,
} from './PlotterIcons';

export interface CanvasMenuState {
  clientX: number;
  clientY: number;
  dataX: number;
  dataY: number;
  subplot: number;
  yAxis: 'left' | 'right';
  traceId: string | null;
  traceLabel: string | null;
  traceColor: string;
  unit: string;
  markerId?: string | null;
}

interface CanvasContextMenuProps {
  menu: CanvasMenuState | null;
  xUnit: string;
  cursorsEnabled: boolean;
  onClose: () => void;
  onAddMarkerHere: (menu: CanvasMenuState) => void;
  onCopyCoords: (menu: CanvasMenuState) => void;
  onPinPeaks: () => void;
  onShadeAB: () => void;
  hasFollowShade: boolean;
  onToggleFollowShade: () => void;
  onResetZoom: () => void;
  /** Send to FFT (O1d-2): Quick and Advanced, of the trace under the pointer when it is a visible analog one. */
  sendFft: Pick<SendFft, 'canSend' | 'quick' | 'openAdvanced' | 'quickLabelFor' | 'quickTitle' | 'advancedTitle'>;
  onHideTrace: (traceId: string) => void;
  onJumpMarkerExtremum?: (markerId: string, direction: ExtremumDirection, kind: ExtremumKind) => void;
}

export default function CanvasContextMenu({
  menu,
  xUnit,
  cursorsEnabled,
  onClose,
  onAddMarkerHere,
  onCopyCoords,
  onPinPeaks,
  onShadeAB,
  hasFollowShade,
  onToggleFollowShade,
  onResetZoom,
  sendFft,
  onHideTrace,
  onJumpMarkerExtremum,
}: CanvasContextMenuProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.min(menu.clientX, vw - 236);
  const top = Math.min(menu.clientY, vh - (menu.markerId ? 380 : 270));

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t('plotter.a11y.contextMenu')}
      className={styles.contextMenu}
      style={{ left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` }}
    >
      <div className={styles.contextMenuHeader}>
        {menu.traceLabel ? `${menu.traceLabel} · ` : ''}
        {formatEng(menu.dataX, xUnit)}, {formatEng(menu.dataY, menu.unit)}
      </div>

      {menu.markerId && onJumpMarkerExtremum && (
        <>
          <button
            type="button"
            role="menuitem"
            className={styles.contextMenuItem}
            onClick={() => {
              onJumpMarkerExtremum(menu.markerId!, 'left', 'peak');
              onClose();
            }}
          >
            <ArrowUpLeft size={13} />
            {t('plotter.studio.peakLeft')}
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.contextMenuItem}
            onClick={() => {
              onJumpMarkerExtremum(menu.markerId!, 'right', 'peak');
              onClose();
            }}
          >
            <ArrowUpRight size={13} />
            {t('plotter.studio.peakRight')}
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.contextMenuItem}
            onClick={() => {
              onJumpMarkerExtremum(menu.markerId!, 'left', 'pit');
              onClose();
            }}
          >
            <ArrowDownLeft size={13} />
            {t('plotter.studio.pitLeft')}
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.contextMenuItem}
            onClick={() => {
              onJumpMarkerExtremum(menu.markerId!, 'right', 'pit');
              onClose();
            }}
          >
            <ArrowDownRight size={13} />
            {t('plotter.studio.pitRight')}
          </button>
          <div className={styles.contextMenuSep} />
        </>
      )}

      <button
        type="button"
        role="menuitem"
        className={styles.contextMenuItem}
        onClick={() => {
          onAddMarkerHere(menu);
          onClose();
        }}
      >
        <IconPin size={13} />
        {t('plotter.ctx.addMarker')}
      </button>
      <button
        type="button"
        role="menuitem"
        className={styles.contextMenuItem}
        onClick={() => {
          onCopyCoords(menu);
          onClose();
        }}
      >
        <IconCopy size={13} />
        {t('plotter.ctx.copyCoords')}
      </button>
      <button
        type="button"
        role="menuitem"
        className={styles.contextMenuItem}
        onClick={() => {
          onPinPeaks();
          onClose();
        }}
      >
        <IconSparkles size={13} />
        {t('plotter.ctx.pinPeaks')}
      </button>
      {cursorsEnabled && (
        <>
          <button
            type="button"
            role="menuitem"
            className={styles.contextMenuItem}
            onClick={() => {
              onToggleFollowShade();
              onClose();
            }}
          >
            <IconSparkles size={13} />
            {hasFollowShade ? t('plotter.ctx.stopFollowShadeAB') : t('plotter.ctx.followShadeAB')}
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.contextMenuItem}
            onClick={() => {
              onShadeAB();
              onClose();
            }}
          >
            <IconSparkles size={13} />
            {t('plotter.ctx.shadeAB')}
          </button>
        </>
      )}
      <div className={styles.contextMenuSep} />
      <button
        type="button"
        role="menuitem"
        className={styles.contextMenuItem}
        onClick={() => {
          onResetZoom();
          onClose();
        }}
      >
        <IconResetView size={13} />
        {t('plotter.action.resetZoom')}
      </button>
      <button
        type="button"
        role="menuitem"
        className={styles.contextMenuItem}
        disabled={!sendFft.canSend}
        title={sendFft.quickTitle}
        data-testid="plotter-ctx-send-quick"
        onClick={() => {
          sendFft.quick(menu.traceId);
          onClose();
        }}
      >
        <IconActivity size={13} />
        {sendFft.quickLabelFor(menu.traceId)}
      </button>
      <button
        type="button"
        role="menuitem"
        className={styles.contextMenuItem}
        disabled={!sendFft.canSend}
        title={sendFft.advancedTitle}
        data-testid="plotter-ctx-send-advanced"
        onClick={() => {
          sendFft.openAdvanced(menu.traceId);
          onClose();
        }}
      >
        <IconActivity size={13} />
        {t('plotter.send.advanced')}
      </button>
      {menu.traceId && (
        <>
          <div className={styles.contextMenuSep} />
          <button
            type="button"
            role="menuitem"
            className={styles.contextMenuItem}
            onClick={() => {
              onHideTrace(menu.traceId!);
              onClose();
            }}
          >
            <IconEyeOff size={13} />
            {t('plotter.ctx.hideTrace')}
          </button>
        </>
      )}
    </div>
  );
}
