/**
 * K27b (BL893): the charts of a figure combined from two of the Export tab's list (`ExportFigure.parts`, kind
 * `combined`): each its kind, source, options and code, as it was in the list. The figure's view, looks, notes and axis
 * labels are its own, on panels and traces named by the part (`a`, `b`: `a-dnl`, `b:inl`; lib/inl/export/stack.ts).
 * `readParts` checks them field by field (a session, the kept settings, a link); `combineFigures` makes the new figure,
 * `swapParts` turns the two round. Part of the tab's shell (D95): it names kinds but imports no chart.
 */
import { goodKind, isObj, readCode, readOptions, readSource, type ExportFigure, type FigureCode, type FigureNote, type FigureView, type OptionValue, type SourceRef, type TraceLook } from './doc';

export interface FigurePart {
  kind: string;
  source: SourceRef;
  options: Readonly<Record<string, OptionValue>>;
  code: FigureCode | null;
}

/** The parts' ids, top to bottom. */
export const PART_IDS = ['a', 'b'] as const;

/** Two parts read back, or null when there are not two good ones. */
export function readParts(v: unknown): readonly FigurePart[] | null {
  if (!Array.isArray(v) || v.length !== PART_IDS.length) return null;
  const out: FigurePart[] = [];
  for (const p of v) {
    const source = isObj(p) ? readSource(p.source) : null;
    if (!isObj(p) || !goodKind(p.kind) || !source) return null;
    out.push({ kind: p.kind, source, options: readOptions(p.options), code: readCode(p.code) });
  }
  return out;
}

/** Whether every part passes `ok` (a figure without parts: its own kind and source). */
export const partsOf = (f: Pick<ExportFigure, 'kind' | 'source' | 'options' | 'code' | 'parts'>): readonly FigurePart[] => f.parts ?? [{ kind: f.kind, source: f.source, options: f.options, code: f.code }];

type Own = Pick<ExportFigure, 'view' | 'looks' | 'notes' | 'labels'>;

/** `own` with its panel ids through `panel` and its trace ids through `trace`. */
function renamed(own: Own, panel: (id: string) => string, trace: (id: string) => string): { view: FigureView; looks: Record<string, TraceLook>; notes: FigureNote[]; labels: Record<string, string> } {
  const labelKey = (k: string) => {
    const at = k.lastIndexOf('.');
    return `${panel(k.slice(0, at))}${k.slice(at)}`;
  };
  return {
    view: { panels: Object.fromEntries(Object.entries(own.view.panels).map(([id, v]) => [panel(id), v])) },
    looks: Object.fromEntries(Object.entries(own.looks).map(([id, v]) => [trace(id), v])),
    notes: own.notes.map((n) => ({ ...n, ...(typeof n.subplot === 'string' ? { subplot: panel(n.subplot) } : {}), ...(typeof n.trace === 'string' ? { trace: trace(n.trace) } : {}) })),
    labels: Object.fromEntries(Object.entries(own.labels).map(([k, v]) => [labelKey(k), v])),
  };
}

/**
 * `a` over `b` as a new figure (`shareX`: on one x axis): each keeps its options, code, ranges, trace looks, axis
 * labels and notes on its own chart; the title is the one of them that has one, the legend's place `a`'s when it is a
 * named one, the size the page's.
 */
export function combineFigures(a: ExportFigure, b: ExportFigure, name: string, shareX: boolean): Omit<ExportFigure, 'id'> {
  const parts = [a, b].map((f): FigurePart => ({ kind: f.kind, source: f.source, options: f.options, code: f.code }));
  const own = [a, b].map((f, i) => {
    const id = PART_IDS[i];
    return renamed(f, (p) => (p === 'main' ? id : `${id}-${p}`), (t) => `${id}:${t}`);
  });
  const notes = own.flatMap((o) => o.notes).map((n, i): FigureNote => ({ ...n, id: `n${i + 1}` }));
  return {
    name,
    kind: 'combined',
    source: a.source,
    parts,
    options: { letters: 'on', sharex: shareX ? 'on' : 'off' },
    code: null,
    view: { panels: { ...own[0].view.panels, ...own[1].view.panels } },
    looks: { ...own[0].looks, ...own[1].looks },
    notes,
    title: a.title || b.title,
    labels: { ...own[0].labels, ...own[1].labels },
    legend: a.legend && typeof a.legend.place === 'string' ? a.legend : null,
    size: null,
    inBatch: true,
  };
}

/** The two charts of a combined figure turned round, with what belongs to each. */
export function swapParts(f: ExportFigure): Omit<ExportFigure, 'id' | 'name'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, name: _name, ...rest } = f;
  if (f.parts?.length !== 2) return rest;
  const flip = (s: string) => (s[0] === 'a' ? `b${s.slice(1)}` : s[0] === 'b' ? `a${s.slice(1)}` : s);
  const parts = [f.parts[1], f.parts[0]];
  return { ...rest, ...renamed(f, flip, flip), source: parts[0].source, parts };
}
