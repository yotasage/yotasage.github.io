/**
 * L12b: the chart tabs Drift model and Auxiliary (lib/inl/chart/driftfit.ts) in the chart box `inl-chart`:
 * `useDriftView` makes the chart's data and its note (the degrees and the run-to-run spread before and after, with the
 * honest line when most of it remains; the code shown with its slope ± u), `DriftBox` draws it with the canvas writer,
 * reads the hovered time or visit, and registers the same chart for the figure exports (print look, no hover).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { auxCodeOf, auxIndexAt, auxLayout, auxList, driftIndexAt, driftModelData, driftModelLayout, driftModelList, type DriftKind, type DriftModelData, type DriftModelWords } from '../../lib/inl/chart/driftfit';
import type { AuxCode } from '../../lib/inl/reference';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { signed, stampText, voltText } from './format';
import { spreadWords } from './InspectorDrift';
import { chartTheme } from './overviewLanes';
import { CHART_SIZE, figureTitle, setFigure } from './figureRegistry';
import type { ResultSource } from './resultSources';
import { chartKey } from '../../lib/inl/plot/view';
import { usePlotView } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import rs from '../../styles/InlResults.module.css';
import { useDsTheme } from './useDsTheme';
import { codeChoice, type CodeChoice } from './CodeSelector';

export interface DriftView {
  kind: DriftKind;
  model: DriftModelData | null;
  aux: AuxCode | null;
  auxName: string;
  note: string;
  /** V6c: Auxiliary's code, the codes with visits and mid-scale, for the code selector and the title. */
  choice: CodeChoice | null;
}

const modelWords = (t: TFunc): DriftModelWords => ({
  time: t('inl.drift.time'), o: t('inl.drift.oAxis'), g: t('inl.drift.gAxis'), tRef: t('inl.drift.tRefShort'), run: (n) => t('inl.cmp.run', { n }),
});
const slopeText = (c: AuxCode) => (Number.isFinite(c.slope) ? `${voltText(c.slope, 3)} ± ${voltText(c.slopeU, 2)}` : '–');

export function useDriftView(kind: DriftKind | null, source: ResultSource | null, interval: '95' | 'u', pick: number | null, auxName: string): DriftView | null {
  const { t } = useI18n();
  return useMemo(() => {
    if (!kind || !source) return null;
    if (kind === 'model') {
      const d = source.drift;
      const model = driftModelData(d, source.runList, interval);
      if (!d || !model) return { kind, model: null, aux: null, auxName, note: t('inl.drift.none'), choice: null };
      const sw = spreadWords(t, d);
      const bars = t(interval === '95' ? 'inl.res.bars95' : 'inl.res.barsU');
      const note = `${t('inl.drift.noteModel', { o: d.offsetDegree, g: d.gainDegree, tref: stampText(d.tRefMs), bars })} · ${sw.text}${sw.remains ? ` · ${t('inl.drift.remainsShort')}` : ''}`;
      return { kind, model, aux: null, auxName, note, choice: null };
    }
    const c = auxCodeOf(source.aux, pick);
    if (!c) return { kind, model: null, aux: null, auxName, note: t('inl.aux.none'), choice: null };
    const head = pick !== null && pick !== c.code ? t('inl.arch.notePick', { pick, c: c.code }) : '';
    const codes = (source.aux?.codes ?? []).filter((q) => q.points.length > 0).map((q) => q.code).sort((x, y) => x - y);
    const choice = codeChoice(c.code, codes, pick, auxCodeOf(source.aux, null)?.code ?? c.code, 'mid');
    return { kind, model: null, aux: c, auxName, note: head + t('inl.aux.note', { c: c.code, n: c.points.length, slope: slopeText(c), name: auxName }), choice };
  }, [kind, source, interval, pick, auxName, t]);
}

