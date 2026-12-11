/**
 * L8b: the comparison charts of ResultCharts' tabs Runs, Drift, Logs and Pair (design.md "Charts"), each a display list
 * of lib/inl/chart/compare.ts drawn by the plotter's canvas writer. `useCompare` builds the shown chart's data from the
 * sources and the session (Drift: the code's visits from the steps and levels stages, on the overview's clock);
 * `CompareBox` draws it, reads the pointer (a code, or a visit on Drift), picks a code on a click and steps the pick
 * with ←/→, Home and End while focused. The wrapper carries `data-*` for the harness.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { compareLayout, compareList, driftPointAt, lineOfSeries, nearestCode, panelAt, runLines, runsData, type CodeLine, type CompareInput, type CompareKind, type CompareLayout, type DriftData, type RunsData } from '../../lib/inl/chart/compare';
import { resultsSeries, type Guides } from '../../lib/inl/chart/results';
import { noiseCodeAt, type NoiseData } from '../../lib/inl/chart/noise';
import { noiseNote, noiseOf, updownOf, type UpDownView } from './compareMore';
import { refTime } from '../../lib/inl/overview';
import { studentT975 } from '../../lib/inl/robust';
import type { PooledLevel } from '../../lib/inl/linearityTypes';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { clockText, signed, voltText } from './format';
import { chartTheme, type LaneMeta } from './overviewLanes';
import { CHART_SIZE, figureTitle, setFigure } from './figureRegistry';
import { PAIR_SOURCE, type ResultSource } from './resultSources';
import type { InlSession } from './useInlSession';
import type { InlPick } from './warnings';
import rs from '../../styles/InlResults.module.css';
import { useDsTheme } from './useDsTheme';
import { chartKey } from '../../lib/inl/plot/view';
import { usePlotView } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import { codeChoice, type CodeChoice } from './CodeSelector';

export interface CompareData {
  runs: RunsData | null;
  lines: CodeLine[];
  cm: CompareInput['cm'];
  drift: DriftData | null;
  /** Drift: the code shown and whether it is the suggestion (no code picked). */
  driftCode: number | null;
  suggested: boolean;
  /** V6c: Drift's code, the codes with data and the suggestion, for the code selector and the title. */
  choice: CodeChoice | null;
  /** The codes ←/→ step through. */
  codes: number[];
  note: string;
  /** Drift: the log whose visits are shown. */
  log: string | null;
  /** L8c: Noise's series and Up/down's lines and counts. */
  noise: NoiseData | null;
  updown: UpDownView | null;
}

const vText = (v: number) => (Math.abs(v) < 1e-3 ? `${(v * 1e6).toFixed(1)} µV` : `${(v * 1e3).toFixed(3)} mV`);

/** The code with the largest spread over the runs (null with fewer than two runs). */
function suggestedCode(source: ResultSource): number | null {
  let best: number | null = null;
  let sd = 0;
  for (const q of source.spread.values()) {
    if (q.runs >= 2 && Number.isFinite(q.sd) && q.sd > sd) {
      sd = q.sd;
      best = q.code;
    }
  }
  return best;
}

function driftOf(x: InlSession, metas: readonly LaneMeta[], log: string, code: number, pooled: PooledLevel | null, interval: '95' | 'u', runName: (n: number) => string): DriftData | null {
  const la = x.result?.logs.find((l) => l.log === log);
  const steps = la?.steps.value;
  const levels = la?.levels.value;
  const m = metas.find((q) => q.id === log);
  if (!steps || !levels || !m) return null;
  const at = (ms: number) => refTime(ms, m.clock, m.first);
  const vs = steps.visits;
  const points: DriftData['points'] = [];
  const seen = new Set<number>();
  for (let i = 0; i < vs.length; i++) {
    const a = levels.visits[i];
    if (!a || a.level < 0 || levels.levels[a.level]?.code !== code) continue;
    const v = vs[i];
    const k = interval === '95' ? studentT975(Math.max(1, v.nEff - 1)) : 1;
    points.push({ ms: at((v.startMs + v.endMs) / 2), startMs: at(v.startMs), endMs: at(v.endMs), mean: v.mean, bar: k * v.se, run: a.run, used: a.role === 'run' });
    if (a.run >= 0) seen.add(a.run);
  }
  const runs = levels.runs.map((r, k) => ({ run: k, name: runName(k + 1), fromMs: at(vs[r.members[0]].startMs), toMs: at(vs[r.members[r.members.length - 1]].endMs) })).filter((r) => seen.has(r.run));
  const pooledBar = pooled ? (interval === '95' ? studentT975(pooled.df) : 1) * pooled.u : NaN;
  return { code, points, runs, pooled, pooledBar, timed: m.timed };
}

