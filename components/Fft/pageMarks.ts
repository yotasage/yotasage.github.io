// U3c: the page's shared state of the marks that is not the document's: the selected pinned marker (a click on it on the
// plot or its row in the Markers tab; Delete removes it) and the band chips' text (cursors A and B's band power and SNR
// as the Cursors tab shows them, published by ./CursorReadout for ./PlotChips). One set per store, read outside React
// by the plot's controllers and through `useSyncExternalStore` by the components; nothing here is saved or undone.
import { useSyncExternalStore } from 'react';
import { createSignal, type Signal } from './FftShell';

/** The band's two chips as the Cursors tab words them (null while A and B are not both placed or not read yet). */
export interface BandChips {
  power: string;
  snr: string | null;
}

export interface PageMarks {
  selected: Signal<string | null>;
  band: Signal<BandChips | null>;
}

const BY_STORE = new WeakMap<object, PageMarks>();

/** The page's marks state of `store` (made on first use). */
export function pageMarks(store: object): PageMarks {
  let m = BY_STORE.get(store);
  if (!m) {
    m = { selected: createSignal<string | null>(null), band: createSignal<BandChips | null>(null) };
    BY_STORE.set(store, m);
  }
  return m;
}

/** A signal's value in React. */
export function useSignal<T>(s: Signal<T>): T {
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}
