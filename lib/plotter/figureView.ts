/**
 * The view of a figure (pan and zoom limits), kept apart from the document (architecture §3, step B2).
 *
 * `FigureConfig` still carries `xLim`, `yLeftLim`, `yRightLim` and per-subplot `yLeftLim` / `yRightLim`, because the
 * layout, the renderers and the exporters read them there. In the per-figure state (`session.ts`) the document's copy
 * of those fields is always empty (`null`, no per-subplot limits) and the limits live in a sibling `FigureView`;
 * `withView` merges the two into the `FigureConfig` the renderers draw. Typed limits are the document's
 * `homeXLim` / `homeYLeftLim`, which the layout uses whenever the view has no limit of its own.
 */

import type { ZoomViewEntry } from './history';
import type { FigureConfig, SubplotConfig } from './types';

/** Pan and zoom limits of one figure; the same shape as a zoom history entry. */
export type FigureView = ZoomViewEntry;

export type Limits = [number, number];

/** The top-level figure fields that belong to the view, not the document. */
export const VIEW_FIGURE_KEYS = ['xLim', 'yLeftLim', 'yRightLim'] as const;

export function emptyView(): FigureView {
  return { xLim: null, yLeftLim: null, yRightLim: null, subplotYLimits: null, subplotYRightLimits: null };
}

function validLim(lim: Limits | null | undefined): lim is Limits {
  return !!lim && Number.isFinite(lim[0]) && Number.isFinite(lim[1]) && lim[1] > lim[0];
}

function copyLim(lim: Limits | null | undefined): Limits | null {
  return validLim(lim) ? [lim[0], lim[1]] : null;
}

function limitsOf(
  subplotConfigs: Record<number, SubplotConfig> | undefined,
  side: 'yLeftLim' | 'yRightLim'
): Record<number, Limits> | null {
  if (!subplotConfigs) return null;
  let out: Record<number, Limits> | null = null;
  for (const [key, cfg] of Object.entries(subplotConfigs)) {
    const lim = cfg?.[side];
    if (validLim(lim)) (out ??= {})[Number(key)] = [lim[0], lim[1]];
  }
  return out;
}

/** True when the view has no limit at all (everything auto or the document's typed limits). */
export function isEmptyView(view: FigureView): boolean {
  return (
    !view.xLim &&
    !view.yLeftLim &&
    !view.yRightLim &&
    !(view.subplotYLimits && Object.keys(view.subplotYLimits).length) &&
    !(view.subplotYRightLimits && Object.keys(view.subplotYRightLimits).length)
  );
}

/** The view limits a merged figure carries. */
export function viewOfFigure(figure: Pick<FigureConfig, 'xLim' | 'yLeftLim' | 'yRightLim' | 'subplotConfigs'>): FigureView {
  return {
    xLim: copyLim(figure.xLim),
    yLeftLim: copyLim(figure.yLeftLim),
    yRightLim: copyLim(figure.yRightLim),
    subplotYLimits: limitsOf(figure.subplotConfigs, 'yLeftLim'),
    subplotYRightLimits: limitsOf(figure.subplotConfigs, 'yRightLim'),
  };
}

/** `subplotConfigs` without any limits; subplots left with nothing are dropped, `undefined` when none is left. */
export function stripSubplotLimits(
  subplotConfigs: Record<number, SubplotConfig> | undefined
): Record<number, SubplotConfig> | undefined {
  if (!subplotConfigs) return undefined;
  let out: Record<number, SubplotConfig> | undefined;
  for (const [key, cfg] of Object.entries(subplotConfigs)) {
    if (!cfg) continue;
    const { yLeftLim: _l, yRightLim: _r, ...rest } = cfg;
    void _l;
    void _r;
    if (Object.values(rest).some((v) => v !== undefined)) (out ??= {})[Number(key)] = rest;
  }
  return out;
}

