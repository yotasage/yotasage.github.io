/**
 * Exports through the data core (P3c3b): the page asks, the core runs the exporter over its own traces
 * (`worker/exportRun.ts`). `useLatest` keeps one run in flight and only the newest waiting one (a figure edited
 * while a preview runs asks once more when it is done), and drops answers that are no longer wanted.
 */
import { useEffect, useRef, useState } from 'react';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import type { ExportFormat, ExportOpts } from '../../lib/plotter/worker/protocol';
import type { PlotHostLink } from './usePlotHost';

/** The value of the newest `run` (null while none has come, or when `run` is null); `deps` say when to run again. */
export function useLatest<T>(run: (() => Promise<T>) | null, deps: readonly unknown[]): T | null {
  const [value, setValue] = useState<T | null>(null);
  const state = useRef<{ busy: boolean; next: (() => Promise<T>) | null; gen: number }>({ busy: false, next: null, gen: 0 });
  useEffect(() => {
    const st = state.current;
    const gen = ++st.gen;
    if (!run) {
      setValue(null);
      st.next = null;
      return;
    }
    const start = (fn: () => Promise<T>, g: number) => {
      st.busy = true;
      void fn()
        .then((v) => { if (g === st.gen) setValue(v); }, () => { if (g === st.gen) setValue(null); })
        .finally(() => {
          st.busy = false;
          const next = st.next;
          st.next = null;
          if (next) start(next, st.gen);
        });
    };
    if (st.busy) st.next = run;
    else start(run, gen);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return value;
}

/** Text of an export of the current document, cut at `limit` characters; `length` is the whole text's. */
export async function exportText(link: PlotHostLink, format: ExportFormat, figure: FigureConfig, cursors: CursorState, opts: ExportOpts): Promise<{ text: string; length: number }> {
  const r = await link.exportRun(format, figure, cursors, opts);
  const text = r.text ?? '';
  return { text, length: r.length ?? text.length };
}

/** A PNG on the clipboard; the promise goes into the `ClipboardItem`, so the copy still counts as the user's gesture. */
export async function copyPngFromCore(link: PlotHostLink, figure: FigureConfig, cursors: CursorState, opts: ExportOpts): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') return false;
  const blob = link.exportRun('png', figure, cursors, opts).then((r) => {
    if (!r.blob) throw new Error('No PNG.');
    return r.blob;
  });
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}
