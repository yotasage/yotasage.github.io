// Recovery (D7): on load, the logs of sessions whose tab or worker died (their Web Lock is free) are read back from
// their manifests. A file that was open is "interrupted" (offered with "save what was kept": copy.ts saveKept to the
// folder, or download.ts in Firefox and for "Download"); a closed file that never reached its folder is "unsaved";
// a file kept only in the browser is "browser" (the Logs panel); a joined or downloaded one is "saved" (its journal
// is pruned after a day). What was kept is each journal file's own size, cut after its last whole record: the
// manifest's byte counts may be up to a second old. Runs on the page or in the worker (getFile and createWritable
// only; no sync handles).

import { keptLength } from './download';
import { errName, openRoot, removeIfThere, type DirLike } from './files';
import { MANIFEST_SLOTS, plainName, SESSION_PREFIX, type JournalEntry, type Manifest } from './journal';
import { SERIAL_ROOT, type LogRoot } from './root';

export type LogStatus = 'interrupted' | 'unsaved' | 'browser' | 'saved';

export interface FoundLog {
  session: string;
  /** The session's folder (the journal file is `dir/entry.id`). */
  dir: DirLike;
  manifest: Manifest;
  entry: JournalEntry;
  status: LogStatus;
  /** The journal file's size and the bytes up to its last whole record. */
  size: number;
  keep: number;
}

const DAY = 86_400_000;
const DEC = new TextDecoder();
const ENC = new TextEncoder();

/** The manifest with the highest seq of the two slots that parses, or null. */
export async function readManifest(dir: DirLike): Promise<Manifest | null> {
  let best: Manifest | null = null;
  for (const slot of MANIFEST_SLOTS) {
    try {
      const text = DEC.decode(await (await (await dir.getFileHandle(slot)).getFile()).arrayBuffer());
      const m = JSON.parse(text) as Manifest;
      if (m && m.v === 1 && Array.isArray(m.entries) && typeof m.seq === 'number' && (!best || m.seq > best.seq)) best = m;
    } catch {
      // a missing slot or one cut by a crash: the other one counts
    }
  }
  return best;
}

/** Writes `m` with the next seq into the slot that does not hold the newest manifest (works without sync handles). */
export async function saveManifest(dir: DirLike, m: Manifest, wall = Date.now()): Promise<void> {
  m.seq++;
  m.written = wall;
  const w = await (await dir.getFileHandle(MANIFEST_SLOTS[m.seq & 1], { create: true })).createWritable();
  await w.write(ENC.encode(JSON.stringify(m)));
  await w.close();
}

/** Sessions whose Web Lock is held now (live tabs and workers of this origin), by their tool's `LogRoot.lockPrefix`. */
export async function heldSessions(prefix = SERIAL_ROOT.lockPrefix): Promise<Set<string>> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  const held = new Set<string>();
  if (!locks) return held;
  const q = await locks.query();
  for (const l of [...(q.held ?? []), ...(q.pending ?? [])]) {
    const name = l.name ?? '';
    if (name.startsWith(prefix)) held.add(name.slice(prefix.length));
  }
  return held;
}

