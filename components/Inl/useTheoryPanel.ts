/**
 * V1d (D33): the Theory panel's state, in the main chunk. The panel opens at a topic from every link to
 * `#inl-theory` or `#inl-theory-<topic>` on the page (the rail's TermLinks and "i"s, the hints' "More on …" links,
 * the theory's own contents), from the title bar's Theory button, from the phone bar's Theory sheet and from such a
 * hash when the page loads or the hash changes. The URL names the topic while the panel is open (replaced, so Back
 * still leaves the page) and drops it on close. What opened the panel gets the focus back when it closes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { THEORY_ID, THEORY_TOPICS, type TheoryTopic } from './theoryTopics';

export interface TheoryAt {
  /** The topic to show, or null for the top of the theory. */
  topic: TheoryTopic | null;
  /** Counts the openings, so the same topic asked for again scrolls to it again. */
  seq: number;
}

export interface TheoryPanelState {
  open: boolean;
  at: TheoryAt;
  wide: boolean;
  setWide(v: boolean): void;
  /** Opens the panel at a topic (null: its top); `from` gets the focus back on close (else what had it). */
  show(topic: TheoryTopic | null, from?: HTMLElement | null): void;
  close(): void;
  toggle(from?: HTMLElement | null): void;
}

const isTopic = (s: string): s is TheoryTopic => (THEORY_TOPICS as readonly string[]).includes(s);

/** `#inl-theory` → null (the top), `#inl-theory-<topic>` → the topic, anything else → undefined. */
export function theoryHash(hash: string): TheoryTopic | null | undefined {
  if (hash === `#${THEORY_ID}`) return null;
  if (!hash.startsWith(`#${THEORY_ID}-`)) return undefined;
  const topic = hash.slice(THEORY_ID.length + 2);
  return isTopic(topic) ? topic : null;
}

const setHash = (hash: string) => {
  const url = `${window.location.pathname}${window.location.search}${hash}`;
  if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== url) window.history.replaceState(window.history.state, '', url);
};

export function useTheoryPanel(): TheoryPanelState {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<TheoryAt>({ topic: null, seq: 0 });
  const [wide, setWide] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const openRef = useRef(false);
  openRef.current = open;

  const show = useCallback((topic: TheoryTopic | null, from?: HTMLElement | null) => {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const inPanel = (el: Element | null) => !!el?.closest('[data-testid=inl-theory-panel]');
    // A link inside the panel (its contents) keeps the first opener.
    const src = from ?? active;
    if (!inPanel(src)) opener.current = src;
    setAt((was) => ({ topic, seq: was.seq + 1 }));
    setOpen(true);
    setHash(topic ? `#${THEORY_ID}-${topic}` : `#${THEORY_ID}`);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setHash('');
    const back = opener.current;
    opener.current = null;
    requestAnimationFrame(() => {
      const el = back?.isConnected && back.offsetParent !== null ? back : document.querySelector<HTMLElement>('[data-testid=inl-theory-open]');
      el?.focus({ preventScroll: true });
    });
  }, []);

  const toggle = useCallback((from?: HTMLElement | null) => (openRef.current ? close() : show(null, from)), [close, show]);

  useEffect(() => {
    const fromHash = () => {
      const topic = theoryHash(window.location.hash);
      if (topic !== undefined) show(topic);
    };
    fromHash();
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.<HTMLAnchorElement>(`a[href^="#${THEORY_ID}"]`);
      const topic = link ? theoryHash(link.getAttribute('href') ?? '') : undefined;
      if (!link || topic === undefined) return;
      event.preventDefault();
      show(topic, link);
    };
    document.addEventListener('click', onClick);
    window.addEventListener('hashchange', fromHash);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('hashchange', fromHash);
    };
  }, [show]);

  return { open, at, wide, setWide, show, close, toggle };
}
