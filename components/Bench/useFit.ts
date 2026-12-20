// Instrument control: the cards and the bench view's fronts fitted to the stage's height (BL568, the owner's answers
// of 2026-12-18). A card is sized in `cqw`, so a wide card is a tall card; with one or two in a row they were taller
// than a laptop's screen. Here the row's widest card width is capped so that the tallest card of the first row is seen
// whole (Fit, the default), or scaled from that width by the tool's zoom. The cap is the grid's `--bn-card-w`, set on
// the element directly (no React state, so a reading never renders for it); the columns are state, as before.
//
// When: the stage resized (the window, the inspector, the bars), the instruments' order changed, or `key` changed:
// what the visitor chose about the cards (size, look, pins, strips, turns), the instruments, an instrument connected
// for the first time; and a card resized within `SETTLE_MS` of a change of `key` (what such a change brings in a moment
// later: Detailed's figures, a first reading, the page's fonts). Not when a card's height changes by itself later: a
// link's words that come and go (a lost link, a pause) must not move the buttons (BL550), so they may make the card
// taller for that while. Each asks for one run in the next animation frame; a run lays the first row out at a few widths in that one
// frame (lib/bench/view/fit.ts: one measurement when the widest card fits, three or four when not) and leaves the
// width it found, so the frame painted is the settled one. A run that finds what is set changes nothing and nothing
// observed resizes: no loop.

import { useEffect, useRef, useState } from 'react';
import { columnsFor, fitWidth, shareOf, zoomedWidth } from '../../lib/bench/view/fit';

/** Under this width the stylesheet stands everything in one column (a phone): no fit, as before BL568. */
const NARROW = '(max-width: 759px)';
/** What is kept clear under the first row's tallest card, in the stage's bottom padding (its shadow). */
const FIT_MARGIN = 4;
/** How long after a change of `key` a card's own resize still takes the fit again. */
const SETTLE_MS = 3000;

export interface FitOptions {
  /** The stage's scroller: its visible height is the room. */
  scroller: HTMLElement | null;
  /** The grid of cards or fronts; its children are the row's items. */
  grid: HTMLElement | null;
  count: number;
  /** The columns as before BL568: as many as fit at `least` px (cards); or fixed (the bench view's densities). */
  least: number;
  fixedCols: number | null;
  /** Fit's narrowest item: a card's content must stay readable. */
  lo: number;
  /** The widest item, as before BL568 (a card 720 px, Compact 260 px, a front in One 1080 px). */
  most: number;
  gap: number;
  /** Percent of the fitted width; null is Fit. */
  zoom: number | null;
  /** Off (the bench view's One at a time): no cap. */
  on: boolean;
  /** The items' order: which are in the first row. */
  order: string;
  /** Changes whenever what the items show may change their height: the visitor's choices about them, and which have
   * connected; for `SETTLE_MS` after it (and after the first run) an item's own resize takes the fit again. */
  key: string;
}

/** Fits the grid's items to the stage and returns how many go in a row. */
export function useFit(o: FitOptions): number {
  const [cols, setCols] = useState(Math.max(1, Math.min(o.count, 4)));
  const { scroller, grid, count, least, fixedCols, lo, most, gap, zoom, on, order, key } = o;
  const settled = useRef<{ key: string; grid: HTMLElement | null } | null>(null);
  useEffect(() => {
    if (scroller === null || typeof ResizeObserver === 'undefined') return undefined;
    const narrow = window.matchMedia(NARROW);
    let frame = 0;
    const run = (): void => {
      frame = 0;
      const st = getComputedStyle(scroller);
      const roomW = scroller.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      const colsFit = fixedCols !== null ? fixedCols : columnsFor(count, roomW, least, gap);
      const items = grid === null ? [] : (Array.from(grid.children).slice(0, colsFit).filter((e) => e instanceof HTMLElement) as HTMLElement[]);
      if (!on || grid === null || items.length === 0 || narrow.matches || roomW <= 0) {
        if (grid !== null && grid.style.getPropertyValue('--bn-card-w') !== '') grid.style.removeProperty('--bn-card-w');
        if (fixedCols === null) setCols(colsFit);
        return;
      }
      const hi = Math.floor(Math.min(most, shareOf(roomW, colsFit, gap)));
      const low = Math.min(lo, hi);
      const keepTop = scroller.scrollTop;
      // From the layout, not the boxes on screen: an item moved by a drag or by the animation after one is
      // translated, and must not count as lower or taller than it stands.
      const first = items[0];
      const top = first.offsetParent === scroller ? first.offsetTop : first.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroller.clientTop + scroller.scrollTop;
      const room = scroller.clientHeight - FIT_MARGIN - top;
      // Laid out with Fit's columns, each item at its own height (not stretched to its row's).
      const wasCols = grid.style.getPropertyValue('--cols');
      grid.style.setProperty('--cols', String(colsFit));
      grid.style.alignItems = 'start';
      const fit = fitWidth((w) => {
        grid.style.setProperty('--bn-card-w', `${w}px`);
        let h = 0;
        for (const it of items) h = Math.max(h, it.offsetHeight);
        return { w: first.offsetWidth, h };
      }, room, low, hi);
      grid.style.alignItems = '';
      if (wasCols === '') grid.style.removeProperty('--cols');
      else grid.style.setProperty('--cols', wasCols);
      const width = zoomedWidth(fit, zoom, Math.min(lo, roomW), roomW);
      // Fit that needs no cap leaves the layout as it was before BL568 (the stylesheet's widest card).
      const next = zoom === null && fit >= hi ? '' : `${width}px`;
      if (next === '') grid.style.removeProperty('--bn-card-w');
      else grid.style.setProperty('--bn-card-w', next);
      if (scroller.scrollTop !== keepTop) scroller.scrollTop = keepTop;
      if (fixedCols === null) setCols(zoom === null ? colsFit : columnsFor(count, roomW, width, gap));
    };
    const ask = (): void => {
      if (frame === 0) frame = requestAnimationFrame(run);
    };
    const watch = new ResizeObserver(ask);
    watch.observe(scroller);
    // A new order only moves items that have their heights already; new items or choices may bring new heights.
    const last = settled.current;
    const settle = last === null || last.key !== key || last.grid !== grid ? performance.now() + SETTLE_MS : 0;
    settled.current = { key, grid };
    const items = new ResizeObserver(() => {
      if (performance.now() < settle) ask();
      else items.disconnect();
    });
    if (grid !== null) for (const c of Array.from(grid.children)) items.observe(c);
    narrow.addEventListener('change', ask);
    ask();
    // Text is measured again once the page's own fonts are in.
    let live = true;
    if (document.fonts !== undefined) void document.fonts.ready.then(() => { if (live) ask(); });
    return () => {
      live = false;
      if (frame !== 0) cancelAnimationFrame(frame);
      watch.disconnect();
      items.disconnect();
      narrow.removeEventListener('change', ask);
    };
  }, [scroller, grid, count, least, fixedCols, lo, most, gap, zoom, on, order, key]);
  return cols;
}

/** How many of these instruments have been connected since the view mounted: it only grows, so a card's first
 * readings take the fit again and a lost link (its words box) does not. */
export function useConnectedEver(instruments: ReadonlyArray<{ readonly key: string; readonly status: string }>): number {
  const seen = useRef<Set<string>>(new Set());
  for (const i of instruments) if (i.status === 'connected') seen.current.add(i.key);
  return seen.current.size;
}
