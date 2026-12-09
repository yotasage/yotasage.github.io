// "Save the terminal" (S5e2, D28, D202–D204): every line the store keeps for the shown port, or the lines its filter
// shows, as text with or without times, written exactly as a copy of the same lines (S5c1's copyLong, which asks the
// worker for the blocks the page does not hold). Edge and Chrome ask where to save first (`showSaveFilePicker`, inside
// the click), other browsers download. A save over 150 ms is a wait on the status line with its share and time left,
// and can be stopped there.
import type { QueryHandle, SerialClient } from '../../lib/serial/client';
import type { SourceMirror } from '../../lib/serial/mirror';
import { offerDownload } from '../../lib/serial/logger/download';
import { copyLong } from '../../lib/serial/view/copyLong';
import type { CopyOptions } from '../../lib/serial/view/copy';
import { LINE_END } from '../../lib/serial/view/select';
import { TimeFormatter, type TimeStyle } from '../../lib/serial/view/time';
import type { TFunc } from '../../lib/ui/i18n';
import { lineCount } from './counts';
import { waits } from './waits';

const FETCH_LIMIT_MS = 10000;

/** The harness reads the last save (its text, lines and time). */
export const lastSave: { count: number; text: string; lines: number; lost: number; missing: number; ms: number; name: string; picker: boolean } = {
  count: 0, text: '', lines: 0, lost: 0, missing: 0, ms: 0, name: '', picker: false,
};
if (typeof window !== 'undefined') (window as { __serialSave?: typeof lastSave }).__serialSave = lastSave;

type SaveHandle = { createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void>; abort?(): Promise<void> }> };
type PickerWindow = Window & { showSaveFilePicker?: (o: unknown) => Promise<SaveHandle> };

/** `name` in the browser's save picker (null: cancelled; undefined: no picker, download instead). */
export async function pickSave(name: string, description: string, mime: string, ext: string): Promise<SaveHandle | null | undefined> {
  const w = window as PickerWindow;
  if (typeof w.showSaveFilePicker !== 'function') return undefined;
  try {
    return await w.showSaveFilePicker({ suggestedName: name, types: [{ description, accept: { [mime]: [ext] } }] });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null;
    // a picker refused here (a sandboxed frame, a policy): download instead
    return undefined;
  }
}

/** Writes `blob` to the picked file, or downloads it as `name`. */
export async function writeOut(handle: SaveHandle | undefined, blob: Blob, name: string): Promise<void> {
  if (!handle) {
    offerDownload(blob, name);
    return;
  }
  const out = await handle.createWritable();
  try {
    await out.write(blob);
    await out.close();
  } catch (e) {
    await out.abort?.().catch(() => undefined);
    throw e;
  }
}

/** `serial-Lab-board-2026-12-09-1530.txt` (`-filtered` for the filtered view), in local time. */
export function terminalFileName(port: string, filtered: boolean, wall = Date.now()): string {
  const d = new Date(wall);
  const p = (n: number) => String(n).padStart(2, '0');
  const safe = port.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'port';
  return `serial-${safe}${filtered ? '-filtered' : ''}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.txt`;
}

export interface TerminalSave {
  mirror: SourceMirror;
  client: SerialClient | null;
  /** The filter's query for the filtered view, or null for every line. */
  filter: QueryHandle | null;
  /** The time column's form (D74), or null for no times. */
  time: TimeStyle | null;
  port: string;
  cleared: string;
  t: TFunc;
  say: (text: string, kind?: 'info' | 'error') => void;
}

/** Saves the lines; call it first thing in the click (the picker needs it). Resolves with the lines written or null. */
export async function saveTerminal(o: TerminalSave): Promise<number | null> {
  const { mirror: m, t } = o;
  const name = terminalFileName(o.port, !!o.filter);
  const handle = await pickSave(name, t('serialSession.terminal'), 'text/plain', '.txt');
  if (handle === null) return null;
  const t0 = performance.now();
  let stop = false;
  const w = waits.begin({ kind: 'session.terminal' }, { cancel: () => { stop = true; }, startedAt: t0 });
  try {
    // A filter still scanning is waited for: the file holds every line it shows (the wait says so meanwhile).
    for (let i = 0; o.filter && !o.filter.done && i < 6000 && !stop && !w.cancelled; i++) {
      w.progress(o.filter.total > 0 ? Math.min(1, o.filter.scanned / o.filter.total) * 0.5 : null);
      await new Promise((r) => setTimeout(r, 50));
    }
    const rows = o.filter?.list;
    const empty = rows ? rows.length === 0 : m.size === 0;
    const range = empty
      ? null
      : rows
        ? { sLine: rows.at(0), sCol: 0, eLine: rows.at(rows.length - 1), eCol: LINE_END }
        : { sLine: m.first, sCol: 0, eLine: m.end - 1, eCol: LINE_END };
    const opts: CopyOptions = { marks: 'shown', attrs: m.styles.attrs, clearText: `--- ${o.cleared} ---` };
    if (o.time) opts.time = new TimeFormatter(o.time);
    const fetch = (from: number, to: number) => {
      const c = o.client;
      if (!c) return Promise.resolve(null);
      let timer = 0;
      return Promise.race([
        c.rowsFor(m.id, from, to),
        new Promise<null>((res) => { timer = window.setTimeout(() => res(null), FETCH_LIMIT_MS); }),
      ]).finally(() => window.clearTimeout(timer));
    };
    const base = o.filter ? 0.5 : 0;
    const r = range
      ? await copyLong(m, range, opts, rows, fetch, {
        progress: (share, n, total) => w.progress(base + share * (1 - base), { n, of: total, unit: 'rows' }),
        cancelled: () => stop || w.cancelled,
      })
      : { text: '', lines: 0, missing: 0, lost: 0, fetched: 0 };
    if (!r) {
      o.say(t('serialSession.stopped'));
      return null;
    }
    const text = r.text === '' ? '' : `${r.text}\n`;
    await writeOut(handle, new Blob([text], { type: 'text/plain;charset=utf-8' }), name);
    Object.assign(lastSave, { count: lastSave.count + 1, text, lines: r.lines, lost: r.lost, missing: r.missing, ms: performance.now() - t0, name, picker: !!handle });
    const lines = lineCount(t, r.lines);
    o.say(r.lost > 0 ? t('serialSession.savedLost', { lines, name, m: r.lost.toLocaleString() }) : t('serialSession.savedLines', { lines, name }));
    return r.lines;
  } catch (e) {
    o.say(t('serialSession.saveFailed', { name, message: e instanceof Error ? e.message : String(e) }), 'error');
    return null;
  } finally {
    w.end();
  }
}
