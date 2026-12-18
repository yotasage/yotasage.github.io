/**
 * The headline strip's edits and their undo words (H1, D41, D43), out of config.ts (K13a) so the page's first load,
 * which reads and keeps the strip's doc, does not carry what only the strip's own chunk (HeadlineStrip.tsx) uses.
 */
import {
  autoHead, DEFAULT_HEAD, FIG_IDS, FIGS, goodLimit, goodRef, HEAD_LIMITS, isFig, limitText, presetOf, PRESETS, put, unitsOf,
  type FigId, type HeadDoc, type HeadEdit, type HeadLimit, type HeadTile, type HeadWords, type SourceKind,
} from './config';

/** H2a, H2b: the strip a source kind shows: by source (`autoHead`) it is ADC static on an ADC log (the presets of
 *  notes-H0.md §2 by the shown kind); any other strip, DAC static chosen included, shows as it is. */
export function shownTiles(doc: HeadDoc, kind: SourceKind): HeadDoc {
  if (kind !== 'adc' || !autoHead(doc)) return doc;
  return { ...doc, tiles: PRESETS.adc.map((fig) => ({ fig })) };
}

/** The figure whose home is the rail row `k` on a source kind (the pins, H2b). */
export const figOf = (kind: SourceKind, k: string): FigId | undefined => FIG_IDS.find((f) => FIGS[f][kind] === k);

const sameLimit = (a: HeadLimit | undefined, b: HeadLimit | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const without = (q: HeadTile, k: 'unit' | 'limit'): HeadTile => {
  const out = { ...q };
  delete out[k];
  return out;
};
/** H2b: tiles the visitor edited; DAC static so reached is `chosen` (it stays DAC static on an ADC log). */
const withTiles = (d: HeadDoc, tiles: HeadTile[]): HeadDoc => put({ ...d, tiles }, 'chosen', presetOf(tiles) === 'dac' ? true : undefined);

/** The doc after an edit; the same object when nothing changes or the edit is refused (a 33rd tile, a unit the figure
 *  has not, an INL/DNL limit, which is the Inspector's, a bad limit or reference). */
export function editHead(d: HeadDoc, e: HeadEdit): HeadDoc {
  const at = 'fig' in e ? d.tiles.findIndex((q) => q.fig === e.fig) : -1;
  const tiles = [...d.tiles];
  switch (e.kind) {
    case 'add':
      if (at >= 0 || tiles.length >= HEAD_LIMITS.tiles || !isFig(e.fig)) return d;
      tiles.splice(Math.max(0, Math.min(e.at ?? tiles.length, tiles.length)), 0, { fig: e.fig });
      return withTiles(d, tiles);
    case 'remove':
      if (at < 0) return d;
      tiles.splice(at, 1);
      return withTiles(d, tiles);
    case 'move': {
      const to = Math.max(0, Math.min(Math.round(e.to), tiles.length - 1));
      if (at < 0 || to === at) return d;
      tiles.splice(to, 0, ...tiles.splice(at, 1));
      return withTiles(d, tiles);
    }
    case 'unit': {
      const us = unitsOf(e.fig);
      if (at < 0 || !us.includes(e.unit) || (tiles[at].unit ?? us[0]) === e.unit) return d;
      const rest = without(tiles[at], 'unit');
      tiles[at] = e.unit === us[0] ? rest : { ...rest, unit: e.unit };
      return withTiles(d, tiles);
    }
    case 'preset': {
      if (e.preset === 'auto') return autoHead(d) ? d : put({ ...d, tiles: DEFAULT_HEAD.tiles }, 'chosen', undefined);
      if (presetOf(tiles) === e.preset && (e.preset !== 'dac' || d.chosen)) return d;
      const by = new Map(tiles.map((q) => [q.fig, q.limit]));
      return withTiles(d, PRESETS[e.preset].map((fig) => (by.get(fig) ? { fig, limit: by.get(fig)! } : { fig })));
    }
    case 'limit': {
      if (at < 0) return d;
      const lim = e.limit === null ? undefined : goodLimit(e.fig, e.limit);
      if ((e.limit !== null && !lim) || sameLimit(tiles[at].limit, lim)) return d;
      const rest = without(tiles[at], 'limit');
      tiles[at] = lim ? { ...rest, limit: lim } : rest;
      return withTiles(d, tiles);
    }
    case 'reference': {
      const ref = e.ref === null ? undefined : goodRef(e.ref);
      if ((e.ref !== null && ref === undefined) || ref === d.reference) return d;
      return put(d, 'reference', ref);
    }
    case 'collapse':
      return !!d.collapsed === e.on ? d : put(d, 'collapsed', e.on);
    case 'meter':
      return !!d.meter === e.on ? d : put(d, 'meter', e.on);
  }
}

/** The undo entry's words ("Headline: add Gain error"); null for collapse and the meter view, which are views, not
 *  undo (D43). The page pushes an entry only when `editHead` gave a new doc. */
export function headUndoLabel(e: HeadEdit, t: HeadWords): string | null {
  const what = 'fig' in e ? t(`inl.head.fig.${e.fig}`) : '';
  switch (e.kind) {
    case 'collapse':
    case 'meter':
      return null;
    case 'unit':
      return t('inl.head.undo.unit', { what, u: t(`inl.head.unit.${e.unit}`) });
    case 'preset':
      return t('inl.head.undo.preset', { what: t(`inl.head.preset.${e.preset}`) });
    case 'limit':
      return e.limit ? t('inl.head.undo.limit', { what, lim: limitText(e.limit, t) }) : t('inl.head.undo.noLimit', { what });
    case 'reference':
      return e.ref === null ? t('inl.head.undo.noRef') : t('inl.head.undo.ref', { name: e.ref });
    default:
      return t(`inl.head.undo.${e.kind}`, { what });
  }
}
