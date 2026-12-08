/**
 * L11b: the ADC test on the canvas: the ADC log shown (a choice when several logs are ADC tests, shared with the
 * Codes tab), the tabs Code histogram (histogram tests only) and Transition levels, the chart (lib/inl/chart/adc.ts)
 * drawn with the canvas writer with its hover readout, a click and ←/→, Home and End picking codes, the tiles and the
 * notes in words. `data-*` on `inl-adc-chart` and the tiles describe what is drawn for the harness. L11c: the chart shown
 * is the figure slot `adc` (the Export menu and the bar's FigureButton `inl-adc-export`: PNG, SVG, PDF).
 * V1a (D27): the tiles and notes are `AdcTiles`, shown in the Results rail; with no DAC source the box fills the stage
 * and carries the Sweep tab (`sweep`), its own chart kept mounted while the Sweep tab shows.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { adcChartData, adcCodeAt, adcLayout, adcList, type AdcChartKind } from '../../lib/inl/chart/adc';
import { useI18n } from '../../lib/ui/i18n';
import { signed } from './format';
import { adcChartWords, adcFigureBuild, adcFigureName, adcTiles, adcWords, levelText, type AdcShown } from './adcView';
import { CHART_H, CHART_W, setFigure } from './figureRegistry';
import FigureButton from './FigureButton';
import TermLink from './TermLink';
import { adcTileTopic } from './theoryTopics';
import { chartTheme } from './overviewLanes';
import type { InlPick } from './warnings';
import rs from '../../styles/InlResults.module.css';
import s from '../../styles/InlPanels.module.css';
import { useDsTheme } from './useDsTheme';

/** V1a: the ADC log's tiles and notes, in the Results rail. */
export function AdcTiles({ shown }: { shown: AdcShown }) {
  const { t } = useI18n();
  const r = shown.result;
  const tiles = r ? adcTiles(t, shown) : [];
  if (!tiles.length && !(r && r.notes.length)) return null;
  return (
    <section className={rs.adcRail} data-testid="inl-adc-rail" data-log={shown.id} aria-label={t('inl.adc.title')}>
      <h3 className={rs.groupHead}>{t('inl.adc.title')} · {shown.name}</h3>
      {tiles.length > 0 && (
        <dl className={rs.tiles} data-testid="inl-adc-tiles">
          {tiles.map((q) => (
            <div key={q.k} className={rs.tile} data-k={q.k} {...Object.fromEntries(Object.entries(q.data ?? {}).map(([a, b]) => [`data-${a}`, b]))}>
              <dt><TermLink topic={adcTileTopic()}>{q.label}</TermLink></dt>
              <dd className={rs.tileValue} title={q.title}>{q.value}</dd>
              {q.sub && <dd className={rs.tileSub}>{q.sub}</dd>}
            </div>
          ))}
        </dl>
      )}
      {r && r.notes.length > 0 && (
        <ul className={rs.adcNotes} data-testid="inl-adc-notes">
          {r.notes.map((n) => <li key={n.key} data-k={n.key}>{adcWords(t, 'note', n)}</li>)}
        </ul>
      )}
    </section>
  );
}

