import { IconArrowDownLeft as ArrowDownLeft, IconArrowDownRight as ArrowDownRight, IconArrowUpLeft as ArrowUpLeft, IconArrowUpRight as ArrowUpRight } from './PlotterIcons';
import type { SendFft } from './useSendFft';
import type { AlignControls } from './useAlign';
import '../../lib/ui/i18nRegister/plotterAlign';
import { useEffect, useRef } from 'react';
import { ExtremumDirection, ExtremumKind } from '../../lib/plotter/extrema';
import { formatEng } from '../../lib/plotter/types';
import { formatXValue } from '../../lib/plotter/clock';
import type { ClockControls } from './useClockTime';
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
  /** O4a: the right-click started on the X axis (its clock items come first). */
  xAxis?: boolean;
}

interface CanvasContextMenuProps {
  menu: CanvasMenuState | null;
  xUnit: string;
  /** O4a: clock time on X; its items show while some dataset has a clock time. */
  clock?: ClockControls;
  /** The origin when X readouts are clock times (`clock.ts` `clockOrigin`), else null. */
  xTimeOrigin?: number | null;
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
  /** N4b: Align to…, Reset alignment and Add difference for the trace under the pointer. */
  align?: AlignControls;
  onJumpMarkerExtremum?: (markerId: string, direction: ExtremumDirection, kind: ExtremumKind) => void;
}

export default function CanvasContextMenu({
  menu,
  xUnit,
  clock,
  xTimeOrigin = null,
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
  align,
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

  // O4a: the X axis's clock items (Clock time / Seconds from start, Align by clock time), one undo entry each.
  const clockItems = clock?.shown ? (
    <div role="group" aria-label={t('plotter.clock.axis')} data-testid="plotter-ctx-clock">
      <div className={styles.contextMenuSep} />
      {(['clock', 'seconds'] as const).map((a) => (
        <button
          key={a}
          type="button"
          role="menuitemradio"
          aria-checked={clock.axis === a}
          className={styles.contextMenuItem}
          data-testid={`plotter-ctx-clock-${a}`}
          onClick={() => {
            clock.setAxis(a);
            onClose();
          }}
        >
          <span aria-hidden="true" style={{ width: 13, textAlign: 'center' }}>{clock.axis === a ? '●' : '○'}</span>
          {t('plotter.clock.cmdAxis', { name: t(a === 'clock' ? 'plotter.clock.clock' : 'plotter.clock.seconds') })}
        </button>
      ))}
      {clock.dated > 1 && (
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={clock.aligned}
          className={styles.contextMenuItem}
          data-testid="plotter-ctx-clock-align"
          onClick={() => {
            clock.setAlign(!clock.aligned);
            onClose();
          }}
        >
          <span aria-hidden="true" style={{ width: 13, textAlign: 'center' }}>{clock.aligned ? '☑' : '☐'}</span>
          {t('plotter.clock.align')}
        </button>
      )}
    </div>
  ) : null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.min(menu.clientX, vw - 236);
  const top = Math.min(menu.clientY, vh - (menu.markerId ? 380 : 270) - (clock?.shown ? 96 : 0));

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
        {formatXValue(menu.dataX, xUnit, xTimeOrigin)}, {formatEng(menu.dataY, menu.unit)}
      </div>
      {menu.xAxis && clockItems}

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
      {menu.traceId && align && align.candidates.some((x) => x.config.id === menu.traceId) && (() => {
        const id = menu.traceId!;
        const pair = align.differencePair(id);
        const item = (testId: string, label: string, run: () => void, disabled = false) => (
          <button type="button" role="menuitem" className={styles.contextMenuItem} data-testid={testId} disabled={disabled} onClick={() => { run(); onClose(); }}>
            <IconActivity size={13} />
            {label}
          </button>
        );
        return (
          <>
            <div className={styles.contextMenuSep} />
            {item('plotter-ctx-align', t('plotter.align.cmdAlign', { name: menu.traceLabel ?? '' }), () => align.openFor(id), !align.canAlign)}
            {align.isAligned(id) && item('plotter-ctx-align-reset', t('plotter.align.cmdReset', { name: menu.traceLabel ?? '' }), () => align.reset(id))}
            {pair && item('plotter-ctx-diff', t('plotter.align.addDiff', { a: pair[0].config.label, b: pair[1].config.label }), () => align.addDifference(pair[0].config.id, pair[1].config.id))}
          </>
        );
      })()}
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
      {!menu.xAxis && clockItems}
    </div>
  );
}
