/**
 * N4b, ux.md §8: comparing captures. "Align to…" opens AlignDialog.tsx (lazy) for a trace, from the canvas's right-click
 * menu, the Inspector's trace section and the palette; Apply sets the trace's X offset (the O4a transform: one undo
 * entry, kept in workspaces and exports), "Reset alignment" puts it back to its clock part (the way out), and "Add
 * difference" makes the formula trace A − B, which follows later offset changes (useFormulaTraces.ts).
 *
 * With clock time on X (O4a) the alignment adds to the clock part of the offset: aligning moves the trace from where
 * the clock put it, "Align by clock time" off or on afterwards adds or takes away only the clock part (so the shift
 * found stays), and Reset alignment returns to the clock part alone.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { clockOffsetOf } from '../../lib/plotter/clock';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { TFunc } from '../../lib/ui/i18n';
import type { usePlotterSession } from './usePlotterSession';
import type { PlotterData } from './usePlotterData';
import { formulaErrorText } from './formulaErrors';
import { loadAlignPage } from './useFormulaTraces';

type Session = ReturnType<typeof usePlotterSession>;

// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
/** The words of the alignment (`plotter.align.*`, lib/ui/i18nRegister/plotterAlign.ts), asked for after the first render. */
// @ts-expect-error TS2835, see above.
const loadWords = () => import('../../lib/ui/i18nRegister/plotterAlign') as Promise<unknown>;

export interface AlignApplied {
  traceId: string;
  refId: string;
  shift: number;
  xOffset: number;
}

export interface AlignControls {
  open: boolean;
  /** The trace the dialog moves. */
  traceId: string | null;
  openFor: (traceId?: string | null) => void;
  close: () => void;
  setTraceId: (id: string) => void;
  /** Analog traces over time that can be aligned (not own-X formula results). */
  candidates: PageTrace[];
  canAlign: boolean;
  apply: (traceId: string, refId: string, xOffset: number, shift: number) => void;
  /** The last alignment applied (the dialog's "Moved …" and the difference it offers). */
  applied: AlignApplied | null;
  /** The trace's X offset differs from its clock part (an alignment or a typed deskew). */
  isAligned: (traceId: string) => boolean;
  reset: (traceId: string) => void;
  addDifference: (refId: string, otherId: string) => void;
  /** The pair `[A, B]` of "Add difference A − B" offered for trace `id` (the last alignment's, else `id` and another). */
  differencePair: (id: string | null) => [PageTrace, PageTrace] | null;
}

