/**
 * L8a: the result charts below the overview (design.md "Charts"): tabs Transfer, INL, DNL and DNL histogram over one
 * source (the pair's differential, P or N, or a log), the ±0.5 and ±1 LSB guides as toggles. Each chart is a display
 * list of lib/inl/chart/results.ts drawn by the plotter's canvas writer (L9 exports the same list). The pointer reads
 * code, level, INL and DNL with their bars; a click picks the code (L7b's pick, marked on every chart and table);
 * with the chart focused, ←/→ step the code, Home and End go to the ends. The wrapper carries `data-*` for the harness.
 * V1a (D29): the stage's one chart at full height; the Sweep tab (InlTool's, `sweep`) is first in the tab list, and
 * while it shows only the tabs stay and the chart is kept mounted out of sight.
 * V1b: one 32 px strip: Sweep, Transfer, INL, DNL, DNL histogram, the extra chart chosen last, More ▾ (the other
 * extras), Show ▾ (the check boxes), the note in the free width and the figure export; the source is the toolbar's.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { binAt, codeAt, limitOf, limitPathOf, padded, range, resultsLayout, resultsList, RESULTS_KINDS, type ResultsKind, type ResultsLayout } from '../../lib/inl/chart/results';
import { resultsInput, resultsParts } from './export/inputs/results';
import { ARCH_KINDS, COMPARE_KINDS, DRIFT_KINDS, type ArchKind, type CompareKind, type DriftKind } from '../../lib/inl/chart/kinds';
import { pctText, weightName } from '../../lib/inl/hintWords';
import { onChartRequest } from './chartLink';
import { onApplyCharts, publishCharts } from './chartView';
import { boolPref, pickPref, setViewPref, viewPrefs } from '../../lib/inl/memory/prefs';
import { useI18n } from '../../lib/ui/i18n';
import type MoreChartComponent from './MoreChart';
import type { moreShows as MoreShows } from './moreShows';
import type CodeSelectorComponent from './CodeSelector';
import type DacRangeComponent from './DacRange';
import type { MoreInfo } from './MoreChart';
import { part, PartLoading, usePart } from './lazyPart';
import { codeJumps, keyStep, stepCode } from './export/inputs/choice';
import { linksOf } from './links';
import { logName } from './LogsPanel';
import { signed, voltText } from './format';
import { chartTheme, type LaneMeta } from './overviewLanes';
import { setFigure } from './figureRegistry';
import { chartKey } from '../../lib/inl/plot/view';
import { viewDomain } from '../../lib/inl/plot/frame';
import { usePlotView } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import { resultsMarkers, resultsUnit, useChartNotes } from './useChartNotes';
import { hideTraces, useKindLook } from './plotLooks';
import { ChartNote, MoreMenu, ShowMenu, SweepShow, type ExtraChart } from './ChartStrip';
import { PAIR_SOURCE, type ResultSource } from './resultSources';
import type { InlSession } from './useInlSession';
import { barTitle } from './ResultTiles';
import { inUnitOf } from '../../lib/inl/unitWords';
import { limitsOf, unitOf, type ArchEdit } from './stageEdit';
import { chartLimits } from './limitWords';
import { limitHasRows } from '../../lib/inl/limits';
import type { limitGuides as LimitGuidesFn } from '../../lib/inl/limitPath';
import { unitDecimals, unitText, VALUE_UNITS, type ValueUnit } from '../../lib/inl/units';
import LazyPick from './LazyPick';
import type { InlPick } from './warnings';
import rs from '../../styles/InlResults.module.css';
import { useDsTheme } from './useDsTheme';

const NO_ARCH: ArchEdit = {};
// V6d: the More ▾ charts load on first use. With "module": "node16" TypeScript wants a file extension in import(),
// which Turbopack does not resolve (CLAUDE.md).
// @ts-expect-error TS2835, see above.
const MORE = part('more', () => import('./MoreChart') as Promise<{ default: typeof MoreChartComponent; moreShows: typeof MoreShows; CodeSelector: typeof CodeSelectorComponent; DacRange: typeof DacRangeComponent; limitGuides: typeof LimitGuidesFn }>);
// K11b (BL263): the crosshair's axis badges (the plotter's badge parts) load on the first hover over a chart.
// @ts-expect-error TS2835, see above.
const BADGES = part('badges', () => import('../../lib/inl/chart/resultBadges') as Promise<typeof import('../../lib/inl/chart/resultBadges')>);

export interface ChartsProps {
  sources: readonly ResultSource[];
  source: ResultSource | null;
  interval: '95' | 'u';
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  /** L8b: the session and the lanes' clocks (Drift reads the visits on the overview's clock). */
  x: InlSession;
  metas: readonly LaneMeta[];
  /** V1a: the stage's Sweep tab (first in the tab list), whether it is shown, and leaving it for a chart. */
  sweep?: { on: boolean; tab: ReactNode; onLeave(): void };
  /** K11 (BL268): Show in overview for a visit picked on Drift (the log's own clock). */
  onShow?(log: string, fromMs: number, toMs: number): void;
}

