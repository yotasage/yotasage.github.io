/**
 * L12b: the chart tabs Drift model and Auxiliary (lib/inl/chart/driftfit.ts) in the chart box `inl-chart`:
 * `useDriftView` makes the chart's data and its note (the degrees and the run-to-run spread before and after, with the
 * honest line when most of it remains; the code shown with its slope ± u), `DriftBox` draws it with the canvas writer,
 * reads the hovered time or visit, and registers the same chart for the figure exports (print look, no hover).
 */
import { inUnitOf } from '../../lib/inl/unitWords';
import { useEffect, useMemo, useRef, useState } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { auxIndexAt, auxLayout, auxList, driftIndexAt, driftModelLayout, driftModelList, type DriftKind } from '../../lib/inl/chart/driftfit';
import { useI18n } from '../../lib/ui/i18n';
import { changeName, driftInput, driftView, slopeText, type DriftView } from './export/inputs/drift';
import { signed, stampText, voltText } from './format';
import { chartTheme } from './overviewLanes';
import { setFigure } from './figureRegistry';
import type { ResultSource } from './resultSources';
import { chartKey } from '../../lib/inl/plot/view';
import { usePlotView } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import { useChartNotes } from './useChartNotes';
import { markerCache, markLabel, moreMarkersOf } from './noteSpec';
import rs from '../../styles/InlResults.module.css';
import pnCss from '../../styles/InlDriftPn.module.css';
import { useDsTheme } from './useDsTheme';

export type { DriftView } from './export/inputs/drift';

export function useDriftView(kind: DriftKind | null, source: ResultSource | null, interval: '95' | 'u', pick: number | null, auxName: string): DriftView | null {
  const { t } = useI18n();
  return useMemo(() => driftView(kind, source, interval, pick, auxName, t), [kind, source, interval, pick, auxName, t]);
}

/** K25a (BL298): the pair's P and N drift models drawn beside the differential's (Show ▾ "P and N beside"). */
export interface DriftPn {
  views: readonly [DriftView, DriftView];
  sources: readonly [ResultSource, ResultSource];
}

export default function DriftBox({ view, source, pn }: { view: DriftView; source: ResultSource; pn?: DriftPn | null }) {
  const { t } = useI18n();
  if (!pn || view.kind !== 'model') return <DriftChart view={view} source={source} />;
  // Each in a cell of its own with its name above, on its own clock; only the differential's is the chart's figure.
  const cell = (v: DriftView, s: ResultSource, mini: boolean) => (
    <div className={pnCss.pnCell} key={s.id}>
      <div className={pnCss.pnName}>
        <span className={pnCss.pnSwatch} style={{ background: s.colour }} aria-hidden />
        {s.name}
      </div>
      <DriftChart view={v} source={s} mini={mini} />
    </div>
  );
  return (
    <div className={`${rs.chartBox} ${pnCss.pnRow}`} data-testid="inl-drift-pn" aria-label={t('inl.drift.pnAria')}>
      {cell(view, source, false)}
      {cell(pn.views[0], pn.sources[0], true)}
      {cell(pn.views[1], pn.sources[1], true)}
    </div>
  );
}

