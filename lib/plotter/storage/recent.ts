/**
 * Recent files (X1, ux.md §6, architecture §9): the files opened lately, kept in the autosave database so one click
 * opens them again without the original file. The list is one record, `recent` in the `sessions` store
 * (`{ v: 1, entries }`, newest first); each entry names the dataset as the autosave stores it (`datasets` and `chunks`
 * under the key the autosave uses for that revision, so a file that is also the open workspace is stored once) and
 * carries the file's name, size, format, when it was opened and a thumbnail.
 *
 * The thumbnail is not an image but the plot's envelope: for up to four analog channels, the minimum and maximum of
 * 64 columns over the samples, each quantised to a byte (0–254 over the channel's own range; 255/0 marks an empty
 * column). It is made by the data core when the file is opened (`thumbOf`), takes at most 512 bytes, and the page
 * draws it as an SVG in the site's theme, so no image from storage is ever decoded (security.md L2).
 *
 * Bounds: at most 12 entries and 256 MiB of samples over them all; the oldest entries go first, and a file larger
 * than the cap alone is not kept. A write the browser refuses (quota) drops the oldest entries and tries again. What
 * is read back passes `checkRecentList` (hostile or damaged entries are left out, never thrown on), and an entry
 * whose dataset cannot be read is removed when it is opened. Every operation runs in the workspace store's queue
 * (`exclusive`), so a collect never meets a dataset being written. The store itself is recentStore.ts.
 */

import type { PlotDataset } from '../data/dataset';
import { isPlainObject } from '../validate';

export const RECENT_KEY = 'recent';
export const RECENT_VERSION = 1;
export const RECENT_LIMITS = Object.freeze({
  maxEntries: 12,
  /** Sample bytes over every entry (Float64/Float32 arrays as stored). */
  maxBytes: 256 * 1024 * 1024,
  columns: 64,
  lanes: 4,
  maxName: 200,
  maxFormat: 40,
  maxId: 200,
});

/** Samples a thumbnail lane reads at most (evenly strided), so a 10M-sample channel costs about a millisecond. */
const THUMB_READS = 1 << 18;

export interface RecentThumb {
  columns: number;
  /** Per lane `2 · columns` bytes: minimum and maximum of each column (0–254), or 255 and 0 for an empty column. */
  lanes: Uint8Array[];
}

/** What the page sees of an entry. */
export interface RecentInfo {
  id: string;
  name: string;
  /** The file's size in bytes. */
  size: number;
  format: string;
  /** When it was last opened (ms since 1970). */
  at: number;
  rows: number;
  channels: number;
  /** Sample bytes stored for it. */
  bytes: number;
  thumb: RecentThumb;
}

export interface RecentEntry extends RecentInfo {
  /** The dataset's key in the autosave's `datasets` store. */
  key: string;
}

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);

function checkThumb(v: unknown): RecentThumb | null {
  if (!isPlainObject(v)) return null;
  const columns = v.columns;
  if (columns !== RECENT_LIMITS.columns || !Array.isArray(v.lanes) || v.lanes.length > RECENT_LIMITS.lanes) return null;
  const lanes: Uint8Array[] = [];
  for (const l of v.lanes as unknown[]) {
    if (!(l instanceof Uint8Array) || l.length !== 2 * columns) return null;
    lanes.push(new Uint8Array(l));
  }
  return { columns, lanes };
}

/** An entry as stored (`withKey`) or as the page receives it; null when anything in it is wrong. */
export function checkRecentEntry(v: unknown, withKey: boolean): RecentEntry | null {
  if (!isPlainObject(v)) return null;
  const id = text(v.id, RECENT_LIMITS.maxId);
  const name = text(v.name, RECENT_LIMITS.maxName);
  const format = text(v.format, RECENT_LIMITS.maxFormat);
  const key = withKey ? text(v.key, RECENT_LIMITS.maxId) : '';
  const size = count(v.size);
  const rows = count(v.rows);
  const channels = count(v.channels);
  const bytes = count(v.bytes);
  const at = count(v.at);
  const thumb = checkThumb(v.thumb);
  if (id === null || name === null || format === null || key === null || size === null || rows === null || channels === null) return null;
  if (bytes === null || bytes > RECENT_LIMITS.maxBytes || at === null || !thumb) return null;
  return { id, name, size, format, at, rows, channels, bytes, thumb, key };
}

