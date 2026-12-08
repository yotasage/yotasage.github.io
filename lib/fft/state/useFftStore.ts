// U1a: the store's React binding, kept apart so store.ts stays framework-free. A component re-renders only when its
// selected slice changes (by identity: the reducer keeps untouched slices as they were).

import { useCallback, useSyncExternalStore } from 'react';

import type { FftState, FftStore } from './store';

export function useFftStore<T>(store: FftStore, selector: (s: FftState) => T): T {
  const get = useCallback(() => selector(store.getState()), [store, selector]);
  return useSyncExternalStore(store.subscribe, get, get);
}