export default function AdcBox({ all, shown, onShow, pick, onPick, sweep }: {
  all: readonly AdcShown[];
  shown: AdcShown;
  onShow(id: string): void;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  /** V1a: with no DAC source, the stage's Sweep tab (first in the tab list) and whether it is shown. */
  sweep?: { on: boolean; tab: ReactNode; onLeave(): void };
}) {
  const { t } = useI18n();
  const dsTheme = useDsTheme();
  const r = shown.result;
  const isHist = !!r?.histogram;
  const [want, setWant] = useState<AdcChartKind>('hist');
  const kind: AdcChartKind = isHist ? want : 'trans';
  const [hover, setHover] = useState<{ x: number; code: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const data = useMemo(() => (r ? adcChartData(r, shown.line, shown.k) : null), [r, shown.line, shown.k]);
  const pickCode = pick && pick.log === shown.id ? pick.code : null;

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

  // L11c: the chart shown as the figure slot `adc` (print look, no pick or hover), gone with the box.
  useEffect(() => {
    const build = adcFigureBuild(shown, kind, words);
    setFigure('adc', build ? { name: adcFigureName(shown, kind), build: (theme) => build(theme, CHART_W, CHART_H) } : null);
  }, [shown, kind, words]);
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
    const c = adcList({ width: size.w, height: size.h, kind, data, theme: chartTheme(el), colour: shown.colour, words, pick: pickCode, hover: hv });
    drawDisplayList(ctx, c.list);
    const L = c.layout;
    Object.assign(el.dataset, {
      bars: String(c.bars), missingN: String(c.missing), missing: data.missing.join(','), ideal: String(c.ideal), inlPoints: String(c.inlPoints),
      plotX: String(L.plotX), plotW: String(L.plotW), x0: String(L.x0), x1: String(L.x1), items: String(c.list.items.length),
    });
  }, [data, kind, size, shown.colour, words, pickCode, hv, dsTheme]);

  const codeOf = (clientX: number): number | null => {
    if (!data || !wrap.current) return null;
    const rect = wrap.current.getBoundingClientRect();
    return adcCodeAt(adcLayout(kind, size.w, size.h, data), data, clientX - rect.left);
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
    const L = adcLayout(kind, size.w, size.h, data);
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
      readout = t('inl.adc.read.trans', { c: hover.code, dnl: signed(data.dnl[i], 3), db: Number.isFinite(data.dnlBar[i]) ? data.dnlBar[i].toFixed(3) : '–', inl: signed(data.inl[i], 3), ib: Number.isFinite(data.inlBar[i]) ? data.inlBar[i].toFixed(3) : '–', t: levelText(tr.t[i], shown.unit) }) + miss;
    }
  }

  const st = shown.state;
  const sweepOn = !!sweep?.on;
  return (
    <section className={rs.charts} data-fill={sweep && !sweepOn ? '' : undefined} data-testid="inl-adc" data-log={shown.id} data-name={shown.name} data-mode={st.mode ?? ''} data-typed={st.typed ? 'true' : 'false'} aria-label={t('inl.adc.title')}>
      <div className={rs.chartBar}>
        <div className={rs.chartTabs} role="tablist" aria-label={t('inl.adc.title')}>
          {sweep?.tab}
          {(isHist ? (['hist', 'trans'] as const) : (['trans'] as const)).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k && !sweepOn} className={rs.chartTab} onClick={() => { setWant(k); sweep?.onLeave(); }} data-testid={`inl-adc-tab-${k}`}>
              {t(`inl.adc.tab.${k}`)}
            </button>
          ))}
        </div>
        {!sweepOn && all.length > 1 && (
          <label className={rs.chartField}>
            {t('inl.adc.log')}
            <select value={shown.id} onChange={(e) => onShow(e.target.value)} data-testid="inl-adc-log">
              {all.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        )}
        {!sweepOn && data && <FigureButton slot="adc" testId="inl-adc-export" />}
        {!sweepOn && <span className={rs.chartNote} data-testid="inl-adc-note">
          {all.length === 1 && `${shown.name} · `}
          {kind === 'hist' ? t('inl.adc.chart.noteHist') : t('inl.adc.chart.noteTrans', { line: words.line, bars: t(shown.k === 1 ? 'inl.res.barsU' : 'inl.res.bars95') })}
        </span>}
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
            <div className={rs.hover} data-testid="inl-adc-hover" data-code={hover?.code} style={hover && hover.x > size.w / 2 ? { right: size.w - hover.x + 12 } : { left: (hover?.x ?? 0) + 12 }}>
              {readout}
            </div>
          )}
        </div>
      )}
      </div>
    </section>
  );
}
