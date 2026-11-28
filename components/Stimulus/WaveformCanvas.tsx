// HiDPI Canvas 2D renderer for Time-domain waveform, single-sided FFT spectrum, and Amplitude Histogram.
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatQuantity } from '../../lib/simsetup/numbers';
import { computeSpectrumPreview } from '../../lib/stimulus/generate';
import type { GeneratedStimulus, SpectrumPreview } from '../../lib/stimulus/types';
import { useI18n } from '../../lib/ui/i18n';
import { useTheme, type ResolvedTheme } from '../../lib/ui/theme';
import PillTabs, { type PillTabItem } from '../UI/PillTabs';
import styles from '../../styles/Stimulus.module.css';

export type PlotViewMode = 'split' | 'time' | 'spectrum' | 'hist';

interface PlotPalette {
  bg: string;
  grid: string;
  axis: string;
  text: string;
  accent: string;
  accentFill: string;
  secondary: string;
  crosshair: string;
}

function readPalette(el: HTMLElement | null, resolvedTheme: ResolvedTheme): PlotPalette {
  const domTheme =
    typeof document !== 'undefined'
      ? document.documentElement.getAttribute('data-ds-theme')
      : null;
  const effectiveTheme =
    domTheme === 'dark' || domTheme === 'hc' || domTheme === 'light'
      ? domTheme
      : resolvedTheme;
  const isHc = effectiveTheme === 'hc';
  const isDark = effectiveTheme === 'dark' || isHc;

  const fallback: PlotPalette = isHc
    ? {
        bg: '#000000',
        grid: 'rgba(255, 255, 255, 0.35)',
        axis: '#ffffff',
        text: '#ffffff',
        accent: '#ffe600',
        accentFill: 'rgba(255, 230, 0, 0.28)',
        secondary: '#00ffff',
        crosshair: '#ffe600',
      }
    : isDark
      ? {
          bg: '#141418',
          grid: 'rgba(255, 255, 255, 0.11)',
          axis: 'rgba(255, 255, 255, 0.32)',
          text: '#a1a1aa',
          accent: '#818cf8',
          accentFill: 'rgba(129, 140, 248, 0.24)',
          secondary: '#38bdf8',
          crosshair: '#a5b4fc',
        }
      : {
          bg: '#f8fafc',
          grid: 'rgba(15, 23, 42, 0.10)',
          axis: 'rgba(15, 23, 42, 0.32)',
          text: '#475569',
          accent: '#4f46e5',
          accentFill: 'rgba(79, 70, 229, 0.16)',
          secondary: '#0284c7',
          crosshair: '#4f46e5',
        };

  if (typeof window === 'undefined' || !el) return fallback;
  const cs = window.getComputedStyle(el);
  const bg = cs.getPropertyValue('--ds-well').trim() || fallback.bg;
  const border = cs.getPropertyValue('--ds-border').trim() || fallback.grid;
  const text = cs.getPropertyValue('--ds-ink-2').trim() || fallback.text;
  const accent = cs.getPropertyValue('--ds-accent').trim() || fallback.accent;
  return {
    bg,
    grid: isHc ? fallback.grid : border,
    axis: fallback.axis,
    text,
    accent,
    accentFill: fallback.accentFill,
    secondary: fallback.secondary,
    crosshair: accent,
  };
}

interface HistogramData {
  counts: Uint32Array;
  min: number;
  max: number;
  maxCount: number;
}

function computeHistogram(values: Float64Array, binCount = 48): HistogramData {
  const n = values.length;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = -1;
    max = 1;
  }
  if (max - min < 1e-12) {
    min -= 0.5;
    max += 0.5;
  }
  const counts = new Uint32Array(binCount);
  const span = max - min;
  let maxCount = 1;
  for (let i = 0; i < n; i++) {
    let idx = Math.floor(((values[i] - min) / span) * binCount);
    if (idx < 0) idx = 0;
    if (idx >= binCount) idx = binCount - 1;
    counts[idx]++;
    if (counts[idx] > maxCount) maxCount = counts[idx];
  }
  return { counts, min, max, maxCount };
}

