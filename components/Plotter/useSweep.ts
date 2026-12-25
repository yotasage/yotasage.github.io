/**
 * N2b: families of runs on the page (stepped SPICE runs, joined files; docs/plotter/notes-N2b.md). One object for the
 * Inspector's Runs part, the dock's run table, the Data tab and the command palette: the active family, its edits
 * (each one undo entry: runs shown, colouring, envelope band), the envelope jobs of every shown family whose band is
 * on (the data worker's `sweepEnvelope` over the whole record, its wait in the status line; when one is ready the
 * frame is drawn again, since the scene reads the band from the core's cache), and Join as family.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { makeWaveformId } from '../../lib/waveforms/types';
import type { Envelope } from '../../lib/plotter/sweep';
import { RUN_KEY, colorByOf, isFamily, measuredRun, runName, shownRuns, sweepJobParams, withRunShown, withShown, type SweepView } from '../../lib/plotter/sweepView';
import type { TraceConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { DatasetShell } from '../../lib/plotter/data/shell';
import { buildChannelTraceConfig } from './usePlotterStudioHelpers';
import { jobSpec, placeJob, useHostJobsProgress, type PlaceJob } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';
import type { usePlotterSession } from './usePlotterSession';

type PlotterSession = ReturnType<typeof usePlotterSession>;

type TT = (key: string, params?: Record<string, string | number>) => string;

/** Datasets that can be joined with `first`: plain (not already a family), same X unit, the same analog channels. */
export function joinableWith(datasets: readonly DatasetShell[]): DatasetShell[] {
  const plain = datasets.filter((d) => !isFamily(d.sweep) && d.channels.some((c) => c.kind === 'analog') && d.source.format !== 'preset');
  if (plain.length < 2) return [];
  const sig = (d: DatasetShell) => `${d.xUnit}\u0001${d.channels.filter((c) => c.kind === 'analog').map((c) => `${c.name}\u0000${c.unit}`).sort().join('\u0001')}`;
  const groups = new Map<string, DatasetShell[]>();
  for (const d of plain) {
    const k = sig(d);
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  let best: DatasetShell[] = [];
  for (const g of groups.values()) if (g.length > best.length) best = g;
  return best.length >= 2 ? best : [];
}

export interface SweepDeps {
  plotHost: PlotHostLink;
  sess: PlotterSession;
  resolvedTraces: PageTrace[];
  activeTrace: PageTrace | null;
  pushToast: (text: string, error?: boolean) => void;
  nextColor: (i: number) => string;
  t: TT;
}

export function useSweep({ plotHost, sess, resolvedTraces, activeTrace, pushToast, nextColor, t }: SweepDeps) {
  const { editDoc, setDatasets, datasets } = sess;
  const family = activeTrace && activeTrace.kind === 'analog' && isFamily(activeTrace.sweep) ? activeTrace : null;

  const setView = useCallback(
    (id: string, label: 'plotter.edit.sweepRuns' | 'plotter.edit.sweepColour' | 'plotter.edit.sweepEnvelope' | 'plotter.edit.sweepRun', f: (v: SweepView | undefined) => SweepView) => {
      const tr = resolvedTraces.find((x) => x.config.id === id);
      if (!tr) return;
      editDoc(label, { name: tr.config.label }, (prev) => ({
        ...prev,
        traces: prev.traces.map((c) => (c.id === id ? { ...c, sweepView: f(c.sweepView) } : c)),
      }));
    },
    [editDoc, resolvedTraces]
  );

  const setRunShown = useCallback((id: string, k: number, on: boolean) => setView(id, 'plotter.edit.sweepRuns', (v) => withRunShown(v, k, on)), [setView]);
  const showRuns = useCallback(
    (id: string, runs: number[] | null) => {
      const tr = resolvedTraces.find((x) => x.config.id === id);
      if (tr?.sweep) setView(id, 'plotter.edit.sweepRuns', (v) => withShown(tr.sweep!, v, runs));
    },
    [setView, resolvedTraces]
  );
  const setColorBy = useCallback((id: string, by: string) => setView(id, 'plotter.edit.sweepColour', (v) => ({ ...v, colorBy: by })), [setView]);
  const setMeasured = useCallback((id: string, run: number) => setView(id, 'plotter.edit.sweepRun', (v) => ({ ...v, run })), [setView]);
  const setEnvelope = useCallback(
    (id: string, on: boolean) =>
      setView(id, 'plotter.edit.sweepEnvelope', (v) => {
        const next = { ...v };
        if (on) next.envelope = true;
        else delete next.envelope;
        return next;
      }),
    [setView]
  );

  // The envelopes of every shown family whose band is on, over the whole record.
  const envTraces = resolvedTraces.filter((tr) => tr.config.visible && tr.kind === 'analog' && isFamily(tr.sweep) && tr.config.sweepView?.envelope);
  const specs = envTraces.map((tr) => jobSpec(plotHost, 'sweepEnvelope', tr, null, { params: sweepJobParams(tr.sweep!, tr.config.sweepView) }));
  const env = useHostJobsProgress<Envelope>(plotHost, specs);
  const envKey = env.values.map((v, i) => `${specs[i]?.cacheKey.length ?? 0}:${v === undefined ? 'u' : v === null ? 'n' : v.x.length}`).join('|');
  const lastKey = useRef('');
  useEffect(() => {
    if (envKey === lastKey.current) return;
    lastKey.current = envKey;
    if (env.values.some((v) => v)) plotHost.redraw();
  }, [envKey, env.values, plotHost]);
  const envelopes = new Map<string, Envelope | null | undefined>();
  const envJobs = new Map<string, PlaceJob>();
  envTraces.forEach((tr, i) => {
    envelopes.set(tr.config.id, env.values[i]);
    envJobs.set(tr.config.id, placeJob(env, specs, i));
  });

  // Join as family: the open files of one circuit as one family, its traces in the first file's lanes and colours,
  // the files' own traces hidden (one undo entry; the joined dataset stays in the Data tab).
  const joinable = useMemo(() => joinableWith(datasets), [datasets]);
  const joinFamily = useCallback(
    async (list: DatasetShell[] = joinable) => {
      if (list.length < 2) return;
      const name = `${list[0].name.replace(/\.[^.]*$/, '')} ×${list.length}`;
      const dsId = makeWaveformId('ds', `family:${list.map((d) => d.id).join(',')}:${Date.now()}`);
      let ds: DatasetShell;
      try {
        ds = await plotHost.joinRuns(list.map((d) => d.id), dsId, name);
      } catch (err) {
        pushToast(t('plotter.sweep.joinFailed', { why: err instanceof Error ? err.message : String(err) }), true);
        return;
      }
      setDatasets((prev) => [...prev, ds]);
      const ids = new Set(list.map((d) => d.id));
      editDoc('plotter.edit.joinFamily', { name }, (prev) => {
        const added: TraceConfig[] = [];
        for (const ch of ds.channels) {
          const like = prev.traces.find((c) => c.datasetId === list[0].id && list[0].channels.find((x) => x.id === c.channelId)?.name === ch.name);
          const base = buildChannelTraceConfig({ dataset: ds, channel: ch, color: like?.color ?? nextColor(prev.traces.length + added.length) });
          added.push(like ? { ...base, subplot: like.subplot, yAxis: like.yAxis, lineWidth: like.lineWidth, visible: like.visible } : base);
        }
        return { ...prev, traces: [...prev.traces.map((c) => (ids.has(c.datasetId) ? { ...c, visible: false } : c)), ...added] };
      });
      pushToast(t('plotter.sweep.joined', { n: list.length, name }));
    },
    [joinable, plotHost, pushToast, t, setDatasets, editDoc, nextColor]
  );

  return { family, setRunShown, showRuns, setColorBy, setMeasured, setEnvelope, envelopes, envJobs, joinable, joinFamily };
}

export type SweepState = ReturnType<typeof useSweep>;

/** The palette's commands for the active family and for joining open files (ux.md §1: every choice also here). */
export function sweepCommands(s: SweepState, tt: (key: string, params?: Record<string, string>) => string): { id: string; title: string; keywords: string; run: () => void }[] {
  const out: { id: string; title: string; keywords: string; run: () => void }[] = [];
  const f = s.family;
  if (f?.sweep) {
    const name = f.config.label;
    const id = f.config.id;
    const v = f.config.sweepView;
    if (v?.hidden?.length) out.push({ id: 'sweep-all', title: tt('plotter.sweep.cmdShowAll', { name }), keywords: 'runs sweep step family show', run: () => s.showRuns(id, null) });
    out.push({ id: 'sweep-env', title: tt(v?.envelope ? 'plotter.sweep.cmdEnvOff' : 'plotter.sweep.cmdEnvOn', { name }), keywords: 'envelope band min max runs sweep', run: () => s.setEnvelope(id, !v?.envelope) });
    const shown = shownRuns(f.sweep, v);
    if (shown.length > 1) {
      const next = shown[(shown.indexOf(measuredRun(f.sweep, v)) + 1) % shown.length];
      out.push({ id: 'sweep-run', title: tt('plotter.sweep.cmdRun', { name, run: runName(f.sweep, next) }), keywords: 'measure run sweep step next', run: () => s.setMeasured(id, next) });
    }
    const cur = colorByOf(f.sweep, v);
    for (const by of [...f.sweep.params, RUN_KEY, '']) {
      if (by === cur) continue;
      const label = by === RUN_KEY ? tt('plotter.sweep.byRun') : by === '' ? tt('plotter.sweep.byTrace') : by;
      out.push({ id: `sweep-colour-${by || 'trace'}`, title: tt('plotter.sweep.cmdColour', { name, by: label }), keywords: 'colour color runs parameter sweep', run: () => s.setColorBy(id, by) });
    }
  }
  if (s.joinable.length >= 2) out.push({ id: 'sweep-join', title: tt('plotter.sweep.cmdJoin', { n: String(s.joinable.length) }), keywords: 'join family runs files sweep corners', run: () => void s.joinFamily() });
  return out;
}
