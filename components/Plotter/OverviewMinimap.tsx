import { useEffect, useMemo, useRef, useState } from 'react';
import { axisSorted } from '../../lib/plotter/data/timeAxis';
import { traceAxis, traceLength, traceSeries, traceTimeAt, traceValueAt, traceXRange, traceYRange } from '../../lib/plotter/traceData';
import { FigureConfig, ResolvedTrace } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';

interface OverviewMinimapProps {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  isSiteDark: boolean;
  onChangeXLim: (xLim: [number, number] | null) => void;
}

export default function OverviewMinimap({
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

  const analogTraces = useMemo(
    () => traces.filter((tr) => tr.config.visible && tr.kind === 'analog' && traceLength(tr) >= 2),
    [traces]
  );

  // The X range from each axis's cached bounds, so an unsorted X axis (F12) spans its real minimum and maximum.
  const fullRange = useMemo<[number, number] | null>(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const tr of analogTraces) {
      const b = traceXRange(tr, false);
      if (b.min < min) min = b.min;
      if (b.max > max) max = b.max;
    }
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
    return [min, max];
  }, [analogTraces]);

  // The canvas's CSS size and device pixel ratio: redrawn sharp after a resize, a zoom or a move to another screen.
  const [size, setSize] = useState<{ w: number; h: number; dpr: number } | null>(null);
  const shown = !!fullRange && figure.mode !== 'histogram' && figure.mode !== 'eye' && figure.mode !== 'xy';
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let mq: MediaQueryList | null = null;
    const measure = () => {
      const rect = canvas.getBoundingClientRect();
      const next = {
        w: Math.max(120, Math.round(rect.width)),
        h: Math.max(36, Math.round(rect.height)),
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

  // Draw lightweight decimated overview sparklines: lines through the min/max pyramid for a sorted X axis, dots
  // (at most 4000 per trace, evenly strided) for an unsorted one, which a line would scribble across (F12).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fullRange || !size || !shown) return;
    const { w, h, dpr } = size;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const shownTraces = analogTraces.slice(0, 4);
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const tr of shownTraces) {
      const b = traceYRange(tr, false);
      if (b.min < yMin) yMin = b.min;
      if (b.max > yMax) yMax = b.max;
    }
    if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMax <= yMin) {
      yMin = -1;
      yMax = 1;
    }
    const ySpan = yMax - yMin;
    const xSpan = fullRange[1] - fullRange[0];
    const px = (v: number) => ((v - fullRange[0]) / xSpan) * w;
    const py = (v: number) => h - 4 - ((v - yMin) / ySpan) * (h - 8);

    ctx.strokeStyle = isSiteDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    for (const tr of shownTraces) {
      ctx.globalAlpha = 0.72;
      if (!axisSorted(traceAxis(tr))) {
        ctx.fillStyle = tr.config.color;
        const n = traceLength(tr);
        const step = Math.max(1, Math.ceil(n / 4000));
        for (let i = 0; i < n; i += step) {
          const xv = traceTimeAt(tr, i);
          const yv = traceValueAt(tr, i);
          if (Number.isFinite(xv) && Number.isFinite(yv)) ctx.fillRect(px(xv) - 0.75, py(yv) - 0.75, 1.5, 1.5);
        }
        continue;
      }
      const { xs, ys } = traceSeries(tr, fullRange[0], fullRange[1], Math.min(260, w), 4);
      if (xs.length < 2) continue;
      ctx.strokeStyle = tr.config.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < xs.length; i++) {
        if (i === 0) ctx.moveTo(px(xs[i]), py(ys[i]));
        else ctx.lineTo(px(xs[i]), py(ys[i]));
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, [analogTraces, fullRange, isSiteDark, size, shown]);

  if (!fullRange || !shown) {
    return null;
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
