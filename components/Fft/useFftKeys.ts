// X2b-1a (ux.md §8, docs/fft/notes-X2b-1a.md): the FFT page's one key router. One window keydown listener matches a
// press to a row of lib/fft/keys.ts and checks the guard (`routeKey`: not while typing, with the Theory tab shown, in an
// open menu, dialog, list or phone sheet for a plain key, or under the meter view for a plot key), then runs the action
// a part registered for that row with `useKeyActions`; `preventDefault` unless it returns false. A row with no action
// does nothing. Space held over the plot, the focused plot's arrows, a note's Enter and F2, Escape and the local
// widgets' keys stay their parts' own listeners.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { isMacPlatform, keyHint, keyRows, matchKey, routeKey, type RunKeyId } from '../../lib/fft/keys';
import type { FftStore } from '../../lib/fft/state/store';
import { keysOff } from './fftStore';

/** What a row runs; false when it did nothing (the key is left to the browser). */
export type KeyAction = (e: KeyboardEvent) => boolean | void;

const reg = new Map<RunKeyId, KeyAction>();

/** Registers `acts` (the ids of the first render, one part per id; each press runs the latest function) while mounted. */
export function useKeyActions(acts: Partial<Record<RunKeyId, KeyAction>>): void {
  const live = useRef(acts);
  live.current = acts;
  useEffect(() => {
    const ids = Object.keys(live.current) as RunKeyId[];
    for (const id of ids) reg.set(id, (e) => live.current[id]!(e));
    return () => ids.forEach((id) => reg.delete(id));
    // The ids are the first render's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** X2b-2: runs the action registered for `id`, as its key does (the palette's rows, ./fftCommands.ts). */
export const runKey = (id: RunKeyId): void => void reg.get(id)?.(new KeyboardEvent('keydown'));

/** Adds the router's window listener (once per page, FftTool). */
export function useFftKeys(store: FftStore): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctx = { away: keysOff(), meter: store.getState().history.present.strip.meter as boolean };
      const row = routeKey(e, ctx);
      const run = row && reg.get(row.id as RunKeyId);
      // Mod+O is never the browser's Open file (it would leave the page), also where the page leaves it alone.
      if (run ? run(e) !== false : !row && matchKey(e)?.id === 'file.open') e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [store]);
}

const still = () => () => {};

/** X2b-1b: whether Mod is ⌘ here (false while the page hydrates, as the static page was written). */
export const useMac = (): boolean => useSyncExternalStore(still, () => isMacPlatform(navigator.platform), () => false);

/**
 * X2b-1b: a row's keys for a control, from the table: `hint` for its tooltip ("Ctrl+Shift+Z / Ctrl+Y", on a Mac
 * "⇧⌘Z / ⌘Y") and `aria` for its aria-keyshortcuts in ARIA's names ("Control+Shift+Z Control+Y", "Meta+E").
 */
export function keyAttrs(id: RunKeyId, mac: boolean): { hint: string; aria: string } {
  return { hint: keyHint(id, mac), aria: keyRows().find((r) => r.id === id)!.keys.map((k) => k.replace('Mod', mac ? 'Meta' : 'Control')).join(' ') };
}
