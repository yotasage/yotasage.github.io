// Instrument control: how each type of file is compressed (BL558, the owner's answer of 2026-12-17: "make it all
// configurable, per file type, for the logs stored in the browser as well as for the folder copy"). Framework-free,
// shared by the page (Settings, Logging: the table of components/Bench/CompressTable.tsx; kept in the bench's settings,
// lib/bench/view/settings.ts `compression`) and the worker (worker/compress.ts for the browser's storage,
// worker/folder.ts for the folder copy), which gets it in the `compress` command.
//
// The types are the Files view's kinds (view/fileFilter.ts `FILE_KINDS`, the same order and words). Per type:
// - in the browser: `plain`, `finished` (BL552: compressed once it is finished) or `live` (L3: compressed in batches
//   while it is written, and its rest when it is finished). `live` only for the types that grow while they are
//   written (`LIVE_KINDS`: data, events, debug logs); a combined file and a file read from a meter are written whole
//   in one go, so they have nothing to compress before they are finished.
// - in the folder: `plain` or `gz` (`<name>.gz` once the file is whole there). Debug logs are never copied to the
//   folder (`FOLDER_KINDS`).
// The defaults are what the tool did before BL558: every type compressed when finished in the browser, plain in the folder.

export type CompressKind = 'data' | 'events' | 'combined' | 'stick' | 'debug';
/** The Files view's order (view/fileFilter.ts `FILE_KINDS`; a test keeps them equal). */
export const COMPRESS_KINDS: readonly CompressKind[] = ['data', 'events', 'combined', 'stick', 'debug'];

export type BrowserMode = 'plain' | 'finished' | 'live';
export const BROWSER_MODES: readonly BrowserMode[] = ['plain', 'finished', 'live'];
export type FolderMode = 'plain' | 'gz';
export const FOLDER_MODES: readonly FolderMode[] = ['plain', 'gz'];

export interface KindPolicy {
  browser: BrowserMode;
  folder: FolderMode;
}
export type CompressPolicy = Readonly<Record<CompressKind, Readonly<KindPolicy>>>;

/** The types that grow while they are written, so can be compressed while written. */
export const LIVE_KINDS: readonly CompressKind[] = ['data', 'events', 'debug'];
/** The types that can go to the folder (a debug log stays in the browser). */
export const FOLDER_KINDS: readonly CompressKind[] = ['data', 'events', 'combined', 'stick'];

export const canLive = (k: CompressKind): boolean => LIVE_KINDS.includes(k);
export const canFolder = (k: CompressKind): boolean => FOLDER_KINDS.includes(k);

function build(browser: (k: CompressKind) => BrowserMode, folder: (k: CompressKind) => FolderMode = () => 'plain'): CompressPolicy {
  const p = {} as Record<CompressKind, KindPolicy>;
  for (const k of COMPRESS_KINDS) p[k] = { browser: browser(k), folder: canFolder(k) ? folder(k) : 'plain' };
  return p;
}

/** Before BL558's table: every type compressed when finished in the browser, plain in the folder. */
export const DEFAULT_POLICY: CompressPolicy = build(() => 'finished');

/** The two switches stored before BL558: "Compress finished files" off → every type plain; "Compress while logging"
 * on → the types that can are compressed while written (and so when finished too). */
export function policyFromOld(finished: boolean, live: boolean): CompressPolicy {
  return build((k) => (live && canLive(k) ? 'live' : finished ? 'finished' : 'plain'));
}

/** A stored policy; anything missing or odd is the default of that cell, a `live` where it cannot be is `finished`. */
export function readPolicy(v: unknown, fallback: CompressPolicy = DEFAULT_POLICY): CompressPolicy {
  if (v === null || typeof v !== 'object') return fallback;
  const o = v as Record<string, unknown>;
  const cell = (k: CompressKind): Partial<Record<keyof KindPolicy, unknown>> => {
    const c = o[k];
    return c !== null && typeof c === 'object' ? (c as Record<string, unknown>) : {};
  };
  return build(
    (k) => {
      const b = BROWSER_MODES.find((m) => m === cell(k).browser) ?? fallback[k].browser;
      return b === 'live' && !canLive(k) ? 'finished' : b;
    },
    (k) => FOLDER_MODES.find((m) => m === cell(k).folder) ?? fallback[k].folder,
  );
}

/** One cell changed; the same object when nothing changes or the choice is not open to that type. */
export function setMode(p: CompressPolicy, k: CompressKind, where: 'browser', mode: BrowserMode): CompressPolicy;
export function setMode(p: CompressPolicy, k: CompressKind, where: 'folder', mode: FolderMode): CompressPolicy;
export function setMode(p: CompressPolicy, k: CompressKind, where: keyof KindPolicy, mode: BrowserMode | FolderMode): CompressPolicy {
  if (p[k][where] === mode) return p;
  if (where === 'browser' && (!BROWSER_MODES.includes(mode as BrowserMode) || (mode === 'live' && !canLive(k)))) return p;
  if (where === 'folder' && (!FOLDER_MODES.includes(mode as FolderMode) || !canFolder(k))) return p;
  return { ...p, [k]: { ...p[k], [where]: mode } };
}

export function samePolicy(a: CompressPolicy, b: CompressPolicy): boolean {
  return COMPRESS_KINDS.every((k) => a[k].browser === b[k].browser && a[k].folder === b[k].folder);
}

export const isDefaultPolicy = (p: CompressPolicy): boolean => samePolicy(p, DEFAULT_POLICY);

/** Whether a finished file of type `k` is compressed in the browser (`live` too: its rest at the close). */
export const packsFinished = (p: CompressPolicy, k: CompressKind): boolean => p[k].browser !== 'plain';
export const packsLive = (p: CompressPolicy, k: CompressKind): boolean => p[k].browser === 'live';
export const anyPacked = (p: CompressPolicy): boolean => COMPRESS_KINDS.some((k) => packsFinished(p, k));
export const anyLive = (p: CompressPolicy): boolean => COMPRESS_KINDS.some((k) => packsLive(p, k));

/** For the debug log's header: `data=finished/plain, events=…` (browser/folder per type). */
export const policyText = (p: CompressPolicy): string => COMPRESS_KINDS.map((k) => `${k}=${p[k].browser}/${p[k].folder}`).join(', ');
