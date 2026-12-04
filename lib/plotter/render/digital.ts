/** Digital timing lanes of a subplot (moved from engine.ts in P3b1): buses, single bits and their visible transitions. */
import { formatDigitalValue } from '../../waveforms/vcd';
import { visibleTransitions } from '../data/digital';
import { PlotLayout, SubplotRect, mapValueToPx } from '../layout';
import type { PlotThemeTokens } from '../types';
import { Ctx2D } from './ctx';

export function drawDigitalSubplot(
  ctx: Ctx2D,
  sub: SubplotRect,
  layout: PlotLayout,
  theme: PlotThemeTokens
): void {
  const tracks = sub.traces;
  const laneCount = Math.max(1, tracks.length);
  const laneH = sub.height / laneCount;
  const padY = Math.max(4, Math.min(8, laneH * 0.16));

  tracks.forEach((tr, idx) => {
    const top = sub.y + idx * laneH;
    const yHi = top + padY;
    const yLo = top + laneH - padY;
    const yMid = 0.5 * (yHi + yLo);

    // Subtle alternating lane tint
    if (idx % 2 === 1) {
      ctx.fillStyle = theme.id === 'dark-scope' ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.028)';
      ctx.fillRect(sub.x, top, sub.width, laneH);
    }

    // Lane divider
    if (idx > 0) {
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(sub.x, top);
      ctx.lineTo(sub.x + sub.width, top);
      ctx.stroke();
    }

    // Left lane name label
    ctx.fillStyle = tr.config.color;
    ctx.font = `600 11px ${theme.fontFamily}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const labelText = tr.config.label.length > 14 ? `${tr.config.label.slice(0, 13)}…` : tr.config.label;
    ctx.fillText(labelText, sub.x - 10, yMid);

    const dig = tr.digital;
    if (!dig || dig.times.length === 0) return;

    const radix = tr.config.radix ?? dig.radix ?? 'hex';
    const isBus = dig.width > 1;

    ctx.save();
    ctx.beginPath();
    ctx.rect(sub.x, top, sub.width, laneH);
    ctx.clip();

    if (!isBus) {
      // 1-bit crisp logic trace
      ctx.strokeStyle = tr.config.color;
      ctx.lineWidth = Math.max(1.5, tr.config.lineWidth);
      ctx.beginPath();
      let started = false;
      const vis = visibleTransitions(dig.times, layout.xDomain.min, layout.xDomain.max);
      for (let i = vis.start; i < vis.end; i++) {
        const t0 = dig.times[i];
        const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : layout.xDomain.max;
        if (t1 < layout.xDomain.min || t0 > layout.xDomain.max) continue;
        const x0 = mapValueToPx(Math.max(t0, layout.xDomain.min), layout.xDomain, sub.x, sub.width);
        const x1 = mapValueToPx(Math.min(t1, layout.xDomain.max), layout.xDomain, sub.x, sub.width);
        const val = dig.values[i].toLowerCase();
        const yv = val === '1' ? yHi : val === '0' ? yLo : yMid;
        if (!started) {
          ctx.moveTo(x0, yv);
          started = true;
        } else {
          ctx.lineTo(x0, yv);
        }
        ctx.lineTo(x1, yv);
      }
      ctx.stroke();
    } else {
      // Multi-bit hexagonal bus envelope with formatted values inside
      const bevel = 4;
      const vis = visibleTransitions(dig.times, layout.xDomain.min, layout.xDomain.max);
      for (let i = vis.start; i < vis.end; i++) {
        const t0 = dig.times[i];
        const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : layout.xDomain.max;
        if (t1 < layout.xDomain.min || t0 > layout.xDomain.max) continue;
        const x0 = mapValueToPx(Math.max(t0, layout.xDomain.min), layout.xDomain, sub.x, sub.width);
        const x1 = mapValueToPx(Math.min(t1, layout.xDomain.max), layout.xDomain, sub.x, sub.width);
        const segW = x1 - x0;
        if (segW < 1) continue;
        const b = Math.min(bevel, segW * 0.28);
        const rawVal = dig.values[i];
        const isUnknown = rawVal.toLowerCase().includes('x') || rawVal.toLowerCase().includes('z');

        ctx.beginPath();
        ctx.moveTo(x0, yMid);
        ctx.lineTo(x0 + b, yHi);
        ctx.lineTo(x1 - b, yHi);
        ctx.lineTo(x1, yMid);
        ctx.lineTo(x1 - b, yLo);
        ctx.lineTo(x0 + b, yLo);
        ctx.closePath();

        ctx.fillStyle = isUnknown
          ? 'rgba(239,68,68,0.18)'
          : theme.id === 'dark-scope'
            ? 'rgba(56,189,248,0.12)'
            : 'rgba(15,118,110,0.09)';
        ctx.fill();
        ctx.strokeStyle = isUnknown ? '#ef4444' : tr.config.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        if (segW >= 34) {
          const text = formatDigitalValue(rawVal, dig.width, radix);
          ctx.fillStyle = theme.fg;
          ctx.font = `600 10.5px ${theme.fontFamily}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, 0.5 * (x0 + x1), yMid, Math.max(10, segW - 10));
        }
      }
    }

    ctx.restore();
  });
}
