// Instrument control: the card experiments' switch (step C7a). `?cards=fold|flip|sizes` read on load, kept in
// `sessionStorage` `bench.cards` for the visit; without either the page is as it was and the switcher is not shown.
// Per card: Fold's open strips are remembered (`localStorage` `bench.cards.fold`), Flip's turned cards for the visit
// (`sessionStorage` `bench.cards.flip`). Small stores read with `useSyncExternalStore`, so the cards need no new props.

import { useCallback, useSyncExternalStore } from 'react';

export type CardsMode = 'none' | 'fold' | 'flip' | 'sizes';
export const CARDS_MODES: readonly CardsMode[] = ['none', 'fold', 'flip', 'sizes'];
/** The options built so far (C7b builds Sizes). */
export const CARDS_BUILT: ReadonlySet<CardsMode> = new Set<CardsMode>(['none', 'fold', 'flip']);

const MODE_KEY = 'bench.cards';
const FLAG_STORE = { fold: 'local', flip: 'session' } as const;
type Flag = keyof typeof FLAG_STORE;

let mode: CardsMode = 'none';
let shown = false;
let loaded = false;
const flags: Record<Flag, Set<string> | null> = { fold: null, flip: null };
const fns = new Set<() => void>();

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

const valid = (s: string | null): CardsMode => (s !== null && (CARDS_MODES as readonly string[]).includes(s) && CARDS_BUILT.has(s as CardsMode) ? (s as CardsMode) : 'none');

function load(): void {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  const store = storage('session');
  const asked = new URLSearchParams(window.location.search).get('cards');
  if (asked !== null) {
    mode = valid(asked);
    shown = true;
    if (store !== null) store.setItem(MODE_KEY, mode);
    return;
  }
  const kept = store === null ? null : store.getItem(MODE_KEY);
  if (kept !== null) {
    mode = valid(kept);
    shown = true;
  }
}

function flagSet(f: Flag): Set<string> {
  let s = flags[f];
  if (s === null) {
    s = new Set<string>();
    const store = storage(FLAG_STORE[f]);
    try {
      const v = store === null ? null : JSON.parse(store.getItem(`bench.cards.${f}`) ?? '[]');
      if (Array.isArray(v)) for (const k of v) if (typeof k === 'string') s.add(k);
    } catch {
      // A broken value is an empty list.
    }
    flags[f] = s;
  }
  return s;
}

function emit(): void {
  for (const fn of fns) fn();
}

function subscribe(fn: () => void): () => void {
  fns.add(fn);
  return () => {
    fns.delete(fn);
  };
}

export function setCardsMode(m: CardsMode): void {
  load();
  mode = valid(m);
  shown = true;
  const store = storage('session');
  if (store !== null) store.setItem(MODE_KEY, mode);
  emit();
}

const getMode = (): CardsMode => {
  load();
  return mode;
};
const getShown = (): boolean => {
  load();
  return shown;
};
const none = (): CardsMode => 'none';
const no = (): boolean => false;

/** The option the cards show ('none' on the server and until the page has read its address). */
export function useCardsMode(): CardsMode {
  return useSyncExternalStore(subscribe, getMode, none);
}

/** Whether the switcher is shown: the visit asked for the experiments. */
export function useCardsSwitcher(): boolean {
  return useSyncExternalStore(subscribe, getShown, no);
}

/** A card's Fold (strip open) or Flip (trend side in front). */
export function useCardFlag(f: Flag, key: string): [boolean, (on: boolean) => void] {
  const get = useCallback(() => flagSet(f).has(key), [f, key]);
  const on = useSyncExternalStore(subscribe, get, no);
  const set = useCallback((v: boolean): void => {
    const s = flagSet(f);
    if (v) s.add(key);
    else s.delete(key);
    const store = storage(FLAG_STORE[f]);
    if (store !== null) store.setItem(`bench.cards.${f}`, JSON.stringify([...s]));
    emit();
  }, [f, key]);
  return [on, set];
}
