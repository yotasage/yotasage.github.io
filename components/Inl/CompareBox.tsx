/**
 * L8b: the comparison charts of ResultCharts' tabs Runs, Drift, Logs and Pair (design.md "Charts"), each a display list
 * of lib/inl/chart/compare.ts drawn by the plotter's canvas writer. `useCompare` builds the shown chart's data from the
 * sources and the session (Drift: the code's visits from the steps and levels stages, on the overview's clock);
 * `CompareBox` draws it, reads the pointer (a code, or a visit on Drift), picks a code on a click and steps the pick
 * with ←/→, Home and End while focused. The wrapper carries `data-*` for the harness.
 */
import { inUnitOf } from '../../lib/inl/unitWords';
import { useEffect, useMemo, useRef, useState } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { compareLayout, compareList, comparePath, driftPointAt, nearestCode, panelAt, runLines, type CodeLine, type CompareInput, type CompareKind, type CompareLayout } from '../../lib/inl/chart/compare';
import { unitDecimals } from '../../lib/inl/units';
import type { Guides } from '../../lib/inl/chart/results';
import { noiseCodeAt } from '../../lib/inl/chart/noise';
import { compareData, compareInput, vText, type CompareData, type DriftOptions } from './export/inputs/compare';
import type { DriftReadings } from '../../lib/inl/chart/compare';
import { useI18n } from '../../lib/ui/i18n';
import { clockText, signed, voltText } from './format';
import { chartTheme, type LaneMeta } from './overviewLanes';
import { setFigure } from './figureRegistry';
import type { ResultSource } from './resultSources';
import type { InlSession } from './useInlSession';
import type { InlPick } from './warnings';
import rs from '../../styles/InlResults.module.css';
import { useDsTheme } from './useDsTheme';
import { chartKey } from '../../lib/inl/plot/view';
import { usePlotView } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import { useChartNotes } from './useChartNotes';
import { compareMarkers, compareMarkersOf, markerCache, markLabel } from './noteSpec';

export type { CompareData } from './export/inputs/compare';

export function useCompare(kind: CompareKind | null, sources: readonly ResultSource[], source: ResultSource | null, x: InlSession, metas: readonly LaneMeta[], interval: '95' | 'u', pick: number | null, dopt: DriftOptions = {}): CompareData | null {
  const { t } = useI18n();
  const codesKey = (dopt.codes ?? []).join(',');
  const diff = dopt.diff;
  const runsFit = !!dopt.runsFit;
  const mapFixed = !!dopt.mapFixed;
  // K7p (BL271, BL272).
  const { udBars, keepOffset, pairNoise, ratio } = dopt;
  // K26a (BL595): Runs, Up/down, Logs and Pair follow the Units select (the stage settings' unit).
  const unit = x.edit.stages.unit;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => compareData(kind, sources, source, x, metas, interval, pick, t, { codes: codesKey ? codesKey.split(',').map(Number) : [], diff, runsFit, mapFixed, udBars, keepOffset, pairNoise, ratio }), [kind, sources, source, x.result, metas, interval, pick, t, codesKey, diff, runsFit, mapFixed, udBars, keepOffset, pairNoise, ratio, unit]);
}

/** K11 (BL268): reads the picked visit's readings (the overview's request over its span, on the lanes' clock). */
export type VisitReader = (fromMs: number, toMs: number) => Promise<DriftReadings | null>;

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
  /** K11 (BL268): the picked visit's readings and the overview at a stretch of a log's own clock. */
  readVisit?: VisitReader;
  onShow?(log: string, fromMs: number, toMs: number): void;
}

