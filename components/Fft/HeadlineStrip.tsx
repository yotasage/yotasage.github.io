// U4d-1 (D38): the headline strip above the plot, a configurable view of the results rail. Each tile shows its figure
// in large type with one sub-line in words and is a pointer by D35's rule: its value is exactly its home's (the rail's
// row; HD2 and HD3 the dock's Harmonics table, D36; the band's the Cursors tab) and a click opens that home and flashes
// it. A figure this analysis does not compute shows "—" with the reason. "Customize…" at the strip's end and each
// tile's ⋮ open ./StripPopover, loaded on first use (B-JS). Every change is one undo entry (lib/fft/strip.ts editStrip)
// and is kept under `ys.fft.strip.v1` as well as in the session. On a phone the tiles are one row swiped sideways (the
// only sideways scroll the phone layout allows). This file and lib/fft/stripView.ts are a chunk of their own (./lazy
// HeadlineStrip, fetched when the page starts and drawn with the first result, as the plot's scene), so they are not
// in the first load (B-JS).
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { presetOf, saveStrip, type StripFigure } from '../../lib/fft/strip';
import { tileView, type StripHome } from '../../lib/fft/stripView';
import { selectStrip, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import type { AnalysisResult } from '../../lib/fft/types';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/fftStripView';
import { flashWhen } from './flashRow';
import { StripPopover } from './lazy';
import { pageMarks, useSignal } from './pageMarks';
import type { PlotHosts } from './plotStageTypes';
import s from '../../styles/FftStrip.module.css';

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

interface Props {
  store: FftStore;
  result: AnalysisResult;
  hosts: PlotHosts | undefined;
}

type Pop = { kind: 'customize'; anchor: HTMLElement } | { kind: 'tile'; fig: StripFigure; anchor: HTMLElement };

function HeadlineStrip({ store, result, hosts }: Props) {
  const { t } = useI18n();
  const strip = useFftStore(store, selectStrip);
  const band = useSignal(pageMarks(store).band);
  const [pop, setPop] = useState<Pop | null>(null);
  useEffect(() => saveStrip(typeof localStorage === 'undefined' ? null : localStorage, strip), [strip]);
  const views = useMemo(() => strip.tiles.map((tile) => tileView(result, tile, band)), [strip, result, band]);
  const preset = presetOf(strip);
  // More tiles than fit: the row scrolls sideways and fades at the side that has more (`data-more`, set outside React).
  const rowRef = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const mark = () => {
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
  }, [views]);
  // A tile menu whose tile went (undo, Customize, its Remove) closes.
  const shownPop = pop && pop.kind === 'tile' && !strip.tiles.some((x) => x.fig === pop.fig) ? null : pop;

  return (
    <div className={s.strip} role="region" aria-label={t('fft.strip.label')} data-testid="fft-strip" data-preset={preset}>
      {views.length === 0 ? (
        <p className={s.empty} data-testid="fft-strip-empty">{t('fft.strip.empty')}</p>
      ) : (
        <ul ref={rowRef} className={s.row} data-testid="fft-strip-row" data-many={views.length > 6 ? '' : undefined}>
          {views.map((v) => {
            const fig = v.tile.fig;
            const name = figName(t, fig);
            const sub = v.value === null ? v.why : v.sub;
            const subText = sub ? t(sub.key, sub.params) : '';
            const body = (
              <>
                <span className={s.label}>{name}</span>
                <span className={s.value}>
                  {v.main}
                  {v.unit ? <span className={s.unit}>{v.unit}</span> : null}
                </span>
                <span className={s.sub}>{subText}</span>
              </>
            );
            const menuOpen = shownPop?.kind === 'tile' && shownPop.fig === fig;
            return (
              <li key={fig} className={`${s.tile} ${v.value === null ? s.none : ''}`} data-tile={fig}>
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
                    title={`${name}: ${v.value}${subText ? ` (${subText})` : ''}. ${t(openKey(v.home), { name })}`}
                    onClick={() => openHome(v.home, hosts)}
                  >
                    {body}
                  </button>
                )}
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
              </li>
            );
          })}
        </ul>
      )}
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
      </button>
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
