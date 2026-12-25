/**
 * L11b: the ADC test on the canvas: the ADC log shown (a choice when several logs are ADC tests, shared with the
 * Codes tab), the tabs Code histogram (histogram tests only) and Transition levels, the chart (lib/inl/chart/adc.ts)
 * drawn with the canvas writer with its hover readout, a click and ←/→, Home and End picking codes, the tiles and the
 * notes in words. `data-*` on `inl-adc-chart` and the tiles describe what is drawn for the harness. L11c: the chart shown
 * is the figure slot `adc` (the Export menu and the toolbar's FigureButton `inl-adc-export`, W1: PNG, SVG, PDF).
 * V1a (D27): the tiles and notes are in the Results rail (V1c: ResultsRail.tsx); with no DAC source the box fills the stage
 * and carries the Sweep tab (`sweep`), its own chart kept mounted while the Sweep tab shows.
 * V1b (D31): the stage shows it in place of the DAC charts when the toolbar's source switch names an ADC log (or no DAC
 * source is left): `inl-charts` with `data-adc`, the strip Sweep, Code histogram, Transition levels, the note and the
 * export; the log is chosen only in the toolbar.
 * K22 (BL406): `inl-adc-range` in the strip shows and sets the codes in view (AdcRange.tsx).
 * V1c: listens to chartLink.ts for its two charts (`adc-hist`, `adc-trans`), asked for by the rail's rows.
 */
import '../../lib/ui/i18nRegister/inlLater';
import '../../lib/ui/i18nRegister/inlAdc2';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { adcChartData, adcCodeAt, adcLayout, adcList, type AdcChartKind } from '../../lib/inl/chart/adc';
import { textsClearOf } from '../../lib/inl/chart/adcWords';
import { useI18n } from '../../lib/ui/i18n';
import { signed } from './format';
import { inputUnitOf, levelText } from './adcTiles';
import type { AdcShown } from './adcView';
import { adcFigureName } from './adcFigure';
import { adcChartWords, adcInput } from './export/inputs/adc';
import { setFigure } from './figureRegistry';
import { isAdcTarget, onChartRequest } from './chartLink';
import { chartTheme } from './overviewLanes';
import type { InlPick } from './warnings';
import { chartKey } from '../../lib/inl/plot/view';
import { usePlotView } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import { useChartNotes } from './useChartNotes';
import { adcMarkersOf, markerCache } from './noteSpec';
import { ChartNote, SweepShow } from './ChartStrip';
import AdcRange from './AdcRange';
import rs from '../../styles/InlResults.module.css';
import s from '../../styles/InlPanels.module.css';
import { useDsTheme } from './useDsTheme';

