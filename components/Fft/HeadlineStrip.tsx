// U4d-1 (D38): the headline strip above the plot, a configurable view of the results rail. Each tile shows its figure
// in large type with one sub-line in words and is a pointer by D35's rule: its value is exactly its home's (the rail's
// row; HD2 and HD3 the dock's Harmonics table, D36; the band's the Cursors tab) and a click opens that home and flashes
// it. A figure this analysis does not compute shows "—" with the reason. "Customize…" at the strip's end and each
// tile's ⋮ open ./StripPopover, loaded on first use (B-JS). Every change is one undo entry (lib/fft/strip.ts editStrip)
// and is kept under `ys.fft.strip.v1` as well as in the session. On a phone the tiles are one row swiped sideways (the
// only sideways scroll the phone layout allows). This file and lib/fft/stripView.ts are a chunk of their own (./lazy
// HeadlineStrip, fetched when the page starts and drawn with the first result, as the plot's scene), so they are not
// in the first load (B-JS).
// U4d-2a: a tile with a limit shows pass or fail in colour with a word and the limit at the start of its sub-line (a tile
// showing "—" shows neither; a limit in a unit the tile no longer has says so); ▴ collapses the strip to a thin bar
// whose tab brings it back and names how many limits fail; each one undo entry.
// U4d-2b: the meter view (▣ at the strip's end): the same tiles fill the stage in a grid, the values in type sized by
// lib/fft/stripView.ts meterLayout to the largest that fits every tile; ▣ again, "Back to plot" or Escape give the plot
// back, which stayed mounted underneath (inert while covered), so its zoom and cursors are as they were. With a
// reference dataset chosen in Customize… each tile shows its difference to that dataset's same figure (tileDelta, from
// the Compare tab's analysis of it: rows); the strip follows the analysed (active) dataset, as `result` does.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { keysOff } from './fftStore';
import { editStrip, type StripFigure } from '../../lib/fft/strip';
import { changeLabel, meterLayout, presetOf, saveStrip, setCollapsed, setMeter, tileDelta, tileName, tileView, unitBelow, type StripHome, type TileDelta, type TileView } from '../../lib/fft/stripView';
import { selectStrip, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import type { AnalysisResult } from '../../lib/fft/types';
import { NONE } from '../../lib/fft/format';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/fftStripView';
import { flashWhen } from './flashRow';
import { StripPopover } from './lazy';
import { pageMarks, useSignal } from './pageMarks';
import type { PlotHosts } from './plotStageTypes';
import type { CompareRow } from './useFftAnalysis';
import s from '../../styles/FftStrip.module.css';
import type { Words } from '../../lib/fft/resultsWords';

/** The element a tile's home is (the harness compares the tile's value with it). */
export function homeSelector(h: StripHome): string {
  if (h.kind === 'rail') return `[data-testid=fft-results-list] [data-testid=fft-result-row][data-metric="${h.metric}"]`;
  if (h.kind === 'harmonic') return `[data-testid=fft-harmonics-table] tr[data-order="${h.order}"]`;
  return `[data-testid=fft-cursor-${h.cell}]`;
}

/** Opens the home (the Results pane, or the dock at Harmonics or Cursors), scrolls to it and flashes it. */
function openHome(h: StripHome, hosts: PlotHosts | undefined): void {
  if (h.kind === 'rail') hosts?.showResults?.();
  else hosts?.dock?.show(h.kind === 'harmonic' ? 'harmonics' : 'cursors');
  const sel = homeSelector(h);
  void flashWhen(() => {
    const el = document.querySelector<HTMLElement>(sel);
    return h.kind === 'cursor' ? (el?.closest('tr') ?? null) : el;
  });
}

const openKey = (h: StripHome) => (h.kind === 'rail' ? 'fft.strip.open' : h.kind === 'harmonic' ? 'fft.strip.openHarm' : 'fft.strip.openCursors');
export const figName = (t: TFunc, fig: string) => t(`fft.strip.fig.${fig}`);

/** A tile's limit in words: the limit ("IMD3 ≤ −70 dBc"), or that it is in a unit the tile no longer has. */
export function limitWords(t: TFunc, v: TileView): string {
  const l = v.limit;
  if (!l) return '';
  const text = l.part ? `${l.part} ${l.text}` : l.text;
  return l.verdict === 'na' ? t('fft.strip.limitNa', { limit: text }) : text;
}

interface Props {
  store: FftStore;
  result: AnalysisResult;
  hosts: PlotHosts | undefined;
  /** U4d-2b: the Compare tab's rows (every listed dataset with its analysis), for the differences to the reference. */
  rows: CompareRow[];
  /** X2b-1b: the meter toggle's keys from the key table (./useFftKeys `keyAttrs`), given by the first load. */
  meterKeys: { hint: string; aria: string };
}

/** The meter view's icon: four corners. */
const MeterIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" />
  </svg>
);