/** The session folders under a tool's root. */
export async function sessionDirs(root: DirLike): Promise<DirLike[]> {
  const out: DirLike[] = [];
  for await (const h of root.values()) if (h.kind === 'directory' && h.name.startsWith(SESSION_PREFIX)) out.push(h);
  return out.sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** Every log of the sessions that are not alive, oldest session first. */
export async function scanLogs(root: DirLike, alive: (session: string) => boolean): Promise<FoundLog[]> {
  const logs: FoundLog[] = [];
  for (const dir of await sessionDirs(root)) {
    if (alive(dir.name)) continue;
    const manifest = await readManifest(dir);
    if (!manifest) continue;
    for (const entry of manifest.entries) {
      let file: Blob;
      try {
        file = await (await dir.getFileHandle(plainName(entry))).getFile();
      } catch (e) {
        if (errName(e) === 'NotFoundError') continue;
        throw e;
      }
      const status: LogStatus = entry.state === 'open' ? 'interrupted' : entry.done ? 'saved' : entry.dest === 'browser' ? 'browser' : 'unsaved';
      logs.push({ session: dir.name, dir, manifest, entry, status, size: file.size, keep: await keptLength(file, entry.format) });
    }
  }
  return logs;
}

/**
 * A tool's page looks at its own root (L6): what earlier visits left there, and `others`, the sessions with files there that
 * another tab holds now. `own` gives this tab's session, asked for after the locks: a session that began in between is in
 * neither answer otherwise, and would look dead. The first look also prunes (`pruned` is set; a prune that fails is left
 * for the next visit). In one place, so the locks asked for are always those of the folder that is pruned.
 */
export async function scanRoot(root: LogRoot, own: () => string | null, pruned: { current: boolean }): Promise<{ logs: FoundLog[]; others: string[] }> {
  const dir = await openRoot(root);
  const held = await heldSessions(root.lockPrefix);
  const mine = own();
  const alive = (s: string) => held.has(s) || s === mine;
  if (!pruned.current) {
    pruned.current = true;
    await prune(dir, alive).catch(() => undefined);
  }
  const logs = await scanLogs(dir, alive);
  const dirs = held.size ? await sessionDirs(dir) : [];
  return { logs, others: dirs.map((d) => d.name).filter((s) => held.has(s) && s !== mine) };
}

/** Logs to offer back on load ("interrupted" and "unsaved"). */
export async function recoverable(root: DirLike, alive: (session: string) => boolean): Promise<FoundLog[]> {
  return (await scanLogs(root, alive)).filter((l) => l.status === 'interrupted' || l.status === 'unsaved');
}

/** The journal file of a found log. */
export async function logFile(log: FoundLog): Promise<Blob> {
  return (await log.dir.getFileHandle(plainName(log.entry))).getFile();
}

/**
 * Settles a found log in its session's manifest: 'done' after it was saved (it stays, as "saved", for `prune`),
 * 'keep' to keep it in the browser (closed, as a Logs entry), 'discard' to delete it. prune removes a session folder left
 * empty.
 */
export async function settle(log: FoundLog, how: 'done' | 'keep' | 'discard', wall = Date.now()): Promise<void> {
  const m = (await readManifest(log.dir)) ?? log.manifest;
  const i = m.entries.findIndex((e) => e.id === log.entry.id);
  if (i < 0) return;
  const e = m.entries[i];
  if (how === 'discard') {
    m.entries.splice(i, 1);
    await removeIfThere(log.dir, e.id);
  } else {
    if (e.state === 'open') {
      e.state = 'closed';
      e.reason = 'stop';
      e.ended = wall;
      e.bytes = log.keep;
    }
    if (how === 'done') e.done = true;
    else e.dest = 'browser';
    e.updated = wall;
  }
  log.entry = e;
  await saveManifest(log.dir, m, wall);
}

/**
 * Tidies dead sessions: files no manifest lists (spares, journals of discarded logs), journals of saved logs older
 * than `keepMs` (a day) with their entries, and sessions left empty or without a manifest.
 * Returns the number of files and sessions removed.
 */
export async function prune(
  root: DirLike, alive: (session: string) => boolean, wall = Date.now(), keepMs = DAY,
): Promise<{ files: number; sessions: number }> {
  let files = 0;
  let sessions = 0;
  for (const dir of await sessionDirs(root)) {
    if (alive(dir.name)) continue;
    const m = await readManifest(dir);
    if (m) {
      const old = m.entries.filter((e) => e.done && wall - e.updated >= keepMs);
      if (old.length) {
        m.entries = m.entries.filter((e) => !old.includes(e));
        await saveManifest(dir, m, wall);
      }
    }
    if (!m || m.entries.length === 0) {
      await root.removeEntry(dir.name, { recursive: true });
      sessions++;
      continue;
    }
    // The bench (BL552) keeps a finished file compressed as `<id>.gz` beside where its journal file was, and (L3) a file
    // compressed while it was written as members `<id>.<k>.gz` and its plain rest `plain`: listed too.
    const listed = new Set<string>([...MANIFEST_SLOTS, ...m.entries.flatMap((e) => [e.id, `${e.id}.gz`, plainName(e), ...Array.from({ length: e.members ?? 0 }, (_, k) => `${e.id}.${k + 1}.gz`)])]);
    const extra: string[] = [];
    for await (const h of dir.values()) if (!listed.has(h.name)) extra.push(h.name);
    for (const name of extra) {
      await removeIfThere(dir, name, true);
      files++;
    }
  }
  return { files, sessions };
}
