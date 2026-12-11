// Copying the terminal's selection (S5c1, D141): the lines between its start and end exactly, also those the page does
// not hold (copyLong.ts asks the worker for them), as Ctrl+C or the terminal's menu chose, onto the clipboard. A copy
// that takes longer than 150 ms is a wait on the status line with its share and time left, and can be stopped there.
import type { SerialClient } from '../../lib/serial/client';
import { copyLong, type CopyLongResult } from '../../lib/serial/view/copyLong';
import type { TFunc } from '../../lib/ui/i18n';
import type { TerminalView } from './terminalView';
import { lineCount } from './counts';
import { waits } from './waits';

export type CopyMode = 'shown' | 'none' | 'times' | 'escapes';

/** A worker that does not answer a block within this long leaves its lines out (counted as missing). */
const FETCH_LIMIT_MS = 10000;

/** The harness reads the last copy (its text length, lines and time). */
export const lastCopy: { count: number; lines: number; missing: number; lost: number; fetched: number; ms: number; mode: CopyMode | null } = {
  count: 0, lines: 0, missing: 0, lost: 0, fetched: 0, ms: 0, mode: null,
};
if (typeof window !== 'undefined') (window as { __serialCopy?: typeof lastCopy }).__serialCopy = lastCopy;

/**
 * Copies the selection of `view` (null when nothing is selected). `say` tells the visitor what was copied. The text
 * goes to the clipboard with `navigator.clipboard.writeText` (the page has the focus: the visitor just pressed a key
 * or chose a menu item).
 */
export async function copySelection(view: TerminalView | null, client: SerialClient | null, mode: CopyMode, t: TFunc,
  say: (text: string) => void): Promise<CopyLongResult | null> {
  const spec = view?.copySpec(mode);
  if (!spec) return null;
  const t0 = performance.now();
  const fetch = (from: number, to: number) => {
    if (!client) return Promise.resolve(null);
    let timer = 0;
    return Promise.race([
      client.rowsFor(spec.m.id, from, to),
      new Promise<null>((res) => { timer = window.setTimeout(() => res(null), FETCH_LIMIT_MS); }),
    ]).finally(() => window.clearTimeout(timer));
  };
  // The wait is registered at once (the status line shows it only past 150 ms, so a short copy shows nothing).
  let stop = false;
  const w = waits.begin({ kind: 'copy' }, { cancel: () => { stop = true; }, startedAt: t0 });
  const r = await copyLong(spec.m, spec.range, spec.opts, spec.rows, fetch, {
    progress: (share, n, total) => w.progress(share, { n, of: total, unit: 'rows' }),
    cancelled: () => stop || w.cancelled,
  }).finally(() => w.end());
  if (!r) {
    say(t('serialSelect.copyStopped'));
    return null;
  }
  try {
    await navigator.clipboard.writeText(r.text);
  } catch (e) {
    say(t('serialSelect.copyFailed', { message: e instanceof Error ? e.message : String(e) }));
    return r;
  }
  Object.assign(lastCopy, { count: lastCopy.count + 1, lines: r.lines, missing: r.missing, lost: r.lost, fetched: r.fetched, ms: performance.now() - t0, mode });
  const n = r.lines.toLocaleString();
  if (r.lost > 0) say(t('serialSelect.copyLost', { lines: lineCount(t, r.lines), m: r.lost.toLocaleString() }));
  else if (r.missing > 0) say(t('serial.term.copyMissing', { lines: lineCount(t, r.lines), m: r.missing.toLocaleString() }));
  else say(r.lines === 1 ? t('serial.term.copied1') : t('serial.term.copied', { n }));
  return r;
}