export function useAlign(deps: { sess: Session; data: Pick<PlotterData, 'addFormulaTrace'>; resolvedTraces: PageTrace[]; activeTrace: PageTrace | null; pushToast: (text: string, warn?: boolean) => void; t: TFunc }): AlignControls {
  const { sess, data, resolvedTraces, activeTrace, pushToast, t } = deps;
  const { datasets, figure, editDoc } = sess;
  const [open, setOpen] = useState(false);
  const [traceId, setTraceId] = useState<string | null>(null);
  const [applied, setApplied] = useState<AlignApplied | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => void loadWords().catch(() => undefined), 0);
    return () => window.clearTimeout(id);
  }, []);

  const candidates = useMemo(() => resolvedTraces.filter((tr) => tr.kind === 'analog' && !tr.config.formulaOn), [resolvedTraces]);
  // Only the clock fields: the controls keep their identity while the view moves (a pan changes the figure each frame).
  const { xTimeOrigin, xTimeAxis, xClockAlign } = figure;
  const clockPart = useCallback((id: string) => {
    const tr = candidates.find((x) => x.config.id === id);
    const ds = tr ? datasets.find((d) => d.id === tr.config.datasetId) : undefined;
    return ds ? clockOffsetOf(ds, { xTimeOrigin, xTimeAxis, xClockAlign }) : 0;
  }, [candidates, datasets, xTimeOrigin, xTimeAxis, xClockAlign]);
  const labelOf = useCallback((id: string) => resolvedTraces.find((x) => x.config.id === id)?.config.label ?? id, [resolvedTraces]);

  const openFor = useCallback((id?: string | null) => {
    const pick = candidates.find((x) => x.config.id === id) ?? (activeTrace && candidates.includes(activeTrace) ? activeTrace : null) ?? candidates[1] ?? candidates[0] ?? null;
    setTraceId(pick?.config.id ?? null);
    setApplied(null);
    setOpen(true);
    void loadWords().catch(() => undefined);
  }, [candidates, activeTrace]);

  const apply = useCallback((id: string, refId: string, xOffset: number, shift: number) => {
    editDoc('plotter.edit.align', { name: labelOf(id), ref: labelOf(refId) }, (prev) => ({ ...prev, traces: prev.traces.map((x) => (x.id === id ? { ...x, xOffset } : x)) }));
    setApplied({ traceId: id, refId, shift, xOffset });
  }, [editDoc, labelOf]);

  const reset = useCallback((id: string) => {
    const back = clockPart(id);
    editDoc('plotter.edit.resetAlign', { name: labelOf(id) }, (prev) => ({
      ...prev,
      traces: prev.traces.map((x) => {
        if (x.id !== id) return x;
        const { xOffset: _o, ...rest } = x;
        return back !== 0 ? { ...rest, xOffset: back } : rest;
      }),
    }));
    setApplied((a) => (a?.traceId === id ? null : a));
  }, [clockPart, editDoc, labelOf]);

  const isAligned = useCallback((id: string) => {
    const tr = candidates.find((x) => x.config.id === id);
    return !!tr && (tr.config.xOffset ?? 0) !== clockPart(id);
  }, [candidates, clockPart]);

  const addDifference = useCallback((refId: string, otherId: string) => {
    const a = resolvedTraces.find((x) => x.config.id === refId)?.config;
    const b = resolvedTraces.find((x) => x.config.id === otherId)?.config;
    if (!a || !b) return;
    void (async () => {
      try {
        const m = await loadAlignPage();
        const f = m.differenceFormula(a, b, resolvedTraces.map((x) => x.config.label));
        if (!f) throw new Error(t('plotter.align.diffNoName'));
        const ds = datasets.find((d) => d.id === a.datasetId);
        await data.addFormulaTrace({ expression: f.expression, label: f.label, unit: a.unit, base: ds, patch: { subplot: a.subplot, ...(a.xOffset ? { xOffset: a.xOffset } : {}) } });
        pushToast(t('plotter.align.diffAdded', { name: f.label }));
      } catch (err) {
        pushToast(await formulaErrorText(err, t, String(err)), true);
      }
    })();
  }, [resolvedTraces, datasets, data, pushToast, t]);

  const differencePair = useCallback((id: string | null): [PageTrace, PageTrace] | null => {
    const find = (x: string | null | undefined) => (x ? candidates.find((c) => c.config.id === x) ?? null : null);
    if (applied && (id === null || id === applied.traceId || id === applied.refId)) {
      const a = find(applied.refId);
      const b = find(applied.traceId);
      if (a && b) return [a, b];
    }
    const a = find(id) ?? (activeTrace && candidates.includes(activeTrace) ? activeTrace : null) ?? candidates[0] ?? null;
    if (!a) return null;
    const b = (activeTrace && activeTrace !== a && candidates.includes(activeTrace) ? activeTrace : null) ?? candidates.find((c) => c !== a) ?? null;
    return b ? [a, b] : null;
  }, [applied, candidates, activeTrace]);

  return useMemo(() => ({
    open,
    traceId,
    openFor,
    close: () => setOpen(false),
    setTraceId: (id: string) => { setTraceId(id); setApplied(null); },
    candidates,
    canAlign: candidates.length >= 2,
    apply,
    applied,
    isAligned,
    reset,
    addDifference,
    differencePair,
  }), [open, traceId, openFor, candidates, apply, applied, isAligned, reset, addDifference, differencePair]);
}