/** K24b (BL297): a volt unit's name on a source (`mV`; of a ratio to a reference `mV/V`). */
const noteUnit = (src: ResultSource, u: string): string => (src.unit && u.endsWith('V') ? `${u}/V` : u);

export default function ResultCharts({ sources, source, interval, pick, onPick, x, metas, sweep, onShow }: ChartsProps) {
  const { t } = useI18n();
  const sweepOn = !!sweep?.on;
  const leaveRef = useRef(sweep?.onLeave);
  leaveRef.current = sweep?.onLeave;
  const dsTheme = useDsTheme();
  const [chosenKind, setKind] = useState<ResultsKind | CompareKind | ArchKind | DriftKind>('inl');
  // V1b: the extra chart chosen last from More ▾ stays a tab beside the primary ones.
  const [lastExtra, setLastExtra] = useState<string | null>(null);
  // L13b: the Bits tab's change view and the INL chart's polynomial overlay.
  const [change, setChange] = useState(false);
  const [poly, setPoly] = useState(false);
  // K11 (BL289): Averaging's low, mid and high codes over the shown one, and the strip of every code's minimum τ.
  const [allanMore, setAllanMore] = useState({ others: false, strip: false, pn: false });
  // K11 (BL268, BL266): Drift's other codes (typed in Show ▾) and, for the pair, P − N per paired visit or P's visits.
  const [driftCodes, setDriftCodes] = useState<number[]>([]);
  const [driftDiff, setDriftDiff] = useState(true);
  // K11b (BL267): Runs' differences after each run's normalised fit; null follows the combination (on when normalised).
  const [runsFitSet, setRunsFit] = useState<boolean | null>(null);
  const runsFit = runsFitSet ?? source?.lin?.settings.combine === 'normalised';
  const [mapFixed, setMapFixed] = useState(false);
  // K7p (BL286, BL287, BL271, BL272): the choices kept with the stage settings, so each is one undo entry, in the session
  // and the link; the engine's (clipping, order rule, ends) make the analysis again.
  const arch: ArchEdit = x.edit.stages.arch ?? NO_ARCH;
  const setArch = <K extends keyof ArchEdit>(k: K, v: ArchEdit[K], what: string) => x.commit(t(v ? 'inl.undo.on' : 'inl.undo.off', { what }), { ...x.edit, stages: { ...x.edit.stages, arch: { ...arch, [k]: v } } });
  const { udBars, keepOffset, pairNoise, ratio, allanCi, allanClip } = arch;
  const driftOpts = useMemo(() => ({ codes: driftCodes, diff: driftDiff, runsFit, mapFixed, udBars, keepOffset, pairNoise, ratio }), [driftCodes, driftDiff, runsFit, mapFixed, udBars, keepOffset, pairNoise, ratio]);
  const allanShown = useMemo(() => ({ ...allanMore, ci: allanCi, clip: allanClip }), [allanMore, allanCi, allanClip]);
  // L12b: the INL after (or, with the drift model shown, before) the drift correction as a faint comparison.
  const [beforeAfter, setBeforeAfter] = useState(false);
  useEffect(() => onChartRequest((g) => {
    const k = g.chart;
    if (k === 'adc-hist' || k === 'adc-trans') return;
    if (k === 'bits') setChange(!!g.change);
    if (g.poly) setPoly(true);
    setKind(k);
    // V1c: an extra chart asked for (Runs, Noise, Pair, Bits …) becomes the strip's sixth tab.
    if (!(RESULTS_KINDS as readonly string[]).includes(k)) setLastExtra(k);
    leaveRef.current?.();
    document.querySelector('[data-testid=inl-charts]')?.scrollIntoView({ block: 'nearest' });
  }), []);
  const [half, setHalf] = useState(false);
  const [one, setOne] = useState(false);
  const [diffView, setDiffView] = useState(false);
  const [side, setSide] = useState(false);
  // K11b (BL263): the readout box beside the pointer, kept per browser (the axis badges show the code and the value).
  const [readoutOn, setReadoutOn] = useState(true);
  // L10: the chart tab and the guides kept per browser (lib/inl/memory/prefs.ts); first run only reads.
  const viewRead = useRef(false);
  useEffect(() => {
    const v = viewPrefs();
    const k = pickPref(v.chart, [...RESULTS_KINDS, ...COMPARE_KINDS, ...ARCH_KINDS, ...DRIFT_KINDS] as const);
    if (k) setKind(k);
    if (boolPref(v.half) !== null) setHalf(v.half as boolean);
    if (boolPref(v.one) !== null) setOne(v.one as boolean);
    if (boolPref(v.readout) !== null) setReadoutOn(v.readout as boolean);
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
  // K12 (BL276): the tab and switches for the session file, and a session's put back (a word not a chart is ignored).
  // K26a (BL589): K9's map scale and the pair's P and N (Bits, Drift model) kept with them.
  const pnOn = !!allanMore.pn;
  useEffect(() => publishCharts({ chart: chosenKind, half, one, diff: diffView, side, map: mapFixed, pn: pnOn }), [chosenKind, half, one, diffView, side, mapFixed, pnOn]);
  useEffect(() => {
    onApplyCharts((v) => {
      const k = pickPref(v.chart, [...RESULTS_KINDS, ...COMPARE_KINDS, ...ARCH_KINDS, ...DRIFT_KINDS] as const);
      if (k) {
        setKind(k);
        if (!(RESULTS_KINDS as readonly string[]).includes(k)) setLastExtra(k);
      }
      // A file older than K12 has no tab and leaves the switches as they are; a newer one writes only those on. K26a
      // (BL589): a link's switches (`link`) come without a tab.
      if (typeof v.chart !== 'string' && v.link !== true) return;
      for (const f of ['half', 'one'] as const) keepGuide(f, v[f] === true);
      setDiffView(v.diff === true);
      setSide(v.side === true);
      setMapFixed(v.map === true);
      setAllanMore((m) => ({ ...m, pn: v.pn === true }));
    });
    return () => onApplyCharts(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // L8c: the typed limits (undoable stage settings) are drawn with the guides.
  // K15 (BL273): in LSB of the shown source's line, a limit per code range or curve as its path (limits.ts).
  const limits = limitsOf(x.edit.stages);
  // K15: the paths come with the part `more`, asked for when a limit has rows.
  const lp = usePart(MORE, limitHasRows(limits, 'inl') || limitHasRows(limits, 'dnl')).mod;
  // K26a (BL595): a path named in the legend by its form ("Limit per code range (LSB)").
  const guidesMemo = useMemo(() => ({ half, one, ...chartLimits(limits, source?.table, lp?.limitGuides, t) }), [half, one, limits, source?.table, lp, t]);
  // K15 (BL264): the unit of the results charts and the Codes table (an undoable stage setting, in the link).
  const unit = unitOf(x.edit.stages);
  // K26a (BL586): % FS of the measured span (no ideal line), said in the select's tooltip.
  const spanFs = source?.table.fullScaleFrom === 'measured';
  const setUnit = (u: ValueUnit) => x.commit(t('inl.undo.setTo', { what: t('inl.unit.label'), to: unitText(u) }), { ...x.edit, stages: { ...x.edit.stages, unit: u === 'lsb' ? undefined : u } });
  // L8b: the comparison tabs a source offers (Runs with per-run results, Logs with any, Pair with an accepted pair).
  // K26a (BL585), K27a (BL700): Runs and Up/down too for the pair pooled separately, from its per-run results.
  const offered = useMemo(() => COMPARE_KINDS.filter((k) => (k === 'runs' || k === 'updown' ? !!source?.lin || !!(source?.pairLin?.pooled && source.pairLin.pooledRuns?.length) : k === 'pair' ? sources.some((q) => q.id === PAIR_SOURCE && q.pairLin) : sources.length > 0)), [sources, source]);
  // L13b: Bits with bit weights, Averaging with Allan curves.
  const archOffered = useMemo(() => ARCH_KINDS.filter((k) => (k === 'bits' ? !!source?.bw?.combined : !!source?.arch?.allan?.codes.length)), [source]);
  const isCompare = (COMPARE_KINDS as readonly string[]).includes(chosenKind);
  const isArch = (ARCH_KINDS as readonly string[]).includes(chosenKind);
  // L12b: Drift model with a drift model, Auxiliary with an auxiliary fit.
  const driftOffered = useMemo(() => DRIFT_KINDS.filter((k) => (k === 'model' ? !!source?.drift : !!source?.aux?.codes.some((c) => c.points.length))), [source]);
  const isDrift = (DRIFT_KINDS as readonly string[]).includes(chosenKind);
  const kind: ResultsKind | CompareKind | ArchKind | DriftKind = (isCompare && !offered.includes(chosenKind as CompareKind)) || (isArch && !archOffered.includes(chosenKind as ArchKind)) || (isDrift && !driftOffered.includes(chosenKind as DriftKind)) ? 'inl' : chosenKind;
  const driftKind = (DRIFT_KINDS as readonly string[]).includes(kind) ? (kind as DriftKind) : null;
  const auxId = source ? linksOf(x.edit.links, source.id).auxiliary : null;
  const auxLog = auxId ? x.logs?.logs.find((l) => l.id === auxId) : undefined;
  const auxName = auxLog ? logName(x.edit, auxLog) : t('inl.aux.value');
  // E2a: the words, the series, the comparison, the marks and the fits from export/inputs/ (the figures', the report's
  // and the Export tab's too).
  const wpoly = !!(x.edit.stages.arch?.wpoly);
  const rp = useMemo(() => (source ? resultsParts(source, { interval, poly, beforeAfter, wpoly, unit }, t) : null), [source, interval, poly, beforeAfter, wpoly, unit, t]);
  const compareKind = (COMPARE_KINDS as readonly string[]).includes(kind) ? (kind as CompareKind) : null;
  // K26a (BL595): the comparisons of INL lines (Runs, Up/down, Logs, Pair) take the unit too, each line by its own LSB.
  const unitKinds = compareKind === 'runs' || compareKind === 'updown' || compareKind === 'logs' || compareKind === 'pair';
  const archKind = (ARCH_KINDS as readonly string[]).includes(kind) ? (kind as ArchKind) : null;
  // V6d: the More ▾ chart shown, from its part (MoreChart.tsx), and the note and one-code choice it hands back.
  const moreOn = !!(compareKind || archKind || driftKind);
  const more = usePart(MORE, moreOn);
  const [moreInfo, setMoreInfo] = useState<MoreInfo | null>(null);
  const info = moreOn && moreInfo?.kind === kind ? moreInfo : null;
  const polyFits = source?.arch?.poly.fits ?? [];
  const [hover, setHover] = useState<{ x: number; y: number; code: number | null; bin: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const layoutRef = useRef<ResultsLayout | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const series = rp?.series ?? null;
  const rkind = (compareKind || archKind || driftKind ? 'inl' : kind) as ResultsKind;
  const sorted = useMemo(() => (series ? Array.from(new Set(rkind === 'dnl' ? series.stepCode : series.codes)).sort((a, b) => a - b) : []), [series, rkind]);
  const pickCode = pick?.code ?? null;
  // V4b-1: the view of the results chart shown (the comparison, architecture and drift boxes have their own).
  // V4b-2: its legend and looks; the looks of the kind shown, for Show ▾'s guides (one state with the legend).
  const lg = useChartLegend({ key: chartKey(rkind, source?.id ?? ''), kind: rkind, wrap });
  // V5b: its notes (text, arrows, markers on its codes), drawn between the chart and the legend; P2: their code loads on
  // first use, their overlay is kept (quiet) while a More ▾ chart is shown.
  const nt = useChartNotes({ key: chartKey(rkind, source?.id ?? ''), wrap, markers: resultsMarkers(rkind), legendSkip: lg.skip, quiet: !!(compareKind || archKind || driftKind) });
  const pv = usePlotView({ key: chartKey(rkind, source?.id ?? ''), wrap, skip: (px, py) => lg.skip(px, py) || nt.skip(px, py) });
  const view = pv.view;
  const shownStyle = useKindLook(kind).style;
  // K11b (BL263): asked for on the first hover over a results chart.
  const [badgesAsked, setBadgesAsked] = useState(false);
  const badges = usePart(BADGES, badgesAsked);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // The box exists once there is something to show, and is replaced while a comparison tab is shown.
  }, [!!series, !!compareKind, !!archKind, !!driftKind]);

  const hoverCode = hover?.code ?? null;
  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv || !series || compareKind || archKind || driftKind || size.w < 40 || size.h < 40) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const guides = guidesMemo;
    const L = resultsLayout(rkind, size.w, size.h, series, guides, view);
    const { style } = lg;
    // K26a (BL595): a limit per code range or curve named by its form on screen too (the page's "Limit" otherwise).
    const pathName = limitPathOf(guides, rkind)?.name;
    const names = pathName ? { ...lg.names, limit: pathName } : lg.names;
    // E2a: the chart's input as the figures and the Export tab build it (export/inputs/results.ts), with the parts kept here.
    const ri = resultsInput(source!, rkind, { guides, view, style, names }, t, rp!);
    const th = chartTheme(el);
    const input = ri(th, size.w, size.h);
    const cmpIn = input.compare;
    if (cmpIn && !viewDomain(view, 'main', 'y')) {
      // The comparison INL inside the plot too.
      const [lo, hi] = range(cmpIn.series.inl);
      if (lo < L.y0 || hi > L.y1) [L.y0, L.y1] = padded(Math.min(lo, L.y0), Math.max(hi, L.y1), 0.01);
    }
    layoutRef.current = L;
    const c = resultsList({ ...input, pick: pickCode, hover: hoverCode }, L);
    pv.drawn(c.panels, c.list.items);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colour = input.colour;
    const nd = { th, results: { kind: rkind, series, colour, style, compare: cmpIn }, traces: c.traces, style, unit: noteUnit(source, rkind === 'inl' || rkind === 'dnl' ? series.unitLabel ?? 'LSB' : resultsUnit(rkind)) };
    drawDisplayList(ctx, { ...c.list, items: [...c.list.items, ...nt.draw({ ...nd, panels: c.panels }), ...lg.draw(c, c.list.items, th)] });
    const d = el.dataset;
    // K11b (BL263): the crosshair's code and value as badges on the axes, over everything.
    const bm = badges.mod;
    if (bm && hoverCode !== null && rkind !== 'hist') {
      const tid = rkind === 'transfer' ? 'level' : rkind;
      const bc = style.traces[tid]?.colour || colour;
      ctx.font = bm.BADGE_FONT;
      // K9: a hidden trace gives no value badge (the badge is in its colour, and the trace is not drawn).
      const off = (of: string) => !!style.traces[of === 'residual' ? 'residual' : tid]?.hidden;
      const bs = bm.resultBadges(L, series, hoverCode, th.ink, bc, { code: (q) => String(q), lsb: (v) => signed(v, unitDecimals(series.k ?? 1)), volts: (v) => inUnitOf(source.unit, voltText(v, 7)) }, (q) => ctx.measureText(q).width, style.traces.residual?.colour || colour).filter((q) => q.axis === 'x' || !off(q.of));
      bm.drawBadges(ctx, bs);
      d.badges = bs.map((b) => `${b.axis}:${b.text}`).join('|');
    } else d.badges = '';
    // Written with the drawing, not in the render: the line kind and the range describe the same frame.
    d.line = series.line;
    d.marks = String(c.marks);
    d.gaps = String(c.gaps);
    d.limit = String(limitOf(guides, rkind));
    d.unit = series.unitLabel ?? 'LSB';
    d.items = String(c.list.items.length);
    d.plotX = String(L.plotX);
    d.plotW = String(L.plotW);
    d.x0 = String(L.x0);
    d.x1 = String(L.x1);
    d.y0 = String(L.y0);
    d.y1 = String(L.y1);
    d.lsbTicks = c.lsbTicks.join('|');
    d.carries = String(c.carries);
    d.predicted = String(c.predicted);
    d.codeTicks = c.codeTicks.join('|');
    d.carryLabels = c.carryLabels.join('|');
    d.polys = String(c.polys);
    d.wpoly = rp?.poly.find((q) => q.id === 'wpoly')?.label ?? '';
    d.compared = String(c.compared);
    d.driftShown = String(!!source?.driftShown);
    // L9a, E7a: the chart button's slot holds this chart (the Export tab builds the figure from its own input).
    setFigure('chart', `${source?.name ?? 'inl'} ${rkind}`);
  }, [series, rkind, compareKind, archKind, driftKind, guidesMemo, pickCode, hoverCode, size, source, t, rp, dsTheme, view, lg.draw, lg.style, lg.names, nt.draw, badges.mod]);
  useEffect(() => () => setFigure('chart', null), []);

  // V1a: before the first result the strip holds the Sweep tab alone.
  if (!source || !series) {
    return sweep ? (
      <section className={rs.charts} data-testid="inl-charts" aria-label={t('inl.res.title')}>
        <div className={rs.chartBar}>
          <div className={rs.chartTabs} role="tablist" aria-label={t('inl.res.title')}>{sweep.tab}</div>
          <SweepShow />
        </div>
      </section>
    ) : null;
  }
  const choose = (k: typeof chosenKind) => {
    setKind(k);
    if (!(RESULTS_KINDS as readonly string[]).includes(k)) setLastExtra(k);
    if (sweepOn) {
      sweep?.onLeave();
      setViewPref('chart', k);
    }
  };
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
    if (inside && !badgesAsked) setBadgesAsked(true);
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
    // K15 (BL264): in the chart's unit, to 0.0001 LSB.
    const dd = unitDecimals(series.k ?? 1);
    if (li >= 0) {
      parts.push(voltText(series.levels[li], 7));
      parts.push(`INL ${signed(series.inl[li], dd)} ± ${series.inlBar[li].toFixed(dd)}`);
    }
    if (si >= 0) parts.push(`DNL ${series.stepPrev[si]}→${hover.code} ${signed(series.dnl[si], dd)} ± ${series.dnlBar[si].toFixed(dd)}`);
    readout = `${parts.join(' · ')} ${series.unitLabel ?? 'LSB'}`;
    // L13b: a major carry's bit and what the bit weights predict for it.
    // K24b (BL297): a ratio to a reference reads V/V.
    readout = inUnitOf(source.unit, readout as string);
    const cm = kind === 'dnl' ? rp?.carries?.find((m) => m.code === hover.code) : undefined;
    if (cm) readout += ` · ${t('inl.arch.carryRead', { bit: weightName(t, cm.kind === 'segment' ? 'segment' : 'bit', cm.index), p: inUnitOf(source.unit, `${signed(cm.predicted * (series.k ?? 1), dd)} ${series.unitLabel ?? 'LSB'}`) })}`;
    readData = { 'data-code': String(hover.code), 'data-inl': li >= 0 ? String(series.inl[li]) : '', 'data-dnl': si >= 0 ? String(series.dnl[si]) : '' };
  }
  const tip = (() => {
    const li = pickCode === null ? -1 : series.codes.indexOf(pickCode);
    return li >= 0 ? barTitle(t, source.table.chosen?.inlK[li] ?? 2, source.table.chosen?.inlU[li] ?? 0, interval) : undefined;
  })();

  const p2 = polyFits.find((f) => f.degree === 2);
  const p3 = polyFits.find((f) => f.degree === 3);
  const polyNote = kind === 'inl' && poly && p2 && p3 ? ` · ${t('inl.arch.polyNote', { p2: pctText(p2.explained), p3: pctText(p3.explained) })}` : '';

  // V1b: the extra charts the source offers (More ▾); the chosen one, or the last chosen, shows as a tab.
  const extras: ExtraChart[] = [
    ...offered.map((k) => ({ k, label: t(`inl.cmp.tab.${k}`) })),
    ...archOffered.map((k) => ({ k, label: t(`inl.arch.tab.${k}`) })),
    ...driftOffered.map((k) => ({ k, label: t(`inl.drift.tab.${k}`) })),
  ];
  const extraTab = extras.find((e) => e.k === kind) ?? extras.find((e) => e.k === lastExtra);
  // V1b: the chart's options in Show ▾ (each kept under its own id), the note in the strip's free width.
  // V4b-2: a guide asked for is a trace: Show ▾ off hides it (it stays in the legend, faded), on asks for it and shows it.
  const hiddenHere = (id: string) => !!shownStyle.traces[id]?.hidden;
  const showGuide = (ids: string[], name: string, on: boolean, ask: (on: boolean) => void) => {
    if (on) ask(true);
    hideTraces(kind, ids, !on, name);
  };
  const guidesShown = kind !== 'transfer' && kind !== 'drift' && kind !== 'noise' && !archKind && !driftKind && !(kind === 'runs' && diffView);
  const shows = [
    // K9 (B-JS): the More ▾ charts' items come with their part (moreShows.tsx).
    ...(more.mod?.moreShows?.({ kind, source, t, diffView, setDiffView, runsFit, setRunsFit, mapFixed, setMapFixed, driftCodes, setDriftCodes, driftDiff, setDriftDiff, side, setSide, allanMore, setAllanMore, change, setChange, arch, setArch }) ?? []),
    kind === 'inl' && polyFits.length > 0 && <label key="poly" className={rs.chartField} title={t('inl.arch.polyTitle')}><input type="checkbox" checked={poly && !(hiddenHere('poly:2') && hiddenHere('poly:3'))} onChange={(e) => showGuide(['poly:2', 'poly:3'], t('inl.arch.poly'), e.target.checked, setPoly)} data-testid="inl-chart-poly" />{t('inl.arch.poly')}</label>,
    // K7p (BL287): the weighted polynomial of the chosen order, then its order rule and zero ends.
    kind === 'inl' && source.arch?.poly.chosen && <label key="wpoly" className={rs.chartField} title={t('inl.arch.wpolyTitle')}><input type="checkbox" checked={!!arch.wpoly} onChange={(e) => setArch('wpoly', e.target.checked, t('inl.arch.wpoly'))} data-testid="inl-chart-wpoly" />{t('inl.arch.wpoly')}</label>,
    kind === 'inl' && arch.wpoly && <label key="aic" className={rs.chartField} title={t('inl.arch.aicTitle')}><input type="checkbox" checked={arch.polySelect === 'aic'} onChange={(e) => setArch('polySelect', e.target.checked ? 'aic' : undefined, 'AICc')} data-testid="inl-chart-poly-aic" />AICc</label>,
    kind === 'inl' && arch.wpoly && <label key="ends" className={rs.chartField} title={t('inl.arch.endsTitle')}><input type="checkbox" checked={!!arch.polyEnds} onChange={(e) => setArch('polyEnds', e.target.checked, t('inl.arch.ends'))} data-testid="inl-chart-poly-ends" />{t('inl.arch.ends')}</label>,
    kind === 'inl' && source.other && !source.driftShown && <label key="after" className={rs.chartField} title={t('inl.drift.afterTitle')}><input type="checkbox" checked={beforeAfter} onChange={(e) => setBeforeAfter(e.target.checked)} data-testid="inl-chart-afterdrift" />{t('inl.drift.after')}</label>,
    (kind === 'inl' || kind === 'dnl' || kind === 'transfer') && <label key="readout" className={rs.chartField} title={t('inl.res.readoutTitle')}><input type="checkbox" checked={readoutOn} onChange={(e) => (setReadoutOn(e.target.checked), setViewPref('readout', e.target.checked))} data-testid="inl-chart-readout" />{t('inl.res.readout')}</label>,
    guidesShown && <label key="half" className={rs.chartField}><input type="checkbox" checked={half && !hiddenHere('half')} onChange={(e) => showGuide(['half'], lg.names.half, e.target.checked, (on) => keepGuide('half', on))} data-testid="inl-chart-half" />±0.5 LSB</label>,
    guidesShown && <label key="one" className={rs.chartField}><input type="checkbox" checked={one && !hiddenHere('one')} onChange={(e) => showGuide(['one'], lg.names.one, e.target.checked, (on) => keepGuide('one', on))} data-testid="inl-chart-one" />±1 LSB</label>,
  ].filter(Boolean);
  // V6c: Drift, Averaging and Auxiliary show one code: the selector in the head above the chart and Page Up / Page Down
  // on the chart step it, each change the page's one pick. K11 (BL439): Shift steps ten codes; the head's jumps.
  const oneCode = sweepOn ? null : (compareKind === 'drift' || archKind === 'allan' || driftKind === 'aux') ? info?.choice ?? null : null;
  const onBodyKey = (e: React.KeyboardEvent) => {
    if (!oneCode || (e.key !== 'PageUp' && e.key !== 'PageDown') || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement;
    if (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    e.preventDefault();
    const c = stepCode(oneCode.codes, oneCode.code, e.key === 'PageDown' ? 1 : -1, keyStep(e.shiftKey));
    if (c !== null) pickCodeAt(c);
  };
  const noteText = moreOn ? info?.note ?? '' : `${t('inl.res.against', { line: t(`inl.line.${series.line}`) })} · ${t(interval === '95' ? 'inl.res.bars95' : 'inl.res.barsU')}${polyNote}${source.driftShown && source.drift ? ` · ${t('inl.drift.shownNote', { o: source.drift.offsetDegree, g: source.drift.gainDegree })}${source.drift.runTerm ? ` ${t('inl.drift.change.with')}` : ''}` : ''}`;

  return (
    <section className={rs.charts} data-fill={sweepOn ? undefined : ''} data-testid="inl-charts" aria-label={t('inl.res.title')}>
      <div className={rs.chartBar} role="group" aria-label={t('inl.res.title')} aria-describedby={sweepOn ? undefined : 'inl-chart-note'}>
        <div className={rs.chartTabs} role="tablist" aria-label={t('inl.res.title')}>
          {sweep?.tab}
          {RESULTS_KINDS.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k && !sweepOn} className={rs.chartTab} onClick={() => choose(k)} data-testid={`inl-chart-tab-${k}`}>
              {t(`inl.res.tab.${k}`)}
            </button>
          ))}
          {extraTab && (
            <button type="button" role="tab" aria-selected={kind === extraTab.k && !sweepOn} className={rs.chartTab} onClick={() => choose(extraTab.k as typeof chosenKind)} data-testid={`inl-chart-tab-${extraTab.k}`}>
              {extraTab.label}
            </button>
          )}
        </div>
        <MoreMenu items={extras} kind={sweepOn ? '' : kind} onChoose={(k) => choose(k as typeof chosenKind)} />
        {sweepOn && <SweepShow />}
        {!sweepOn && (<>
        <ShowMenu count={shows.length}>{shows}</ShowMenu>
        {more.mod && <more.mod.DacRange kind={kind} source={source} sources={sources} />}
        {(!moreOn || unitKinds) && (
          <span className={rs.stripItem} data-testid="inl-chart-unit-wrap" title={spanFs ? t('inl.unit.pctSpan') : undefined}>
            <LazyPick<ValueUnit> id="inl-chart-unit" label={t('inl.unit.label')} value={unit} options={VALUE_UNITS.map((u) => [u, noteUnit(source, unitText(u))] as const)} onChange={setUnit} />
          </span>
        )}
        <ChartNote id="inl-chart-note" testId="inl-chart-note" text={noteText} />
        </>)}
      </div>
      <div className={rs.chartBody} data-off={sweepOn ? '' : undefined} onKeyDown={onBodyKey}>
      {oneCode && more.mod && <more.mod.CodeSelector choice={oneCode} onCode={pickCodeAt} jumps={codeJumps(oneCode.codes, series)} />}
      {moreOn ? (
        more.mod ? (
          <more.mod.default compareKind={compareKind} archKind={archKind} driftKind={driftKind} sources={sources} source={source} x={x} metas={metas} interval={interval} pick={pick} onPick={onPick} change={change} guides={guidesMemo} diffView={diffView} side={side} auxName={auxName} allanMore={allanShown} drift={driftOpts} onShow={onShow} onInfo={setMoreInfo} />
        ) : (
          <PartLoading name="more" failed={more.failed} />
        )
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
        {readout && (readoutOn || kind === 'hist') && (
          <div ref={lg.readout} className={rs.hover} data-testid="inl-chart-hover" {...readData} style={hover && hover.x > size.w / 2 ? { right: size.w - hover.x + 12 } : { left: (hover?.x ?? 0) + 12 }}>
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