export function useCompare(kind: CompareKind | null, sources: readonly ResultSource[], source: ResultSource | null, x: InlSession, metas: readonly LaneMeta[], interval: '95' | 'u', pick: number | null): CompareData | null {
  const { t } = useI18n();
  return useMemo(() => {
    if (!kind || !source) return null;
    const runName = (n: number) => t('inl.cmp.run', { n });
    const out: CompareData = { runs: null, lines: [], cm: null, drift: null, driftCode: null, suggested: false, choice: null, codes: [], note: '', log: null, noise: null, updown: null };
    const codesOf = (s: { codes: ArrayLike<number> } | null) => (s ? Array.from(new Set(Array.from(s.codes))).sort((a, b) => a - b) : []);
    if (kind === 'runs') {
      out.runs = source.lin ? runsData(source.lin, interval, (r) => runName(r + 1)) : null;
      out.codes = codesOf(out.runs?.pooled ?? null);
      out.note = !source.lin ? t('inl.cmp.noLin') : out.runs && out.runs.runs.length >= 2 ? t('inl.cmp.spread', { v: vText(out.runs.spreadV), c: out.runs.spreadCode }) : t('inl.cmp.oneRun');
    } else if (kind === 'noise') {
      out.noise = noiseOf(x, source);
      out.codes = codesOf({ codes: out.noise.series.flatMap((q) => Array.from(q.pts.codes)) });
      out.note = noiseNote(t, out.noise);
    } else if (kind === 'updown') {
      out.runs = source.lin ? runsData(source.lin, interval, (r) => runName(r + 1)) : null;
      out.updown = updownOf(t, x, source, out.runs);
      out.lines = out.updown?.data.lines ?? [];
      out.codes = codesOf(out.runs?.pooled ?? null);
      out.note = !source.lin ? t('inl.cmp.noLin') : out.updown?.note ?? '';
    } else if (kind === 'logs') {
      for (const q of sources) {
        const s = resultsSeries(q.table, interval);
        if (s) out.lines.push(lineOfSeries(s, q.pn ? `${q.pn[0]} − ${q.pn[1]}` : q.name, q.colour, q.id === PAIR_SOURCE, false, q.id === PAIR_SOURCE ? 'diff' : `log:${q.id}`));
      }
      out.codes = codesOf({ codes: out.lines.flatMap((l) => Array.from(l.codes)) });
      out.note = t('inl.cmp.logsNote');
    } else if (kind === 'pair') {
      const ps = sources.find((q) => q.id === PAIR_SOURCE);
      const pl = ps?.pairLin;
      if (ps && pl && ps.pn && ps.pnColours) {
        const p = resultsSeries(pl.p.table, interval);
        const n = resultsSeries(pl.nOnP, interval);
        const d = resultsSeries(pl.differential!, interval);
        if (p) out.lines.push(lineOfSeries(p, ps.pn[0], ps.pnColours[0], false, false, 'p'));
        if (n) out.lines.push(lineOfSeries(n, t('inl.cmp.nOnP', { n: ps.pn[1], p: ps.pn[0] }), ps.pnColours[1], false, false, 'n'));
        if (d) out.lines.push(lineOfSeries(d, `${ps.pn[0]} − ${ps.pn[1]}`, ps.colour, true, true, 'diff'));
        const cm = pl.commonMode;
        if (cm) out.cm = { levels: cm.levels, median: cm.median, min: cm.min, max: cm.max, colour: '#CC79A7' };
        out.codes = codesOf(p);
        out.note = cm ? t('inl.cmp.pairNote', { m: voltText(cm.median, 6), r: vText(cm.max - cm.min) }) : '';
      } else out.note = t('inl.cmp.noPair');
    } else {
      const own = sources.find((q) => q.id === source.log) ?? source;
      out.log = source.log;
      out.codes = own.table.levels.map((lv) => lv.code).sort((a, b) => a - b);
      const sug = suggestedCode(own) ?? suggestedCode(source);
      const code = pick !== null && out.codes.includes(pick) ? pick : sug ?? out.codes[0] ?? null;
      out.driftCode = code;
      out.suggested = code !== null && code !== pick;
      if (code !== null) {
        out.choice = codeChoice(code, out.codes, pick, sug ?? out.codes[0], sug !== null ? 'spread' : 'first');
        out.drift = driftOf(x, metas, source.log, code, own.table.levels.find((lv) => lv.code === code) ?? null, interval, runName);
        const n = out.drift?.points.length ?? 0;
        out.note = [out.suggested ? t('inl.cmp.driftSuggested', { c: code }) : t('inl.cmp.driftPicked', { c: code }), source.id === PAIR_SOURCE ? t('inl.cmp.driftPair', { p: source.pn?.[0] ?? '' }) : '', n ? '' : t('inl.cmp.driftNone', { c: code })].filter(Boolean).join(' · ');
      }
    }
    return out;
  }, [kind, sources, source, x.result, metas, interval, pick, t]);
}

