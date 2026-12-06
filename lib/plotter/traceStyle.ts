/**
 * How a trace is drawn on the current canvas (U6b, ux.md §11, D24, F40), without touching what is saved:
 *
 * - `shownColor`: a stored colour that is a slot of one default palette (light, dark, High Contrast) is drawn with
 *   the same slot of the theme's own set when the theme uses one; on a canvas with `minTrace` (High Contrast) every
 *   colour is moved to that contrast. Other colours are drawn as chosen.
 * - `styleTraceConfigs`: with more than eight visible traces, a trace whose shown colour and line style an earlier
 *   visible trace already has gets the next free style (dashed, dotted, dash-dot), so nothing depends on colour alone;
 *   the legend draws the same style. Configs that change are new objects kept per source config, so the trace
 *   resolver keeps its objects from frame to frame; when nothing changes the input array itself is returned.
 */
import { withContrast } from './contrast';
import { DEFAULT_PALETTES, type LineStyle, type PlotThemeTokens, type TraceConfig } from './types';

const SLOT = new Map<string, number>();
for (const set of [DEFAULT_PALETTES.light, DEFAULT_PALETTES.dark, DEFAULT_PALETTES.hc]) set.forEach((c, i) => SLOT.set(c, i));
const DEFAULT_SETS = new Set<readonly string[]>([DEFAULT_PALETTES.light, DEFAULT_PALETTES.dark, DEFAULT_PALETTES.hc]);
const setOf = (theme: PlotThemeTokens): readonly string[] | null => {
  const p = theme.palette;
  for (const s of DEFAULT_SETS) if (s.length === p.length && s.every((c, i) => c === p[i])) return s;
  return null;
};

const shownCache = new WeakMap<PlotThemeTokens, { set: readonly string[] | null; map: Map<string, string> }>();

/** The colour a trace (or cursor) stored as `color` is drawn with on `theme`'s canvas. */
export function shownColor(theme: PlotThemeTokens, color: string): string {
  let c = shownCache.get(theme);
  if (!c) shownCache.set(theme, (c = { set: setOf(theme), map: new Map() }));
  let out = c.map.get(color);
  if (out !== undefined) return out;
  out = color;
  const slot = c.set ? SLOT.get(color.toLowerCase()) : undefined;
  if (slot !== undefined && c.set) out = c.set[slot];
  if (theme.minTrace) {
    try {
      out = withContrast(out, theme.axesBg, theme.minTrace);
    } catch {
      // Not a colour the parser knows (a CSS name): drawn as given.
    }
  }
  c.map.set(color, out);
  return out;
}

/** The styles a repeated colour takes, in order (ux.md §11). */
export const REPEAT_STYLES: readonly LineStyle[] = ['solid', 'dashed', 'dotted', 'dashdot'];
/** More visible traces than this and repeated colours also differ by line style. */
export const STYLE_FROM = 8;

const styled = new WeakMap<TraceConfig, TraceConfig>();
let lastIn: TraceConfig[] | null = null;
let lastTheme: PlotThemeTokens | null = null;
let lastOut: TraceConfig[] = [];

/** `configs` as drawn on `theme`'s canvas (see the file comment); the same array when nothing changes. */
export function styleTraceConfigs(configs: TraceConfig[], theme: PlotThemeTokens): TraceConfig[] {
  if (configs === lastIn && theme === lastTheme) return lastOut;
  let visible = 0;
  for (const c of configs) if (c.visible) visible++;
  const used = visible > STYLE_FROM ? new Map<string, Set<LineStyle>>() : null;
  let out: TraceConfig[] | null = null;
  for (let i = 0; i < configs.length; i++) {
    const cfg = configs[i];
    const color = shownColor(theme, cfg.color);
    let lineStyle = cfg.lineStyle;
    if (used && cfg.visible) {
      let set = used.get(color);
      if (!set) used.set(color, (set = new Set()));
      if (set.has(lineStyle)) lineStyle = REPEAT_STYLES.find((s) => !set!.has(s)) ?? lineStyle;
      set.add(lineStyle);
    }
    let shown = cfg;
    if (color !== cfg.color || lineStyle !== cfg.lineStyle) {
      const prev = styled.get(cfg);
      if (prev && prev.color === color && prev.lineStyle === lineStyle) shown = prev;
      else styled.set(cfg, (shown = { ...cfg, color, lineStyle }));
    }
    if (shown !== cfg && !out) out = configs.slice(0, i);
    if (out) out.push(shown);
  }
  lastIn = configs;
  lastTheme = theme;
  lastOut = out ?? configs;
  return lastOut;
}
