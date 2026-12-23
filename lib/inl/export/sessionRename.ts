/**
 * K24b (BL296): a session opened on files that have been renamed since. A session names its logs by their files' names, so
 * its links, pairs, selections and the rest would point at logs that are not there. A file the session names that is not
 * open is found by its SHA-256 among the opened ones under names the session does not have, and every log made of such
 * files takes the opened log's id wherever the session names it. Older sessions have no hashes and go by name only.
 */
import { pairLaneId, parsePairLaneId } from '../pairLane';
import type { SessionV1 } from './session';

export interface RenamedPart {
  id: string;
  fileName: string;
  sha256?: string | null;
}

/** The opened part each file of the session that is not open by name is in now. */
export function renamedFiles(s: SessionV1, parts: readonly RenamedPart[]): Map<string, RenamedPart> {
  const open = new Set(parts.map((p) => p.fileName));
  const named = new Set(s.files.map((f) => f.name));
  const out = new Map<string, RenamedPart>();
  for (const f of s.files) {
    if (open.has(f.name) || !f.sha256) continue;
    const hit = parts.filter((p) => p.sha256 === f.sha256 && !named.has(p.fileName));
    if (hit.length === 1) out.set(f.name, hit[0]);
  }
  return out;
}

/** The session with its renamed files' parts and logs under the ids they are open with (`s` itself when there are none). */
export function followRenamed(s: SessionV1, parts: readonly RenamedPart[], logs: ReadonlyArray<{ id: string; parts: readonly string[] }>): SessionV1 {
  const files = renamedFiles(s, parts);
  if (!files.size) return s;
  const nameOf = (id: string) => /^(.*):\d+:\d*$/.exec(id)?.[1] ?? id;
  const ids = new Map<string, string>();
  for (const l of s.logs) for (const p of l.parts) {
    const now = files.get(nameOf(p));
    if (now) ids.set(p, now.id);
  }
  const fileOf = new Map(parts.map((p) => [p.id, p.fileName]));
  const byFiles = (names: Array<string | undefined>) => names.slice().sort().join('\u0000');
  for (const l of s.logs) {
    if (!l.parts.some((p) => ids.has(p))) continue;
    const want = byFiles(l.parts.map((p) => files.get(nameOf(p))?.fileName ?? nameOf(p)));
    const now = logs.find((q) => byFiles(q.parts.map((p) => fileOf.get(p))) === want);
    if (now) ids.set(l.id, now.id);
  }
  // An id alone, a log's trace (`log:<id>`), a pair's lane and a pair's key (`p|n`).
  const lane = (v: string) => (v.startsWith('pair:') ? parsePairLaneId(v) : null);
  const text = (v: string): string => {
    const l = lane(v);
    return l ? pairLaneId(l.kind, ids.get(l.p) ?? l.p, ids.get(l.n) ?? l.n) : plain(v);
  };
  const plain = (v: string): string => ids.get(v) ?? (v.startsWith('log:') && ids.has(v.slice(4)) ? `log:${ids.get(v.slice(4))}` : v.includes('|') ? v.split('|').map((x) => ids.get(x) ?? x).join('|') : v);
  // The visitor's own words for the logs are left alone.
  const namesOf = (v: unknown) => Object.fromEntries(Object.entries((v ?? {}) as object).map(([k, x]) => [text(k), x]));
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return text(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [text(k), k === 'names' ? namesOf(x) : walk(x)]));
  };
  const { files: _files, logs: _logs, ...rest } = s;
  return { ...(walk(rest) as Omit<SessionV1, 'files' | 'logs'>), files: s.files, logs: s.logs };
}
