/**
 * L13b: the chart tabs Bits and Averaging (lib/inl/chart/arch.ts) in the chart box `inl-chart`: `useArch` makes the
 * chart's data and its note, `ArchBox` draws it with the canvas writer, reads the hovered bit or averaging time, and
 * registers the same chart for the figure exports (print look, no hover). Bits: a click on a bit's column has no pick
 * (a bit is not a code); Averaging: the picked code's curves, or the mid-scale code's when the pick has none.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { allanData, allanIndexAt, allanList, allanLayout, bitsCatAt, bitsData, bitsLayout, bitsList, type AllanData, type AllanWords, type ArchKind, type BitCat, type BitsData, type BitsWords } from '../../lib/inl/chart/arch';
import { secondsText, weightName } from '../../lib/inl/hintWords';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { signed, voltText } from './format';
import { chartTheme } from './overviewLanes';
import { CHART_SIZE, figureTitle, setFigure } from './figureRegistry';
import type { ResultSource } from './resultSources';
import { chartKey } from '../../lib/inl/plot/view';
import { usePlotView } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import rs from '../../styles/InlResults.module.css';
import { useDsTheme } from './useDsTheme';
import { codeChoice, type CodeChoice } from './CodeSelector';

export interface ArchView {
  kind: ArchKind;
  bits: BitsData | null;
  allan: AllanData | null;
  note: string;
  /** V6c: Averaging's code, the codes with series and mid-scale, for the code selector and the title. */
  choice: CodeChoice | null;
}

const catShort = (t: TFunc) => (c: BitCat) => (c.kind === 'segment' ? t('inl.arch.segShort', { j: c.index }) : t('inl.arch.bitShort', { k: c.index }));
const runName = (t: TFunc, r: number) => t('inl.cmp.run', { n: r + 1 });

function allanWords(t: TFunc, d: AllanData): AllanWords {
  const c = d.curves[0];
  const at = d.timed ? secondsText(c.min.tauS) : String(c.min.m);
  return {
    x: t(d.timed ? 'inl.arch.tau' : 'inl.arch.readings'), y: t('inl.arch.adevY'), adev: t('inl.arch.adev'), bm: t('inl.arch.bm'), white: t('inl.arch.white'),
    min: c.min.atEdge ? t('inl.arch.falling', { t: at, v: voltText(c.min.adev, 3) }) : t('inl.arch.min', { v: voltText(c.min.adev, 3), t: at }),
  };
}

function bitsWords(t: TFunc, d: BitsData): BitsWords {
  return { y: t(d.view === 'error' ? 'inl.arch.yError' : 'inl.arch.yChange'), cat: catShort(t), residual: t('inl.arch.residual'), code: t('inl.res.code') };
}

export function useArch(kind: ArchKind | null, source: ResultSource | null, interval: '95' | 'u', pick: number | null, change: boolean): ArchView | null {
  const { t } = useI18n();
  return useMemo(() => {
    if (!kind || !source) return null;
    const bars = t(interval === '95' ? 'inl.res.bars95' : 'inl.res.barsU');
    if (kind === 'bits') {
      const names = { combined: t('inl.arch.combined'), run: (r: number) => runName(t, r), change: (r: number, a: number) => t('inl.arch.runDiff', { a: runName(t, r), b: runName(t, a) }) };
      const d = bitsData(source.bw, change ? 'change' : 'error', interval, names);
      let note = t('inl.arch.noBits');
      if (d && d.view === 'error') {
        const line = source.bw?.combined ? t(`inl.line.${source.table.chosen?.kind ?? 'terminal'}`) : '';
        note = t('inl.arch.noteError', { line, bars, rms: d.residual ? d.residual.rms.toFixed(4) : '–', pct: d.residual ? (d.residual.explained * 100).toFixed(1) : '–' });
      } else if (d && d.largest) {
        const c = d.cats[d.largest.cat];
        const lsb = source.bw?.combined?.lsbV ?? NaN;
        note = t('inl.arch.noteChange', { bars, cat: weightName(t, c.kind, c.index), v: voltText(d.largest.value, 3), lsb: signed(d.largest.value / lsb, 4, true) });
      } else if (d) note = t('inl.arch.noChange');
      return { kind, bits: d, allan: null, note, choice: null };
    }
    const a = allanData(source.arch, pick);
    if (!a) return { kind, bits: null, allan: null, note: t('inl.arch.noAllan'), choice: null };
    const c = a.curves[0];
    const w = allanWords(t, a);
    const head = pick !== null && pick !== a.code ? t('inl.arch.notePick', { pick, c: a.code }) : '';
    const more = a.curves.length > 1 ? t('inl.arch.noteMore', { k: a.curves.length - 1 }) : '';
    const al = source.arch?.allan;
    const codes = (al?.codes ?? []).filter((q) => q.curves.some((v) => v.m.length)).map((q) => q.code).sort((x, y) => x - y);
    const mid = al && codes.includes(al.midCode) ? al.midCode : null;
    const choice = codeChoice(a.code, codes, pick, mid ?? codes[0] ?? a.code, mid !== null ? 'mid' : 'first');
    return { kind, bits: null, allan: a, note: head + t('inl.arch.noteAllan', { c: a.code, n: c.n, run: c.run + 1, more, state: w.min }), choice };
  }, [kind, source, interval, pick, change, t]);
}

