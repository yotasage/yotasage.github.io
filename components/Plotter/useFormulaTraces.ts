/**
 * The Calculator's formula traces (P3c3a, moved out of usePlotterData.ts in N4b): added, edited, and evaluated again
 * when a trace they read changes its transform (N4b: an alignment, a typed X offset, gain or offset, undo), so the
 * difference A − B follows an alignment. A formula with its own X (`xcorr`, `tfmag`, `tfphase`, `tfcoh`, lib/plotter/
 * ownAxis.ts) is kept by the core as a dataset of its own and opens in a lane of its own; since the plot has one X
 * axis, the traces over another X are hidden while it shows, with the way back (`ownView`, `showTimeTraces`: the note
 * on the plot, the palette) and one undo step (ux.md §1 "No forced modes").
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { makeWaveformId } from '../../lib/waveforms/types';
import { ownAxisFirstName, ownAxisKind, ownAxisUnit, type OwnAxisKind } from '../../lib/plotter/ownAxis';
import { isFamily } from '../../lib/plotter/sweepView';
import type { FigureConfig, TraceConfig } from '../../lib/plotter/types';
import type { DatasetShell } from '../../lib/plotter/data/shell';
import type { TFunc } from '../../lib/ui/i18n';
import type * as AlignPage from '../../lib/plotter/alignPage';
import { formulaErrorText } from './formulaErrors';
import type { PlotHostLink } from './usePlotHost';
import type { PlotterUi } from './usePlotterUi';
import type { usePlotterSession } from './usePlotterSession';
import { buildDerivedTrace } from './usePlotterStudioHelpers';

type Session = ReturnType<typeof usePlotterSession>;

// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
/** The follow rule and the difference formula (they read the formula reader, which stays out of the first load). */
// @ts-expect-error TS2835, see above.
export const loadAlignPage = () => import('../../lib/plotter/alignPage') as Promise<typeof AlignPage>;

/** What an own-X formula hid (N4b): the traces over the other X, the X scale before it, its kind and name. */
export interface OwnView {
  kind: OwnAxisKind;
  name: string;
  hidden: string[];
  xScale: FigureConfig['xScale'];
}

export interface AddFormula {
  expression: string;
  label: string;
  unit: string;
  /** The dataset whose times it is evaluated on (default the first). */
  base?: DatasetShell;
  /** Set on the new trace (the difference: its lane and the reference's X offset). */
  patch?: Partial<TraceConfig>;
}

const isOwn = (t: TraceConfig, kind?: OwnAxisKind) => !!t.formulaOn && (kind === undefined || ownAxisKind(t.expression ?? '') === kind);
const sigOf = (t: TraceConfig) => `${t.xOffset ?? 0}|${t.yGain ?? 1}|${t.yOffset ?? 0}`;

