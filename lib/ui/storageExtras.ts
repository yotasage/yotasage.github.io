// What a tool keeps outside localStorage (S5d3, D19, D254): the storage manager's Data tab shows each such store under
// the localStorage groups, with its size, the meaning of the tool's keys and a clear action that asks first. Each
// store is a module loaded only when the Data tab opens, so no tool's code reaches the other pages' first load.
import type { TFunc } from './i18n';
import type { StorageLike } from './storageManager';

/** One store as the Data tab shows it (words already in the page's language). */
export interface ExtraStoreView {
  id: string;
  title: string;
  /** Size and counts in words, or what is kept when nothing is ('' hides the line). */
  detail: string;
  bytes: number;
  /** The tool's localStorage keys with what each one keeps. */
  keys: { key: string; meaning: string; bytes: number }[];
  keysTitle: string;
  /** Lines under the detail (a kept folder, files saved nowhere else). */
  notes: string[];
  canClear: boolean;
  clearLabel: string;
  /** The question before clearing, and its confirm button. */
  ask: string;
  confirmLabel: string;
}

export interface ExtraStore {
  id: string;
  view(t: TFunc, storage: StorageLike | null): Promise<ExtraStoreView>;
  /** Clears it; the message says what was freed, or why nothing was (`ok` false). */
  clear(t: TFunc): Promise<{ ok: boolean; message: string }>;
}

type SerialStoreModule = typeof import('../serial/page/logStore');

/** Loaders of the stores, in the Data tab's order: one per tool that keeps logs under a `LogRoot` of its own, made by
 * lib/logging/page/keptStore.ts in a file of the tool's (D36). Never two for one root. */
export const EXTRA_STORES: readonly (() => Promise<ExtraStore>)[] = [
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  () => (import('../serial/page/logStore') as Promise<SerialStoreModule>).then((m) => m.store),
];