/** What a tile shows of its difference to the reference: the text, the title, and the numbers for the harness. */
function deltaWords(t: TFunc, d: TileDelta | null | 'self' | 'wait', name: string): { text: string; title: string; vs: string } | null {
  if (d === null) return null;
  if (d === 'self') return { text: t('fft.strip.deltaSelf'), title: t('fft.strip.deltaSelfTitle', { name }), vs: '' };
  if (d === 'wait') return { text: t('fft.strip.deltaWait', { name }), title: t('fft.strip.deltaWait', { name }), vs: '' };
  if (d.text === null) return { text: `Δ ${NONE}`, title: t('fft.strip.deltaWhy', { name, why: d.why ? t(d.why.key, d.why.params) : '' }), vs: t('fft.strip.vs', { name }) };
  return { text: `Δ ${d.text}`, title: t('fft.strip.deltaTitle', { name, d: d.text }), vs: t('fft.strip.vs', { name }) };
}

type Pop = { kind: 'customize'; anchor: HTMLElement } | { kind: 'tile'; fig: StripFigure; anchor: HTMLElement };

function HeadlineStrip({ store, result, hosts, rows, meterKeys }: Props) {
  const { t } = useI18n();
  const strip = useFftStore(store, selectStrip);
  const band = useSignal(pageMarks(store).band);
  const [pop, setPop] = useState<Pop | null>(null);
  useEffect(() => saveStrip(typeof localStorage === 'undefined' ? null : localStorage, strip), [strip]);
  const views = useMemo(() => strip.tiles.map((tile) => tileView(result, tile, band, t as Words)), [strip, result, band]);
  const preset = presetOf(strip);
  const meter = !!strip.meter;
  // U4d-2b: the reference's row (a reference no longer listed shows nothing) and each tile's difference to it.
  const refRow = strip.reference ? rows.find((r) => r.ds.id === strip.reference) : undefined;
  const refName = refRow?.ds.name ?? '';
  const deltas = useMemo(() => {
    if (!refRow) return null;
    const rr = refRow.result;
    return views.map((v): TileDelta | null | 'self' | 'wait' => (v.exact === null ? null : refRow.active ? 'self' : rr ? tileDelta(v, tileView(rr, v.tile, null)) : 'wait'));
  }, [views, refRow]);
  const rootRef = useRef<HTMLDivElement>(null);
  // More tiles than fit: the row is tight first (U7b), then scrolls sideways and fades at the side that has more
  // (`data-more`, both set outside React).
  const rowRef = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    // U4d-2b: the meter view's grid, its columns and the value's size the largest that fits every tile.
    const fit = () => {
      if (!meter) return;
      const lay = meterLayout(row.clientWidth, row.clientHeight, views, deltas ? 2 : 1);
      row.style.setProperty('--cols', String(lay.cols));
      row.style.setProperty('--mf', `${lay.font}px`);
      row.dataset.font = String(lay.font);
    };
    // U7b (BL312): a row that would scroll takes the tight look on a desk (its values a step smaller, each ⋮ in its
    // tile's corner; styles/FftStrip.module.css) until it has room for its natural width again.
    delete row.dataset.tight;
    const tight = () => {
      if (meter) return;
      if (row.dataset.tight === undefined) {
        if (row.scrollWidth > row.clientWidth + 1) {
          row.dataset.need = String(row.scrollWidth);
          row.dataset.tight = '';
        }
      } else if (row.clientWidth >= Number(row.dataset.need)) delete row.dataset.tight;
    };
    const mark = () => {
      fit();
      tight();
      const more = [row.scrollLeft > 1 ? 'start' : '', row.scrollLeft + row.clientWidth < row.scrollWidth - 1 ? 'end' : ''].filter(Boolean).join(' ');
      if ((row.dataset.more ?? '') !== more) row.dataset.more = more;
    };
    mark();
    const ro = new ResizeObserver(mark);
    ro.observe(row);
    row.addEventListener('scroll', mark, { passive: true });
    return () => {
      ro.disconnect();
      row.removeEventListener('scroll', mark);
    };
  }, [views, strip.collapsed, meter, deltas]);
  // U4d-2b: the plot and the rest of the stage under the meter view are inert (no focus, not read) while it covers
  // them; Escape gives the plot back unless a panel or menu that has the focus closes first.
  useEffect(() => {
    const root = rootRef.current;
    // X1b-1a: the stage's work is in FftTool's `data-stage-work` box (under the start screen).
    const stage = root?.closest('[data-stage-work]') ?? root?.closest('[data-testid=fft-stage]');
    if (!meter || !root || !stage) return undefined;
    const others = [...stage.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.contains(root));
    for (const o of others) o.inert = true;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || keysOff()) return;
      if (document.activeElement?.closest('[role=dialog], [role=menu], [role=listbox], [data-sheet]')) return;
      e.preventDefault();
      showMeter(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      for (const o of others) o.inert = false;
    };
    // `showMeter` reads only the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meter]);
  // A tile menu whose tile went (undo, Customize, its Remove) closes; so does any panel when the strip collapses.
  const shownPop = (strip.collapsed && !meter) || (pop && pop.kind === 'tile' && !strip.tiles.some((x) => x.fig === pop.fig)) ? null : pop;
  const collapse = (on: boolean) => {
    setPop(null);
    editStrip(store, (st) => setCollapsed(st, on), changeLabel);
    // The focus goes to the control that brings it back (the bar's tab, or ▴ again).
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid=fft-strip-${on ? 'expand' : 'collapse'}]`)?.focus());
  };
  // U4d-2b: the meter view on or off (one undo entry); the focus stays on the toggle, in its new place.
  const showMeter = (on: boolean) => {
    setPop(null);
    editStrip(store, (st) => setMeter(st, on), changeLabel);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid=fft-strip-meter]')?.focus());
  };

  if (strip.collapsed && !meter) {
    const judged = views.filter((v) => v.value !== null && v.limit && v.limit.verdict !== 'na');
    const fails = judged.filter((v) => v.limit?.verdict === 'fail').length;
    const summary = judged.length === 0 ? '' : fails ? t('fft.strip.limitsFail', { fail: fails, n: judged.length }) : t('fft.strip.limitsPass', { n: judged.length });
    return (
      <div className={`${s.strip} ${s.collapsed}`} role="region" aria-label={t('fft.strip.label')} data-testid="fft-strip" data-preset={preset} data-collapsed="">
        <button
          type="button"
          className={s.expand}
          aria-expanded={false}
          title={t('fft.strip.expandTitle')}
          data-testid="fft-strip-expand"
          data-verdict={judged.length === 0 ? undefined : fails ? 'fail' : 'pass'}
          onClick={() => collapse(false)}
        >
          <span aria-hidden="true">▾</span>
          <span>{t('fft.strip.expand')}</span>
          {summary && (
            <span className={s.summary} data-testid="fft-strip-summary">
              <span className={s.sym} aria-hidden="true">{fails ? '✗' : '✓'}</span>
              {summary}
            </span>
          )}
        </button>
      </div>
    );
  }

  const tiles =
    views.length === 0 ? (
      <p className={s.empty} data-testid="fft-strip-empty">{t('fft.strip.empty')}</p>
    ) : (
      <ul ref={rowRef} className={meter ? s.grid : s.row} data-testid={meter ? 'fft-meter' : 'fft-strip-row'} data-many={views.length > 6 ? '' : undefined}>
        {views.map((v, k) => {
          const fig = v.tile.fig;
          const dv = deltas?.[k] ?? null;
          const dw = deltaWords(t, dv, refName);
          const delta = dw && (
            <span
              className={s.delta}
              title={dw.title}
              data-testid={`fft-tile-delta-${fig}`}
              data-delta={dv && typeof dv === 'object' ? (dv.text ?? NONE) : dv}
              data-delta-exact={dv && typeof dv === 'object' ? (dv.exact ?? undefined) : undefined}
            >
              {dw.text}
              {meter && dw.vs && <span className={s.vs}>{dw.vs}</span>}
            </span>
          );
          const name = tileName(t, fig, result);
          const sub = v.value === null ? v.why : v.sub;
          const subText = sub ? t(sub.key, sub.params) : '';
          // U4d-2a: a tile with a limit has its verdict and the limit as its sub-line (its own sub-line is in its title).
          const lim = v.value === null ? null : v.limit;
          const limText = lim ? limitWords(t, v) : '';
          const verdict = lim && lim.verdict !== 'na' ? t(`fft.strip.${lim.verdict}`) : '';
          const subLine = lim ? (
            <>
              {verdict && (
                <span className={s.mark} data-testid={`fft-tile-verdict-${fig}`}>
                  <span className={s.sym} aria-hidden="true">{lim.verdict === 'pass' ? '✓' : '✗'}</span>
                  {verdict}
                </span>
              )}
              {` ${limText}`}
            </>
          ) : (
            subText
          );
          const limTitle = verdict ? ` ${t('fft.strip.verdictTitle', { verdict, limit: limText })}.` : limText ? ` ${limText}.` : '';
          const body = (
            <>
              <span className={s.top}>
                <span className={s.label}>{name}</span>
                {!meter && delta}
              </span>
              <span className={s.value}>
                {v.main}
                {v.unit ? (
                  <span className={s.unit} data-below={meter && unitBelow(v.unit) ? '' : undefined}>
                    {v.unit}
                  </span>
                ) : null}
              </span>
              <span className={s.sub}>{subLine}</span>
              {meter && delta}
            </>
          );
          const menuOpen = shownPop?.kind === 'tile' && shownPop.fig === fig;
          return (
            <li key={fig} className={`${s.tile} ${v.value === null ? s.none : ''}`} data-tile={fig} data-verdict={lim?.verdict}>
              {v.value === null ? (
                <div className={s.main} data-testid={`fft-tile-${fig}`} data-figure={fig} data-empty="1" title={`${name}: ${subText}`}>
                  {body}
                </div>
              ) : (
                <button
                  type="button"
                  className={s.main}
                  data-testid={`fft-tile-${fig}`}
                  data-figure={fig}
                  data-value={v.value}
                  data-home={homeSelector(v.home)}
                  data-match={v.match}
                  data-exact={v.exact ?? undefined}
                  data-limit-unit={v.limitUnit ?? undefined}
                  title={`${name}: ${v.value}${subText ? ` (${subText})` : ''}.${limTitle}${dw ? ` ${dw.title}.` : ''} ${t(openKey(v.home), { name })}`}
                  onClick={() => openHome(v.home, hosts)}
                >
                  {body}
                </button>
              )}
              {!meter && (
                <button
                  type="button"
                  className={s.menuBtn}
                  aria-label={t('fft.strip.menu', { name })}
                  title={t('fft.strip.menu', { name })}
                  aria-haspopup="true"
                  aria-expanded={menuOpen}
                  data-testid={`fft-tile-menu-${fig}`}
                  onClick={(e) => setPop(menuOpen ? null : { kind: 'tile', fig, anchor: e.currentTarget })}
                >
                  <span aria-hidden="true">⋮</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    );
  const customize = (
    <button
      type="button"
      className={s.customize}
      aria-haspopup="dialog"
      aria-expanded={shownPop?.kind === 'customize'}
      title={t('fft.strip.customizeTitle')}
      data-testid="fft-strip-customize"
      onClick={(e) => setPop(shownPop?.kind === 'customize' ? null : { kind: 'customize', anchor: e.currentTarget })}
    >
      <span>{t('fft.strip.customize')}</span>
      <span className={s.presetName} data-testid="fft-strip-preset">{t(`fft.strip.preset.${preset}`)}</span>
      {refName && !meter && (
        <span className={s.presetName} data-testid="fft-strip-vs">
          Δ {t('fft.strip.vs', { name: refName })}
        </span>
      )}
    </button>
  );
  const toggle = (
    <button
      type="button"
      className={s.meterBtn}
      aria-pressed={meter}
      aria-label={t('fft.strip.meter')}
      aria-keyshortcuts={meterKeys.aria}
      title={`${t('fft.strip.meter')} (${meterKeys.hint})`}
      data-testid="fft-strip-meter"
      onClick={() => showMeter(!meter)}
    >
      <MeterIcon />
    </button>
  );

  return (
    <div
      ref={rootRef}
      className={`${s.strip} ${meter ? s.meter : ''}`}
      role="region"
      aria-label={t(meter ? 'fft.strip.meterLabel' : 'fft.strip.label')}
      data-testid="fft-strip"
      data-preset={preset}
      data-meter={meter ? '' : undefined}
    >
      {meter ? (
        <>
          <div className={s.meterHead}>
            <span className={s.meterName} data-testid="fft-meter-name">
              {t('fft.strip.meterOf', { name: result.datasetName })}
              {refName && ` · ${t('fft.strip.vs', { name: refName })}`}
            </span>
            {customize}
            {toggle}
            <button type="button" className={s.back} title={t('fft.strip.backTitle')} data-testid="fft-strip-plot" onClick={() => showMeter(false)}>
              <span aria-hidden="true">←</span> {t('fft.strip.back')}
            </button>
          </div>
          {tiles}
        </>
      ) : (
        <>
          {tiles}
          {customize}
          {toggle}
          <button
            type="button"
            className={s.collapse}
            aria-expanded
            aria-label={t('fft.strip.collapse')}
            title={t('fft.strip.collapse')}
            data-testid="fft-strip-collapse"
            onClick={() => collapse(true)}
          >
            <span aria-hidden="true">▴</span>
          </button>
        </>
      )}
      {shownPop && (
        <StripPopover
          store={store}
          result={result}
          band={band}
          fig={shownPop.kind === 'tile' ? shownPop.fig : null}
          anchor={shownPop.anchor}
          onClose={() => setPop(null)}
        />
      )}
    </div>
  );
}

export default memo(HeadlineStrip);
