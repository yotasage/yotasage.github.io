// What a tool's page tells the storage manager about itself (S5d3, D255), one hook per tool (by its LogRoot's folder, L6):
// "Clear logs" of one tool must never ask, or empty, another's page. Kept apart from keptLogs.ts so the page's first load
// does not take the storage code (recover.ts, journal.ts) with it. Framework-free, types only imported.
import type { LogRoot } from '../root';

/** The page's side of "Clear logs" (null when the tool's page is not open in this tab). */
export interface KeptHook {
  session(): string | null;
  /** Loggers writing in this tab. */
  running(): string[];
  /** Forgets this tab's closed files through the worker; their bytes and count. */
  forget(): Promise<{ bytes: number; files: number }>;
  /** The page forgets its kept folder. */
  dropFolder(): void;
}

const HOOKS = '__keptHooks';
type HookHost = { [HOOKS]?: Record<string, KeptHook | null> };

export function setKeptHook(root: LogRoot, h: KeptHook | null): void {
  ((globalThis as HookHost)[HOOKS] ??= {})[root.opfs] = h;
}

export function keptHook(root: LogRoot): KeptHook | null {
  return (globalThis as HookHost)[HOOKS]?.[root.opfs] ?? null;
}
