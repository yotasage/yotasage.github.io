/**
 * L13b: the chart tabs Bits and Averaging (lib/inl/chart/arch.ts) in the chart box `inl-chart`: `useArch` makes the
 * chart's data and its note, `ArchBox` draws it with the canvas writer, reads the hovered bit or averaging time, and
 * registers the same chart for the figure exports (print look, no hover). Bits: a click on a bit's column has no pick
 * (a bit is not a code); Averaging: the picked code's curves, or the mid-scale code's when the pick has none.
 */
import { inUnitOf } from '../../lib/inl/unitWords';
import { useEffect, useMemo, useRef, useState } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { allanIndexAt, allanList, allanLayout, bitsCatAt, bitsLayout, bitsList, type ArchKind } from '../../lib/inl/chart/arch';
import { secondsText, weightName } from '../../lib/inl/hintWords';
import { useI18n } from '../../lib/ui/i18n';
import { archInput, archView, catShort, noiseType, type AllanMore, type ArchView } from './export/inputs/arch';
import { stripIndexAt } from '../../lib/inl/chart/allanMore';
import { signed, voltText } from './format';
import { chartTheme } from './overviewLanes';
import { setFigure } from './figureRegistry';
import type { ResultSource } from './resultSources';
import { chartKey } from '../../lib/inl/plot/view';
import { usePlotView } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import { useChartNotes } from './useChartNotes';
import { markerCache, markLabel, moreMarkersOf } from './noteSpec';
import rs from '../../styles/InlResults.module.css';
import { useDsTheme } from './useDsTheme';

export type { ArchView } from './export/inputs/arch';

export function useArch(kind: ArchKind | null, source: ResultSource | null, interval: '95' | 'u', pick: number | null, change: boolean, more?: AllanMore): ArchView | null {
  const { t } = useI18n();
  const others = !!more?.others;
  const strip = !!more?.strip;
  const pn = !!more?.pn;
  const ci = !!more?.ci;
  const clip = !!more?.clip;
  return useMemo(() => archView(kind, source, interval, pick, change, t, { others, strip, pn, ci, clip }), [kind, source, interval, pick, change, t, others, strip, pn, ci, clip]);
}