export default function ArchBox({ view, source }: { view: ArchView; source: ResultSource }) {
  const { t } = useI18n();
  const dsTheme = useDsTheme();
  const [hover, setHover] = useState<{ x: number; i: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  // V4b-1: the view of the Bits or Averaging chart of this source.
  const lg = useChartLegend({ key: chartKey(view.allan ? 'allan' : 'bits', source.id), kind: view.allan ? 'allan' : 'bits', wrap });
  const pv = usePlotView({ key: chartKey(view.allan ? 'allan' : 'bits', source.id), wrap, skip: lg.skip });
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
    if (view.bits) {
      const words = bitsWords(t, view.bits);
      const c = bitsList({ width: size.w, height: size.h, data: view.bits, theme: th, colour, words, hover: hi, view: cview, style: lg.style, names: lg.names, ownLegend: false });
      pv.drawn(c.panels, c.list.items);
      drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...lg.draw(c, c.list.items, th)] });
      const L = c.layout;
      Object.assign(d, {
        marks: String(c.bars + c.dots), bars: String(c.bars), dots: String(c.dots), intervals: String(c.intervals), strip: String(c.strip), view: view.bits.view,
        cats: view.bits.cats.map(catShort(t)).join('|'), plotX: String(L.plotX), plotW: String(L.plotW), items: String(c.list.items.length),
        largest: view.bits.largest ? `${catShort(t)(view.bits.cats[view.bits.largest.cat])}|${view.bits.largest.value}` : '',
      });
      const data = view.bits;
      const bi = (pt: typeof th, sz: { width: number; height: number }) => ({ width: sz.width, height: sz.height, data, theme: pt, colour, words, hover: null, view: cview, style: lg.style, names: lg.names, ownLegend: false });
      setFigure('chart', { name: `${source.name} bits${data.view === 'change' ? ' change' : ''}`, title: figureTitle(source.name, t('inl.arch.tab.bits')), size: CHART_SIZE, build: (pt, sz) => lg.figure(bitsList(bi(pt, sz)), pt), py: (pt, sz) => [{ family: 'bits', input: bi(pt, sz) }, { legend: lg.place }] });
    } else if (view.allan) {
      // V6c: on screen the code selector's head is the title; a figure export names the code above the plot.
      const words = allanWords(t, view.allan);
      const plainWords = { ...words, title: t('inl.pick.code', { c: view.allan.code }) };
      const c = allanList({ width: size.w, height: size.h, data: view.allan, theme: th, colour, words, hover: hi, view: cview, style: lg.style, names: lg.names, ownLegend: false });
      pv.drawn(c.panels, c.list.items);
      drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...lg.draw(c, c.list.items, th)] });
      const L = c.layout;
      const c0 = view.allan.curves[0];
      Object.assign(d, {
        marks: String(c.points), curves: String(c.curves), falling: String(c.falling), code: String(view.allan.code), minTau: String(c0.min.tauS), minAdev: String(c0.min.adev),
        plotX: String(L.plotX), plotW: String(L.plotW), items: String(c.list.items.length),
      });
      const data = view.allan;
      const ai = (pt: typeof th, sz: { width: number; height: number }) => ({ width: sz.width, height: sz.height, data, theme: pt, colour, words: plainWords, hover: null, view: cview, style: lg.style, names: lg.names, ownLegend: false });
      setFigure('chart', { name: `${source.name} averaging code ${data.code}`, title: figureTitle(source.name, `${t('inl.arch.tab.allan')} · ${plainWords.title}`), size: CHART_SIZE, build: (pt, sz) => lg.figure(allanList(ai(pt, sz)), pt), py: (pt, sz) => [{ family: 'allan', input: ai(pt, sz) }, { legend: lg.place }] });
    } else {
      ctx.clearRect(0, 0, size.w, size.h);
      d.marks = '0';
      setFigure('chart', null);
    }
  }, [view, source, size, hi, t, dsTheme, cview, lg.draw, lg.figure, lg.style, lg.names]);

  const onMove = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    let i = -1;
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
  } else if (hover && view.allan) {
    const a = view.allan;
    const c = a.curves[0];
    const i = hover.i;
    readout = t('inl.arch.readAllan', { t: a.timed ? secondsText(c.tauS[i]) : String(c.m[i]), m: c.m[i], a: voltText(c.adev[i], 3), b: voltText(c.bmSe[i], 3), r: c.bmRatio[i].toFixed(2) });
    readData = { 'data-m': String(c.m[i]), 'data-adev': String(c.adev[i]) };
  }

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
