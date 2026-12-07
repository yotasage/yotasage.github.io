/** O3: the page's waits (lib/plotter/waits.ts) as React state: re-renders on every change. First load (the status line). */
import { useSyncExternalStore } from 'react';
import { waits, type Wait } from '../../lib/plotter/waits';

const EMPTY: readonly Wait[] = [];
const subscribe = (fn: () => void) => waits.subscribe(fn);
const snapshot = () => waits.list();
const serverSnapshot = () => EMPTY;

export function useWaits(): readonly Wait[] {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
