// U2b-2 (P15): what the page's legend lists for a scene, part of the scene chunk: every series of the figure (hidden
// ones too, `visible` false), each in the colour the scene draws it and the legend box's own colours in the drawn
// theme (the plotter's legendBg and legendBorder), so the page's legend looks as the figure's own did.
import { type SiteShade, resolvePlotTheme } from '../../plotter/types';
import { shownColor } from '../../plotter/traceStyle';
import { mapValueToPx } from '../../plotter/layout';
import { crisp } from '../../plotter/render/ctx';
import { stackLabel } from '../../plotter/scene/displayPlot';
import type { FftScene } from './scene';

export interface LegendSeries {
  id: string;
  label: string;
  color: string;
  dashed: boolean;
  shown: boolean;
}

export interface LegendLook {
  series: LegendSeries[];
  bg: string;
  border: string;
  fg: string;
  /** U7b (BL313): the band from the top of the highest to the bottom of the lowest label of a horizontal reference
   *  line (canvas px; the plotter puts each at the plot's right, 18 px above its line and 15 px high, stacked, U7c), which the
   *  legend's first place keeps clear of; null without such labels. */
  notes: { top: number; bottom: number } | null;
}

export function sceneLegend(scene: FftScene, shade: SiteShade): LegendLook {
  const theme = resolvePlotTheme(scene.figure.theme, shade);
  const s = scene.sub;
  let top = Infinity;
  let bottom = -Infinity;
  const stacked: number[] = [];
  for (const r of scene.figure.refLines) {
    if (r.orientation !== 'h' || !r.label) continue;
    const y0 = Math.max(s.y + 4, crisp(mapValueToPx(r.value, r.yAxis === 'right' && s.yRight ? s.yRight : s.yLeft, s.y, s.height, true)) - 18);
    // U7c (BL317): stacked as the plotter stacks them (they share the plot's right edge, so only heights count).
    const y = y0 + stackLabel(stacked, 0, 1, y0, 15, s.y + 4, s.y + s.height);
    if (y > s.y + s.height) continue;
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 15);
  }
  return {
    series: scene.traces.map((t) => ({
      id: t.config.id,
      label: t.config.label,
      color: shownColor(theme, t.config.color),
      dashed: t.config.lineStyle !== 'solid',
      shown: t.config.visible,
    })),
    bg: theme.legendBg,
    border: theme.legendBorder,
    fg: theme.fg,
    notes: top <= bottom ? { top, bottom } : null,
  };
}