export default function DriftBox({ view, source }: { view: DriftView; source: ResultSource }) {
  const { t } = useI18n();
  const dsTheme = useDsTheme();
  const [hover, setHover] = useState<{ x: number; i: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  // V4b-1: the view of the drift model or auxiliary chart of this source.
  const lg = useChartLegend({ key: chartKey(view.aux ? 'aux' : 'model', source.id), kind: view.aux ? 'aux' : 'model', wrap });
  const pv = usePlotView({ key: chartKey(view.aux ? 'aux' : 'model', source.id), wrap, skip: lg.skip });
  const cview = pv.view;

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
    const colour = source.colour;
    if (view.model) {
      const words = modelWords(t);
      const data = view.model;
      const c = driftModelList({ width: size.w, height: size.h, data, theme: th, colour, words, hover: hi, view: cview, style: lg.style, names: lg.names });
      pv.drawn(c.panels, c.list.items);
      drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...lg.draw(c, c.list.items, th)] });
      Object.assign(d, {
        marks: String(c.points), bands: String(c.bands), runs: String(c.runs), od: String(data.offsetDegree), gd: String(data.gainDegree),
        plotX: String(c.layout.plotX), plotW: String(c.layout.plotW), items: String(c.list.items.length),
        spreadBefore: String(source.drift?.before.rmsV ?? ''), spreadAfter: String(source.drift?.after.rmsV ?? ''),
      });
      const mi = (pt: typeof th, sz: { width: number; height: number }) => ({ width: sz.width, height: sz.height, data, theme: pt, colour, words, hover: null, view: cview, style: lg.style, names: lg.names });
      setFigure('chart', { name: `${source.name} drift model`, title: figureTitle(source.name, t('inl.drift.tab.model')), size: CHART_SIZE, build: (pt, sz) => lg.figure(driftModelList(mi(pt, sz)), pt), py: (pt, sz) => [{ family: 'drift-model', input: mi(pt, sz) }, { legend: lg.place }] });
    } else if (view.aux) {
      const code = view.aux;
      const words = { x: view.auxName, y: t('inl.aux.y', { c: code.code }), fit: t('inl.aux.fit', { slope: slopeText(code) }) };
      // V6c: on screen the code selector's head is the title; a figure export names the code above the plot.
      const plainWords = { ...words, title: t('inl.pick.code', { c: code.code }) };
      const c = auxList({ width: size.w, height: size.h, code, theme: th, colour, words, hover: hi, view: cview, style: lg.style, names: lg.names });
      pv.drawn(c.panels, c.list.items);
      drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...lg.draw(c, c.list.items, th)] });
      Object.assign(d, { marks: String(c.points), line: String(c.line), code: String(code.code), slope: String(code.slope), slopeU: String(code.slopeU), plotX: String(c.layout.plotX), plotW: String(c.layout.plotW), items: String(c.list.items.length) });
      const xi = (pt: typeof th, sz: { width: number; height: number }) => ({ width: sz.width, height: sz.height, code, theme: pt, colour, words: plainWords, hover: null, view: cview, style: lg.style, names: lg.names });
      setFigure('chart', { name: `${source.name} level against ${view.auxName} code ${code.code}`, title: figureTitle(source.name, `${t('inl.drift.tab.aux')} · ${t('inl.pick.code', { c: code.code })}`), size: CHART_SIZE, build: (pt, sz) => lg.figure(auxList(xi(pt, sz)), pt), py: (pt, sz) => [{ family: 'aux', input: xi(pt, sz) }, { legend: lg.place }] });
    } else {
      ctx.clearRect(0, 0, size.w, size.h);
      d.marks = '0';
      setFigure('chart', null);
    }
  }, [view, source, size, hi, t, dsTheme, cview, lg.draw, lg.figure, lg.style, lg.names]);

  const onMove = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    let i = -1;
    if (view.model) i = driftIndexAt(driftModelLayout(view.model, size.w, size.h, cview), view.model, x);
    else if (view.aux) i = auxIndexAt(auxLayout(view.aux, size.w, size.h, cview), view.aux, x, y);
    setHover(i >= 0 ? { x, i } : null);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const n = view.model ? view.model.tH.length : view.aux ? view.aux.points.length : 0;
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
  if (hover && view.model) {
    const m = view.model;
    const i = hover.i;
    readout = t('inl.drift.read', { t: stampText(m.t0Ms + m.tH[i] * 3_600_000), o: voltText(m.o[i], 3), ob: voltText(m.oBar[i], 2), g: signed(m.g[i], 3), gb: m.gBar[i].toFixed(3) });
    readData = { 'data-o': String(m.o[i]), 'data-g': String(m.g[i]) };
  } else if (hover && view.aux) {
    const p = view.aux.points[hover.i];
    readout = t('inl.aux.read', { a: String(Number(p.aux.toPrecision(6))), v: voltText(p.v, 7), name: view.auxName });
    readData = { 'data-aux': String(p.aux), 'data-v': String(p.v) };
  }

  return (
    <>
    <div
      ref={wrap}
      className={rs.chartBox}
      tabIndex={0}
      role="img"
      aria-label={t('inl.res.aria', { chart: t(`inl.drift.tab.${view.kind}`), name: source.name })}
      data-testid="inl-chart"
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
    </>
  );
}
