// What the serial page tells the storage manager about itself (S5d3, D255): kept apart from keptLogs.ts so the page's
// first load does not take the storage code (recover.ts, journal.ts) with it. Framework-free, no imports.

/** The page's side of "Clear logs" (null when the serial page is not open in this tab). */
export interface KeptHook {
  session(): string | null;
  /** Loggers writing in this tab. */
  running(): string[];
  /** Forgets this tab's closed files through the worker; their bytes and count. */
  forget(): Promise<{ bytes: number; files: number }>;
  /** The page forgets its kept folder. */
  dropFolder(): void;
}

const HOOK = '__serialKeptHook';
type HookHost = { [HOOK]?: KeptHook | null };

export function setKeptHook(h: KeptHook | null): void {
  (globalThis as HookHost)[HOOK] = h;
}

export function keptHook(): KeptHook | null {
  return (globalThis as HookHost)[HOOK] ?? null;
}
