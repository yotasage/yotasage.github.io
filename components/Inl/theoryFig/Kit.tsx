/**
 * T2 (phase 9, D67, D68, D70): the kit every theory figure is drawn with. A figure's data comes from lib/inl/theory/
 * (`FigData`: panels of items in a 340 × 220 view box, the numbers its words show, its word keys); this file only draws
 * it, as inline SVG: `Fig` (the panels' wrapping row, the slot for a slider, the caption "Figure n. …"), `Panel` (one SVG, `role="img"` with its text alternative, the plot areas by `Axes`, the
 * items), `Axes` (plot area on --pl-canvas, horizontal grid, tick labels by `tickText`, axis words, the zero line), the
 * item views (`Mark` for paths and circles by role (`data-role`), `Label` for words with their numbers in `data-v`; `Stairs`, `Bars`,
 * `Brace` and `Arrow` name the usual marks), `useFigWords` (a figure's words in the page's language, filled with its
 * numbers) and `usePaletteVars` (the analyser's data colours of the shown theme as `--fig-c<n>`, so a theme switch
 * recolours without recomputing anything). T3: `FigStart`/`FigEnd` time each figure's first render (User Timing
 * `inl-fig:<id>`, D72's 30 ms, measured by area `theoryfig`). T4: `Fig` draws a figure's content, LazyFig.tsx the
 * `<figure>` around it. Styles: styles/InlTheoryFig.module.css.
 */
import React, { useMemo } from 'react';
import {
  dataV, fillWords, FONT, FONT_SMALL, tickText, VIEW_H, VIEW_W,
  type FigData, type FigValue, type Item, type Loc, type Panel as PanelData, type PathItem, type Plot, type TextItem, type Tone,
} from '../../../lib/inl/theory/frame';
import { useI18n } from '../../../lib/ui/i18n';
import { DEFAULT_PALETTES } from '../../../lib/ui/swatches';
import css from '../../../styles/InlTheoryFig.module.css';
import { useDsTheme } from '../useDsTheme';

/** The analyser's log order (components/Inl/format.ts LOG_COLOURS) as slots of DEFAULT_PALETTES: blue, vermilion,
 *  bluish green, reddish purple, orange, sky blue, yellow, black/white. */
const LOG_SLOTS = [4, 5, 2, 6, 0, 1, 3, 7] as const;

/** The shown theme's data colours as `--fig-c0` … `--fig-c7` (set on the figure; marks take them through --k). */
export function usePaletteVars(): React.CSSProperties {
  const theme = useDsTheme();
  return useMemo(() => {
    const set = DEFAULT_PALETTES[theme === 'dark' || theme === 'hc' ? theme : 'light'];
    const out: Record<string, string> = {};
    LOG_SLOTS.forEach((slot, i) => {
      out[`--fig-c${i}`] = set[slot];
    });
    return out as React.CSSProperties;
  }, [theme]);
}

const TONE: Record<Tone, string> = { accent: 'var(--pl-accent)', bad: 'var(--pl-bad)', muted: 'var(--pl-ink-3)', ink: 'var(--pl-ink)' };

/** A mark's colour as the custom property its role's class reads. */
const kStyle = (it: { c?: number; tone?: Tone }): React.CSSProperties =>
  ({ '--k': it.c !== undefined ? `var(--fig-c${it.c})` : TONE[it.tone ?? 'ink'] }) as React.CSSProperties;

export interface FigWords {
  loc: Loc;
  /** The figure's word `key`, filled with its numbers (`vals` first). */
  w(key: string, vals?: Record<string, FigValue>): string;
  /** The numbers that word shows (`data-v`). */
  v(key: string, vals?: Record<string, FigValue>): string;
  t: ReturnType<typeof useI18n>['t'];
}

/** A figure's words in the page's language (`inl.th.fig.<id>.<key>`). */
export function useFigWords(fig: FigData): FigWords {
  const { t, locale } = useI18n();
  const loc: Loc = locale === 'nb' ? 'nb' : 'en';
  return useMemo(() => {
    const raw = (key: string) => t(`inl.th.fig.${fig.id}.${key}`);
    return { loc, t, w: (key, vals) => fillWords(raw(key), fig, loc, vals), v: (key, vals) => dataV(raw(key), fig, vals) };
  }, [t, loc, fig]);
}

// ---- Marks ----

