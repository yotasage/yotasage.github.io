/**
 * The core's files (K24c, out of core.ts): a part as the page sees it, a file's size and part id, and its SHA-256.
 */

import type { Part } from '../types';
import type { FileInput, PartInfo } from './protocol';

/** A part without its arrays. */
export function partInfo(p: Part): PartInfo {
  return {
    id: p.id, fileName: p.fileName, bytes: p.bytes, lastModified: p.lastModified, channel: p.channel, unit: p.unit, otherChannels: p.otherChannels.slice(),
    n: p.values.length, flagNames: p.flagNames.slice(), flagged: p.flagged, nanCount: p.nanCount, startMs: p.startMs, endMs: p.endMs, intervalS: p.intervalS,
    source: p.source, stem: p.stem, index: p.index, sha256: p.sha256 ?? null, ...(p.columns ? { columns: p.columns.map((c) => ({ name: c.name, unit: c.unit, kind: c.kind })) } : {}),
  };
}

/** Files up to this size are hashed by Web Crypto (the whole file is held once more while it digests it); K12
 *  (BL281): larger ones by worker/sha256.ts as they stream. */
export const HASH_MAX_BYTES = 512 * 1024 * 1024;

/** SHA-256 of a file's bytes as lower-case hex; null over HASH_MAX_BYTES or without Web Crypto. */
export async function sha256Hex(data: FileInput['data']): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || sizeOf(data) > HASH_MAX_BYTES) return null;
  const buf: BufferSource = data instanceof ArrayBuffer ? data : data instanceof Uint8Array ? (data as Uint8Array<ArrayBuffer>) : await (data as Blob).arrayBuffer();
  const d = new Uint8Array(await subtle.digest('SHA-256', buf));
  let out = '';
  for (const b of d) out += b.toString(16).padStart(2, '0');
  return out;
}

export function sizeOf(d: FileInput['data']): number {
  return d instanceof ArrayBuffer ? d.byteLength : d instanceof Uint8Array ? d.byteLength : (d as Blob).size;
}

/** The read stage's key: what logs.ts makes a part's id from (file name, size, last modified). */
export function partId(f: FileInput): string {
  return `${f.name}:${sizeOf(f.data)}:${f.lastModified ?? ''}`;
}
