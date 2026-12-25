// Instrument control: what each visitor chose for the cards' trends and sizes (steps C7a, C7b; one design since BL567,
// the owner's answer of 2026-12-18: the experiments' option Sizes is the cards' design, the switcher and `?cards` are
// gone, and a link that still has `?cards=…` opens the page as any other). Per card: the strip under the display
// unfolded (`localStorage` `bench.cards.fold`) and the card turned to its trend (`sessionStorage` `bench.cards.flip`,
// for the visit). For the row: the card size, Compact, Standard or Detailed (`localStorage` `bench.cards.size`, kept
// as the look is kept). The keys are the experiments' own, so what the visitor chose then is kept. Small stores read
// with `useSyncExternalStore`, so the cards need no new props.

import { useCallback, useSyncExternalStore } from 'react';

/** One card size for the whole row. */
export type CardSize = 'compact' | 'standard' | 'detailed';
export const CARD_SIZES: readonly CardSize[] = ['compact', 'standard', 'detailed'];
const SIZE_KEY = 'bench.cards.size';

const FLAG_STORE = { fold: 'local', flip: 'session' } as const;
type Flag = keyof typeof FLAG_STORE;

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

let version = 0;

function emit(): void {
  version++;
  for (const fn of fns) fn();
}

function subscribe(fn: () => void): () => void {
  fns.add(fn);
  return () => {
    fns.delete(fn);
  };
}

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

const standard = (): CardSize => 'standard';
const no = (): boolean => false;

/** The cards' size (Standard on the server and until the page has read its storage). */
export function useCardSize(): CardSize {
  return useSyncExternalStore(subscribe, getSize, standard);
}

/** A card's strip under the display unfolded (`fold`), or the card turned to its trend (`flip`). */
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

const zero = (): number => 0;
const getVersion = (): number => version;

/** BL568: a number that changes with every choice here (the size, a strip, a turn): the cards' fit is taken again. */
export function useCardPrefsVersion(): number {
  return useSyncExternalStore(subscribe, getVersion, zero);
}
