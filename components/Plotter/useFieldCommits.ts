/**
 * One undo entry per field commit (BL224, architecture §4, ux.md §4). An edit the page makes while the browser
 * dispatches an `input` event (a keystroke in a text field or textarea, a step of a slider, a colour picked) is a
 * live edit: the first opens a gesture labelled like a plain edit, the next ones change the present, and the field
 * commits once: a text field on blur or Enter, a slider on release (pointer) or blur (keyboard steps), a colour on
 * its `change`. Escape in the field restores the value from before editing. Fields that already commit on blur or
 * Enter (`SiNumberInput`) and clicks (checkboxes, selects, buttons) stay plain edits. Every field of every panel is
 * covered by listeners on the document, so no panel has to know about undo.
 *
 * Undo or Redo while a field is focused first commits the field's edit, so Undo takes back the whole edit and Redo
 * brings it back (`flush`). Ctrl+Z inside a text-entry field stays the field's own text undo (`isTextEntry`).
 */

import { Dispatch, useEffect, useMemo, useRef } from 'react';
import { SessionAction } from '../../lib/plotter/session';

const TEXT_TYPES = new Set(['text', 'search', 'number', 'email', 'url', 'tel', 'password', '']);

/** A field the keyboard types into (it keeps Ctrl+Z, Enter and Escape for itself while it holds the focus). */
export function isTextEntry(el: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && TEXT_TYPES.has((el as HTMLInputElement).type);
}

function isRange(el: EventTarget | null): boolean {
  return el instanceof HTMLInputElement && el.type === 'range';
}

export interface FieldCommits {
  /** True for an edit made while a field's `input` event is handled; it then counts as the field's open edit. */
  live: () => boolean;
  /** Commits the open field edit, if any (one entry if the value changed). */
  flush: () => void;
}

export function useFieldCommits(dispatch: Dispatch<SessionAction>): FieldCommits {
  /** The field with an open live edit. */
  const open = useRef<HTMLElement | null>(null);
  /** The open slider was last moved with keys: its `change` per key step does not commit (blur or Enter does). */
  const keyed = useRef(false);

  const api = useMemo<FieldCommits>(() => {
    const flush = () => {
      if (!open.current) return;
      open.current = null;
      dispatch({ type: 'gestureCommit' });
    };
    const live = () => {
      // `window.event` is the event being dispatched; React calls onChange from its own listener for that event.
      const ev = typeof window === 'undefined' ? undefined : window.event;
      if (!ev || ev.type !== 'input' || !(ev.target instanceof HTMLElement)) return false;
      if (open.current && open.current !== ev.target) flush();
      open.current = ev.target;
      return true;
    };
    return { live, flush };
  }, [dispatch]);

  useEffect(() => {
    const cancel = () => {
      open.current = null;
      dispatch({ type: 'gestureCancel' });
    };
    const onChange = (e: Event) => {
      if (e.target !== open.current) return;
      if (isRange(e.target) && keyed.current) return;
      // A text field's `change` comes on blur (handled there too) and, in some browsers, on Enter.
      api.flush();
    };
    const onFocusOut = (e: FocusEvent) => {
      if (e.target === open.current) api.flush();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isRange(e.target)) keyed.current = true;
      if (e.target !== open.current || e.isComposing) return;
      if (e.key === 'Escape') cancel();
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') api.flush();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (isRange(e.target)) keyed.current = false;
    };
    const onPointerUp = () => {
      if (isRange(open.current) && !keyed.current) api.flush();
    };
    // Capture for keydown, so a panel that stops Escape or Enter still ends the edit; the others bubble, after
    // React's own handlers (a blur-time edit of the same field is then part of it).
    document.addEventListener('change', onChange);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp);
    return () => {
      document.removeEventListener('change', onChange);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp);
    };
  }, [api, dispatch]);

  return api;
}
