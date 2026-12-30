// The logs kept in this browser, for the site's storage manager (S5d3, D19, D181, D254–D256): their size (every file
// of OPFS `serial/`, journal and manifest, per session folder) and the folder kept in IndexedDB, and "clear": refused
// while a logger runs in any tab (an open file in a live session's manifest, or the page's own running loggers, named),
// else every dead session's folder is removed, this tab's own closed files are forgotten through its worker (the page's
// hook), another live tab's files are left (named as kept), and the kept folder is forgotten. Framework-free over
// files.ts's DirLike (Node tests on fakefs in keptLogs.test.ts).

import { errName, type DirLike } from '../../logging/files';
import { readManifest, sessionDirs } from '../../logging/recover';
import type { KeptHook } from './keptHook';

export { keptHook, setKeptHook, type KeptHook } from './keptHook';

export interface KeptSize {
  bytes: number;
  files: number;
  sessions: number;
  /** Closed logs that never reached a folder or a download (only here). */
  onlyHere: number;
  /** Loggers writing now in a live session (any tab). */
  running: string[];
}

async function fileSize(dir: DirLike, name: string, fallback: number): Promise<number> {
  try {
    return (await (await dir.getFileHandle(name)).getFile()).size;
  } catch (e) {
    // an open journal file is locked by its worker's sync handle: the manifest's count, up to a second old
    if (errName(e) === 'NotFoundError') return 0;
    return fallback;
  }
}

/** Bytes and files of one session folder (its files only; the copy's parts live in the picked folder). */
async function sessionSize(dir: DirLike): Promise<{ bytes: number; files: number }> {
  const m = await readManifest(dir);
  const listed = new Map((m?.entries ?? []).map((e) => [e.id, e.bytes] as const));
  let bytes = 0;
  let files = 0;
  for await (const h of dir.values()) {
    if (h.kind !== 'file') continue;
    bytes += await fileSize(dir, h.name, listed.get(h.name) ?? 0);
    files++;
  }
  return { bytes, files };
}

export async function keptSize(root: DirLike | null, held: ReadonlySet<string>): Promise<KeptSize> {
  const out: KeptSize = { bytes: 0, files: 0, sessions: 0, onlyHere: 0, running: [] };
  if (!root) return out;
  for (const dir of await sessionDirs(root)) {
    const s = await sessionSize(dir);
    out.bytes += s.bytes;
    out.files += s.files;
    out.sessions++;
    const m = await readManifest(dir);
    for (const e of m?.entries ?? []) {
      if (e.state === 'open' && held.has(dir.name)) out.running.push(e.logger);
      else if (!e.done) out.onlyHere++;
    }
  }
  return out;
}

export type ClearResult =
  | { refused: string[] }
  | { refused?: undefined; bytes: number; files: number; sessions: number; keptBytes: number };

/**
 * Clears the logs kept in this browser (see the file's head). `own` is this tab's session (its live files go through
 * `hook.forget`); other held sessions are kept.
 */
export async function clearKept(root: DirLike | null, held: ReadonlySet<string>, hook: KeptHook | null): Promise<ClearResult> {
  const before = await keptSize(root, held);
  const running = [...new Set([...(hook?.running() ?? []), ...before.running])];
  if (running.length) return { refused: running };
  const own = hook?.session() ?? null;
  let bytes = 0;
  let files = 0;
  let sessions = 0;
  let keptBytes = 0;
  if (root) {
    for (const dir of await sessionDirs(root)) {
      if (dir.name === own || held.has(dir.name)) {
        if (dir.name !== own) keptBytes += (await sessionSize(dir)).bytes;
        continue;
      }
      const s = await sessionSize(dir);
      try {
        await root.removeEntry(dir.name, { recursive: true });
        bytes += s.bytes;
        files += s.files;
        sessions++;
      } catch (e) {
        if (errName(e) !== 'NotFoundError') keptBytes += s.bytes;
      }
    }
  }
  if (hook && own) {
    // this tab's files through its worker; what was freed is measured on its folder (the manifest shrinks too)
    const dir = root ? await root.getDirectoryHandle(own).catch(() => null) : null;
    const was = dir ? await sessionSize(dir) : null;
    const f = await hook.forget();
    const now = dir ? await sessionSize(dir) : null;
    bytes += was && now ? Math.max(0, was.bytes - now.bytes) : f.bytes;
    files += was && now ? Math.max(0, was.files - now.files) : f.files;
  }
  return { bytes, files, sessions, keptBytes };
}
