// Reading a log while its logger still writes it (U3b, D465): the journal's sync access handle locks the file, so only
// the worker can read it (D49). The page hands the worker one end of a MessageChannel when it makes the worker
// (spawn.ts) and asks over it for a journal file by id; the worker copies the bytes written so far through the
// journal's own handle in 4 MiB slices, yielding between them so its batches go on, says how far it got after each
// slice, and answers with one Blob (the page cuts it at its last whole record, as for a closed file). A file that
// closes while it is copied is read from its journal file once released. Apart from core.ts's protocol because that
// file was another step's this step; BL612 moves it there.

import type { Journal } from '../../logging/journal';

/** The worker's first message on its own: the page's end of the channel. */
export interface OpenReadHello {
  type: 'openRead';
  port: MessagePort;
}

export interface OpenReadAsk {
  req: number;
  /** The journal file's id (`j000004`). */
  entry: string;
}

export type OpenReadAnswer =
  | { req: number; kind: 'progress'; done: number; of: number }
  | { req: number; kind: 'done'; blob: Blob; open: boolean }
  | { req: number; kind: 'failed'; message: string };

export const OPEN_READ_SLICE = 4 << 20;

export const isOpenReadHello = (m: unknown): m is OpenReadHello =>
  !!m && typeof m === 'object' && (m as { type?: unknown }).type === 'openRead' && typeof MessagePort !== 'undefined' && (m as { port?: unknown }).port instanceof MessagePort;

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** Copies an entry's bytes written so far; null when the entry is not open in this worker's journal. */
export async function copyOpen(j: Journal, id: string, progress: (done: number, of: number) => void): Promise<{ blob: Blob; open: boolean } | null> {
  const entry = j.entry(id);
  if (!entry) return null;
  const total = j.readable(entry);
  if (entry.state !== 'open' || total === 0) {
    if (entry.state === 'open') return { blob: new Blob([]), open: true };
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
    if (entry.state === 'open') throw e;
    await j.released(entry);
    return { blob: (await j.file(entry)).slice(0, total), open: false };
  }
  return { blob: new Blob(parts), open: true };
}

/** The worker's half: answers asks on `port` from the journal `journal()` gives (null before init or without OPFS). */
export function serveOpenRead(port: MessagePort, journal: () => Journal | null): void {
  port.onmessage = (e: MessageEvent<OpenReadAsk>) => {
    const { req, entry } = e.data;
    const post = (m: OpenReadAnswer) => port.postMessage(m);
    const j = journal();
    if (!j) {
      post({ req, kind: 'failed', message: 'no journal in this worker' });
      return;
    }
    copyOpen(j, entry, (done, of) => post({ req, kind: 'progress', done, of })).then(
      (r) => post(r ? { req, kind: 'done', blob: r.blob, open: r.open } : { req, kind: 'failed', message: `${entry} is not in this visit's journal` }),
      (err: unknown) => post({ req, kind: 'failed', message: err instanceof Error ? err.message : String(err) }),
    );
  };
}

/** The page's half: one channel per worker (spawn.ts replaces it when the watchdog makes a new worker). */
let pagePort: MessagePort | null = null;
let seq = 0;
const asks = new Map<number, { progress: (done: number, of: number) => void; resolve: (r: { blob: Blob; open: boolean }) => void; reject: (e: Error) => void }>();

/** Makes the channel for a new worker and returns the hello to post to it first. */
export function openReadHello(): { hello: OpenReadHello; transfer: Transferable[] } {
  for (const a of asks.values()) a.reject(new Error('the worker was restarted'));
  asks.clear();
  pagePort?.close();
  const ch = new MessageChannel();
  pagePort = ch.port1;
  pagePort.onmessage = (e: MessageEvent<OpenReadAnswer>) => {
    const m = e.data;
    const a = asks.get(m.req);
    if (!a) return;
    if (m.kind === 'progress') a.progress(m.done, m.of);
    else {
      asks.delete(m.req);
      if (m.kind === 'done') a.resolve({ blob: m.blob, open: m.open });
      else a.reject(new Error(m.message));
    }
  };
  return { hello: { type: 'openRead', port: ch.port2 }, transfer: [ch.port2] };
}

/** Whether this page's worker can read its open logs (false on the page core, D64). */
export const canReadOpen = (): boolean => pagePort !== null;

/** Asks the worker for the bytes of journal file `entry` written so far (`open` false: it closed meanwhile). */
export function readOpen(entry: string, progress: (done: number, of: number) => void): Promise<{ blob: Blob; open: boolean }> {
  const port = pagePort;
  if (!port) return Promise.reject(new Error('no worker to read an open log'));
  const req = ++seq;
  return new Promise((resolve, reject) => {
    asks.set(req, { progress, resolve, reject });
    port.postMessage({ req, entry } satisfies OpenReadAsk);
  });
}