export default function AdcBox({ all, shown, pick, onPick, sweep }: {
  all: readonly AdcShown[];
  shown: AdcShown;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  /** V1a: the stage's Sweep tab (first in the tab list) and whether it is shown. */
  sweep?: { on: boolean; tab: ReactNode; onLeave(): void };
}) {
  const { t } = useI18n();
  const dsTheme = useDsTheme();
  const r = shown.result;
  const isHist = !!r?.histogram;
  const [want, setWant] = useState<AdcChartKind>('hist');
  const kind: AdcChartKind = isHist ? want : 'trans';
  const leaveRef = useRef(sweep?.onLeave);
  leaveRef.current = sweep?.onLeave;
  useEffect(() => onChartRequest((g) => {
    if (!isAdcTarget(g)) return;
    setWant(g.chart === 'adc-hist' ? 'hist' : 'trans');
    leaveRef.current?.();
  }), []);
  const [hover, setHover] = useState<{ x: number; code: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const inUnit = inputUnitOf(shown);
  const data = useMemo(() => (r ? adcChartData(r, shown.line, shown.k, shown.limits, inUnit) : null), [r, shown.line, shown.k, shown.limits, inUnit]);
  const pickCode = pick && pick.log === shown.id ? pick.code : null;
  // V4b-1: the view of the ADC chart shown (code histogram or transition levels of this log).
  const lg = useChartLegend({ key: chartKey(`adc-${kind}`, shown.id), kind: `adc-${kind}`, wrap });
  // K14 (BL433): text boxes and arrows on this chart too; K25a (BL433): code markers on both ADC charts.
  const nt = useChartNotes({ key: chartKey(`adc-${kind}`, shown.id), wrap, markers: true, legendSkip: lg.skip });
  const pv = usePlotView({ key: chartKey(`adc-${kind}`, shown.id), wrap, skip: (px, py) => lg.skip(px, py) || nt.skip(px, py) });
  const view = pv.view;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [!!data]);

  const words = useMemo(() => adcChartWords(t, shown), [t, shown]);
  // K25a (BL433): the markers' source from the chart without its view (every code), kept until data or looks change.
  const markBuild = useMemo(() => adcInput(shown, kind, words, undefined, { style: lg.style, names: lg.names }, data), [shown, kind, words, lg.style, lg.names, data]);
  const marks = useMemo(() => markerCache(adcMarkersOf), []);

  // L11c, E7a: the slot `adc` names the chart shown while it has one, gone with the box.
  const has = !!adcInput(shown, kind, words, view, { style: lg.style, names: lg.names, place: lg.place }, data);
  useEffect(() => setFigure('adc', has ? adcFigureName(shown, kind) : null), [has, shown, kind]);
  useEffect(() => () => setFigure('adc', null), []);

  const hv = hover?.code ?? null;
  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv || !data || size.w < 40 || size.h < 40) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const th = chartTheme(el);
    // E2a: the input the figure and the Export tab draw (export/inputs/adc.ts), with the pick and the hover.
    const input = adcInput(shown, kind, words, view, { style: lg.style, names: lg.names }, data);
    if (!input) return;
    const c = adcList({ ...input(th, size.w, size.h), pick: pickCode, hover: hv });
    const m = marks(markBuild, th);
    pv.drawn(c.panels, c.list.items);
    const legend = lg.draw(c, c.list.items, th);
    // K28 (BL819): the legend's box is its first item; the line's name stays clear of it.
    const box = legend[0]?.k === 'rrect' ? legend[0] : null;
    const items = textsClearOf(c.list.items, c.texts, box);
    drawDisplayList(ctx, { ...c.list, items: [...items, ...nt.draw({ panels: c.panels, th: th, source: m?.source ?? null, traces: c.traces, unit: m?.unit }), ...legend] });
    const word = items.find((it) => it.k === 'text' && it.text === words.line);
    el.dataset.lineAt = word?.k === 'text' ? JSON.stringify([word.x, word.y, word.align, word.baseline]) : '';
    el.dataset.markerTraces = m ? m.traces.join(' ') : '';
    const L = c.layout;
    Object.assign(el.dataset, {
      bars: String(c.bars), missingN: String(c.missing), missing: data.missing.join(','), ideal: String(c.ideal), inlPoints: String(c.inlPoints), limits: kind === 'trans' ? JSON.stringify(data.limits ?? {}) : '',
      plotX: String(L.plotX), plotW: String(L.plotW), x0: String(L.x0), x1: String(L.x1), items: String(c.list.items.length),
    });
  }, [data, kind, size, shown.colour, words, pickCode, hv, dsTheme, view, lg.draw, lg.style, lg.names, nt.draw, markBuild, marks]);

  const codeOf = (clientX: number): number | null => {
    if (!data || !wrap.current) return null;
    const rect = wrap.current.getBoundingClientRect();
    return adcCodeAt(adcLayout(kind, size.w, size.h, data, view), data, clientX - rect.left);
  };
  const pickAt = (code: number | null) => {
    if (code !== null) onPick({ log: shown.id, code, visitMs: null, run: null });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!data) return;
    const lo = data.codeMin;
    const hi = data.codeMin + data.m - 1;
    const cur = pickCode ?? hv;
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = cur === null ? lo : Math.min(hi, cur + 1);
    else if (e.key === 'ArrowLeft') next = cur === null ? hi : Math.max(lo, cur - 1);
    else if (e.key === 'Home') next = lo;
    else if (e.key === 'End') next = hi;
    else if (e.key === 'Escape') return setHover(null);
    if (next === null) return;
    e.preventDefault();
    pickAt(next);
    const L = adcLayout(kind, size.w, size.h, data, view);
    setHover({ x: L.plotX + ((next - L.x0) / (L.x1 - L.x0)) * L.plotW, code: next });
  };

  let readout: string | null = null;
  if (hover && data && r) {
    const i = hover.code - data.codeMin;
    const miss = data.missing.includes(hover.code) ? t('inl.adc.read.missing') : '';
    if (kind === 'hist' && data.counts) {
      readout = t('inl.adc.read.hist', { c: hover.code, n: data.counts[i], ideal: Number.isFinite(data.ideal?.[i] ?? NaN) ? data.ideal![i].toFixed(1) : '–' }) + miss;
    } else {
      const tr = r.transitions;
      // K22 (BL445): a histogram's level in the input's unit too, once its input is typed.
      const kn = r.histogram?.known;
      readout = t('inl.adc.read.trans', { c: hover.code, dnl: signed(data.dnl[i], 3), db: Number.isFinite(data.dnlBar[i]) ? data.dnlBar[i].toFixed(3) : '–', inl: signed(data.inl[i], 3), ib: Number.isFinite(data.inlBar[i]) ? data.inlBar[i].toFixed(3) : '–', t: levelText(tr.t[i], shown.unit) + (kn && Number.isFinite(kn.t[i]) ? ` = ${levelText(kn.t[i], inputUnitOf(shown))}${kn.positioned ? '' : ` ${t('inl.adc.fromCentre')}`}` : '') }) + miss;
    }
  }

  const st = shown.state;
  const sweepOn = !!sweep?.on;
  const note = `${all.length === 1 ? `${shown.name} · ` : ''}${kind === 'hist' ? t('inl.adc.chart.noteHist') : t('inl.adc.chart.noteTrans', { line: words.line, bars: t(shown.k === 1 ? 'inl.res.barsU' : 'inl.res.bars95') })}`;
  return (
    <section className={rs.charts} data-fill={sweep && !sweepOn ? '' : undefined} data-testid="inl-charts" data-adc="" data-log={shown.id} data-name={shown.name} data-mode={st.mode ?? ''} data-typed={st.typed ? 'true' : 'false'} aria-label={t('inl.adc.title')}>
      <div className={rs.chartBar} role="group" aria-label={t('inl.adc.title')} aria-describedby={sweepOn ? undefined : 'inl-adc-note'}>
        <div className={rs.chartTabs} role="tablist" aria-label={t('inl.adc.title')}>
          {sweep?.tab}
          {(isHist ? (['hist', 'trans'] as const) : (['trans'] as const)).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k && !sweepOn} className={rs.chartTab} onClick={() => { setWant(k); sweep?.onLeave(); }} data-testid={`inl-adc-tab-${k}`}>
              {t(`inl.adc.tab.${k}`)}
            </button>
          ))}
        </div>
        {sweepOn && <SweepShow />}
        {!sweepOn && data && <AdcRange chart={chartKey(`adc-${kind}`, shown.id)} kind={kind} data={data} view={view} />}
        {!sweepOn && <ChartNote id="inl-adc-note" testId="inl-adc-note" text={note} />}
      </div>
      <div className={rs.chartBody} data-off={sweepOn ? '' : undefined}>
      {st.error === 'need-code' ? (
        <p className={`${s.muted} ${rs.adcMsg}`} data-testid="inl-adc-error" data-k="need-code">{t('inl.adc.needCode')}</p>
      ) : st.error ? (
        <p className={`${s.failed} ${rs.adcMsg}`} role="alert" data-testid="inl-adc-error">{t('inl.adc.failed', { msg: st.error })}</p>
      ) : !r ? (
        <p className={`${s.muted} ${rs.adcMsg}`}>{t('inl.adc.working')}</p>
      ) : null}
      {data && (
        <div
          ref={wrap}
          className={rs.chartBox}
          tabIndex={0}
          role="img"
          aria-label={t('inl.adc.chart.aria', { chart: t(`inl.adc.tab.${kind}`), name: shown.name })}
          data-testid="inl-adc-chart"
          data-kind={kind}
          data-pick={pickCode ?? ''}
          onPointerMove={(e) => {
            const code = codeOf(e.clientX);
            const rect = wrap.current!.getBoundingClientRect();
            setHover(code === null ? null : { x: e.clientX - rect.left, code });
          }}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => {
            wrap.current?.focus();
            pickAt(codeOf(e.clientX));
          }}
          onKeyDown={onKey}
        >
          <canvas ref={canvas} className={rs.chartCanvas} />
          {readout && (
            <div ref={lg.readout} className={rs.hover} data-testid="inl-adc-hover" data-code={hover?.code} style={hover && hover.x > size.w / 2 ? { right: size.w - hover.x + 12 } : { left: (hover?.x ?? 0) + 12 }}>
              {readout}
            </div>
          )}
        </div>
      )}
      {lg.popover}
    {nt.overlay}
      </div>
    </section>
  );
}
