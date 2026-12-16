// U3c: a measurement chip opens its row (in Results or the dock's Cursors tab), scrolls to it and flashes it. The row
// may render a moment after the pane or tab opens, so it is looked for until `ms` and scrolled to again once laid out; with reduced motion it is scrolled
// to without the flash (`data-flash="still"`). `data-flash="1"` marks a running flash for the harness.
import r from '../../styles/FftPanels.module.css';

const FLASH_MS = 1200;

function flash(el: HTMLElement): void {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Again once the pane or tab that just opened has its size (its scroll may be set back as it lays out).
  const scroll = () => el.isConnected && el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  scroll();
  requestAnimationFrame(() => requestAnimationFrame(scroll));
  window.setTimeout(scroll, 250);
  el.classList.remove(r.flash);
  if (!reduce) {
    void el.offsetWidth; // restart the animation on a second click
    el.classList.add(r.flash);
  }
  el.dataset.flash = reduce ? 'still' : '1';
  const stamp = String(performance.now());
  el.dataset.flashAt = stamp;
  window.setTimeout(() => {
    if (el.dataset.flashAt !== stamp) return;
    el.classList.remove(r.flash);
    delete el.dataset.flash;
  }, FLASH_MS);
}

/** Flashes the element `find` gives, looking for it each frame for up to `ms` (false when it never came). */
export function flashWhen(find: () => HTMLElement | null, ms = 1500): Promise<boolean> {
  const t0 = performance.now();
  return new Promise((resolve) => {
    const look = () => {
      const el = find();
      if (el && el.getClientRects().length > 0) {
        flash(el);
        resolve(true);
      } else if (performance.now() - t0 > ms) resolve(false);
      else requestAnimationFrame(look);
    };
    look();
  });
}
