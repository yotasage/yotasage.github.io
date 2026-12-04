/** The legend box of the base layer (moved from engine.ts in P3b1); its box is `computeLegendBox`'s, as the hit test's. */
import { computeLegendBox } from '../interaction';
import { PlotLayout } from '../layout';
import type { FigureConfig, PlotThemeTokens } from '../types';
import { Ctx2D, drawMarker, roundedRectPath, setDash } from './ctx';

export function drawLegend(
  ctx: Ctx2D,
  layout: PlotLayout,
  figure: FigureConfig,
  theme: PlotThemeTokens
): void {
  const fontSize = Math.max(9, Math.min(16, figure.fontSize ?? 11.5));
  ctx.save();
  ctx.font = `500 ${fontSize}px ${theme.fontFamily}`;
  const box = computeLegendBox(layout, figure, (s) => ctx.measureText(s).width);
  if (!box) {
    ctx.restore();
    return;
  }

  if (box.outsideTop) {
    let curX = box.x;
    const cy = box.y + box.height * 0.5;
    box.items.forEach((it) => {
      const w = ctx.measureText(it.config.label).width + 32;
      ctx.strokeStyle = it.config.color;
      ctx.lineWidth = 2.2;
      setDash(ctx, it.config.lineStyle);
      ctx.beginPath();
      ctx.moveTo(curX, cy);
      ctx.lineTo(curX + 16, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = theme.fg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.config.label, curX + 21, cy);
      curX += w;
    });
    ctx.restore();
    return;
  }

  // Crisp rounded legend card with subtle elevation shadow
  ctx.save();
  ctx.shadowColor = theme.id === 'dark-scope' ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.08)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = theme.legendBg;
  roundedRectPath(ctx, box.x, box.y, box.width, box.height, 6);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = theme.legendBorder;
  ctx.lineWidth = 1;
  roundedRectPath(ctx, box.x, box.y, box.width, box.height, 6);
  ctx.stroke();

  // Lines between the lanes of a stacked plot (F14)
  if (box.separators.length > 0) {
    ctx.strokeStyle = theme.legendBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const sy of box.separators) {
      const yy = Math.round(box.y + sy) + 0.5;
      ctx.moveTo(box.x + box.padX * 0.5, yy);
      ctx.lineTo(box.x + box.width - box.padX * 0.5, yy);
    }
    ctx.stroke();
  }

  box.items.forEach((it, idx) => {
    const ry = box.y + box.itemY[idx];
    ctx.strokeStyle = it.config.color;
    ctx.lineWidth = 2.2;
    setDash(ctx, it.config.lineStyle);
    ctx.beginPath();
    ctx.moveTo(box.x + box.padX, ry);
    ctx.lineTo(box.x + box.padX + 18, ry);
    ctx.stroke();
    ctx.setLineDash([]);
    if (it.config.marker !== 'none' || figure.mode === 'scatter') {
      drawMarker(
        ctx,
        it.config.marker === 'none' ? 'circle' : it.config.marker,
        box.x + box.padX + 9,
        ry,
        3,
        it.config.color
      );
    }
    ctx.fillStyle = theme.fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(it.config.label, box.x + box.padX + 24, ry, box.width - box.padX * 2 - 24);
  });
  ctx.restore();
}

/**
 * Layer 1 (Base Canvas): Renders background, title, axes, crisp 0.5px grids,
 * shaded spans, reference lines, waveforms, spines, ticks, labels, and legend.
 * Only re-runs when data, view limits, figure styling, or canvas size change.
 */