/** The stored list, every entry checked: wrong ones, repeated ids and those past the bounds are left out. */
export function checkRecentList(v: unknown): RecentEntry[] {
  if (!isPlainObject(v) || v.v !== RECENT_VERSION || !Array.isArray(v.entries)) return [];
  const out: RecentEntry[] = [];
  const ids = new Set<string>();
  for (const raw of (v.entries as unknown[]).slice(0, 4 * RECENT_LIMITS.maxEntries)) {
    const e = checkRecentEntry(raw, true);
    if (!e || ids.has(e.id)) continue;
    ids.add(e.id);
    out.push(e);
  }
  return bound(out).kept;
}

/** The page's copy of the list (`recent` reply): the same checks without the storage keys. */
export function checkRecentInfos(v: unknown): RecentInfo[] {
  if (!Array.isArray(v)) return [];
  const out: RecentInfo[] = [];
  for (const raw of v.slice(0, RECENT_LIMITS.maxEntries)) {
    const e = checkRecentEntry(raw, false);
    if (e) out.push(infoOf(e));
  }
  return out;
}

export function infoOf(e: RecentEntry): RecentInfo {
  const { key: _key, ...info } = e;
  return info;
}

/** Newest first: entries kept while within the count and the byte cap; the rest dropped. */
export function bound(list: RecentEntry[]): { kept: RecentEntry[]; dropped: RecentEntry[] } {
  const kept: RecentEntry[] = [];
  const dropped: RecentEntry[] = [];
  let bytes = 0;
  for (const e of list) {
    if (kept.length < RECENT_LIMITS.maxEntries && bytes + e.bytes <= RECENT_LIMITS.maxBytes) {
      kept.push(e);
      bytes += e.bytes;
    } else dropped.push(e);
  }
  return { kept, dropped };
}

/** Sample bytes of a dataset as the autosave stores it. */
export function bytesOf(ds: PlotDataset): number {
  let b = ds.time.kind === 'samples' ? ds.time.values.byteLength : 0;
  for (const ch of ds.channels) b += ch.values.byteLength + (ch.digital ? ch.digital.times.byteLength : 0);
  return b;
}

/** The envelope thumbnail of up to four analog channels (see the top of the file). */
export function thumbOf(ds: PlotDataset, columns: number = RECENT_LIMITS.columns): RecentThumb {
  const lanes: Uint8Array[] = [];
  const lo = new Float64Array(columns);
  const hi = new Float64Array(columns);
  for (const ch of ds.channels) {
    if (lanes.length >= RECENT_LIMITS.lanes) break;
    const v = ch.values;
    const n = v.length;
    if (ch.kind !== 'analog' || n < 2) continue;
    lo.fill(Infinity);
    hi.fill(-Infinity);
    const step = Math.max(1, Math.floor(n / THUMB_READS));
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < n; i += step) {
      const y = v[i];
      if (!(y >= -Number.MAX_VALUE && y <= Number.MAX_VALUE)) continue;
      const c = Math.min(columns - 1, Math.floor((i * columns) / n));
      if (y < lo[c]) lo[c] = y;
      if (y > hi[c]) hi[c] = y;
      if (y < min) min = y;
      if (y > max) max = y;
    }
    const out = new Uint8Array(2 * columns);
    const span = max - min;
    const q = (y: number) => (span > 0 ? Math.round(((y - min) / span) * 254) : 127);
    for (let c = 0; c < columns; c++) {
      if (lo[c] > hi[c]) {
        out[2 * c] = 255;
        out[2 * c + 1] = 0;
      } else {
        out[2 * c] = q(lo[c]);
        out[2 * c + 1] = q(hi[c]);
      }
    }
    lanes.push(out);
  }
  return { columns, lanes };
}
