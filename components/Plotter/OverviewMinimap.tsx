/**
 * The overview minimap (P3c3a): the data core draws the picture (lib/plotter/render/minimap.ts, a `minimap` query of
 * its own size over the whole X range, asked again while the pyramids are being built) and says the range it spans;
 * the page draws the picture and the window over it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { type SiteShade, FigureConfig } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import type { PlotHostLink } from './usePlotHost';
import { useHostMetas } from './useHostMetas';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface OverviewMinimapProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  isSiteDark: SiteShade;
  onChangeXLim: (xLim: [number, number] | null) => void;
}

export default function OverviewMinimap({
  plotHost,
  traces,
  figure,
  isSiteDark,
  onChangeXLim,
}: OverviewMinimapProps) {
  const { t } = useI18n();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    mode: 'move' | 'left' | 'right';
    startClientX: number;
    origMin: number;
    origMax: number;
  } | null>(null);
  const metas = useHostMetas(plotHost);

  // Whether there may be something to draw; the core says the range (null: nothing, the minimap is hidden).
  const anyAnalog = useMemo(() => traces.some((tr) => tr.config.visible && tr.kind === 'analog'), [traces]);
  const shown = anyAnalog && figure.mode !== 'histogram' && figure.mode !== 'eye' && figure.mode !== 'xy';
  const [fullRange, setFullRange] = useState<[number, number] | null | undefined>(undefined);

  // The canvas's CSS size and device pixel ratio: redrawn sharp after a resize, a zoom or a move to another screen.
  const [size, setSize] = useState<{ w: number; h: number; dpr: number } | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let mq: MediaQueryList | null = null;
    const measure = () => {
      const rect = canvas.getBoundingClientRect();
      const next = {
        w: Math.max(120, Math.round(rect.width)),
        h: Math.max(20, Math.round(rect.height)),
        dpr: Math.min(3, window.devicePixelRatio || 1),
      };
      setSize((cur) => (cur && cur.w === next.w && cur.h === next.h && cur.dpr === next.dpr ? cur : next));
      mq?.removeEventListener('change', measure);
      mq = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`) ?? null;
      mq?.addEventListener('change', measure);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(canvas);
    return () => {
      ro?.disconnect();
      mq?.removeEventListener('change', measure);
    };
  }, [shown]);

  // Asks the core for the picture when the traces, theme, data or size change, and again on each pyramid step
  // while the reply says the pyramids are not all built.
  useEffect(() => {
    if (!size || !shown) return undefined;
    let live = true;
    let offProgress: (() => void) | null = null;
    const ask = () => {
      void plotHost.minimap.ask('minimap', { size: { w: size.w, h: size.h }, dpr: size.dpr }).then((r) => {
        if (!r) return;
        const image = r.bitmap as unknown as CanvasImageSource & { width: number; height: number; close?: () => void };
        const canvas = canvasRef.current;
        if (live && canvas) {
          canvas.width = image.width;
          canvas.height = image.height;
          canvas.getContext('2d')?.drawImage(image, 0, 0);
          setFullRange(r.range);
        }
        if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close();
        if (live && r.built < 1 && !offProgress) {
          offProgress = plotHost.onProgress(() => {
            offProgress?.();
            offProgress = null;
            if (live) ask();
          });
        }
      });
    };
    ask();
    return () => {
      live = false;
      offProgress?.();
    };
  }, [plotHost, traces, isSiteDark, metas, size, shown]);

  if (!shown) {
    return null;
  }
  if (!fullRange) {
    // Not answered yet (the canvas is measured meanwhile) or no range: nothing to move over.
    return (
      <div ref={wrapRef} className={studio.minimapWrap} data-testid="plotter-overview-minimap" hidden={fullRange === null} aria-hidden>
        <canvas ref={canvasRef} className={studio.minimapCanvas} />
      </div>
    );
  }

  const [fullMin, fullMax] = fullRange;
  const fullSpan = fullMax - fullMin;
  const curMin = figure.xLim ? Math.max(fullMin, Math.min(fullMax, figure.xLim[0])) : fullMin;
  const curMax = figure.xLim ? Math.max(curMin + fullSpan * 0.005, Math.min(fullMax, figure.xLim[1])) : fullMax;

  const leftPct = ((curMin - fullMin) / fullSpan) * 100;
  const rightPct = ((curMax - fullMin) / fullSpan) * 100;
  const widthPct = Math.max(2, rightPct - leftPct);

  const beginDrag = (mode: 'move' | 'left' | 'right', e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = { mode, startClientX: e.clientX, origMin: curMin, origMax: curMax };
    const onMove = (ev: PointerEvent) => {
      const st = dragRef.current;
      const box = wrapRef.current?.getBoundingClientRect();
      if (!st || !box || box.width <= 0) return;
      const dxVal = ((ev.clientX - st.startClientX) / box.width) * fullSpan;
      const minWidth = fullSpan * 0.01;
      if (st.mode === 'move') {
        const winSpan = st.origMax - st.origMin;
        let nextMin = st.origMin + dxVal;
        let nextMax = st.origMax + dxVal;
        if (nextMin < fullMin) {
          nextMin = fullMin;
          nextMax = fullMin + winSpan;
        }
        if (nextMax > fullMax) {
          nextMax = fullMax;
          nextMin = fullMax - winSpan;
        }
        onChangeXLim([nextMin, nextMax]);
      } else if (st.mode === 'left') {
        const nextMin = Math.max(fullMin, Math.min(st.origMax - minWidth, st.origMin + dxVal));
        onChangeXLim([nextMin, st.origMax]);
      } else {
        const nextMax = Math.min(fullMax, Math.max(st.origMin + minWidth, st.origMax + dxVal));
        onChangeXLim([st.origMin, nextMax]);
      }
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={wrapRef}
      className={studio.minimapWrap}
      data-testid="plotter-overview-minimap"
      role="group"
      aria-label={t('plotter.studio.minimapLabel')}
      title={t('plotter.studio.minimapLabel')}
      onDoubleClick={() => onChangeXLim(null)}
      onPointerDown={(e) => {
        if (e.target !== wrapRef.current && e.target !== canvasRef.current) return;
        const box = wrapRef.current?.getBoundingClientRect();
        if (!box || box.width <= 0) return;
        const frac = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
        const center = fullMin + frac * fullSpan;
        const winSpan = curMax - curMin;
        if (winSpan >= fullSpan * 0.99) return;
        let nextMin = center - winSpan / 2;
        let nextMax = center + winSpan / 2;
        if (nextMin < fullMin) {
          nextMin = fullMin;
          nextMax = fullMin + winSpan;
        }
        if (nextMax > fullMax) {
          nextMax = fullMax;
          nextMin = fullMax - winSpan;
        }
        onChangeXLim([nextMin, nextMax]);
      }}
    >
      <canvas ref={canvasRef} className={studio.minimapCanvas} />
      <div className={studio.minimapShadeLeft} style={{ left: 0, width: `${leftPct}%` }} />
      <div className={studio.minimapShadeRight} style={{ left: `${rightPct}%`, right: 0 }} />
      <div
        className={studio.minimapWindow}
        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
        onPointerDown={(e) => beginDrag('move', e)}
      >
        <div
          className={`${studio.minimapHandle} ${studio.minimapHandleLeft}`}
          onPointerDown={(e) => beginDrag('left', e)}
        />
        <div
          className={`${studio.minimapHandle} ${studio.minimapHandleRight}`}
          onPointerDown={(e) => beginDrag('right', e)}
        />
      </div>
    </div>
  );
}