export function compareWords(t: TFunc, data: CompareData, source: ResultSource, diffView: boolean): CompareInput['words'] {
  const log = data.log ? (source.id === PAIR_SOURCE ? source.pn?.[0] ?? source.name : source.name) : '';
  return {
    code: t('inl.res.code'), inl: 'INL', diff: t('inl.cmp.diffAxis'), pooled: t('inl.cmp.pooled'), level: t('inl.res.level'), time: t('inl.cmp.time'), clock: t('inl.cmp.clock'),
    cm: t('inl.cmp.cm'), cmNote: data.cm ? t('inl.cmp.cmNote', { m: voltText(data.cm.median, 6), r: vText(data.cm.max - data.cm.min) }) : '',
    driftTitle: data.driftCode === null ? '' : t('inl.cmp.driftTitle', { c: data.driftCode, n: data.drift?.points.length ?? 0, log }), map: diffView ? '' : t('inl.cmp.map'), noRuns: t('inl.cmp.noRuns'),
    sigma: t('inl.noise.sigma'), levelV: t('inl.noise.level'), fit: t('inl.noise.fitName'),
  };
}

export interface BoxProps {
  kind: CompareKind;
  data: CompareData;
  source: ResultSource;
  guides: Guides;
  diffView: boolean;
  side: boolean;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  interval: '95' | 'u';
}

