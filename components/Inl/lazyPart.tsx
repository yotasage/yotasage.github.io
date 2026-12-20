/**
 * V6d (B-JS, BL438): parts of the page loaded on first use, so its first load carries only what a first look needs.
 * `part(name, load)` keeps one module promise per part (loaded once, kept); `usePart(p, on)` asks for it while `on`
 * and returns the module once it is there. While a visitor waits for a part, the wait is in `inlWaits` ("Loading the
 * chart…" on the status line after 150 ms, CLAUDE.md "Every wait is shown"), and `PartLoading` says the same in the
 * part's place after 150 ms; under that nothing shows. `prefetchParts` loads them when the page is idle after the
 * first results, without a wait (nobody waits for them then), so a first opening seldom waits at all.
 * `?inlSlowParts=<ms>` delays each load (at most 10 s) for the harness's check that the wait shows.
 */
import { useEffect, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { inlWaits } from '../../lib/inl/waits';
import { SHOW_AFTER_MS } from '../../lib/waits/registry';
import s from '../../styles/InlShell.module.css';

/** A part's name: its words are `inl.part.<name>` ("the chart"), in lib/ui/i18n/inl.ts. */
export type PartName = 'logs' | 'more' | 'adc' | 'keys' | 'dock' | 'colour' | 'inspector' | 'setup' | 'head' | 'headEdit' | 'notes' | 'theory' | 'look' | 'lookDraw' | 'traces' | 'exportTab' | 'badges' | 'sweep' | 'pick' | 'chartMenu';

export interface Part<T> {
  readonly name: PartName;
  /** The module once loaded. */
  mod: T | null;
  load(): Promise<T>;
  /** Called once each when the module arrives (however it was asked for). */
  readonly onLoad: Set<() => void>;
  /** P3: false for a part `prefetchParts` leaves alone (the theory, with KaTeX: loaded only when the tab opens). */
  readonly idle: boolean;
}

const all: Part<unknown>[] = [];

function slowMs(): number {
  if (typeof location === 'undefined') return 0;
  const v = Number(new URLSearchParams(location.search).get('inlSlowParts'));
  return Number.isFinite(v) && v > 0 ? Math.min(v, 10000) : 0;
}

export function part<T>(name: PartName, load: () => Promise<T>, idle = true): Part<T> {
  let promise: Promise<T> | null = null;
  const p: Part<T> = {
    name,
    mod: null,
    onLoad: new Set(),
    idle,
    load: () =>
      (promise ??= (async () => {
        const d = slowMs();
        if (d) await new Promise((r) => setTimeout(r, d));
        const m = await load();
        p.mod = m;
        for (const fn of [...p.onLoad]) fn();
        p.onLoad.clear();
        return m;
      })().catch((e: unknown) => {
        promise = null;
        throw e;
      })),
  };
  all.push(p as Part<unknown>);
  return p;
}

/** One wait per part on the status line, however many components ask for it (P2: every chart asks for `notes`). */
const waiting = new Map<Part<unknown>, { n: number; end(): void }>();
function beginWait(p: Part<unknown>): () => void {
  let w = waiting.get(p);
  if (!w) {
    const h = inlWaits.begin({ kind: 'part', name: p.name });
    w = { n: 0, end: () => h.end() };
    waiting.set(p, w);
  }
  const held = w;
  held.n++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--held.n === 0) {
      held.end();
      if (waiting.get(p) === held) waiting.delete(p);
    }
  };
}

/**
 * The part's module once loaded, or null: asked for while `on` (with the wait shown), and also shown when it arrives
 * otherwise (the prefetch), so a part a component may show (the Inspector's closed sections, which register the
 * settling figure as before) is drawn once it is there.
 */
export function usePart<T>(p: Part<T>, on = true): { mod: T | null; failed: boolean } {
  const [, setTick] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (p.mod) return;
    const bump = () => setTick((n) => n + 1);
    p.onLoad.add(bump);
    return () => {
      p.onLoad.delete(bump);
    };
  }, [p]);
  useEffect(() => {
    if (!on || p.mod) return;
    let live = true;
    const end = beginWait(p as Part<unknown>);
    p.load().then(
      () => {
        end();
        if (live) setTick((n) => n + 1);
      },
      () => {
        end();
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
      end();
    };
  }, [on, p]);
  return { mod: p.mod, failed };
}

/** In the part's place while it loads: nothing for 150 ms, then what is loading (or that it could not be loaded). */
export function PartLoading({ name, failed = false }: { name: PartName; failed?: boolean }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), SHOW_AFTER_MS);
    return () => window.clearTimeout(id);
  }, []);
  const what = t(`inl.part.${name}`);
  return (
    <p className={s.partLoading} role="status" data-testid="inl-part-loading" data-part={name} data-failed={failed ? '' : undefined}>
      {failed ? t('inl.part.failed', { name: what }) : shown ? t('inl.part.loading', { name: what }) : ''}
    </p>
  );
}

/** H2a (D46): one part fetched at once, without a wait (the headline strip at page start; not with ?inlSlowParts). */
export function prefetchPart(p: Part<unknown>): void {
  if (!slowMs() && !p.mod) p.load().catch(() => {});
}

/** Loads every part not yet loaded once the page is idle (called after the first results are drawn; not with ?inlSlowParts). */
export function prefetchParts(): () => void {
  if (slowMs()) return () => {};
  const go = () => {
    for (const p of all) if (!p.mod && p.idle) p.load().catch(() => {});
  };
  const w = window as Window & { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(go, { timeout: 3000 });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(go, 1000);
  return () => window.clearTimeout(id);
}