export interface WaveformCanvasProps {
  generated: GeneratedStimulus;
}

interface HoverPoint {
  x: number;
  y: number;
}

export default function WaveformCanvas({ generated }: WaveformCanvasProps) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const [viewMode, setViewMode] = useState<PlotViewMode>('split');
  const [timeSpan, setTimeSpan] = useState<number>(256); // 0 = full
  const [fftWindow, setFftWindow] = useState<'rect' | 'hann'>('rect');
  const [freqScale, setFreqScale] = useState<'linear' | 'log'>('linear');
  const [hover, setHover] = useState<HoverPoint | null>(null);
  const [themeTick, setThemeTick] = useState(0);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const spectrum: SpectrumPreview = useMemo(
    () => computeSpectrumPreview(generated.values, generated.stats.fs, fftWindow),
    [generated, fftWindow],
  );

  const histogram: HistogramData = useMemo(
    () => computeHistogram(generated.values, 48),
    [generated.values],
  );

  const visibleSamples =
    timeSpan === 0 ? generated.values.length : Math.min(generated.values.length, timeSpan);

  // Redraw when document theme attributes change
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => setThemeTick((x) => x + 1));
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-ds-theme', 'class', 'style'],
    });
    return () => obs.disconnect();
  }, []);

  // Compute hover readout text
  const readoutText = useMemo(() => {
    const canvas = canvasRef.current;
    if (!hover || !canvas) return t('stim.plot.hoverHint');
    const width = canvas.clientWidth || 600;
    const height = canvas.clientHeight || 360;
    const padL = 56;
    const padR = 16;
    const plotW = Math.max(10, width - padL - padR);
    const fx = Math.max(0, Math.min(1, (hover.x - padL) / plotW));

    const inTime = viewMode === 'time' || (viewMode === 'split' && hover.y < height * 0.5);
    const inSpec = viewMode === 'spectrum' || (viewMode === 'split' && hover.y >= height * 0.5);

    if (viewMode === 'hist') {
      const bins = histogram.counts.length;
      const b = Math.min(bins - 1, Math.max(0, Math.floor(fx * bins)));
      const step = (histogram.max - histogram.min) / bins;
      const lo = generated.stats.isInteger
        ? String(Math.round(histogram.min + b * step))
        : (histogram.min + b * step).toFixed(3);
      const hi = generated.stats.isInteger
        ? String(Math.round(histogram.min + (b + 1) * step))
        : (histogram.min + (b + 1) * step).toFixed(3);
      return t(generated.stats.isInteger ? 'stim.plot.histReadoutInt' : 'stim.plot.histReadout', {
        lo,
        hi,
        count: histogram.counts[b],
      });
    }

    if (inTime) {
      const count = visibleSamples;
      const idx = Math.min(count - 1, Math.max(0, Math.round(fx * (count - 1))));
      const timeVal = generated.time[idx];
      const voltVal = generated.values[idx];
      const timeStr = timeVal === 0 ? '0 s' : formatQuantity(timeVal, 's', 4, 'si', 'none');
      if (generated.stats.isInteger) {
        const code = Math.round(voltVal);
        const w = Math.max(1, Math.min(24, generated.stats.requiredBits));
        const mod = Math.pow(2, w);
        const word = code < 0 ? (code + mod) >>> 0 : code >>> 0;
        const bin = `0b${word.toString(2).padStart(w, '0')}`;
        return t('stim.plot.timeReadoutInt', { t: timeStr, code, bin, i: idx });
      }
      return t('stim.plot.timeReadout', {
        t: timeStr,
        v: voltVal.toFixed(4),
        i: idx,
      });
    }

    if (inSpec) {
      const nBins = spectrum.freqs.length;
      const fMax = spectrum.freqs[nBins - 1] || generated.stats.fs / 2;
      const fMin = freqScale === 'log' ? Math.max(spectrum.freqs[1] || 1, fMax / 10000) : 0;
      let targetFreq: number;
      if (freqScale === 'log' && fMin > 0 && fMax > fMin) {
        targetFreq = fMin * Math.pow(fMax / fMin, fx);
      } else {
        targetFreq = fx * fMax;
      }
      const bin = Math.min(
        nBins - 1,
        Math.max(0, Math.round((targetFreq / Math.max(1e-12, fMax)) * (nBins - 1))),
      );
      const fVal = spectrum.freqs[bin];
      return t('stim.plot.specReadout', {
        f: fVal === 0 ? 'DC (0 Hz)' : formatQuantity(fVal, 'Hz', 5, 'si', 'none'),
        db: spectrum.magDb[bin].toFixed(2),
        bin,
      });
    }

    return t('stim.plot.hoverHint');
  }, [hover, viewMode, visibleSamples, generated, spectrum, histogram, freqScale, t]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(240, Math.round(rect.width));
      const cssH = Math.max(220, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const pal = readPalette(wrap, theme);
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, cssW, cssH);

      const padL = 56;
      const padR = 18;
      const font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.font = font;

      const drawTimeRegion = (top: number, h: number) => {
        const padT = 18;
        const padB = 24;
        const plotW = cssW - padL - padR;
        const plotH = Math.max(20, h - padT - padB);
        const y0 = top + padT;

        const count = visibleSamples;
        let vMin = Infinity;
        let vMax = -Infinity;
        for (let i = 0; i < count; i++) {
          const v = generated.values[i];
          if (v < vMin) vMin = v;
          if (v > vMax) vMax = v;
        }
        if (!Number.isFinite(vMin) || !Number.isFinite(vMax)) {
          vMin = -1;
          vMax = 1;
        }
        const span = vMax - vMin;
        const margin = span > 1e-12 ? span * 0.1 : 0.5;
        const yMin = vMin - margin;
        const yMax = vMax + margin;

        // Horizontal gridlines & labels
        ctx.strokeStyle = pal.grid;
        ctx.lineWidth = 1;
        ctx.fillStyle = pal.text;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const isInt = generated.stats.isInteger;
        const yTicks = 4;
        for (let i = 0; i <= yTicks; i++) {
          const frac = i / yTicks;
          const py = y0 + plotH * (1 - frac);
          const val = yMin + (yMax - yMin) * frac;
          ctx.beginPath();
          ctx.moveTo(padL, py);
          ctx.lineTo(padL + plotW, py);
          ctx.stroke();
          const label =
            isInt && yMax - yMin >= 4
              ? String(Math.round(val))
              : val.toFixed(Math.abs(yMax - yMin) < 0.2 ? 3 : 2);
          ctx.fillText(label, padL - 6, py);
        }

        // Zero axis highlight if visible
        if (yMin < 0 && yMax > 0) {
          const pyZero = y0 + plotH * (1 - (0 - yMin) / (yMax - yMin));
          ctx.save();
          ctx.strokeStyle = pal.axis;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(padL, pyZero);
          ctx.lineTo(padL + plotW, pyZero);
          ctx.stroke();
          ctx.restore();
        }

        // X ticks
        ctx.textBaseline = 'top';
        const t0 = generated.time[0] ?? 0;
        const t1 = generated.time[Math.max(0, count - 1)] ?? 1;
        const xTicks = 4;
        for (let i = 0; i <= xTicks; i++) {
          const frac = i / xTicks;
          const px = padL + plotW * frac;
          const tv = t0 + (t1 - t0) * frac;
          ctx.strokeStyle = pal.grid;
          ctx.beginPath();
          ctx.moveTo(px, y0);
          ctx.lineTo(px, y0 + plotH);
          ctx.stroke();
          ctx.fillStyle = pal.text;
          ctx.textAlign = i === 0 ? 'left' : i === xTicks ? 'right' : 'center';
          const label = tv === 0 ? '0' : formatQuantity(tv, 's', 3, 'si', 'none');
          ctx.fillText(label, px, y0 + plotH + 5);
        }

        // Panel title
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = pal.text;
        ctx.fillText(
          `${t('stim.plot.time')} (${isInt ? t('stim.plot.codeAxis') : t('stim.plot.ampAxis')})`,
          padL + 4,
          top + 4,
        );

        // Waveform polyline (zero-order hold staircase when integer-stepped & zoomed in)
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        const mapY = (v: number) => y0 + plotH * (1 - (v - yMin) / (yMax - yMin));
        if (count <= plotW * 2) {
          const drawStair = isInt && count <= plotW;
          let prevPy = 0;
          for (let i = 0; i < count; i++) {
            const px = padL + (count > 1 ? (i / (count - 1)) * plotW : 0);
            const py = mapY(generated.values[i]);
            if (i === 0) {
              ctx.moveTo(px, py);
            } else {
              if (drawStair) ctx.lineTo(px, prevPy);
              ctx.lineTo(px, py);
            }
            prevPy = py;
          }
        } else {
          const cols = Math.floor(plotW);
          for (let c = 0; c < cols; c++) {
            const s0 = Math.floor((c / cols) * count);
            const s1 = Math.max(s0 + 1, Math.floor(((c + 1) / cols) * count));
            let lo = Infinity;
            let hi = -Infinity;
            for (let i = s0; i < s1 && i < count; i++) {
              const v = generated.values[i];
              if (v < lo) lo = v;
              if (v > hi) hi = v;
            }
            const px = padL + c;
            if (c === 0) ctx.moveTo(px, mapY(lo));
            ctx.lineTo(px, mapY(hi));
            ctx.lineTo(px, mapY(lo));
          }
        }
        ctx.stroke();

        // Crosshair
        if (hover && hover.x >= padL && hover.x <= padL + plotW && hover.y >= top && hover.y <= top + h) {
          const fx = (hover.x - padL) / plotW;
          const idx = Math.min(count - 1, Math.max(0, Math.round(fx * (count - 1))));
          const cx = padL + (count > 1 ? (idx / (count - 1)) * plotW : 0);
          const cy = mapY(generated.values[idx]);
          ctx.strokeStyle = pal.crosshair;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, y0);
          ctx.lineTo(cx, y0 + plotH);
          ctx.stroke();
          ctx.fillStyle = pal.accent;
          ctx.beginPath();
          ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const drawSpectrumRegion = (top: number, h: number) => {
        const padT = 18;
        const padB = 24;
        const plotW = cssW - padL - padR;
        const plotH = Math.max(20, h - padT - padB);
        const y0 = top + padT;

        const nBins = spectrum.freqs.length;
        const fMax = spectrum.freqs[nBins - 1] || generated.stats.fs / 2;
        const fMin = freqScale === 'log' ? Math.max(spectrum.freqs[1] || 1, fMax / 10000) : 0;
        const dbMax = Math.ceil((Math.max(0, spectrum.peakDb) + 10) / 20) * 20;
        const dbMin = dbMax - 140;

        // Grid & Y labels
        ctx.strokeStyle = pal.grid;
        ctx.lineWidth = 1;
        ctx.fillStyle = pal.text;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const yTicks = 4;
        for (let i = 0; i <= yTicks; i++) {
          const frac = i / yTicks;
          const py = y0 + plotH * (1 - frac);
          const db = dbMin + (dbMax - dbMin) * frac;
          ctx.beginPath();
          ctx.moveTo(padL, py);
          ctx.lineTo(padL + plotW, py);
          ctx.stroke();
          ctx.fillText(`${Math.round(db)}`, padL - 6, py);
        }

        // X ticks
        ctx.textBaseline = 'top';
        const xTicks = 4;
        for (let i = 0; i <= xTicks; i++) {
          const frac = i / xTicks;
          const px = padL + plotW * frac;
          const fVal =
            freqScale === 'log' && fMin > 0 && fMax > fMin
              ? fMin * Math.pow(fMax / fMin, frac)
              : frac * fMax;
          ctx.strokeStyle = pal.grid;
          ctx.beginPath();
          ctx.moveTo(px, y0);
          ctx.lineTo(px, y0 + plotH);
          ctx.stroke();
          ctx.fillStyle = pal.text;
          ctx.textAlign = i === 0 ? 'left' : i === xTicks ? 'right' : 'center';
          const label = fVal === 0 ? '0' : formatQuantity(fVal, 'Hz', 3, 'si', 'none');
          ctx.fillText(label, px, y0 + plotH + 5);
        }

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = pal.text;
        ctx.fillText(`${t('stim.plot.spectrum')} (${t('stim.plot.magAxis')})`, padL + 4, top + 4);

        const mapX = (f: number) => {
          if (freqScale === 'log' && fMin > 0 && fMax > fMin) {
            const clamped = Math.max(fMin, Math.min(fMax, f));
            return padL + (Math.log10(clamped / fMin) / Math.log10(fMax / fMin)) * plotW;
          }
          return padL + (f / Math.max(1e-12, fMax)) * plotW;
        };
        const mapY = (db: number) => {
          const clamped = Math.max(dbMin, Math.min(dbMax, db));
          return y0 + plotH * (1 - (clamped - dbMin) / (dbMax - dbMin));
        };

        // Spectrum trace (peak-hold per pixel column so sharp tones never disappear)
        const startBin = freqScale === 'log' ? 1 : 0;
        const cols = Math.floor(plotW);
        const colPeak = new Float64Array(cols);
        colPeak.fill(-Infinity);
        for (let b = startBin; b < nBins; b++) {
          const px = Math.floor(mapX(spectrum.freqs[b]) - padL);
          const col = Math.max(0, Math.min(cols - 1, px));
          if (spectrum.magDb[b] > colPeak[col]) colPeak[col] = spectrum.magDb[b];
        }

        ctx.strokeStyle = pal.secondary;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        let started = false;
        for (let c = 0; c < cols; c++) {
          if (!Number.isFinite(colPeak[c])) continue;
          const px = padL + c;
          const py = mapY(colPeak[c]);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();

        if (hover && hover.x >= padL && hover.x <= padL + plotW && hover.y >= top && hover.y <= top + h) {
          ctx.strokeStyle = pal.crosshair;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(hover.x, y0);
          ctx.lineTo(hover.x, y0 + plotH);
          ctx.stroke();
        }
      };

      const drawHistogramRegion = (top: number, h: number) => {
        const padT = 20;
        const padB = 26;
        const plotW = cssW - padL - padR;
        const plotH = Math.max(20, h - padT - padB);
        const y0 = top + padT;

        ctx.strokeStyle = pal.grid;
        ctx.lineWidth = 1;
        ctx.fillStyle = pal.text;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= 4; i++) {
          const frac = i / 4;
          const py = y0 + plotH * (1 - frac);
          ctx.beginPath();
          ctx.moveTo(padL, py);
          ctx.lineTo(padL + plotW, py);
          ctx.stroke();
          ctx.fillText(String(Math.round(histogram.maxCount * frac)), padL - 6, py);
        }

        const bins = histogram.counts.length;
        const barW = plotW / bins;
        ctx.fillStyle = pal.accentFill;
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1;
        for (let b = 0; b < bins; b++) {
          const barH = (histogram.counts[b] / histogram.maxCount) * plotH;
          const x = padL + b * barW;
          const y = y0 + plotH - barH;
          ctx.fillRect(x + 0.5, y, Math.max(1, barW - 1), barH);
          ctx.strokeRect(x + 0.5, y, Math.max(1, barW - 1), barH);
        }

        ctx.textBaseline = 'top';
        ctx.fillStyle = pal.text;
        for (let i = 0; i <= 4; i++) {
          const frac = i / 4;
          const v = histogram.min + (histogram.max - histogram.min) * frac;
          ctx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
          const lbl = generated.stats.isInteger ? String(Math.round(v)) : `${v.toFixed(2)} V`;
          ctx.fillText(lbl, padL + plotW * frac, y0 + plotH + 6);
        }

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`${t('stim.plot.hist')} (${t('stim.plot.countAxis')})`, padL + 4, top + 4);
      };

      if (viewMode === 'split') {
        const half = Math.floor(cssH / 2);
        drawTimeRegion(0, half - 2);
        ctx.strokeStyle = pal.grid;
        ctx.beginPath();
        ctx.moveTo(0, half);
        ctx.lineTo(cssW, half);
        ctx.stroke();
        drawSpectrumRegion(half + 2, cssH - half - 2);
      } else if (viewMode === 'time') {
        drawTimeRegion(0, cssH);
      } else if (viewMode === 'spectrum') {
        drawSpectrumRegion(0, cssH);
      } else {
        drawHistogramRegion(0, cssH);
      }

      ctx.restore();
    };

    draw();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => draw());
      ro.observe(wrap);
      return () => ro.disconnect();
    }
    return undefined;
  }, [generated, spectrum, histogram, viewMode, visibleSamples, freqScale, hover, themeTick, theme, t]);

  const viewTabs: readonly PillTabItem<PlotViewMode>[] = [
    { id: 'split', label: t('stim.plot.split') },
    { id: 'time', label: t('stim.plot.time') },
    { id: 'spectrum', label: t('stim.plot.spectrum') },
    { id: 'hist', label: t('stim.plot.hist') },
  ];

  return (
    <section className={styles.card} aria-labelledby="stim-plot-title">
      <div className={styles.cardHeader}>
        <h2 id="stim-plot-title" className={styles.cardTitle}>
          {t('stim.plot.title')}
        </h2>
        <PillTabs<PlotViewMode>
          items={viewTabs}
          value={viewMode}
          onChange={setViewMode}
          ariaLabel={t('stim.plot.viewAria')}
          size="sm"
          idPrefix="stim-plot-view"
        />
      </div>

      <div className={styles.plotControls}>
        {(viewMode === 'split' || viewMode === 'time') && (
          <div className={styles.plotToolbarGroup}>
            <span className={styles.miniLabel}>{t('stim.plot.zoomLabel')}</span>
            <select
              aria-label={t('stim.plot.zoomLabel')}
              className={styles.miniSelect}
              value={timeSpan}
              onChange={(e) => setTimeSpan(Number(e.target.value))}
            >
              <option value={64}>64 pts</option>
              <option value={256}>256 pts</option>
              <option value={1024}>1024 pts</option>
              <option value={0}>{t('stim.plot.zoomAll')}</option>
            </select>
          </div>
        )}

        {(viewMode === 'split' || viewMode === 'spectrum') && (
          <div className={styles.plotToolbarGroup}>
            <span className={styles.miniLabel}>{t('stim.plot.windowLabel')}</span>
            <select
              aria-label={t('stim.plot.windowLabel')}
              className={styles.miniSelect}
              value={fftWindow}
              onChange={(e) => setFftWindow(e.target.value as 'rect' | 'hann')}
            >
              <option value="rect">{t('stim.plot.winRect')}</option>
              <option value="hann">{t('stim.plot.winHann')}</option>
            </select>

            <span className={styles.miniLabel}>{t('stim.plot.xScaleLabel')}</span>
            <select
              aria-label={t('stim.plot.xScaleLabel')}
              className={styles.miniSelect}
              value={freqScale}
              onChange={(e) => setFreqScale(e.target.value as 'linear' | 'log')}
            >
              <option value="linear">{t('stim.plot.xLin')}</option>
              <option value="log">{t('stim.plot.xLog')}</option>
            </select>
          </div>
        )}
      </div>

      <div className={styles.canvasWrap} ref={wrapRef}>
        <canvas
          ref={canvasRef}
          data-testid="stimulus-canvas"
          className={styles.canvas}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setHover({ x: e.clientX - rect.left, y: e.clientY - rect.top });
          }}
          onMouseLeave={() => setHover(null)}
        />
      </div>

      <div className={styles.readoutBar}>
        <span>{readoutText}</span>
        <span>
          Peak: {formatQuantity(spectrum.peakFreqHz, 'Hz', 4, 'si', 'none')} ({spectrum.peakDb.toFixed(1)} dBV)
        </span>
      </div>
    </section>
  );
}
