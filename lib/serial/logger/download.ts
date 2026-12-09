// Firefox's path (D7, D12): no folder picker, so a finished file (at rotation, at stop, from Logs, or what a crashed
// tab kept) is offered as a download from its journal file. The blob is a slice of the OPFS file itself (no copy in
// memory), cut after the last whole record. Runs on the page: a download needs the document.

import { EXTENSION, type LogFormat } from './format';
import type { DirLike } from './files';
import type { JournalEntry } from './journal';

export const MIME: Readonly<Record<LogFormat, string>> = {
  raw: 'application/octet-stream',
  text: 'text/plain;charset=utf-8',
  csv: 'text/csv;charset=utf-8',
  json: 'application/x-ndjson',
};

/** Whether the browser can write to a folder the visitor picks (false in Firefox and Safari). */
export function canPickFolder(): boolean {
  return typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

/**
 * The length of `file` up to the end of its last whole record: the last LF for text, CSV and JSON lines (a write cut
 * by a crash leaves at most a partial record), the whole file for raw bytes. Reads backwards in steps of `step`.
 */
export async function keptLength(file: Blob, format: LogFormat, step = 65536): Promise<number> {
  if (format === 'raw') return file.size;
  for (let end = file.size; end > 0; end -= step) {
    const start = Math.max(0, end - step);
    const tail = new Uint8Array(await file.slice(start, end).arrayBuffer());
    const lf = tail.lastIndexOf(10);
    if (lf >= 0) return start + lf + 1;
  }
  return 0;
}

/** The download's blob: the first `keep` bytes of the journal file, typed for its format. */
export function logBlob(journal: Blob, format: LogFormat, keep = journal.size): Blob {
  return journal.slice(0, Math.min(keep, journal.size), MIME[format]);
}

/** A download name for an entry (its D10 name; the format's extension when the name has none). */
export function downloadName(entry: Pick<JournalEntry, 'name' | 'format'>): string {
  return /\.[A-Za-z0-9]+$/.test(entry.name) ? entry.name : `${entry.name}.${EXTENSION[entry.format]}`;
}

/** Offers a blob as a download through an `<a download>` (the URL lives a minute: large files start late). */
export function offerDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Downloads an entry from its session folder (after the journal released it); returns the bytes offered. */
export async function downloadEntry(sessionDir: DirLike, entry: JournalEntry, keep?: number): Promise<number> {
  const file = await (await sessionDir.getFileHandle(entry.id)).getFile();
  const n = keep ?? (await keptLength(file, entry.format));
  offerDownload(logBlob(file, entry.format, n), downloadName(entry));
  return n;
}