export default function CompareBox({ kind, data, source, guides, diffView, side, pick, onPick, interval, readVisit, onShow }: BoxProps) {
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
  // K11 (BL268): the visit picked on this Drift chart (by its key on the log's own clock) and its readings.
  const dpts = kind === 'drift' ? data.drift?.points ?? null : null;
  const pickVisit = dpts && pick && pick.visitMs !== null && pick.log === source.log ? dpts.findIndex((p) => p.keyMs === pick.visitMs) : -1;
  const vp = pickVisit >= 0 && dpts ? dpts[pickVisit] : null;
  const [readings, setReadings] = useState<{ key: string; r: DriftReadings | null } | null>(null);
  const [slow, setSlow] = useState(false);
  const visitKey = vp ? `${vp.startMs}|${vp.endMs}|${vp.mean}|${!!data.drift?.diff}|${!!data.drift?.relative}` : '';
  useEffect(() => {
    setSlow(false);
    if (!vp || !readVisit) return;
    let live = true;
    // Every wait is shown: past 150 ms the strip says it is reading.
    const id = window.setTimeout(() => live && setSlow(true), 150);
    void readVisit(vp.startMs, vp.endMs).then((r) => {
      if (!live) return;
      window.clearTimeout(id);
      setSlow(false);
      // The visit's own mean on its level; P − N or level − pooled are not on the readings' scale: their mean then.
      const raw = !data.drift?.diff && !data.drift?.relative;
      const avg = r && r.kind === 'points' && r.v.length ? r.v.reduce((a, b) => a + b, 0) / r.v.length : NaN;
      setReadings({ key: visitKey, r: r ? { ...r, mean: raw ? vp.mean : avg } : null });
    });
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [visitKey, readVisit]);
  const shownReadings = readings && visitKey && readings.key === visitKey ? readings.r : null;
  // V4b-1: the view of this comparison chart (per kind and source).
  const lg = useChartLegend({ key: chartKey(kind, source.id), kind, wrap });
  // K14 (BL433): text boxes and arrows on this chart too; K25a (BL433): code markers on Runs, Up/down, Logs and Pair;
  // K27c (BL598): a code's on Noise, a visit's on Drift.
  const markers = compareMarkers(kind);
  const nt = useChartNotes({ key: chartKey(kind, source.id), wrap, markers, legendSkip: lg.skip });
  const pv = usePlotView({ key: chartKey(kind, source.id), wrap, skip: (px, py) => lg.skip(px, py) || nt.skip(px, py) });
  const view = pv.view;
  // K26a (BL595): a limit per code range or curve named by its form in the legend (the page's "Limit" otherwise).
  const pathName = comparePath({ kind, diffView, guides })?.name;
  const names = useMemo(() => (pathName ? { ...lg.names, limit: pathName } : lg.names), [pathName, lg.names]);
  const build = useMemo(() => compareInput(kind, data, source, { guides, diffView, side, view, style: lg.style, names }, t), [kind, data, source, guides, diffView, side, view, lg.style, names, t]);
  // K25a (BL433): the markers' source from the chart without its view (every code), kept until data or looks change.
  const markBuild = useMemo(() => (markers ? compareInput(kind, data, source, { guides, diffView, side, style: lg.style, names }, t) : null), [markers, kind, data, source, guides, diffView, side, lg.style, names, t]);
  const marks = useMemo(() => markerCache((b: typeof build, th) => compareMarkersOf(kind, b, th)), [kind]);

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
    const input: CompareInput = { ...build(chartTheme(el), size.w, size.h), pick: kind === 'drift' ? null : pickCode, hover: hoverV, pickVisit, driftReadings: shownReadings };
    const L = compareLayout(input);
    layoutRef.current = L;
    const c = compareList(input, L);
    const m = marks(markBuild, input.theme);
    pv.drawn(c.panels, c.list.items);
    // L9a, E7a: the chart button's slot holds this chart.
    setFigure('chart', `${source?.name ?? 'inl'} ${kind}`);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...nt.draw({ panels: c.panels, th: input.theme, source: m?.source ?? null, traces: c.traces, unit: m?.unit, label: markLabel(m, t) }), ...lg.draw(c, c.list.items, input.theme)] });
    const d = el.dataset;
    d.markerTraces = m ? m.traces.join(' ') : '';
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
    d.y0 = String(P?.y0 ?? 0);
    d.y1 = String(P?.y1 ?? 1);
    d.plotY = String(P?.plotY ?? 0);
    d.plotH = String(P?.plotH ?? 0);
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
    // K11 (BL268, BL266): the picked visit, its readings strip, the other codes and the differential.
    d.pickVisit = String(pickVisit);
    d.readings = shownReadings ? `${shownReadings.kind}:${shownReadings.kind === 'points' ? shownReadings.t.length : shownReadings.min.length}` : '';
    d.visitY = L.strip ? String(L.strip.plotY) : '';
    d.moreCodes = (data.drift?.more ?? []).map((m) => m.code).join('|');
    d.driftDiff = String(!!data.drift?.diff);
    d.visitMeans = data.drift ? data.drift.points.map((p) => p.mean).join('|') : '';
    d.cmMedian = data.cm ? String(data.cm.median) : '';
    d.inlMax = data.runs ? String(data.runs.inlMaxAbs) : '';
    d.inlMaxCode = data.runs ? String(data.runs.inlMaxCode) : '';
    d.runsFit = data.runs ? String(data.runs.afterFit) : '';
    d.mapScale = data.runs ? String(data.runs.mapScale ?? data.runs.maxAbs) : '';
    d.fitA = data.noise ? data.noise.series.map((q) => (q.fit ? String(q.fit.a) : '')).join('|') : '';
    d.fitB = data.noise ? data.noise.series.map((q) => (q.fit ? String(q.fit.b) : '')).join('|') : '';
    d.noiseVisits = data.noise ? data.noise.series.map((q) => q.pts.x.length).join('|') : '';
    d.upRuns = data.updown ? String(data.updown.data.upRuns) : '';
    d.downRuns = data.updown ? String(data.updown.data.downRuns) : '';
    d.hystMax = data.updown ? String(data.updown.data.maxAbs) : '';
    d.hystCode = data.updown ? String(data.updown.data.maxCode) : '';
    // K7p (BL271, BL272): bars drawn on up − down, and the Noise series' ids (`p|n`, or `diff|cm` for the pair's own).
    const udDiff = data.updown?.data.lines.find((l) => l.id === 'diff');
    d.diffBars = udDiff?.bars ? String(Array.from(udDiff.bars).filter((v) => v > 0).length) : '';
    d.noiseIds = data.noise ? data.noise.series.map((q) => q.id ?? '').join('|') : '';
    d.limits = `${guides.inlLimit ?? ''}|${guides.dnlLimit ?? ''}`;
    // K26a (BL595): the unit, the source's factor and each line's (Logs, Pair, Up/down), the limit's legend name.
    d.unit = data.unit?.label ?? 'LSB';
    d.unitK = data.unit ? String(data.unit.k) : '1';
    d.lineK = data.unit ? data.unit.lineK.join('|') : '';
    d.lineMax = data.lines.map((l) => l.values.reduce((m, v) => (Number.isFinite(v) ? Math.max(m, Math.abs(v)) : m), 0)).join('|');
    d.limitName = c.traces.find((q) => q.id === 'limit')?.label ?? '';
  }, [kind, data, source, guides, diffView, build, markBuild, marks, pickCode, hoverV, size, t, dsTheme, lg.draw, nt.draw, pickVisit, shownReadings]);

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
  // K11 (BL268): a click on a Drift visit picks it (its code, run and the visit itself, as the overview's click does);
  // a click event, which the plot view swallows after a drag.
  const onClick = (e: React.MouseEvent) => {
    if (kind !== 'drift') return;
    const p = at(e);
    const L = layoutRef.current;
    const i = L && p.y <= L.panels[0].plotY + L.panels[0].plotH ? driftPointAt(L, data.drift, p.x) : -1;
    const q = i >= 0 ? data.drift!.points[i] : null;
    if (q && q.keyMs !== undefined && data.driftCode !== null) onPick({ log: source.log, code: data.driftCode, visitMs: q.keyMs, run: q.run >= 0 ? q.run : null });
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
      // K26a (BL595): 0.0001 LSB of resolution in the unit.
      const dec = data.unit ? unitDecimals(data.unit.k) : 4;
      const lines: CodeLine[] = kind === 'runs' && data.runs
        ? diffView
          ? data.runs.runs.map((r) => ({ name: r.name, colour: r.colour, codes: data.runs!.pooled.codes, values: r.diff, bars: null, breakBefore: null }))
          : runLines(data.runs, t('inl.cmp.pooled'), '')
        : data.lines;
      for (const l of lines) {
        const i = l.codes.indexOf(code);
        // K7p (BL271): Up/down's bar on up − down when shown.
        if (i >= 0 && Number.isFinite(l.values[i])) parts.push(`${l.name} ${signed(l.values[i], dec)}${kind === 'updown' && l.bars && Number.isFinite(l.bars[i]) ? ` ± ${l.bars[i].toFixed(dec)}` : ''}`);
      }
      if (kind === 'noise' && data.noise) {
        for (const q of data.noise.series) {
          const i = q.pts.codes.indexOf(code);
          // K7p (BL272): the code's batch-means ratio (the 1/f part) when asked for.
          if (i >= 0) parts.push(t('inl.noise.read', { name: q.name, v: voltText(q.pts.codeX[i], 7), s: voltText(q.pts.codeSigma[i], 3) }) + (data.noiseRatio && Number.isFinite(q.pts.codeRatio?.[i]) ? ` (${t('inl.noise.ratioRead', { r: q.pts.codeRatio[i].toFixed(2) })})` : ''));
        }
      }
      readout = kind === 'noise' ? parts.join(' · ') : `${parts.join(' · ')} ${data.unit?.label ?? 'LSB'}`;
      const q = kind === 'pair' ? data.cm?.levels.find((lv) => lv.code === code) : undefined;
      if (q) readout += ` · ${t('inl.cmp.cm')} ${voltText(q.value, 7)}`;
      readData = { 'data-code': String(code) };
    }
  }

  // K24b (BL297): a ratio to a reference reads V/V.
  if (readout) readout = inUnitOf(source.unit, readout);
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
      onClick={onClick}
      onPointerLeave={() => setHover(null)}
      onKeyDown={onKey}
    >
      <canvas ref={canvas} className={rs.chartCanvas} />
      {vp && (
        <div className={rs.visitBar} data-testid="inl-drift-visit">
          {slow && <span role="status" data-testid="inl-drift-reading">{t('inl.cmp.visitReading')}</span>}
          {onShow && vp.ownFromMs !== undefined && vp.ownToMs !== undefined && (
            <button type="button" className={rs.codeSuggest} data-testid="inl-drift-show" title={t('inl.cmp.visitShowTitle')}
              onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
              onClick={() => {
                const w = Math.max(1, vp.ownToMs! - vp.ownFromMs!);
                onShow(source.log, vp.ownFromMs! - w, vp.ownToMs! + w);
              }}>
              {t('inl.vis.show')}
            </button>
          )}
        </div>
      )}
      {readout && (
        <div ref={lg.readout} className={rs.hover} data-testid="inl-chart-hover" {...readData} style={hover && hover.x > size.w / 2 ? { right: size.w - hover.x + 12 } : { left: (hover?.x ?? 0) + 12 }}>
          {readout}
        </div>
      )}
    </div>
    {lg.popover}
    {nt.overlay}
    </>
  );
}
