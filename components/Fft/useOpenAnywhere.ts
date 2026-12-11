// X1b-2 (ux.md §6, the plotter's window paste in usePlotterData.ts as prior art): opening data from anywhere on the page.
// Files dropped anywhere (an overlay says what a drop does), files or data-like text pasted with Ctrl+V outside text
// fields, menus and dialogs, and Ctrl+O, which opens the page's own hidden file input. All go through the page's opener
// (useFftOpen's `onUploadFiles` and `onPasteText`), so they wait, cancel, show read problems and join the recent files
// as the start screen's Open does (Ctrl+O through ./useFftKeys.ts). The start screen's drop zone and Data & Setup's box
// handle their own drops (their `preventDefault` or `stopPropagation` reaches here first), so nothing is opened twice.
// The overlay is CSS only: its element is shown and hidden here, with no React render.
import { useEffect, useRef, type RefObject } from 'react';
import { typesInto } from '../../lib/fft/keys';
import { keysOff } from './fftStore';
import { useKeyActions } from './useFftKeys';

export interface OpenAnywhere {
  onFiles: (files: File[]) => void;
  onText: (text: string) => void;
}

/** Whether a paste or a key belongs to `el`: a field typed into, a menu or a dialog; or the page's keys are away (Theory). */
const theirs = (el: EventTarget | null): boolean =>
  keysOff() || typesInto(el) || (el instanceof Element && el.closest('dialog,[role=dialog],[role=alertdialog],[role=menu],[role=listbox]') !== null);

/** Pasted text that reads as data (the plotter's rule: three lines or more, with a digit). */
const isData = (text: string): boolean => /\d/.test(text) && text.trim().split(/\r?\n/).length >= 3;

/**
 * Adds the window's drop and paste listeners and the Ctrl+O action. `overlay` is the drop overlay (hidden until files
 * are dragged over a place that does not take them itself), `input` the page's hidden file input that Ctrl+O clicks.
 */
export function useOpenAnywhere(overlay: RefObject<HTMLElement | null>, input: RefObject<HTMLInputElement | null>, open: OpenAnywhere): void {
  const live = useRef(open);
  live.current = open;
  // X2b-1a: Mod+O is a row of lib/fft/keys.ts run by the page's router (./useFftKeys.ts), which also keeps the browser's
  // Open file away where the page leaves the key alone (a field, the Theory tab); in a menu or dialog it does nothing.
  useKeyActions({ 'file.open': (e) => void (!theirs(e.target) && input.current?.click()) });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (on: boolean) => {
      clearTimeout(timer);
      if (overlay.current) overlay.current.hidden = !on;
      // A drag that leaves the window without a dragleave (some browsers) ends when dragover stops coming.
      if (on) timer = setTimeout(show, 1000, false);
    };
    const files = (list?: FileList | null) => Array.from(list ?? []);
    const on: Record<string, (e: never) => void> = {
      dragover: (e: DragEvent) => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        // A drop zone of its own took it (and shows its own state); otherwise a drop here opens the files, never the
        // browser's own navigation to the file.
        show(!e.defaultPrevented && !keysOff());
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      },
      dragleave: (e: DragEvent) => {
        if (!e.relatedTarget) show(false);
      },
      drop: (e: DragEvent) => {
        show(false);
        if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
        const list = files(e.dataTransfer.files);
        if (list.length && !keysOff()) live.current.onFiles(list);
      },
      paste: (e: ClipboardEvent) => {
        const c = e.clipboardData;
        if (e.defaultPrevented || !c || theirs(e.target)) return;
        const list = files(c.files);
        const text = list.length ? '' : c.getData('text/plain');
        if (!list.length && !isData(text)) return;
        e.preventDefault();
        if (list.length) live.current.onFiles(list);
        else live.current.onText(text);
      },
    };
    for (const k in on) addEventListener(k, on[k] as EventListener);
    return () => {
      clearTimeout(timer);
      for (const k in on) removeEventListener(k, on[k] as EventListener);
    };
  }, [overlay, input]);
}