/** A path or circle drawn by its role (line, dash, dot, fill, guide, zero, arrow, head, brace, leader …). */
export function Mark({ it }: { it: Exclude<Item, TextItem> }) {
  const cls = css[it.role];
  if (it.t === 'circle') return <circle cx={it.x} cy={it.y} r={it.r} className={cls} style={kStyle(it)} data-role={it.role} />;
  return <path d={it.d} className={cls} style={kStyle(it)} data-role={it.role} />;
}

const pathOf = (d: string, role: PathItem['role'], o: { c?: number; tone?: Tone }): PathItem => ({ t: 'path', d, role, ...o });
/** Held levels (frame.ts `heldPath`). */
export const Stairs = ({ d, c, tone }: { d: string; c?: number; tone?: Tone }) => <Mark it={pathOf(d, 'line', { c, tone })} />;
/** Bars (frame.ts `barsPath`). */
export const Bars = ({ d, c, tone }: { d: string; c?: number; tone?: Tone }) => <Mark it={pathOf(d, 'fill', { c, tone })} />;
/** A brace (frame.ts `bracePath`). */
export const Brace = ({ d, c, tone }: { d: string; c?: number; tone?: Tone }) => <Mark it={pathOf(d, 'brace', { c, tone })} />;
/** An arrow's shaft and head (frame.ts `arrowItems`). */
export const Arrow = ({ items }: { items: Item[] }) => (
  <>
    {items.map((it, i) => (it.t === 'text' ? null : <Mark key={i} it={it} />))}
  </>
);

/** Words drawn in a panel; the numbers they show in `data-v` (what area `theoryfig` compares with the engine). */
export function Label({ it, words }: { it: TextItem; words: FigWords }) {
  const s = it.key ? words.w(it.key, it.vals) : (it.text ?? '');
  const dv = it.key ? words.v(it.key, it.vals) : '';
  const cls = `${css[it.role] ?? css.text}${it.tone === 'muted' ? ` ${css.muted}` : ''}`;
  return (
    <text x={it.x} y={it.y} textAnchor={it.anchor} fontSize={it.size ?? FONT} className={cls} data-label={it.key || undefined} data-v={dv || undefined}>
      {s}
    </text>
  );
}

/** One item of a panel. */
export function ItemView({ it, words }: { it: Item; words: FigWords }) {
  return it.t === 'text' ? <Label it={it} words={words} /> : <Mark it={it} />;
}

// ---- Axes ----

/** A plot area: the rect on --pl-canvas with its frame, horizontal grid lines at the Y ticks (and vertical ones at the
 *  X ticks when `xGrid`), tick labels, the axis words and the emphasised zero line. */
export function Axes({ plot, words, xGrid = false }: { plot: Plot; words: FigWords; xGrid?: boolean }) {
  const r = plot.rect;
  const right = r.x + r.w;
  const bottom = r.y + r.h;
  const inY = (at: number) => at >= r.y - 0.01 && at <= bottom + 0.01;
  const yt = plot.y.ticks.filter((tk) => inY(tk.at));
  // A signed plot (INL, DNL: it has a zero line) is structured by its zero line and dashed guides, which a grid line
  // at the same tick would hide (solid over dashed in High Contrast); other plots get horizontal grid lines.
  let grid = '';
  if (plot.zeroAt === undefined) for (const tk of yt) grid += `M${r.x} ${tk.at.toFixed(2)}H${right}`;
  if (xGrid && plot.x) for (const tk of plot.x.ticks) grid += `M${tk.at.toFixed(2)} ${r.y}V${bottom}`;
  let marks = '';
  if (plot.x) for (const tk of plot.x.ticks) marks += `M${tk.at.toFixed(2)} ${bottom}v3`;
  const cy = r.y + r.h / 2;
  return (
    <g>
      <rect x={r.x} y={r.y} width={r.w} height={r.h} className={css.frame} />
      {grid && <path d={grid} className={css.grid} />}
      {plot.zeroAt !== undefined && inY(plot.zeroAt) && <path d={`M${r.x} ${plot.zeroAt.toFixed(2)}H${right}`} className={css.zero} />}
      {marks && <path d={marks} className={css.tickMark} />}
      {yt.map((tk) => (
        <text key={`y${tk.v}`} x={r.x - 5} y={tk.at + 3.5} textAnchor="end" fontSize={FONT_SMALL} className={css.tick}>
          {tickText(tk, words.loc)}
        </text>
      ))}
      {plot.x?.ticks.map((tk) => (
        <text key={`x${tk.v}`} x={tk.at} y={bottom + 14} textAnchor="middle" fontSize={FONT_SMALL} className={css.tick}>
          {tickText(tk, words.loc)}
        </text>
      ))}
      {plot.y.key && (
        <text transform={`translate(13 ${cy.toFixed(2)}) rotate(-90)`} textAnchor="middle" fontSize={FONT_SMALL} className={css.axisLabel} data-axis="y">
          {words.w(plot.y.key)}
        </text>
      )}
      {plot.x?.key && (
        <text x={r.x + r.w / 2} y={Math.min(VIEW_H - 4, bottom + 30)} textAnchor="middle" fontSize={FONT_SMALL} className={css.axisLabel} data-axis="x">
          {words.w(plot.x.key)}
        </text>
      )}
    </g>
  );
}

