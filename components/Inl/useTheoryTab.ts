/**
 * P3 (D49, R18; was V1d's useTheoryPanel.ts): which workspace shows, the Analyser or the Theory tab, in the main
 * chunk. The title bar's tabs switch (the URL's hash replaced: `#theory` on the tab, none on the analyser); every link
 * to `#inl-theory`, `#inl-theory-<topic>` or `#theory` on the page (the rail's TermLinks and "i"s, the hints' "More on
 * …" links) opens the tab at its topic with one pushed history entry, so the browser's Back returns; such a hash on
 * load, `hashchange` and `popstate` open it too, and a hash without one returns. Escape (outside a field or a dialog),
 * the "← Back to the analyser" link, Back and the first tab return, the focus on the link that opened the tab (else on
 * the Analyser tab); switching with the tabs alone keeps the focus on the tab. Not an edit: no undo entry.
 *
 * While Theory shows, the analyser stays laid out under it (`visibility: hidden`, `inert`, InlTool.tsx), so its
 * canvases keep their size and ask the worker nothing; its document key handlers read `theoryShown()` and do nothing.
 * The session file keeps the tab (`sessionWorkspace()`) only while it shows.
 *
 * E5a (D80): a third workspace, the Export tab (ExportTab.tsx): its tab, `#export` in the link (replaced, never pushed;
 * on load, `hashchange` and `popstate` too), Ctrl+E from anywhere but a dialog, a session saved on it. It has no Escape
 * and no "Back" (its menus and fields use Escape); the Analyser tab returns. `exportShown()`, and `analyserOff()` for the
 * analyser's key handlers while either other tab shows.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { THEORY_ID, THEORY_PARTS, THEORY_TOPICS, type TheoryTopic } from './theoryTopics';

export type InlWorkspace = 'analyser' | 'theory' | 'export';
export const THEORY_HASH = '#theory';
export const EXPORT_HASH = '#export';

export interface TheoryAt {
  /** The topic to show, or null for the top of the theory. */
  topic: TheoryTopic | null;
  /** K20 (BL421): a figure's own paragraph in the topic (THEORY_PARTS), or null for the topic's heading. */
  part: string | null;
  /** Counts the openings, so the same topic asked for again scrolls to it again. */
  seq: number;
  /** Whether the opening moves the focus to the heading (a link, a hash, a session; not the tabs). */
  focus: boolean;
}

/** E5a: an opening of the Export tab (`focus`: by Ctrl+E, the hash or a session, so its title takes the focus). */
export interface ExportAt {
  seq: number;
  focus: boolean;
}

export interface TheoryTabState {
  ws: InlWorkspace;
  at: TheoryAt;
  ex: ExportAt;
  /** The tabs' choice: the hash replaced, the focus left on the tab. */
  select(ws: InlWorkspace): void;
  /** Opens the tab at a topic as a link does (one history entry pushed; `from` gets the focus back). */
  show(topic: TheoryTopic | null, from?: HTMLElement | null, part?: string | null): void;
  /** Opens the tab as a saved session asks (the hash replaced, the heading focused). */
  restore(topic: TheoryTopic | null): void;
  /** Escape and "← Back to the analyser": the analyser with the focus on the opener. */
  back(): void;
  /** E5a: opens the Export tab as a session or a key asks (the hash replaced, its title focused). */
  showExport(): void;
}

let shown = false;
let exShown = false;
let shownTopic: TheoryTopic | null = null;
let shownPart: string | null = null;

export const theoryShown = (): boolean => shown;
/** E5a: the Export tab shows. */
export const exportShown = (): boolean => exShown;
/** Read by the analyser's document key handlers (InlTool.tsx, plotViews.ts, plotNotes.ts, HeadlineStrip.tsx): the
 *  analyser is hidden under the Theory or the Export tab. */
export const analyserOff = (): boolean => shown || exShown;

/** The session file's fields while Theory or Export shows (exportRun.ts, useInlMemory.ts), else null. */
export function sessionWorkspace(): { workspace: 'theory' | 'export'; theoryTopic?: TheoryTopic } | null {
  if (exShown) return { workspace: 'export' };
  return shown ? { workspace: 'theory', ...(shownTopic ? { theoryTopic: shownTopic } : {}) } : null;
}

const isTopic = (s: string): s is TheoryTopic => (THEORY_TOPICS as readonly string[]).includes(s);