export default function CompareBox({ kind, data, source, guides, diffView, side, pick, onPick, interval }: BoxProps) {
  const { t } = useI18n();
  const dsTheme = useDsTheme();
  const [hover, setHover] = useState<{ x: number; v: number | null } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const layoutRef = useRef<CompareLayout | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const pickCode = kind === 'drift' ? data.driftCode : pick?.code ?? null;
  const hoverV = hover?.v ?? null;
  // V4b-1: the view of this comparison chart (per kind and source).
  const lg = useChartLegend({ key: chartKey(kind, source.id), kind, wrap });
  const pv = usePlotView({ key: chartKey(kind, source.id), wrap, skip: lg.skip });
  const view = pv.view;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => setFigure('chart', null), []);

  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv || size.w < 40 || size.h < 40) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const input: CompareInput = {
      width: size.w, height: size.h, kind, theme: chartTheme(el), guides, pick: kind === 'drift' ? null : pickCode, hover: hoverV, words: compareWords(t, data, source, diffView),
      runs: kind === 'runs' ? data.runs : null, diffView, lines: data.lines, side, cm: data.cm, drift: data.drift, noise: data.noise, view,
      style: lg.style, names: lg.names, ownLegend: false,
    };
    const L = compareLayout(input);
    layoutRef.current = L;
    const c = compareList(input, L);
    pv.drawn(c.panels, c.list.items);
    // L9a: the same chart for an export, at the print size and without pick or hover.
    const ci = (th: CompareInput['theme'], sz: { width: number; height: number }): CompareInput => ({ ...input, width: sz.width, height: sz.height, theme: th, pick: null, hover: null });
    setFigure('chart', { name: `${source?.name ?? 'inl'} ${kind}`, title: figureTitle(source?.name, t(`inl.cmp.tab.${kind}`)), size: CHART_SIZE, build: (th, sz) => lg.figure(compareList(ci(th, sz)), th), py: (th, sz) => [{ family: 'compare', input: ci(th, sz) }, { legend: lg.place }] });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...lg.draw(c, c.list.items, input.theme)] });
    const d = el.dataset;
    d.marks = String(c.marks);
    d.cells = String(c.cells);
    d.rows = String(L.rows);
    d.cols = String(data.runs?.pooled.codes.length ?? 0);
    d.lsbTicks = c.lsbTicks.join('|');
    d.panels = String(L.panels.length);
    d.diffView = String(diffView);
    const P = L.panels[0];
    d.plotX = String(P?.plotX ?? 0);
    d.plotW = String(P?.plotW ?? 0);
    d.x0 = String(P?.x0 ?? 0);
    d.x1 = String(P?.x1 ?? 1);
    d.lines = data.lines.map((l) => l.name).join('|');
    d.runLines = data.runs ? data.runs.runs.map((r) => r.name).join('|') : '';
    d.maxAbs = data.runs ? String(data.runs.maxAbs) : '';
    d.spreadV = data.runs ? String(data.runs.spreadV) : '';
    d.spreadCode = data.runs ? String(data.runs.spreadCode) : '';
    d.stepV = data.runs ? String(data.runs.stepV) : '';
    d.runMaxV = source.lin ? String(Math.max(0, ...source.lin.differences.map((q) => q.maxAbsV))) : '';
    d.lsbV = data.runs ? String(data.runs.pooled.lsb) : '';
    d.driftCode = data.driftCode === null ? '' : String(data.driftCode);
    d.visits = data.drift ? String(data.drift.points.length) : '';
    d.visitMs = data.drift ? data.drift.points.map((p) => Math.round(p.ms)).join('|') : '';
    d.visitRuns = data.drift ? data.drift.points.map((p) => p.run).join('|') : '';
    d.cmMedian = data.cm ? String(data.cm.median) : '';
    d.inlMax = data.runs ? String(data.runs.inlMaxAbs) : '';
    d.inlMaxCode = data.runs ? String(data.runs.inlMaxCode) : '';
    d.fitA = data.noise ? data.noise.series.map((q) => (q.fit ? String(q.fit.a) : '')).join('|') : '';
    d.fitB = data.noise ? data.noise.series.map((q) => (q.fit ? String(q.fit.b) : '')).join('|') : '';
    d.noiseVisits = data.noise ? data.noise.series.map((q) => q.pts.x.length).join('|') : '';
    d.upRuns = data.updown ? String(data.updown.data.upRuns) : '';
    d.downRuns = data.updown ? String(data.updown.data.downRuns) : '';
    d.hystMax = data.updown ? String(data.updown.data.maxAbs) : '';
    d.hystCode = data.updown ? String(data.updown.data.maxCode) : '';
    d.limits = `${guides.inlLimit ?? ''}|${guides.dnlLimit ?? ''}`;
  }, [kind, data, source, guides, diffView, side, pickCode, hoverV, size, t, dsTheme, view, lg.draw, lg.figure, lg.style, lg.names]);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const codeUnder = (px: number): number | null => {
    const L = layoutRef.current;
    if (!L) return null;
    if (kind === 'noise' && data.noise) return noiseCodeAt(L.panels[0], data.noise, px);
    return nearestCode(panelAt(L, px), data.codes, px);
  };
  const onMove = (e: React.PointerEvent) => {
    const p = at(e);
    const L = layoutRef.current;
    if (!L) return;
    const P = panelAt(L, p.x);
    if (p.x < P.plotX || p.x > P.plotX + P.plotW) return setHover(null);
    setHover({ x: p.x, v: kind === 'drift' ? driftPointAt(L, data.drift, p.x) : codeUnder(p.x) });
  };
  const pickAt = (code: number | null) => {
    if (code !== null) onPick({ log: source.log, code, visitMs: null, run: null });
  };
  const onUp = (e: React.PointerEvent) => {
    const p = at(e);
    const d = down.current;
    down.current = null;
    if (!d || Math.hypot(p.x - d.x, p.y - d.y) > 4 || kind === 'drift') return;
    pickAt(codeUnder(p.x));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const cs = data.codes;
    if (!cs.length) return;
    const i = pickCode === null ? -1 : cs.indexOf(pickCode);
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = cs[i < 0 ? 0 : Math.min(cs.length - 1, i + 1)];
    else if (e.key === 'ArrowLeft') next = cs[i < 0 ? cs.length - 1 : Math.max(0, i - 1)];
    else if (e.key === 'Home') next = cs[0];
    else if (e.key === 'End') next = cs[cs.length - 1];
    if (next === null) return;
    e.preventDefault();
    pickAt(next);
  };

  // The readout: per line its value at the code (Runs, Logs, Pair), or the visit (Drift).
  let readout: string | null = null;
  let readData: Record<string, string> = {};
  if (hover && hover.v !== null && hover.v >= 0) {
    if (kind === 'drift' && data.drift) {
      const p = data.drift.points[hover.v];
      if (p) {
        readout = t('inl.cmp.driftRead', {
          time: clockText(p.ms, data.drift.timed, false), run: p.run >= 0 ? t('inl.cmp.run', { n: p.run + 1 }) : t('inl.cmp.outside'), mean: voltText(p.mean, 7),
          bar: vText(p.bar), what: t(interval === '95' ? 'inl.cmp.bar95' : 'inl.cmp.barU'),
        }) + (p.used ? '' : ` · ${t('inl.cmp.left')}`);
        readData = { 'data-visit': String(hover.v), 'data-ms': String(Math.round(p.ms)) };
      }
    } else {
      const code = hover.v;
      const parts = [t('inl.pick.code', { c: code })];
      const lines: CodeLine[] = kind === 'runs' && data.runs
        ? diffView
          ? data.runs.runs.map((r) => ({ name: r.name, colour: r.colour, codes: data.runs!.pooled.codes, values: r.diff, bars: null, breakBefore: null }))
          : runLines(data.runs, t('inl.cmp.pooled'), '')
        : data.lines;
      for (const l of lines) {
        const i = l.codes.indexOf(code);
        if (i >= 0 && Number.isFinite(l.values[i])) parts.push(`${l.name} ${signed(l.values[i], 4)}`);
      }
      if (kind === 'noise' && data.noise) {
        for (const q of data.noise.series) {
          const i = q.pts.codes.indexOf(code);
          if (i >= 0) parts.push(t('inl.noise.read', { name: q.name, v: voltText(q.pts.codeX[i], 7), s: voltText(q.pts.codeSigma[i], 3) }));
        }
      }
      readout = kind === 'noise' ? parts.join(' · ') : `${parts.join(' · ')} LSB`;
      const q = kind === 'pair' ? data.cm?.levels.find((lv) => lv.code === code) : undefined;
      if (q) readout += ` · ${t('inl.cmp.cm')} ${voltText(q.value, 7)}`;
      readData = { 'data-code': String(code) };
    }
  }

  return (
    <>
    <div
      ref={wrap}
      className={rs.chartBox}
      tabIndex={0}
      role="img"
      aria-label={t('inl.res.aria', { chart: t(`inl.cmp.tab.${kind}`), name: source.name })}
      data-testid="inl-chart"
      data-kind={kind}
      data-source={source.id}
      data-pick={pickCode ?? ''}
      onPointerDown={(e) => {
        down.current = at(e);
        wrap.current?.focus();
      }}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerLeave={() => setHover(null)}
      onKeyDown={onKey}
    >
      <canvas ref={canvas} className={rs.chartCanvas} />
      {readout && (
        <div ref={lg.readout} className={rs.hover} data-testid="inl-chart-hover" {...readData} style={hover && hover.x > size.w / 2 ? { right: size.w - hover.x + 12 } : { left: (hover?.x ?? 0) + 12 }}>
          {readout}
        </div>
      )}
    </div>
    {lg.popover}
    </>
  );
}