// ---- Panels and the figure ----

/** One panel: its title (when it has one) above an SVG of the fixed view box. `alt` is the text alternative. */
export function Panel({ panel, words, alt, xGrid, children }: { panel: PanelData; words: FigWords; alt: string; xGrid?: boolean; children?: React.ReactNode }) {
  return (
    <div className={css.panel} data-panel={panel.id}>
      {panel.key && <div className={css.panelTitle}>{words.w(panel.key)}</div>}
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={alt} className={css.svg}>
        {panel.plots.map((p, i) => (
          <Axes key={i} plot={p} words={words} xGrid={xGrid} />
        ))}
        {panel.items.map((it, i) => (
          <ItemView key={i} it={it} words={words} />
        ))}
        {children}
      </svg>
    </div>
  );
}

/** The text alternative's key of panel `i`: `alt` for a figure of one panel, `altA`, `altB` … for more. */
export const altKey = (fig: FigData, i: number): string => (fig.panels.length > 1 ? `alt${fig.panels[i].id.toUpperCase()}` : 'alt');

/** Every panel of a figure as its data says. */
export function Panels({ fig, words }: { fig: FigData; words: FigWords }) {
  return (
    <>
      {fig.panels.map((p, i) => (
        <Panel key={p.id} panel={p} words={words} alt={words.w(altKey(fig, i))} />
      ))}
    </>
  );
}

/** The caption "Figure n. …" (also drawn by the placeholder, LazyFig.tsx, so it shows at once). */
export function Caption({ no, text, t }: { no: number; text: string; t: FigWords['t'] }) {
  return (
    <figcaption className={css.cap}>
      <span className={css.no}>{t('inl.th.fig.no', { n: no })}</span> {text}
    </figcaption>
  );
}

/** A figure's content: the panels in a wrapping row, `controls` (a slider and its readouts) under them, and the
 *  caption. T4: the `<figure id="inl-fig-<id>">` around it is LazyFig.tsx's, the same element for the placeholder and
 *  the drawn figure, so a link's focus and place survive the swap. */
export function Fig({ fig, no, words, controls, children }: { fig: FigData; no: number; words: FigWords; controls?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <>
      <div className={css.panels}>{children ?? <Panels fig={fig} words={words} />}</div>
      {controls}
      <Caption no={no} text={words.w('cap')} t={words.t} />
    </>
  );
}

/** A figure with no controls, drawn from its data alone. */
export function StaticFig({ fig, no }: { fig: FigData; no: number }) {
  const words = useFigWords(fig);
  return <Fig fig={fig} no={no} words={words} />;
}

export { css as figCss };

// ---- T3 (D72): the first render of each figure, timed ----

const figT0 = new Map<string, number>();
const figTimed = new Set<string>();

/** Rendered just before a figure's view (LazyFig.tsx): the start of its first render. */
export function FigStart({ id }: { id: string }) {
  figT0.set(id, performance.now());
  return null;
}

/** Rendered just after it: User Timing entry `inl-fig:<id>` (what area `theoryfig` prints and sums), the render of
 *  the figure's whole subtree the first time it is drawn, its data computed in it (React renders children depth
 *  first, so between these two). */
export function FigEnd({ id }: { id: string }) {
  const t0 = figT0.get(id);
  if (t0 !== undefined && !figTimed.has(id)) {
    figTimed.add(id);
    performance.measure(`inl-fig:${id}`, { start: t0, end: performance.now() });
  }
  return null;
}
