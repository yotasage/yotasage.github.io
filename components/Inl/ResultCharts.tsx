/**
 * L8a: the result charts below the overview (design.md "Charts"): tabs Transfer, INL, DNL and DNL histogram over one
 * source (the pair's differential, P or N, or a log), the ±0.5 and ±1 LSB guides as toggles. Each chart is a display
 * list of lib/inl/chart/results.ts drawn by the plotter's canvas writer (L9 exports the same list). The pointer reads
 * code, level, INL and DNL with their bars; a click picks the code (L7b's pick, marked on every chart and table);
 * with the chart focused, ←/→ step the code, Home and End go to the ends. The wrapper carries `data-*` for the harness.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { binAt, codeAt, limitOf, resultsLayout, resultsList, resultsSeries, RESULTS_KINDS, type ResultsKind, type ResultsLayout } from '../../lib/inl/chart/results';
import { COMPARE_KINDS, type CompareKind } from '../../lib/inl/chart/compare';
import { boolPref, pickPref, setViewPref, viewPrefs } from '../../lib/inl/memory/prefs';
import { useI18n } from '../../lib/ui/i18n';
import CompareBox, { useCompare } from './CompareBox';
import { signed, voltText } from './format';
import { chartTheme, type LaneMeta } from './overviewLanes';
import { CHART_H, CHART_W, setFigure } from './figureRegistry';
import FigureButton from './FigureButton';
import { PAIR_SOURCE, type ResultSource } from './resultSources';
import type { InlSession } from './useInlSession';
import { barTitle } from './ResultTiles';
import { limitsOf } from './stageEdit';
import type { InlPick } from './warnings';
import rs from '../../styles/InlResults.module.css';

export interface ChartsProps {
  sources: readonly ResultSource[];
  source: ResultSource | null;
  onSource(id: string): void;
  interval: '95' | 'u';
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  /** L8b: the session and the lanes' clocks (Drift reads the visits on the overview's clock). */
  x: InlSession;
  metas: readonly LaneMeta[];
}

