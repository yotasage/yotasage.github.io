// W4 (R41, D680–D689): the values strip's meter view, as the FFT tool's and the INL & DNL analyser's (the studio tools
// look and work as one): the strip's tiles lifted over the whole stage in a grid, in the largest type that lets every
// tile's widest value fit (FFT's meterLayout, moved unchanged to lib/studio/meterLayout.ts, D684). A lazy part
// (components/Serial/lazy.tsx), with its words (lib/ui/i18nRegister/serialMeter.ts) and styles
// (styles/SerialMeter.module.css), so the first load carries only the strip's ▣ and the state
// (lib/serial/page/tileMeter.ts).
//
// The tiles are the strip's own `Tile` buttons, handed in as children: the TileBoard binds one frame per tile id and
// paints it outside React, so the cards stay live with no second drawing; the meter's styles restyle them by their
// `data-testid` and `data-f` parts. What the stage shows after the strip (the find and filter bars, the terminal, the
// send bar, the macro row, the start page) stays mounted and laid out under the meter, hidden (`.host ~ *`), so ports
// go on reading, loggers on writing, and the terminal's scroll and selection are as they were when it closes.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { meterLayout, unitBelow } from '../../lib/studio/meterLayout';
import type { StripTileSpec } from '../../lib/serial/page/tiles';
import { shownPort } from '../../lib/serial/simPorts';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialMeter';
import m from '../../styles/SerialMeter.module.css';
import type { Values } from './useValues';

/** Where Escape is not the meter's: typing, or a dialog, menu or list with the focus (FFT's and INL's rule). */
const OWN_KEYS = 'input, textarea, select, [contenteditable=""], [contenteditable=true], [role=dialog], [role=menu], [role=listbox], [aria-modal=true]';

/** The port a tile shows, by the name the page gives it (W2: SCOM1 for the lab board); a counter of a real port has
 * only its source id, so it names none (its own title says which). */
const portOf = (x: StripTileSpec): string | null =>
  x.kind === 'value' ? shownPort(x.port, x.portName) : x.source.startsWith('dev-') ? shownPort(`device:${x.source.slice(4)}`, '') : null;

/** The tile parts' widest texts so far: the board keeps them as `min-width` in `ch` (W1, D651), so the grid never moves
 * as a value flickers between lengths (D684). */
function widths(el: HTMLElement): { main: string; unit: string } {
  const val = el.querySelector<HTMLElement>('[data-f=value]');
  const unit = el.querySelector<HTMLElement>('[data-f=unit]');
  const n = Math.max(parseFloat(val?.style.minWidth ?? '') || 0, val?.textContent?.length ?? 0, 1);
  const u = Math.max(parseFloat(unit?.style.minWidth ?? '') || 0, unit?.textContent?.length ?? 0);
  return { main: '0'.repeat(Math.min(20, n)), unit: 'u'.repeat(Math.min(20, u)) };
}

