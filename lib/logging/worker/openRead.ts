// Reading a log while its logger still writes it (U3b, D465): the journal's sync access handle locks the file, so only
// the worker that writes it can read it (D49). The LogHost runs this for the page's `readOpen` (protocol.ts): the bytes
// written so far are copied through the journal's own handle in 4 MiB slices, with a yield between them, so that lines
// and batches go on however long the log is, and the page is told how far it got after each slice. The page gets one
// Blob and cuts it at its last whole record, as for a closed file (download.ts, `keptLength`).

import type { Journal } from '../journal';
import type { OpenLog } from './protocol';

export const OPEN_READ_SLICE = 4 << 20;

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** Copies the bytes of journal file `id` written so far; a file that is closed, or closes meanwhile, is read from its
 * journal file once its handle is released. */
export async function copyOpen(j: Journal, id: string, progress: (done: number, of: number) => void): Promise<OpenLog> {
  const entry = j.entry(id);
  if (!entry) throw new Error(`${id} is not in this visit's journal`);
  const total = j.readable(entry);
  if (entry.state !== 'open') {
    await j.released(entry);
    return { blob: await j.file(entry), open: false };
  }
  const parts: Blob[] = [];
  let at = 0;
  try {
    while (at < total) {
      const buf = new Uint8Array(Math.min(OPEN_READ_SLICE, total - at));
      j.read(entry, at, buf);
      parts.push(new Blob([buf]));
      at += buf.length;
      progress(at, total);
      if (at < total) await pause();
    }
  } catch (e) {
    // closed between two slices: its journal file holds every byte once the handle is released
    if ((entry.state as string) === 'open') throw e;
    await j.released(entry);
    return { blob: (await j.file(entry)).slice(0, total), open: false };
  }
  return { blob: new Blob(parts), open: true };
}
