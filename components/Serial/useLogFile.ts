// Opening a saved log (S5d3, D250–D253): a .txt, .log, .csv or .jsonl file from disk, or a file from Logs, becomes a
// read-only tab of its own. The worker reads it in slices (lib/serial/worker/fileSource.ts) with each line's time from
// the file (lib/serial/logfile.ts); the page shows the read as a wait with its share and time left from the bytes read,
// then says how many lines came and how many had a time. Find, filters, selection, copy and "Log this value" work on
// it as on any tab; the send bar is off (it is closed once read).
import { useCallback, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { SourceOptions } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import type { SourceEntry } from './types';
import { lineCount } from './counts';
import { waits } from './waits';

/** The Logs view's "Open" (LogDetails.tsx, U3a) calls the page's opener through this (set while the page is mounted). */
export const logOpener: { current: ((file: Blob, name: string, modified?: number) => void) | null } = { current: null };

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

const POLL_MS = 100;

export function useLogFile(d: LogFileDeps) {
  const dRef = useRef(d);
  dRef.current = d;
  const seq = useRef(0);
  const reading = useRef(new Map<string, () => void>());

  const open = useCallback(async (file: Blob, name: string, modified?: number): Promise<string | null> => {
    const D = dRef.current;
    if (file.size === 0) {
      D.say(D.t('serialFiles.empty', { name }), 'error');
      return null;
    }
    const id = `file-${++seq.current}-${Date.now().toString(36)}`;
    D.begin({ id, name, kind: 'file', file: name, settings: D.t('serialFiles.readOnly') });
    let stop = false;
    const w = waits.begin({ kind: 'files.read', name }, { cancel: () => { stop = true; void dRef.current.getClient().then((c) => c.closeSource(id)).catch(() => undefined); } });
    reading.current.set(id, () => { stop = true; });
    try {
      const c = await D.getClient();
      const m = c.mirror(id);
      D.setMirrors((ms) => ({ ...ms, [id]: m }));
      const limits = D.limits();
      const st = await new Promise<string>((resolve, reject) => {
        let off = () => undefined as void;
        const timer = window.setInterval(() => {
          const rx = m.counters?.rxBytes ?? 0;
          w.progress(Math.min(1, rx / file.size), { n: rx, of: file.size, unit: 'bytes' });
          if (stop) finish('closed');
        }, POLL_MS);
        const finish = (k: string) => {
          window.clearInterval(timer);
          off();
          resolve(k);
        };
        off = c.on('state', (sid, s) => {
          if (sid === id && (s.kind === 'closed' || s.kind === 'failed')) finish(s.kind === 'failed' ? `failed:${s.message}` : 'closed');
        });
        c.openSource(id, { kind: 'file', file, name, modified }, { limits, line: { lineEnd: 'lf', pauseMs: 0, clearSeparator: false } }).catch((e: unknown) => {
          window.clearInterval(timer);
          off();
          reject(e);
        });
      });
      if (st.startsWith('failed:')) throw new Error(st.slice(7));
      if (!stop) {
        await new Promise((r) => window.setTimeout(r, POLL_MS));
        const lines = m.end - m.first;
        const timed = lines > 0 && m.has(m.end - 1) && m.time(m.end - 1) === m.time(m.end - 1);
        if (m.first > 0) D.say(D.t('serialFiles.cut', { name, n: lines.toLocaleString(), max: limits.lines?.toLocaleString() ?? '' }));
        else D.say(D.t(timed ? 'serialFiles.opened' : 'serialFiles.openedNoTimes', { name, lines: lineCount(D.t, lines) }));
      }
      return id;
    } catch (e) {
      D.failed(id, name, e);
      return null;
    } finally {
      reading.current.delete(id);
      w.end();
    }
  }, []);

  logOpener.current = (file, name, modified) => void open(file, name, modified);
  return { open };
}
