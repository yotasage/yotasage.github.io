// The key map's open state and its key (S6d2, D320, D321): `?` opens the key map (KeyMap.tsx) when the focus is in no
// text field and not in the terminal while "Type in terminal" sends its keys; `?` again closes it. The listener is on
// the window's capture phase, so the terminal's own handler (which moves a printable key to the send bar) never sees
// the `?` it takes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { opensKeyMap } from '../../lib/serial/page/keyMapKey';

const TEXT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number', 'date', 'time', 'datetime-local', 'month', 'week']);

/** Whether the element takes typed text (a checkbox or a button does not). */
export function takesText(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return TEXT_TYPES.has(el.type);
  return (el as HTMLElement).isContentEditable === true;
}

/** `typingTerminal()`: whether the terminal now sends its keys to the device (Type in terminal on a live tab). */
export function useKeyMap(typingTerminal: () => boolean) {
  const [open, setOpen] = useState(false);
  const typing = useRef(typingTerminal);
  typing.current = typingTerminal;
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const a = document.activeElement;
      const inTerminal = a instanceof HTMLElement && a.dataset.testid === 'serial-scroller';
      if (!opensKeyMap(e, { field: takesText(a), typingTerminal: inTerminal && typing.current() })) return;
      // another dialog (the command palette, settings, a session's review) keeps its keys
      if (!openRef.current && document.querySelector('[aria-modal=true]')) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(!openRef.current);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const show = useCallback(() => setOpen(true), []);
  return { open, show, close };
}
