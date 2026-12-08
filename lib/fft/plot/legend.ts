// U2b-2 (P15): what the page's legend lists for a scene, part of the scene chunk: every series of the figure (hidden
// ones too, `visible` false), each in the colour the scene draws it and the legend box's own colours in the drawn
// theme (the plotter's legendBg and legendBorder), so the page's legend looks as the figure's own did.
import { type SiteShade, resolvePlotTheme } from '../../plotter/types';
import { shownColor } from '../../plotter/traceStyle';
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
}

export function sceneLegend(scene: FftScene, shade: SiteShade): LegendLook {
  const theme = resolvePlotTheme(scene.figure.theme, shade);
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
  };
}
