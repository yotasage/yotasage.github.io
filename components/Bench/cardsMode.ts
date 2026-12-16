// Instrument control: the card experiments' switch (steps C7a, C7b). `?cards=trends|sizes` read on load, kept in
// `sessionStorage` `bench.cards` for the visit; without either the page is as it was and the switcher is not shown.
// The owner wanted both Fold and Flip (2026-12-16): option Trends gives every card both, Sizes adds the card size;
// `?cards=fold` and `?cards=flip`, C7a's links, are Trends. Per card: Fold's open strips are remembered (`localStorage` `bench.cards.fold`), Flip's turned cards for the visit
// (`sessionStorage` `bench.cards.flip`). C7b: Sizes' card size (compact, standard, detailed) for the whole row, kept
// in `localStorage` `bench.cards.size` as the look is kept. Small stores read with `useSyncExternalStore`, so the cards need no new props.

import { useCallback, useSyncExternalStore } from 'react';

export type CardsMode = 'none' | 'trends' | 'sizes';
export const CARDS_MODES: readonly CardsMode[] = ['none', 'trends', 'sizes'];

/** Option Sizes: one card size for the whole row. */
export type CardSize = 'compact' | 'standard' | 'detailed';
export const CARD_SIZES: readonly CardSize[] = ['compact', 'standard', 'detailed'];
const SIZE_KEY = 'bench.cards.size';

const MODE_KEY = 'bench.cards';
const FLAG_STORE = { fold: 'local', flip: 'session' } as const;
type Flag = keyof typeof FLAG_STORE;

let mode: CardsMode = 'none';
let shown = false;
let loaded = false;
let size: CardSize | null = null;
const flags: Record<Flag, Set<string> | null> = { fold: null, flip: null };
const fns = new Set<() => void>();

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

const valid = (s: string | null): CardsMode => (s === 'fold' || s === 'flip' ? 'trends' : s !== null && (CARDS_MODES as readonly string[]).includes(s) ? (s as CardsMode) : 'none');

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
const getSize = (): CardSize => {
  if (size === null) {
    const store = storage('local');
    const v = store === null ? null : store.getItem(SIZE_KEY);
    size = v === 'compact' || v === 'detailed' ? v : 'standard';
  }
  return size;
};

export function setCardSize(s: CardSize): void {
  size = s;
  const store = storage('local');
  if (store !== null) store.setItem(SIZE_KEY, s);
  emit();
}

const none = (): CardsMode => 'none';
const standard = (): CardSize => 'standard';
const no = (): boolean => false;

/** The option the cards show ('none' on the server and until the page has read its address). */
export function useCardsMode(): CardsMode {
  return useSyncExternalStore(subscribe, getMode, none);
}

/** The size chosen in option Sizes (whatever the option shown). */
export function useCardSize(): CardSize {
  return useSyncExternalStore(subscribe, getSize, standard);
}

/** The size the cards have: the one chosen while option Sizes is shown, else Standard (the page as it is). */
export function useCardLayout(): CardSize {
  const m = useCardsMode();
  const s = useCardSize();
  return m === 'sizes' ? s : 'standard';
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