export function useFormulaTraces(deps: { plotHost: PlotHostLink; sess: Session; ui: PlotterUi; nextColor: (i: number) => string; t: TFunc }) {
  const { plotHost, sess, ui, nextColor, t } = deps;
  const { datasets, setDatasets, traces, figure, editDoc, selectTrace } = sess;
  const { setCalcError, setIsBusy, setSelectedItems } = ui;
  const live = useRef({ datasets, traces, figure });
  live.current = { datasets, traces, figure };
  const [ownView, setOwnView] = useState<OwnView | null>(null);

  /** Where a formula trace is evaluated: its base dataset, the grid offset and, for an own-X result, its dataset. */
  const targetOf = useCallback((expression: string, trace: Pick<TraceConfig, 'datasetId' | 'xOffset' | 'formulaOn'> | null) => {
    const { datasets: ds, traces: trs } = live.current;
    if (!ownAxisKind(expression)) {
      const base = ds.find((d) => d.id === trace?.datasetId) ?? ds[0];
      return { base, gridOffset: trace?.xOffset ?? 0, axisDatasetId: undefined as string | undefined };
    }
    // An own-X formula reads its first signal on that signal's own samples (offset included).
    const name = ownAxisFirstName(expression)?.toLowerCase();
    const src = name ? trs.find((x) => x.label.toLowerCase() === name && !x.formulaOn) : undefined;
    const chDs = !src && name ? ds.find((d) => d.channels.some((c) => c.name.toLowerCase() === name)) : undefined;
    const base = ds.find((d) => d.id === (src?.datasetId ?? chDs?.id ?? trace?.formulaOn)) ?? ds.find((d) => d.id !== trace?.datasetId) ?? ds[0];
    return { base, gridOffset: src?.xOffset ?? 0, axisDatasetId: trace?.datasetId ?? makeWaveformId('calcx', `${expression}:${Date.now()}`) };
  }, []);

  const putShell = useCallback((next: DatasetShell) => setDatasets((prev) => (prev.some((d) => d.id === next.id) ? prev.map((d) => (d.id === next.id ? next : d)) : [...prev, next])), [setDatasets]);

  /** Adds a formula trace (throws the evaluator's message); resolves with the new trace. */
  const addFormulaTrace = useCallback(
    async (f: AddFormula): Promise<TraceConfig> => {
      const { datasets: ds, traces: trs, figure: fig } = live.current;
      if (!ds[0]) throw new Error(t('plotter.align.noData'));
      const kind = ownAxisKind(f.expression);
      const at = targetOf(f.expression, f.base ? { datasetId: f.base.id, xOffset: f.patch?.xOffset } : null);
      // BL752: a formula that reads a family of runs is evaluated on the family's X (the formula reader is loaded only then).
      const runs = !kind && ds.length > 1 && ds.some((d) => isFamily(d.sweep)) ? (await loadAlignPage()).familyBase(f.expression, ds, trs) : undefined;
      const base = (f.base && isFamily(f.base.sweep) ? f.base : runs) ?? f.base ?? at.base;
      const unit = f.unit || (kind ? ownAxisUnit(f.expression) : '');
      const { channelId, trace } = buildDerivedTrace({ baseDs: base, expression: f.expression, label: f.label, unit, traces: trs, color: nextColor(trs.length) });
      const store = { channelId, name: f.label, unit, ...(kind ? { axisDatasetId: at.axisDatasetId } : {}) };
      const shell = await plotHost.formula(f.expression, base.id, ds.map((d) => d.id), store, kind ? at.gridOffset : (f.patch?.xOffset ?? 0));
      putShell(shell);
      if (!kind) {
        const tr = { ...trace, ...f.patch };
        editDoc('plotter.edit.addTraces', undefined, (prev) => ({ ...prev, traces: [...prev.traces, tr] }));
        selectTrace(tr.id);
        setSelectedItems([]);
        return tr;
      }
      // Its own lane over its own X: the traces over another X are hidden while it shows (the note's way back).
      const same = trs.filter((x) => x.visible && isOwn(x, kind));
      const hidden = trs.filter((x) => x.visible && !isOwn(x, kind)).map((x) => x.id);
      const lane = Math.min(3, same.length);
      const tr: TraceConfig = { ...trace, datasetId: shell.id, formulaOn: base.id, subplot: lane, yAxis: 'left', ...f.patch };
      const hide = new Set(hidden);
      editDoc('plotter.edit.addOwnAxis', { name: f.label }, (prev) => ({
        ...prev,
        traces: [...prev.traces.map((x) => (hide.has(x.id) ? { ...x, visible: false } : x)), tr],
        figure: { ...prev.figure, xScale: kind === 'freq' ? 'log' : 'linear', ...(lane > 0 ? { subplotMode: 'stacked' as const } : {}) },
      }));
      setOwnView((ov) => (ov ? { ...ov, kind, name: f.label, hidden: [...ov.hidden, ...hidden] } : { kind, name: f.label, hidden, xScale: fig.xScale }));
      selectTrace(tr.id);
      setSelectedItems([]);
      sess.resetView();
      return tr;
    },
    [plotHost, targetOf, putShell, nextColor, editDoc, selectTrace, setSelectedItems, sess, t]
  );

  /** "Show the time traces": the traces an own-X result hid, the own-X traces hidden, the X scale before (one undo step). */
  const showTimeTraces = useCallback(() => {
    const ov = ownView;
    const back = new Set(ov?.hidden ?? []);
    editDoc('plotter.edit.showTimeTraces', undefined, (prev) => ({
      ...prev,
      traces: prev.traces.map((x) => (x.formulaOn ? (x.visible ? { ...x, visible: false } : x) : back.has(x.id) && !x.visible ? { ...x, visible: true } : x)),
      figure: { ...prev.figure, xScale: ov?.xScale ?? 'linear' },
    }));
    setOwnView(null);
    sess.resetView();
  }, [ownView, editDoc, sess]);

  const handleAddDerivedTrace = useCallback(
    async (expression: string, label: string, unit: string) => {
      setCalcError(null);
      setIsBusy(true);
      try {
        await addFormulaTrace({ expression, label, unit });
      } catch (err) {
        setCalcError(await formulaErrorText(err, t, 'Expression evaluation failed.'));
      } finally {
        setIsBusy(false);
      }
    },
    [addFormulaTrace, setCalcError, setIsBusy, t]
  );

  /** Evaluates formula trace `tr` again with `expression` (its own or a new one) and keeps the values. */
  const evaluate = useCallback(
    async (tr: TraceConfig, expression: string) => {
      const at = targetOf(expression, tr);
      const shell = await plotHost.formula(expression, at.base.id, live.current.datasets.map((d) => d.id), { channelId: tr.channelId, name: tr.label, unit: tr.unit, ...(at.axisDatasetId ? { axisDatasetId: at.axisDatasetId } : {}) }, at.gridOffset);
      putShell(shell);
    },
    [plotHost, targetOf, putShell]
  );

  const handleReevaluateDerivedTrace = useCallback(
    async (traceId: string, newExpr: string) => {
      setCalcError(null);
      const target = live.current.traces.find((tr) => tr.id === traceId);
      if (!target) return;
      if (!!ownAxisKind(newExpr) !== !!target.formulaOn) {
        setCalcError(t('plotter.align.ownSwitch'));
        return;
      }
      setIsBusy(true);
      try {
        await evaluate(target, newExpr);
        editDoc('plotter.edit.editTrace', { name: target.label }, (prev) => ({ ...prev, traces: prev.traces.map((tr) => (tr.id === traceId ? { ...tr, expression: newExpr } : tr)) }));
      } catch (err) {
        setCalcError(await formulaErrorText(err, t, 'Expression update failed.'));
      } finally {
        setIsBusy(false);
      }
    },
    [evaluate, editDoc, setCalcError, setIsBusy, t]
  );

  // N4b: a formula follows the traces it reads. When a trace's transform changes, every formula trace that reads it
  // (by label, through `formulaNames`) or whose own X offset changed is evaluated again, one after the other.
  const sigs = useRef<Map<string, string> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    const now = new Map(traces.map((x) => [x.id, sigOf(x)]));
    const prev = sigs.current;
    sigs.current = now;
    if (!prev || !traces.some((x) => x.expression !== undefined)) return;
    const changed = new Set<string>();
    for (const [id, s] of now) if (prev.has(id) && prev.get(id) !== s) changed.add(id);
    if (changed.size === 0) return;
    chain.current = chain.current.then(async () => {
      const m = await loadAlignPage();
      for (const id of m.followTargets(live.current.traces, changed)) {
        const tr = live.current.traces.find((x) => x.id === id);
        if (tr?.expression === undefined) continue;
        try {
          await evaluate(tr, tr.expression);
        } catch (err) {
          setCalcError(await formulaErrorText(err, t, 'Expression update failed.'));
        }
      }
    });
  }, [traces, evaluate, setCalcError, t]);

  const ownShown = ownView !== null && traces.some((x) => x.visible && isOwn(x));
  return { addFormulaTrace, handleAddDerivedTrace, handleReevaluateDerivedTrace, ownView: ownShown ? ownView : null, showTimeTraces };
}