/** `#theory` and `#inl-theory` → null (the top), `#inl-theory-<topic>` → the topic, K20 (BL421)
 *  `#inl-theory-<topic>-<part>` → the topic and a figure's paragraph in it, anything else → undefined. */
export function theoryTarget(hash: string): { topic: TheoryTopic; part: string | null } | null | undefined {
  if (hash === THEORY_HASH || hash === `#${THEORY_ID}`) return null;
  if (!hash.startsWith(`#${THEORY_ID}-`)) return undefined;
  const rest = hash.slice(THEORY_ID.length + 2);
  if (isTopic(rest)) return { topic: rest, part: null };
  const i = rest.indexOf('-');
  const topic = rest.slice(0, i);
  const part = rest.slice(i + 1);
  return i > 0 && isTopic(topic) && THEORY_PARTS[topic].includes(part) ? { topic, part } : undefined;
}
export function theoryHash(hash: string): TheoryTopic | null | undefined {
  const at = theoryTarget(hash);
  return at === undefined ? undefined : at ? at.topic : null;
}

/** A topic named in a session file, if it is one. */
export const sessionTopic = (s: string | undefined): TheoryTopic | null => (s && isTopic(s) ? s : null);

const here = () => `${window.location.pathname}${window.location.search}`;
const setHash = (hash: string) => {
  const url = `${here()}${hash}`;
  if (`${here()}${window.location.hash}` !== url) window.history.replaceState(window.history.state, '', url);
};
const topicHash = (topic: TheoryTopic | null, part: string | null = null) => (topic ? `#${THEORY_ID}-${topic}${part ? `-${part}` : ''}` : THEORY_HASH);
const VIEW = '[data-testid=inl-theory-view]';
const inDialog = (e: Event) => e.target instanceof Element && !!e.target.closest('[role=dialog], [aria-modal=true]');
const ANALYSER_TAB = '[data-testid=inl-ws-analyser]';

type How = 'tab' | 'link' | 'hash' | 'session' | 'key';

/** Next.js' router (pages), as its client exposes it on `window.next`: read there, so this first-load module does not
 *  import next/router (B-JS, D56). */
const nextRouter = () => (window as unknown as { next?: { router?: { beforePopState(cb: () => boolean): void } } }).next?.router;

