// Opening a saved log (S5d3, D250–D253): a .txt, .log, .csv or .jsonl file from disk becomes a read-only tab of its own
// on the Monitor; find, filters, selection, copy and "Log this value" work on it as on any tab, and the send bar is off
// (it is closed once read). U3b (D463): the same reader, without a Monitor tab, is the Logs view's (`logReader`): its
// tabs are sources of their own that only the view draws. The reading itself (logRead.ts) is loaded on first use.
import { useCallback, useRef, type Dispatch, type SetStateAction } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { SourceOptions } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import type * as LogReadModule from './logRead';
import type { SourceEntry } from './types';

/** What a read gave: the source's mirror, its lines, whether the oldest were dropped past the scrollback, whether its
 * lines have times; `stopped` when it was cancelled. */
export interface LogRead {
  client: SerialClient;
  mirror: SourceMirror;
  lines: number;
  cut: boolean;
  timed: boolean;
  stopped: boolean;
  /** The scrollback's line limit it was read under. */
  max: number;
}

export interface ReadHooks {
  /** The mirror, as soon as the source is opened (before its lines come). */
  onMirror?: (c: SerialClient, m: SourceMirror) => void;
  /** Bytes read of the file's size, about ten times a second. */
  onProgress?: (done: number, of: number) => void;
}

/** U3b (D463): the Logs view's way to the page's reader (set while the page is mounted). */
export const logReader: {
  current: {
    read: (id: string, file: Blob, name: string, modified: number | undefined, hooks: ReadHooks) => Promise<LogRead>;
    stop: (id: string) => void;
  } | null;
} = { current: null };

export interface LogFileDeps {
  t: TFunc;
  getClient: () => Promise<SerialClient>;
  begin: (entry: SourceEntry) => void;
  setMirrors: Dispatch<SetStateAction<Record<string, SourceMirror>>>;
  failed: (id: string, name: string, e: unknown) => void;
  say: (text: string, kind?: 'info' | 'error') => void;
  /** The scrollback's limits (the store keeps the newest lines past them). */
  limits: () => NonNullable<SourceOptions['limits']>;
}

const load = () =>
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  import('./logRead') as Promise<typeof LogReadModule>;

export function useLogFile(d: LogFileDeps) {
  const dRef = useRef(d);
  dRef.current = d;
  const seq = useRef(0);
  const reading = useRef(new Map<string, () => void>());

  const read = useCallback(async (id: string, file: Blob, name: string, modified: number | undefined, hooks: ReadHooks) =>
    (await load()).readLog(dRef.current, reading.current, id, file, name, modified, hooks), []);
  const open = useCallback(async (file: Blob, name: string, modified?: number) =>
    (await load()).openFile(dRef.current, reading.current, `file-${++seq.current}-${Date.now().toString(36)}`, file, name, modified), []);

  logReader.current = { read, stop: (id) => reading.current.get(id)?.() };
  return { open };
}
