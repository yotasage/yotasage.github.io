// U6b-1 (P37, ux.md §9): the plot's polite live region. It says the cursors' line of the status line (A, B and what
// lies between them) or, when only the hover changed, the hover readout, at most once a second: a trailing timer, so
// the last value is always said. Both are written by their own code outside this hook (the hover by direct DOM writes,
// ./usePlotHover; the cursors' line by ./CursorReadout), so this only watches the status line's readout place with a
// MutationObserver and writes `textContent`; a hover frame costs one record and a time comparison, never a React
// render. Nothing is said on load, nor the hover's idle hint, nor a cursor line while it is hidden.
import { useEffect, type RefObject } from 'react';

/** The shortest gap between two announcements. */
export const LIVE_GAP_MS = 1000;

const CURSORS = '[data-testid=fft-status-cursors]';
const HOVER = '[data-testid=fft-readout]';

export function usePlotLive(live: RefObject<HTMLElement | null>, place: HTMLElement | null, idleHint: string): void {
  useEffect(() => {
    const el = live.current;
    if (!el || !place) return;
    let last = -Infinity;
    let timer = 0;
    let from: 'cursor' | 'hover' | null = null;
    const say = () => {
      timer = 0;
      const src = from;
      from = null;
      let text = '';
      if (src === 'cursor') {
        const c = place.querySelector<HTMLElement>(CURSORS);
        text = c && !c.hidden ? (c.textContent ?? '').trim() : '';
      } else if (src === 'hover') {
        text = (place.querySelector<HTMLElement>(HOVER)?.textContent ?? '').trim();
        if (text === idleHint) text = '';
      }
      if (!text || text === el.textContent) return;
      el.textContent = text;
      last = performance.now();
    };
    const obs = new MutationObserver((records) => {
      for (const r of records) {
        const n = r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement;
        if (n?.closest(CURSORS)) from = 'cursor';
        else if (n?.closest(HOVER) && from !== 'cursor') from = 'hover';
      }
      if (!from || timer) return;
      timer = window.setTimeout(say, Math.max(0, last + LIVE_GAP_MS - performance.now()));
    });
    obs.observe(place, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    return () => {
      obs.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, [live, place, idleHint]);
}