export function useTheoryTab(): TheoryTabState {
  const [ws, setWs] = useState<InlWorkspace>('analyser');
  const [at, setAt] = useState<TheoryAt>({ topic: null, part: null, seq: 0, focus: false });
  const [ex, setEx] = useState<ExportAt>({ seq: 0, focus: false });
  const opener = useRef<HTMLElement | null>(null);
  // The entry pushed by a link in this document (Back returns through it), and how the coming return was asked for.
  const pushed = useRef(false);
  const closing = useRef<'tab' | 'key' | null>(null);
  // After a return: the element to focus once the analyser is back (null: leave the focus where it is).
  const focusBack = useRef<HTMLElement | 'tab' | null>(null);

  const open = useCallback((topic: TheoryTopic | null, how: How, from?: HTMLElement | null, part: string | null = null) => {
    const was = shown;
    shown = true;
    exShown = false;
    shownTopic = topic;
    shownPart = topic ? part : null;
    if (!was) {
      // A link's opener gets the focus back; the tabs, a hash and a session leave it to the Analyser tab.
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const src = how === 'link' ? from ?? active : null;
      opener.current = src && !src.closest(VIEW) ? src : null;
    }
    setAt((a) => ({ topic, part: shownPart, seq: a.seq + 1, focus: how !== 'tab' }));
    setWs('theory');
    if (how === 'link' && !was) {
      window.history.pushState({ ...(window.history.state ?? {}), inlTheory: true }, '', `${here()}${topicHash(topic, shownPart)}`);
      pushed.current = true;
    } else if (how !== 'hash') setHash(topicHash(topic, shownPart));
  }, []);

  /** E5a: the Export tab (from the analyser or the theory; a theory entry pushed by a link is left as it is: its hash
   *  replaced, so Back from it returns to the analyser). */
  const openExport = useCallback((how: How) => {
    if (!exShown) {
      shown = false;
      shownTopic = null;
      shownPart = null;
      pushed.current = false;
      opener.current = null;
      exShown = true;
    }
    setEx((a) => ({ seq: a.seq + 1, focus: how !== 'tab' }));
    setWs('export');
    if (how !== 'hash') setHash(EXPORT_HASH);
  }, []);

  /** Back to the analyser; through the pushed entry when it is the current one, so Back and the tabs agree. */
  const close = useCallback((how: 'tab' | 'key' | 'pop') => {
    if (exShown) {
      exShown = false;
      if (how !== 'pop') setHash('');
      focusBack.current = how === 'tab' ? null : 'tab';
      setWs('analyser');
      return;
    }
    if (!shown) return;
    if (how !== 'pop' && pushed.current && (window.history.state as { inlTheory?: boolean } | null)?.inlTheory) {
      closing.current = how;
      window.history.back();
      return;
    }
    const by = how === 'pop' ? closing.current ?? 'pop' : how;
    closing.current = null;
    shown = false;
    shownTopic = null;
    shownPart = null;
    pushed.current = false;
    if (how !== 'pop') setHash('');
    // The Analyser tab keeps the focus when the tabs opened Theory; a link's opener gets it back every way.
    focusBack.current = by === 'tab' ? opener.current : opener.current ?? 'tab';
    opener.current = null;
    setWs('analyser');
  }, []);

  // The focus back once the analyser is shown again (its `inert` gone).
  useEffect(() => {
    if (ws !== 'analyser') return;
    const back = focusBack.current;
    focusBack.current = null;
    if (!back) return;
    const el = back !== 'tab' && back.isConnected && back.getClientRects().length ? back : document.querySelector<HTMLElement>(ANALYSER_TAB);
    el?.focus({ preventScroll: true });
  }, [ws]);

  useEffect(() => {
    const fromHash = () => {
      const to = theoryTarget(window.location.hash);
      if (window.location.hash === EXPORT_HASH) {
        if (!exShown) openExport('hash');
      } else if (to !== undefined) {
        if (!shown || (to?.topic ?? null) !== shownTopic || (to?.part ?? null) !== shownPart) open(to?.topic ?? null, 'hash', null, to?.part ?? null);
        pushed.current = pushed.current || !!(window.history.state as { inlTheory?: boolean } | null)?.inlTheory;
      } else if (shown || exShown) close('pop');
    };
    fromHash();
    // A theory entry from before a reload belongs to the old document: Back through it would load the page again.
    pushed.current = false;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.<HTMLAnchorElement>(`a[href^="#${THEORY_ID}"], a[href="${THEORY_HASH}"]`);
      const to = link ? theoryTarget(link.getAttribute('href') ?? '') : undefined;
      if (!link || to === undefined) return;
      event.preventDefault();
      open(to?.topic ?? null, 'link', link, to?.part ?? null);
    };
    const onKey = (e: KeyboardEvent) => {
      // E5a: Ctrl+E opens the Export tab from anywhere but a dialog (Edge's own Ctrl+E is the address bar's search).
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'e' && !e.defaultPrevented && !inDialog(e)) {
        e.preventDefault();
        openExport('key');
        return;
      }
      if (!shown || e.key !== 'Escape' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tgt = e.target instanceof Element ? e.target : null;
      if (tgt?.closest('input, textarea, select, [contenteditable=true], [role=dialog], [aria-modal=true]')) return;
      e.preventDefault();
      close('key');
    };
    // Next.js' router leaves alone a Back or Forward into or out of the theory (the same page): left to it, it would
    // route to the page again and later replace the history entry, which can drop an entry pushed in between.
    nextRouter()?.beforePopState(() => !(shown || exShown || theoryHash(window.location.hash) !== undefined || window.location.hash === EXPORT_HASH));
    document.addEventListener('click', onClick);
    window.addEventListener('hashchange', fromHash);
    window.addEventListener('popstate', fromHash);
    window.addEventListener('keydown', onKey);
    return () => {
      nextRouter()?.beforePopState(() => true);
      document.removeEventListener('click', onClick);
      window.removeEventListener('hashchange', fromHash);
      window.removeEventListener('popstate', fromHash);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, openExport, close]);

  const select = useCallback((w: InlWorkspace) => (w === 'theory' ? open(null, 'tab') : w === 'export' ? openExport('tab') : close('tab')), [open, openExport, close]);
  const show = useCallback((topic: TheoryTopic | null, from?: HTMLElement | null, part?: string | null) => open(topic, 'link', from, part ?? null), [open]);
  const restore = useCallback((topic: TheoryTopic | null) => open(topic, 'session'), [open]);
  const back = useCallback(() => close('key'), [close]);
  const showExport = useCallback(() => openExport('session'), [openExport]);

  return { ws, at, ex, select, show, restore, back, showExport };
}
