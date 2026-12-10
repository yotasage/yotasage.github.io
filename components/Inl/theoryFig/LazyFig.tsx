/**
 * T4 (phase 9, D72): every theory figure is drawn through this file. Its view and data are a lazy chunk per group
 * (figViews.ts `FIG_GROUPS`, one Fig*.tsx with its data module), loaded when the figure comes within a screen of the
 * view (an IntersectionObserver on the theory's scroll body) or when a "Figure n" link jumps to it (`requestFig`), and
 * drawn only then, so opening the Theory tab draws the figures of its first screens alone. Meanwhile a placeholder of
 * the figure's final size stands in: the same panels' boxes with their titles, a slider's controls as first drawn (inert)
 * and the caption, all at once from lib/inl/theory/figHeads.ts, so neither a link's target nor the reading place moves
 * when the figure arrives. The `<figure id="inl-fig-<id>">` is this file's and stays the same element from placeholder to
 * figure, so a link's focus stays on it. "Drawing figure …" shows over the placeholder only if the wait passes 150 ms
 * (CLAUDE.md "Every wait is shown"); a chunk that fails to load says so and is tried again on the next request.
 */
import React, { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { FIG_HEADS } from '../../../lib/inl/theory/figHeads';
import { FIG_BY_ID, figDomId, type FigModule } from '../../../lib/inl/theory/figures';
import { fillWords, VIEW_H, VIEW_W, type FigData, type Loc } from '../../../lib/inl/theory/frame';
import { useI18n } from '../../../lib/ui/i18n';
import { Caption, FigEnd, figCss as css, FigStart, usePaletteVars } from './Kit';
import { FIG_GROUPS, type FigView } from './figViews';

// ---- The store: views loaded, figures wanted, groups loading or failed ----

const views = new Map<string, FigView>();
const wanted = new Set<string>();
const groups = new Map<FigModule, 'loading' | 'failed'>();
const subs = new Set<() => void>();
let version = 0;

const notify = () => {
  version++;
  for (const f of subs) f();
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
const snapshot = () => version;

/** Wants figure `id` drawn: loads its group's chunk unless it is there or on its way (a failed one is tried again). */
export function requestFig(id: string): void {
  const mod = FIG_BY_ID.get(id)?.mod;
  const load = mod && FIG_GROUPS[mod];
  if (!mod || !load) return;
  let changed = !wanted.has(id);
  wanted.add(id);
  if (!views.has(id) && groups.get(mod) !== 'loading') {
    groups.set(mod, 'loading');
    changed = true;
    // Area `theoryfig` tells the part `theory` from the figures' chunks by this mark (requests after it are figures').
    performance.mark(`inl-fig-load:${mod}`);
    load().then(
      (g) => {
        for (const [k, v] of Object.entries(g)) views.set(k, v);
        groups.delete(mod);
        notify();
      },
      () => {
        groups.set(mod, 'failed');
        notify();
      },
    );
  }
  if (changed) notify();
}

// ---- The placeholder ----

/** The figure's boxes, titles, slider and caption as first drawn, from figHeads.ts; the wait over the panels. */
function Placeholder({ id, no, wait }: { id: string; no: number; wait: 'loading' | 'failed' | null }) {
  const { t, locale } = useI18n();
  const uid = useId();
  const loc: Loc = locale === 'nb' ? 'nb' : 'en';
  const head = FIG_HEADS[id];
  const panels = FIG_BY_ID.get(id)?.panels ?? 1;
  // fillWords reads only `values`.
  const data = { values: head?.values ?? {} } as FigData;
  const w = (key: string) => fillWords(t(`inl.th.fig.${id}.${key}`), data, loc);
  const s = head?.slider;
  return (
    <>
      <div className={`${css.panels} ${css.ghostPanels}`}>
        {Array.from({ length: panels }, (_, i) => {
          const title = head?.titles?.[i];
          return (
            <div key={i} className={css.panel}>
              {title && <div className={css.panelTitle}>{w(title)}</div>}
              <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className={css.svg} aria-hidden="true" />
            </div>
          );
        })}
        {wait && (
          <div className={wait === 'failed' ? css.ghostFailed : css.ghostWait} role={wait === 'failed' ? 'alert' : undefined} data-testid="inl-fig-wait">
            {t(wait === 'failed' ? 'inl.th.fig.failed' : 'inl.th.fig.drawing')}
          </div>
        )}
      </div>
      {s && (
        <div className={css.controls} aria-hidden="true" inert>
          <div className={css.control}>
            <label htmlFor={`${uid}-s`}>{w('slider')}</label>
            <input id={`${uid}-s`} type="range" min={s.min} max={s.max} step={s.step} defaultValue={s.value} disabled tabIndex={-1} />
            <span className={css.value}>{w('value')}</span>
          </div>
          <output className={css.readout}>
            {s.out.map((o, i) => (
              <React.Fragment key={o[0]}>
                {i > 0 && ' · '}
                <span className={o[1] ? css[o[1]] : undefined}>{w(o[0])}</span>
              </React.Fragment>
            ))}
          </output>
        </div>
      )}
      <Caption no={no} text={w('cap')} t={t} />
    </>
  );
}

// ---- The figure ----

/** One `{ fig }` block of the theory: the placeholder until the figure is near and its chunk is there, then the
 *  figure, its first render timed (`FigStart`/`FigEnd`, User Timing `inl-fig:<id>`). */
export function LazyFig({ id, no }: { id: string; no: number }) {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const ref = useRef<HTMLElement | null>(null);
  const style = usePaletteVars();
  const isWanted = wanted.has(id);
  const View = isWanted ? views.get(id) : undefined;
  const mod = FIG_BY_ID.get(id)?.mod;
  const group = mod ? groups.get(mod) : undefined;

  // A screen ahead of the view (above and below), the figure is wanted.
  useEffect(() => {
    const el = ref.current;
    if (!el || wanted.has(id)) return;
    if (typeof IntersectionObserver === 'undefined') {
      requestFig(id);
      return;
    }
    const root = el.closest<HTMLElement>('[data-theory-body]');
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        requestFig(id);
      },
      { root, rootMargin: '100% 0px 100% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [id]);

  return (
    <figure
      ref={ref}
      id={figDomId(id)}
      data-fig={View ? id : undefined}
      data-fig-wait={View ? undefined : id}
      data-no={no}
      aria-busy={View ? undefined : isWanted && group !== 'failed'}
      className={css.fig}
      tabIndex={-1}
      style={style}
    >
      {View ? (
        <>
          <FigStart id={id} />
          <View no={no} />
          <FigEnd id={id} />
        </>
      ) : (
        <Placeholder id={id} no={no} wait={isWanted ? (group === 'failed' ? 'failed' : 'loading') : null} />
      )}
    </figure>
  );
}