/** K11 (BL289): a click on the Averaging strip picks that code. */
export default function ArchBox({ view, source, onCode }: { view: ArchView; source: ResultSource; onCode?(code: number): void }) {
  const { t } = useI18n();
  const dsTheme = useDsTheme();
  // `s`: the hover is on the Averaging strip (K11), `i` its index there.
  const [hover, setHover] = useState<{ x: number; i: number; s?: boolean } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  // V4b-1: the view of the Bits or Averaging chart of this source.
  const lg = useChartLegend({ key: chartKey(view.allan ? 'allan' : 'bits', source.id), kind: view.allan ? 'allan' : 'bits', wrap });
  // K14 (BL433): text boxes and arrows on this chart too; K27c (BL598): markers on a bit or an averaging time.
  const nt = useChartNotes({ key: chartKey(view.allan ? 'allan' : 'bits', source.id), wrap, markers: true, legendSkip: lg.skip });
  const pv = usePlotView({ key: chartKey(view.allan ? 'allan' : 'bits', source.id), wrap, skip: (px, py) => lg.skip(px, py) || nt.skip(px, py) });
  const cview = pv.view;
  const b = useMemo(() => archInput(view, source.colour, { view: cview, style: lg.style, names: lg.names }, t), [view, source.colour, cview, lg.style, lg.names, t]);
  const markBuild = useMemo(() => archInput(view, source.colour, { style: lg.style, names: lg.names }, t), [view, source.colour, lg.style, lg.names, t]);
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
  useEffect(() => () => setFigure('chart', null), []);

  const hi = hover && !hover.s ? hover.i : null;
  const shi = hover?.s ? hover.i : null;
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
    if (b && 'bits' in b) {
      const c = bitsList({ ...b.bits(th, size.w, size.h), hover: hi });
      pv.drawn(c.panels, c.list.items);
      drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...nt.draw({ panels: c.panels, th: th, source: m?.source ?? null, traces: c.traces, label: markLabel(m, t) }), ...lg.draw(c, c.list.items, th)] });
      const L = c.layout;
      const data = view.bits!;
      Object.assign(d, {
        marks: String(c.bars + c.dots), bars: String(c.bars), dots: String(c.dots), intervals: String(c.intervals), strip: String(c.strip), view: data.view,
        cats: data.cats.map(catShort(t)).join('|'), plotX: String(L.plotX), plotW: String(L.plotW), items: String(c.list.items.length),
        largest: data.largest ? `${catShort(t)(data.cats[data.largest.cat])}|${data.largest.value}` : '',
        series: data.series.map((q) => q.id).join('|'),
      });
      setFigure('chart', `${source.name} bits${data.view === 'change' ? ' change' : ''}`);
    } else if (b && 'allan' in b) {
      // V6c: on screen the code selector's head is the title; a figure export names the code above the plot.
      const c = allanList({ ...b.allan(th, size.w, size.h, true), hover: hi, stripHover: shi });
      pv.drawn(c.panels, c.list.items);
      drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...nt.draw({ panels: c.panels, th: th, source: m?.source ?? null, traces: c.traces, label: markLabel(m, t) }), ...lg.draw(c, c.list.items, th)] });
      const L = c.layout;
      const data = view.allan!;
      const c0 = data.curves[0];
      Object.assign(d, {
        marks: String(c.points), curves: String(c.curves), falling: String(c.falling), code: String(data.code), minTau: String(c0.min.tauS), minAdev: String(c0.min.adev),
        plotX: String(L.plotX), plotW: String(L.plotW), items: String(c.list.items.length),
        others: (data.others ?? []).map((o) => o.code).join('|'), strip: data.strip ? String(data.strip.codes.length) : '',
        bounds: data.bounds && c0.ci ? String(c0.ci.lo.length) : '', beyond: String(c0.ci?.beyond ?? ''), clipped: c0.ci?.clipped ? '1' : '',
        stripY: L.strip ? String(L.strip.y) : '', stripH: L.strip ? String(L.strip.h) : '', stripX0: L.strip ? String(L.strip.x0) : '', stripX1: L.strip ? String(L.strip.x1) : '',
      });
      setFigure('chart', `${source.name} averaging code ${data.code}`);
    } else {
      ctx.clearRect(0, 0, size.w, size.h);
      d.marks = '0';
      setFigure('chart', null);
    }
  }, [view, b, markBuild, marks, source, size, hi, shi, t, dsTheme, lg.draw, nt.draw]);

  const stripAt = (e: { clientX: number; clientY: number }): number => {
    const a = view.allan;
    if (!a?.strip) return -1;
    const r = wrap.current!.getBoundingClientRect();
    const L = allanLayout(a, size.w, size.h, cview, false);
    return L.strip ? stripIndexAt(a.strip, L.strip, L.plotX, L.plotW, e.clientX - r.left, e.clientY - r.top) : -1;
  };
  const onMove = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    let i = -1;
    const si = stripAt(e);
    if (si >= 0) return setHover({ x, i: si, s: true });
    if (view.bits) i = bitsCatAt(bitsLayout(view.bits, size.w, size.h, cview), x);
    else if (view.allan) i = allanIndexAt(allanLayout(view.allan, size.w, size.h, cview), view.allan, x);
    setHover(i >= 0 ? { x, i } : null);
  };

  let readout: string | null = null;
  let readData: Record<string, string> = {};
  if (hover && view.bits) {
    const b = view.bits;
    const c = b.cats[hover.i];
    const parts = b.series
      .filter((s) => Number.isFinite(s.values[hover.i]))
      .map((s) => (b.view === 'error'
        ? t('inl.arch.readError', { name: s.name, v: signed(s.values[hover.i], 4), b: s.bars[hover.i].toFixed(4) })
        : t('inl.arch.readChange', { name: s.name, v: voltText(s.values[hover.i], 3), b: voltText(s.bars[hover.i], 2) })));
    readout = `${weightName(t, c.kind, c.index)}: ${parts.join(' · ')}`;
    readData = { 'data-cat': catShort(t)(c), 'data-value': String(b.series[0]?.values[hover.i] ?? '') };
  } else if (hover?.s && view.allan?.strip) {
    const st = view.allan.strip;
    const i = hover.i;
    const at = view.allan.timed ? secondsText(st.at[i]) : String(st.at[i]);
    readout = t(st.edge[i] ? 'inl.arch.stripReadEdge' : 'inl.arch.stripRead', { c: st.codes[i], v: voltText(st.level[i], 6), t: at, a: voltText(st.adev[i], 3) });
    readData = { 'data-strip-code': String(st.codes[i]) };
  } else if (hover && view.allan) {
    const a = view.allan;
    const c = a.curves[0];
    const i = hover.i;
    readout = t('inl.arch.readAllan', { t: a.timed ? secondsText(c.tauS[i]) : String(c.m[i]), m: c.m[i], a: voltText(c.adev[i], 3), b: voltText(c.bmSe[i], 3), r: c.bmRatio[i].toFixed(2) });
    readData = { 'data-m': String(c.m[i]), 'data-adev': String(c.adev[i]) };
    // K7p (BL286): with the bounds shown, the 95 % bounds, the noise type and the equivalent degrees of freedom.
    if (a.bounds && c.ci) {
      readout += ` · ${t('inl.arch.readCi', { lo: voltText(c.ci.lo[i], 3), hi: voltText(c.ci.hi[i], 3), type: noiseType(t, c.ci.alpha[i]), e: c.ci.edf[i] >= 100 ? c.ci.edf[i].toFixed(0) : c.ci.edf[i].toPrecision(2) })}`;
      readData['data-alpha'] = String(c.ci.alpha[i]);
      readData['data-edf'] = String(c.ci.edf[i]);
    }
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
      aria-label={t('inl.res.aria', { chart: t(`inl.arch.tab.${view.kind}`), name: source.name })}
      data-testid="inl-chart"
      data-kind={view.kind}
      data-source={source.id}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      onClick={(e) => {
        const i = stripAt(e);
        if (i >= 0 && view.allan?.strip && onCode) onCode(view.allan.strip.codes[i]);
      }}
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