export default function TileMeter({ t, v, list, children }: { t: TFunc; v: Values; list: readonly StripTileSpec[]; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const ports = [...new Set(list.map(portOf).filter((p): p is string => !!p))];
  const multi = ports.length > 1;
  const head = ports.length === 0 ? t('serialMeter.title') : `${t('serialMeter.title')} · ${multi ? t('serialMeter.ports', { n: ports.length }) : ports[0]}`;
  // the small lines under every card's value (as the strip shows them): the age or the note, the window's statistics,
  // and the sparkline at two lines' height
  const shows = (x: StripTileSpec) => (x.kind === 'value' ? x.hide ?? [] : ['min', 'max', 'mean', 'spark']);
  const lines = 1 + (list.some((x) => x.kind === 'value' && shows(x).length < 3) ? 1 : 0) + (list.some((x) => !shows(x).includes('spark')) ? 2 : 0);

  const lay = useRef<() => void>(() => undefined);
  lay.current = () => {
    const b = box.current;
    const g = grid.current;
    const sec = b?.parentElement;
    if (!b || !g || !sec) return;
    // the strip's own place (empty now) is where the meter starts: a session's note or review above it stays in view
    b.style.top = `${sec.offsetTop}px`;
    const tiles = [...g.querySelectorAll<HTMLElement>('[data-testid=serial-tile]')];
    let stats = 0;
    const sizes = tiles.map((el) => {
      const w = widths(el);
      el.querySelector('[data-f=unit]')?.toggleAttribute('data-below', unitBelow(w.unit));
      // with tiles of several ports, each card's age line names its port (D686)
      const spec = list.find((x) => x.id === el.dataset.id);
      const age = el.querySelector('[data-f=age]');
      const p = multi && spec ? portOf(spec) : null;
      if (p) age?.setAttribute('data-port', p);
      else age?.removeAttribute('data-port');
      // the statistics line in characters: its words and each value as wide as the value itself
      const parts = el.querySelectorAll('[data-f=min], [data-f=max], [data-f=mean]');
      if (parts.length) {
        let words = 0;
        for (const x of parts) words += (x.previousElementSibling?.textContent?.length ?? 0) + 2;
        stats = Math.max(stats, words + parts.length * w.main.length);
      }
      return w;
    });
    const W = g.clientWidth;
    if (W === 0 || g.clientHeight === 0) return;
    let f = meterLayout(W, g.clientHeight, sizes, lines);
    // D686: a statistics line wider than its card (long values: 25000000) wraps to a second line, so the type is fitted
    // with that line counted (Inter's tabular digits are about 0.62 em, the line at 0.26 of the value, never under 13 px)
    const card = (W - (f.cols - 1) * 8) / f.cols - 34;
    const wraps = stats > 0 && stats * 0.62 * Math.max(13, 0.26 * f.font) > card;
    if (wraps) f = meterLayout(W, g.clientHeight, sizes, lines + 1);
    b.toggleAttribute('data-wrap', wraps);
    const cols = String(f.cols);
    const mf = `${f.font}px`;
    if (b.style.getPropertyValue('--cols') !== cols) b.style.setProperty('--cols', cols);
    if (b.style.getPropertyValue('--mf') !== mf) b.style.setProperty('--mf', mf);
    b.dataset.cols = cols;
    b.dataset.mf = String(f.font);
  };

  // the strip's place takes the meter's class while it shows (what follows it in the stage is hidden under the meter)
  useLayoutEffect(() => {
    const sec = box.current?.parentElement;
    sec?.classList.add(m.host);
    return () => sec?.classList.remove(m.host);
  }, []);
  useLayoutEffect(() => lay.current());

  useEffect(() => {
    const g = grid.current;
    if (!g) return undefined;
    let frame = 0;
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        lay.current();
      });
    };
    const ro = new ResizeObserver(soon);
    ro.observe(g);
    // a value or unit that grew wider (the board writes its least width) fits the type again
    const mo = new MutationObserver((recs) => {
      if (recs.some((r) => r.target !== g)) soon();
    });
    mo.observe(g, { subtree: true, attributes: true, attributeFilter: ['style'] });
    // the focus goes to ▣ in its new place, unless something else on the page has it (D687)
    const a = document.activeElement;
    if (!a || a === document.body) box.current?.querySelector<HTMLElement>('[data-testid=serial-values-meter]')?.focus({ preventScroll: true });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  const vRef = useRef(v);
  vRef.current = v;
  const leave = useRef((focus: boolean) => {
    vRef.current.setMeter(false);
    if (focus) requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid=serial-values-meter]')?.focus({ preventScroll: true }));
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const b = box.current;
      if (!b || e.defaultPrevented || b.closest('[data-away]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      // the page's reading keys would open bars or move the terminal under the meter (D685): not while it shows
      if ((mod && !e.altKey && (key === 'f' || (key === 'b' && !e.shiftKey))) || (e.altKey && !mod && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))) {
        e.preventDefault();
        return;
      }
      if (e.key !== 'Escape') return;
      // Escape is the meter's from the stage or the page itself, not from the Inspector, a sheet, a dialog or a field
      const tg = e.target instanceof Element ? e.target : null;
      const stage = b.parentElement?.parentElement;
      if (tg && tg !== document.body && tg !== document.documentElement && !stage?.contains(tg)) return;
      if (tg?.closest(OWN_KEYS)) return;
      e.preventDefault();
      e.stopPropagation();
      leave.current(true);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div ref={box} className={m.meter} role="region" aria-label={t('serialMeter.region')} data-testid="serial-meter-view" data-multi={multi ? '' : undefined}>
      <div className={m.head}>
        <span className={m.name} title={head} data-testid="serial-meter-head">{head}</span>
        <button type="button" className={m.toggle} aria-pressed="true" aria-label={t('serialMeter.off')} title={t('serialMeter.off')} onClick={() => leave.current(true)} data-testid="serial-values-meter">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
        </button>
        <button type="button" className={m.back} title={t('serialMeter.backTitle')} onClick={() => leave.current(true)} data-testid="serial-meter-back">
          ← {t('serialMeter.back')}
        </button>
      </div>
      <ul ref={grid} className={m.grid} data-testid="serial-meter">{children}</ul>
    </div>
  );
}