/** The document part of a figure: every view limit removed. Returns the same object when it holds none. */
export function documentFigure(figure: FigureConfig): FigureConfig {
  const subs = figure.subplotConfigs;
  const subsHaveLimits =
    !!subs && Object.values(subs).some((c) => c && (c.yLeftLim != null || c.yRightLim != null));
  if (figure.xLim == null && figure.yLeftLim == null && figure.yRightLim == null && !subsHaveLimits) return figure;
  const out: FigureConfig = { ...figure, xLim: null, yLeftLim: null, yRightLim: null };
  if (subsHaveLimits) {
    const stripped = stripSubplotLimits(subs);
    if (stripped) out.subplotConfigs = stripped;
    else delete out.subplotConfigs;
  }
  return out;
}

/** Splits a merged figure (as saved before B2, or as the page builds it today) into document and view. */
export function splitFigureView(figure: FigureConfig): { figure: FigureConfig; view: FigureView } {
  return { figure: documentFigure(figure), view: viewOfFigure(figure) };
}

/** The figure the layout, renderers and exporters read: the document with the view's limits written in. */
export function withView(figure: FigureConfig, view: FigureView): FigureConfig {
  if (isEmptyView(view)) return figure;
  let subs: Record<number, SubplotConfig> | undefined = figure.subplotConfigs;
  const left = view.subplotYLimits;
  const right = view.subplotYRightLimits;
  if ((left && Object.keys(left).length) || (right && Object.keys(right).length)) {
    const merged: Record<number, SubplotConfig> = { ...(subs ?? {}) };
    for (const [k, lim] of Object.entries(left ?? {})) {
      const i = Number(k);
      if (validLim(lim)) merged[i] = { ...(merged[i] ?? {}), yLeftLim: [lim[0], lim[1]] };
    }
    for (const [k, lim] of Object.entries(right ?? {})) {
      const i = Number(k);
      if (validLim(lim)) merged[i] = { ...(merged[i] ?? {}), yRightLim: [lim[0], lim[1]] };
    }
    subs = merged;
  }
  return { ...figure, xLim: view.xLim, yLeftLim: view.yLeftLim, yRightLim: view.yRightLim, subplotConfigs: subs };
}

function sameLim(a: Limits | null | undefined, b: Limits | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a[0] === b[0] && a[1] === b[1];
}

function sameLimitMap(a: Record<number, Limits> | null | undefined, b: Record<number, Limits> | null | undefined): boolean {
  const ka = a ? Object.keys(a) : [];
  const kb = b ? Object.keys(b) : [];
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!sameLim(a![Number(k)], b?.[Number(k)])) return false;
  return true;
}

export function sameView(a: FigureView, b: FigureView): boolean {
  return (
    sameLim(a.xLim, b.xLim) &&
    sameLim(a.yLeftLim, b.yLeftLim) &&
    sameLim(a.yRightLim, b.yRightLim) &&
    sameLimitMap(a.subplotYLimits, b.subplotYLimits) &&
    sameLimitMap(a.subplotYRightLimits, b.subplotYRightLimits)
  );
}

/**
 * Splits a `FigureConfig` patch as the page builds it today (pan, zoom, `buildYLimitPatch`, the axis popover, the
 * Style panel) into its document part and the view it asks for. `subplotConfigs` in a patch replaces the whole map, so
 * its limits become the new per-subplot view and the rest (labels, scales, height weights) the document's map.
 * `base` is the current merged figure, for the view fields the patch does not name.
 */
export function splitFigurePatch(
  patch: Partial<FigureConfig>,
  base: FigureConfig
): { doc: Partial<FigureConfig>; view: FigureView | null } {
  const doc: Partial<FigureConfig> = { ...patch };
  let touchesView = false;
  for (const k of VIEW_FIGURE_KEYS) {
    if (k in patch) {
      touchesView = true;
      delete doc[k];
    }
  }
  if ('subplotConfigs' in patch) {
    const subs = patch.subplotConfigs;
    const hadLimits = !!subs && Object.values(subs).some((c) => c && ('yLeftLim' in c || 'yRightLim' in c));
    const baseHadLimits = !!limitsOf(base.subplotConfigs, 'yLeftLim') || !!limitsOf(base.subplotConfigs, 'yRightLim');
    if (hadLimits || baseHadLimits) touchesView = true;
    doc.subplotConfigs = stripSubplotLimits(subs);
  }
  if (!touchesView) return { doc, view: null };
  const merged = { ...base, ...patch } as FigureConfig;
  return { doc, view: viewOfFigure(merged) };
}
