// Reading a saved log into a source (S5d3, D250–D253; U3b, D463), loaded on first use through useLogFile.ts so the first
// load carries none of it. The worker reads the file in slices (lib/serial/worker/fileSource.ts) with each line's time
// from the file (lib/serial/logfile.ts); this shows the read as the wait "Reading <name>" with its share and time left
// from the bytes read (cancel closes the source). `openFile` is the Monitor's read-only tab (Save ▾ › Open a saved
// log…), which then says how many lines came and how many had a time; the Logs view's tabs call `readLog` alone.
import type { SourceMirror } from '../../lib/serial/mirror';
import { lineCount } from './counts';
import type { LogFileDeps, LogRead, ReadHooks } from './useLogFile';
import { waits } from './waits';

const POLL_MS = 100;

/** Reads `file` into source `id`; `reading` holds each running read's stop until it ends. Throws when it fails. */
export async function readLog(D: LogFileDeps, reading: Map<string, () => void>, id: string, file: Blob, name: string, modified: number | undefined, hooks: ReadHooks): Promise<LogRead> {
  let stop = false;
  const halt = () => {
    stop = true;
    void D.getClient().then((c) => c.closeSource(id)).catch(() => undefined);
  };
  const w = waits.begin({ kind: 'files.read', name }, { cancel: halt });
  reading.set(id, halt);
  try {
    const c = await D.getClient();
    const m: SourceMirror = c.mirror(id);
    hooks.onMirror?.(c, m);
    const limits = D.limits();
    const st = await new Promise<string>((resolve, reject) => {
      let off = () => undefined as void;
      const timer = window.setInterval(() => {
        const rx = m.counters?.rxBytes ?? 0;
        w.progress(Math.min(1, rx / file.size), { n: rx, of: file.size, unit: 'bytes' });
        hooks.onProgress?.(rx, file.size);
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
    if (!stop) await new Promise((r) => window.setTimeout(r, POLL_MS));
    const lines = m.end - m.first;
    const timed = lines > 0 && m.has(m.end - 1) && m.time(m.end - 1) === m.time(m.end - 1);
    return { client: c, mirror: m, lines, cut: m.first > 0, timed, stopped: stop, max: limits.lines ?? 0 };
  } finally {
    reading.delete(id);
    w.end();
  }
}

/** S5d3: `file` as a read-only tab of its own on the Monitor; its source id, or null when it is empty or failed. */
export async function openFile(D: LogFileDeps, reading: Map<string, () => void>, id: string, file: Blob, name: string, modified?: number): Promise<string | null> {
  if (file.size === 0) {
    D.say(D.t('serialFiles.empty', { name }), 'error');
    return null;
  }
  D.begin({ id, name, kind: 'file', file: name, settings: D.t('serialFiles.readOnly') });
  try {
    const r = await readLog(D, reading, id, file, name, modified, { onMirror: (_c, m) => D.setMirrors((ms) => ({ ...ms, [id]: m })) });
    if (!r.stopped) {
      if (r.cut) D.say(D.t('serialFiles.cut', { name, n: r.lines.toLocaleString(), max: r.max.toLocaleString() }));
      else D.say(D.t(r.timed ? 'serialFiles.opened' : 'serialFiles.openedNoTimes', { name, lines: lineCount(D.t, r.lines) }));
    }
    return id;
  } catch (e) {
    D.failed(id, name, e);
    return null;
  }
}
