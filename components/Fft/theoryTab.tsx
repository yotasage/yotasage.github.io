// FFT U7 (owner's D40, amends D22; design.md §3 "Theory"): the Theory is a tab in the title bar, "Analyzer · Theory" by
// the site's PillTabs (unchanged, as ToolHeader uses it), and a full-width view of the page under the title bar (on a
// phone under the top bar, whose tabs stay). The analyzer stays laid out under the view, hidden and inert (FftShell's
// `away`): never `display: none`, so its canvases are never measured at size 0 and nothing redraws on the way back; its
// page keys are off (fftStore's `keysOff`) and nothing in it changes, so the worker is sent nothing. Ways in: the tab,
// `#theory` and a metric's part `#fft-theory-m-<id>` (on load and on a hash change), each metric's "i", and a session
// saved on the tab. Ways out: the Analyzer tab, Escape and "Back to the analyzer", each giving the focus back to what
// had it before (the "i"; else the Analyzer tab). While it shows, the address names it (#theory or the part) and the
// session's `ui.workspace` is 'theory', so a reload comes back to it. This file is the first load's part (the state,
// the ways in and out, the tabs); the view (./TheoryView.tsx, with ./TheoryPanel.tsx) loads on first use (./lazy.tsx).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FftStore } from '../../lib/fft/state/store';
import { useI18n } from '../../lib/ui/i18n';
import shell from '../../styles/FftShell.module.css';
import PillTabs from '../UI/PillTabs';
import { setKeysAway } from './fftStore';

export type Workspace = 'analyzer' | 'theory';
/** The Theory shown: the metric whose part is in view (or null, the top) and a count that changes on every opening. */
export type TheoryAt = { at: string | null; nonce: number };

/** The element id of a metric's part in the Theory, also its link anchor (`#fft-theory-m-<id>`). */
export const theoryPartId = (metricId: string) => `fft-theory-m-${metricId}`;
const PART = /^#fft-theory-m-([\w.-]{1,40})$/;

/** What an address's hash asks for: `#theory` the top (null), `#fft-theory-m-<id>` that metric's part; else undefined. */
export function theoryAt(hash: string): string | null | undefined {
  if (hash === '#theory') return null;
  return PART.exec(hash)?.[1];
}

function setHash(hash: string): void {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${search}${hash}`);
}

/**
 * The Theory tab's state and its ways in and out. `open(at, opener)`: `opener` is what gets the focus back (an "i"), or
 * undefined to keep the one already noted (a hash change while it shows). `onOpenTheory`: a session or an old link
 * that asks for it at the start (nothing once the address or the visitor has chosen, so an address's part is kept and
 * a session read after the visitor left it does not bring it back).
 */
export function useTheoryTab(store: FftStore) {
  const [theory, setTheory] = useState<TheoryAt | null>(null);
  const shown = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const count = useRef(0);
  const focusBack = useRef(false);
  // Once the visitor or the address has chosen (opened or left it), a session restored later does not open it again.
  const chosen = useRef(false);
  const open = useCallback((at: string | null, from?: HTMLElement | null) => {
    chosen.current = true;
    if (from !== undefined) opener.current = from;
    shown.current = true;
    setTheory({ at, nonce: ++count.current });
    store.dispatch({ type: 'ui', patch: { workspace: 'theory' } });
    setHash(at === null ? '#theory' : `#${theoryPartId(at)}`);
  }, [store]);
  const close = useCallback(() => {
    if (!shown.current) return;
    chosen.current = true;
    shown.current = false;
    focusBack.current = true;
    setTheory(null);
    store.dispatch({ type: 'ui', patch: { workspace: 'analyzer' } });
    if (window.location.hash) setHash('');
  }, [store]);
  const onOpenTheory = useCallback(() => {
    if (!chosen.current) open(null, null);
  }, [open]);
  const onTab = useCallback((ws: Workspace) => (ws === 'theory' ? open(null, null) : close()), [open, close]);

  // Before paint: the keys follow the view, and on the way back the focus goes where it was (the analyzer is no
  // longer inert by then: the shell's attributes are in the same commit).
  useLayoutEffect(() => {
    setKeysAway(theory !== null);
    if (theory || !focusBack.current) return;
    focusBack.current = false;
    const o = opener.current;
    opener.current = null;
    const to = o?.isConnected && o.getClientRects().length ? o : document.getElementById('fft-ws-tab-analyzer');
    to?.focus({ preventScroll: !!o });
  }, [theory]);

  // The session keeps the tab while it shows: a restored session or link replaces the store's ui, so it is put right.
  useEffect(() => store.subscribe(() => {
    const want = shown.current ? 'theory' : 'analyzer';
    if (store.getState().ui.workspace !== want) store.dispatch({ type: 'ui', patch: { workspace: want } });
  }), [store]);

  // `#theory` and a part's id, on load and when a link in the page changes the hash.
  useEffect(() => {
    const fromHash = () => {
      const at = theoryAt(window.location.hash);
      if (at !== undefined) open(at);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [open]);

  // Escape goes back, except inside a dialog, menu or list that has its own Escape (the site's palette, settings).
  const isShown = theory !== null;
  useEffect(() => {
    if (!isShown) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if ((e.target as Element | null)?.closest?.('[role=dialog], [aria-modal=true], [role=menu], [role=listbox]')) return;
      e.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isShown, close]);

  return { theory, open, close, onOpenTheory, onTab };
}

/** "Analyzer · Theory": the site's PillTabs (ids `fft-ws-tab-<id>`, panels `fft-ws-panel-<id>`), small to fit the
 *  studio's 36 px title bar; on a phone the top bar holds them. */
export function WorkspaceTabs({ theory, onTab }: { theory: boolean; onTab: (ws: Workspace) => void }) {
  const { t } = useI18n();
  const items = [
    { id: 'analyzer' as const, label: t('fft.ws.analyzer') },
    { id: 'theory' as const, label: t('fft.ws.theory') },
  ];
  return (
    <div className={shell.wsTabs} data-testid="fft-ws-tabs">
      <PillTabs<Workspace>
        items={items}
        value={theory ? 'theory' : 'analyzer'}
        onChange={onTab}
        ariaLabel={t('header.workspaceNav')}
        size="sm"
        idPrefix="fft-ws"
        tabProps={(id) => ({ 'data-testid': `fft-ws-tab-${id}` })}
      />
    </div>
  );
}