function DriftChart({ view, source, mini = false }: { view: DriftView; source: ResultSource; mini?: boolean }) {
  const { t } = useI18n();
  const dsTheme = useDsTheme();
  const [hover, setHover] = useState<{ x: number; i: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  // V4b-1: the view of the drift model or auxiliary chart of this source.
  const lg = useChartLegend({ key: chartKey(view.aux ? 'aux' : 'model', source.id), kind: view.aux ? 'aux' : 'model', wrap });
  // K14 (BL433): text boxes and arrows on this chart too; K27c (BL898): markers on a time of the model or a visit.
  const nt = useChartNotes({ key: chartKey(view.aux ? 'aux' : 'model', source.id), wrap, markers: true, legendSkip: lg.skip });
  const pv = usePlotView({ key: chartKey(view.aux ? 'aux' : 'model', source.id), wrap, skip: (px, py) => lg.skip(px, py) || nt.skip(px, py) });
  const cview = pv.view;
  const b = useMemo(() => driftInput(view, source.colour, { view: cview, style: lg.style, names: lg.names }, t), [view, source.colour, cview, lg.style, lg.names, t]);
  const markBuild = useMemo(() => driftInput(view, source.colour, { style: lg.style, names: lg.names }, t), [view, source.colour, lg.style, lg.names, t]);
  const marks = useMemo(() => markerCache(moreMarkersOf), []);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => {
    if (!mini) setFigure('chart', null);
  }, [mini]);

  const hi = hover?.i ?? null;
  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv || size.w < 40 || size.h < 40) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const th = chartTheme(el);
    const d = el.dataset;
    const m = marks(markBuild, th);
    d.markerTraces = m ? m.traces.join(' ') : '';
    if (b && 'model' in b) {
      const data = view.model!;
      const c = driftModelList({ ...b.model(th, size.w, size.h), hover: hi });
      pv.drawn(c.panels, c.list.items);
      drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...nt.draw({ panels: c.panels, th: th, source: m?.source ?? null, traces: c.traces, label: markLabel(m, t) }), ...lg.draw(c, c.list.items, th)] });
      Object.assign(d, {
        marks: String(c.points), bands: String(c.bands), changes: String(c.changes), runs: String(c.runs), od: String(data.offsetDegree), gd: String(data.gainDegree),
        plotX: String(c.layout.plotX), plotW: String(c.layout.plotW), items: String(c.list.items.length),
        spreadBefore: String(source.drift?.before.rmsV ?? ''), spreadAfter: String(source.drift?.after.rmsV ?? ''),
      });
      if (!mini) setFigure('chart', `${source.name} drift model`);
    } else if (b && 'aux' in b) {
      const code = view.aux!;
      // V6c: on screen the code selector's head is the title; a figure export names the code above the plot.
      const c = auxList({ ...b.aux(th, size.w, size.h, true), hover: hi });
      pv.drawn(c.panels, c.list.items);
      drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...nt.draw({ panels: c.panels, th: th, source: m?.source ?? null, traces: c.traces, label: markLabel(m, t) }), ...lg.draw(c, c.list.items, th)] });
      Object.assign(d, { marks: String(c.points), line: String(c.line), code: String(code.code), slope: String(code.slope), slopeU: String(code.slopeU), plotX: String(c.layout.plotX), plotW: String(c.layout.plotW), items: String(c.list.items.length) });
      if (!mini) setFigure('chart', `${source.name} level against ${view.auxName} code ${code.code}`);
    } else {
      ctx.clearRect(0, 0, size.w, size.h);
      d.marks = '0';
      if (!mini) setFigure('chart', null);
    }
  }, [view, b, markBuild, marks, source, size, hi, t, dsTheme, lg.draw, nt.draw, mini]);

  const onMove = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    let i = -1;
    if (view.model) i = driftIndexAt(driftModelLayout(view.model, size.w, size.h, cview), view.model, x, y);
    else if (view.aux) i = auxIndexAt(auxLayout(view.aux, size.w, size.h, cview), view.aux, x, y);
    setHover(i >= 0 ? { x, i } : null);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const n = view.model ? view.model.tH.length + (view.model.change?.cats.length ?? 0) : view.aux ? view.aux.points.length : 0;
    if (!n) return;
    const cur = hover?.i ?? -1;
    let next = -1;
    if (e.key === 'ArrowRight') next = Math.min(n - 1, cur + 1);
    else if (e.key === 'ArrowLeft') next = cur < 0 ? n - 1 : Math.max(0, cur - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else if (e.key === 'Escape') return setHover(null);
    if (next < 0) return;
    e.preventDefault();
    setHover({ x: size.w / 2, i: next });
  };

  let readout: string | null = null;
  let readData: Record<string, string> = {};
  if (hover && view.model?.change && hover.i >= view.model.tH.length) {
    // K24b (BL292): one category of the change per run, every run's change with its interval.
    const c = view.model.change;
    const i = hover.i - view.model.tH.length;
    const cat = c.cats[i];
    if (cat) {
      const at = (j: number) => j * c.cats.length + i;
      readout = t('inl.drift.change.read', { what: changeName(t, cat), list: c.runs.map((r, j) => t('inl.drift.change.readRun', { n: r + 1, v: voltText(c.beta[at(j)], 3), b: voltText(c.bar[at(j)], 2) })).join(' · ') });
      readData = { 'data-change': c.runs.map((_, j) => c.beta[at(j)]).join(' ') };
    }
  } else if (hover && view.model && hover.i < view.model.tH.length) {
    const m = view.model;
    const i = hover.i;
    readout = t('inl.drift.read', { t: stampText(m.t0Ms + m.tH[i] * 3_600_000), o: voltText(m.o[i], 3), ob: voltText(m.oBar[i], 2), g: signed(m.g[i], 3), gb: m.gBar[i].toFixed(3) });
    readData = { 'data-o': String(m.o[i]), 'data-g': String(m.g[i]) };
  } else if (hover && view.aux) {
    const p = view.aux.points[hover.i];
    readout = t('inl.aux.read', { a: String(Number(p.aux.toPrecision(6))), v: voltText(p.v, 7), name: view.auxName });
    readData = { 'data-aux': String(p.aux), 'data-v': String(p.v) };
  }

  // K24b (BL297): a ratio to a reference reads V/V.
  if (readout) readout = inUnitOf(view.unit, readout);
  return (
    <>
    <div
      ref={wrap}
      className={rs.chartBox}
      tabIndex={0}
      role="img"
      aria-label={t('inl.res.aria', { chart: t(`inl.drift.tab.${view.kind}`), name: source.name })}
      data-testid={mini ? 'inl-chart-pn' : 'inl-chart'}
      data-kind={view.kind}
      data-source={source.id}
      onPointerMove={onMove}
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
    {nt.overlay}
    </>
  );
}