export default function ResultCharts({ sources, source, onSource, interval, pick, onPick, x, metas }: ChartsProps) {
  const { t } = useI18n();
  const [chosenKind, setKind] = useState<ResultsKind | CompareKind>('inl');
  const [half, setHalf] = useState(false);
  const [one, setOne] = useState(false);
  const [diffView, setDiffView] = useState(false);
  const [side, setSide] = useState(false);
  // L10: the chart tab and the guides kept per browser (lib/inl/memory/prefs.ts); first run only reads.
  const viewRead = useRef(false);
  useEffect(() => {
    const v = viewPrefs();
    const k = pickPref(v.chart, [...RESULTS_KINDS, ...COMPARE_KINDS] as const);
    if (k) setKind(k);
    if (boolPref(v.half) !== null) setHalf(v.half as boolean);
    if (boolPref(v.one) !== null) setOne(v.one as boolean);
  }, []);
  useEffect(() => {
    if (!viewRead.current) {
      viewRead.current = true;
      return;
    }
    setViewPref('chart', chosenKind);
  }, [chosenKind]);
  const keepGuide = (field: 'half' | 'one', on: boolean) => {
    (field === 'half' ? setHalf : setOne)(on);
    setViewPref(field, on);
  };
  // L8c: the typed limits (undoable stage settings) are drawn with the guides.
  const limits = limitsOf(x.edit.stages);
  const guidesMemo = useMemo(() => ({ half, one, inlLimit: limits.inl, dnlLimit: limits.dnl }), [half, one, limits.inl, limits.dnl]);
  // L8b: the comparison tabs a source offers (Runs with per-run results, Logs with any, Pair with an accepted pair).
  const offered = useMemo(() => COMPARE_KINDS.filter((k) => (k === 'runs' || k === 'updown' ? !!source?.lin : k === 'pair' ? sources.some((q) => q.id === PAIR_SOURCE && q.pairLin) : sources.length > 0)), [sources, source]);
  const kind: ResultsKind | CompareKind = (COMPARE_KINDS as readonly string[]).includes(chosenKind) && !offered.includes(chosenKind as CompareKind) ? 'inl' : chosenKind;
  const compareKind = (COMPARE_KINDS as readonly string[]).includes(kind) ? (kind as CompareKind) : null;
  const cmp = useCompare(compareKind, sources, source, x, metas, interval, pick?.code ?? null);
  const [hover, setHover] = useState<{ x: number; y: number; code: number | null; bin: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const layoutRef = useRef<ResultsLayout | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const series = useMemo(() => (source ? resultsSeries(source.table, interval) : null), [source, interval]);
  const rkind = (compareKind ? 'inl' : kind) as ResultsKind;
  const sorted = useMemo(() => (series ? Array.from(new Set(rkind === 'dnl' ? series.stepCode : series.codes)).sort((a, b) => a - b) : []), [series, rkind]);
  const pickCode = pick?.code ?? null;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // The box exists once there is something to show, and is replaced while a comparison tab is shown.
  }, [!!series, !!compareKind]);

  const hoverCode = hover?.code ?? null;
  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv || !series || compareKind || size.w < 40 || size.h < 40) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const guides = guidesMemo;
    const L = resultsLayout(rkind, size.w, size.h, series, guides);
    layoutRef.current = L;
    const words = {
      code: t('inl.res.code'), level: t('inl.res.level'), residual: t('inl.res.residual'), inl: 'INL', dnl: 'DNL', dnlValue: 'DNL', count: t('inl.res.count'),
      line: t('inl.res.against', { line: t(`inl.line.${series.line}`) }), majorCarry: t('inl.res.majorCarry'),
    };
    const c = resultsList({ width: size.w, height: size.h, kind: rkind, series, theme: chartTheme(el), colour: source?.colour ?? '#0072B2', guides, pick: pickCode, hover: hoverCode, words }, L);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDisplayList(ctx, c.list);
    const d = el.dataset;
    d.marks = String(c.marks);
    d.gaps = String(c.gaps);
    d.limit = String(limitOf(guides, rkind));
    d.items = String(c.list.items.length);
    d.plotX = String(L.plotX);
    d.plotW = String(L.plotW);
    d.x0 = String(L.x0);
    d.x1 = String(L.x1);
    d.y0 = String(L.y0);
    d.y1 = String(L.y1);
    d.lsbTicks = c.lsbTicks.join('|');
    // L9a: the same chart for an export, at the print size and without pick or hover.
    const colour = source?.colour ?? '#0072B2';
    setFigure('chart', { name: `${source?.name ?? 'inl'} ${rkind}`, build: (th) => resultsList({ width: CHART_W, height: CHART_H, kind: rkind, series, theme: th, colour, guides, pick: null, hover: null, words }).list });
  }, [series, rkind, compareKind, guidesMemo, pickCode, hoverCode, size, source, t]);
  useEffect(() => () => setFigure('chart', null), []);

  if (!source || !series) return null;
  const at = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pickCodeAt = (code: number | null) => {
    if (code !== null) onPick({ log: source.log, code, visitMs: null, run: null });
  };
  const onMove = (e: React.PointerEvent) => {
    const p = at(e);
    const L = layoutRef.current;
    if (!L) return;
    const inside = p.x >= L.plotX && p.x <= L.plotX + L.plotW;
    setHover(inside ? { ...p, code: codeAt(L, series, p.x), bin: binAt(L, p.x) } : null);
  };
  const onUp = (e: React.PointerEvent) => {
    const p = at(e);
    const d = down.current;
    down.current = null;
    const L = layoutRef.current;
    if (!d || !L || Math.hypot(p.x - d.x, p.y - d.y) > 4) return;
    if (L.kind === 'hist') {
      // The step of the clicked bin with the largest |DNL|.
      const b = binAt(L, p.x);
      let best = -1;
      for (let j = 0; j < series.dnl.length; j++) {
        const v = series.dnl[j];
        if (Number.isFinite(v) && Math.floor((v - L.binLo) / L.binW) === b && (best < 0 || Math.abs(v) > Math.abs(series.dnl[best]))) best = j;
      }
      if (best >= 0) pickCodeAt(series.stepCode[best]);
    } else pickCodeAt(codeAt(L, series, p.x));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!sorted.length) return;
    const i = pickCode === null ? -1 : sorted.indexOf(pickCode);
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = sorted[i < 0 ? 0 : Math.min(sorted.length - 1, i + 1)];
    else if (e.key === 'ArrowLeft') next = sorted[i < 0 ? sorted.length - 1 : Math.max(0, i - 1)];
    else if (e.key === 'Home') next = sorted[0];
    else if (e.key === 'End') next = sorted[sorted.length - 1];
    if (next === null) return;
    e.preventDefault();
    pickCodeAt(next);
  };

  // The readout: code, level, INL and the DNL of the step into the code, with their bars.
  let readout: React.ReactNode = null;
  let readData: Record<string, string> = {};
  if (hover && kind === 'hist' && hover.bin >= 0 && layoutRef.current) {
    const L = layoutRef.current;
    readout = t('inl.res.binRead', { a: signed(L.binLo + hover.bin * L.binW, 3), b: signed(L.binLo + (hover.bin + 1) * L.binW, 3), n: L.counts[hover.bin] });
    readData = { 'data-bin': String(hover.bin), 'data-count': String(L.counts[hover.bin]) };
  } else if (hover && hover.code !== null) {
    const li = series.codes.indexOf(hover.code);
    const si = series.stepCode.indexOf(hover.code);
    const parts = [t('inl.pick.code', { c: hover.code })];
    if (li >= 0) {
      parts.push(voltText(series.levels[li], 7));
      parts.push(`INL ${signed(series.inl[li], 4)} ± ${series.inlBar[li].toFixed(4)}`);
    }
    if (si >= 0) parts.push(`DNL ${series.stepPrev[si]}→${hover.code} ${signed(series.dnl[si], 4)} ± ${series.dnlBar[si].toFixed(4)}`);
    readout = `${parts.join(' · ')} LSB`;
    readData = { 'data-code': String(hover.code), 'data-inl': li >= 0 ? String(series.inl[li]) : '', 'data-dnl': si >= 0 ? String(series.dnl[si]) : '' };
  }
  const tip = (() => {
    const li = pickCode === null ? -1 : series.codes.indexOf(pickCode);
    return li >= 0 ? barTitle(t, source.table.chosen?.inlK[li] ?? 2, source.table.chosen?.inlU[li] ?? 0, interval) : undefined;
  })();

  return (
    <section className={rs.charts} data-testid="inl-charts" aria-label={t('inl.res.title')}>
      <div className={rs.chartBar}>
        <div className={rs.chartTabs} role="tablist" aria-label={t('inl.res.title')}>
          {RESULTS_KINDS.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={rs.chartTab} onClick={() => setKind(k)} data-testid={`inl-chart-tab-${k}`}>
              {t(`inl.res.tab.${k}`)}
            </button>
          ))}
          {offered.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={rs.chartTab} onClick={() => setKind(k)} data-testid={`inl-chart-tab-${k}`}>
              {t(`inl.cmp.tab.${k}`)}
            </button>
          ))}
        </div>
        {sources.length > 1 && kind !== 'logs' && kind !== 'pair' && (
          <label className={rs.chartField}>
            {t('inl.res.source')}
            <select value={source.id} onChange={(e) => onSource(e.target.value)} data-testid="inl-chart-source">
              {sources.map((q) => <option key={q.id} value={q.id}>{q.pn ? t('inl.sum.pairHead', { p: q.pn[0], n: q.pn[1] }) : q.name}</option>)}
            </select>
          </label>
        )}
        {kind === 'runs' && (
          <label className={rs.chartField} title={t('inl.cmp.diffViewTitle')}><input type="checkbox" checked={diffView} onChange={(e) => setDiffView(e.target.checked)} data-testid="inl-chart-diff" />{t('inl.cmp.diffView')}</label>
        )}
        {kind === 'pair' && (
          <label className={rs.chartField}><input type="checkbox" checked={side} onChange={(e) => setSide(e.target.checked)} data-testid="inl-chart-side" />{t('inl.cmp.side')}</label>
        )}
        {kind !== 'transfer' && kind !== 'drift' && kind !== 'noise' && !(kind === 'runs' && diffView) && (
          <>
            <label className={rs.chartField}><input type="checkbox" checked={half} onChange={(e) => keepGuide('half', e.target.checked)} data-testid="inl-chart-half" />±0.5 LSB</label>
            <label className={rs.chartField}><input type="checkbox" checked={one} onChange={(e) => keepGuide('one', e.target.checked)} data-testid="inl-chart-one" />±1 LSB</label>
          </>
        )}
        <FigureButton slot="chart" />
        <span className={rs.chartNote} data-testid="inl-chart-note">
          {cmp ? cmp.note : `${t('inl.res.against', { line: t(`inl.line.${series.line}`) })} · ${t(interval === '95' ? 'inl.res.bars95' : 'inl.res.barsU')}`}
        </span>
      </div>
      {compareKind && cmp ? (
        <CompareBox kind={compareKind} data={cmp} source={source} guides={guidesMemo} diffView={diffView} side={side} pick={pick} onPick={onPick} interval={interval} />
      ) : (
      <div
        ref={wrap}
        className={rs.chartBox}
        tabIndex={0}
        role="img"
        aria-label={t('inl.res.aria', { chart: t(`inl.res.tab.${kind}`), name: source.name })}
        title={tip}
        data-testid="inl-chart"
        data-kind={kind}
        data-source={source.id}
        data-line={series.line}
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
          <div className={rs.hover} data-testid="inl-chart-hover" {...readData} style={hover && hover.x > size.w / 2 ? { right: size.w - hover.x + 12 } : { left: (hover?.x ?? 0) + 12 }}>
            {readout}
          </div>
        )}
      </div>
      )}
    </section>
  );
}
