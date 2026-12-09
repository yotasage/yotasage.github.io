/**
 * H2a (D40, D42, D45, D46; notes-H0.md §1, §5, §7): the headline strip, the stage's first row on every tab and at every
 * width (`inl-headline`, `data-preset`, `data-source`), a `lazyPart` of its own (HeadlineSlot.tsx holds its place).
 * Each tile (`inl-head-tile`, `data-fig`) is a view of one rail row of the shown source (lib/inl/headline/view.ts): the
 * label, the row's value with its leading number in large type, one sub-line in words (the button's name reads the
 * three, axe's label-content rule), the whole in its title; a press opens the Results rail
 * (the overlay or the phone's sheet when closed), unfolds More figures when the row is there, scrolls the rail to the
 * row, flashes it (`data-flash`) and gives it the focus. A figure the source has not is "—" with its reason, no button.
 * The tiles share one row; when they do not fit it scrolls sideways with a fade on the side that has more (a phone
 * swipes it, one snap per tile), values never cut, labels and sub-lines end in an ellipsis with the whole in the title.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import '../../lib/ui/i18nRegister/inlHeadView';
import { useI18n } from '../../lib/ui/i18n';
import type { Limits } from '../../lib/inl/noise';
import { presetOf, type HeadDoc, type SourceKind } from '../../lib/inl/headline/config';
import { DASH, shownTiles, stripView, type TileView } from '../../lib/inl/headline/view';
import type { RailTile } from './railRows';
import h from '../../styles/InlHeadline.module.css';

/** The shown source as the rail draws it. */
export interface HeadInput {
  kind: SourceKind;
  /** The source's id (`pair`, a log's or an ADC log's). */
  id: string;
  name: string;
  tiles: readonly RailTile[];
  limits: Limits;
}

const FLASH_MS = 1600;
let flashTimer = 0;

/** The nearest ancestor that scrolls vertically. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}

/** Opens the row a tile points at in the shown source's group: More figures first when it is folded there, then the
 *  row scrolled into its panel (never the page), flashed and focused. Waits up to about 1 s for the rail to show it. */
function openRow(v: TileView): void {
  if (!v.home) return;
  const key = v.home;
  let tries = 0;
  const step = () => {
    const group = document.querySelector<HTMLElement>('[data-testid=inl-rail] section[data-shown]');
    if (group && v.folded) {
      const more = group.querySelector<HTMLDetailsElement>('[data-testid=inl-rail-more]');
      if (more && !more.open) more.open = true;
    }
    const row = group ? [...group.querySelectorAll<HTMLElement>('div[data-k]')].find((e) => e.dataset.k === key) : undefined;
    if (!row || !row.getClientRects().length) {
      if (tries++ < 60) requestAnimationFrame(step);
      return;
    }
    const box = scroller(row);
    if (box) {
      const r = row.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - (b.height - r.height) / 2;
    }
    for (const e of document.querySelectorAll('[data-flash]')) e.removeAttribute('data-flash');
    // Restarted when the same row is flashed again.
    void row.offsetWidth;
    row.setAttribute('data-flash', '');
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => row.removeAttribute('data-flash'), FLASH_MS);
    const go = row.querySelector<HTMLElement>('[data-testid=inl-rail-go]');
    if (go) go.focus({ preventScroll: true });
    else {
      row.tabIndex = -1;
      row.focus({ preventScroll: true });
    }
  };
  requestAnimationFrame(step);
}

function Tile({ v, onOpen }: { v: TileView; onOpen(v: TileView): void }) {
  const sub = v.limit ?? v.sub;
  if (v.value === null) {
    return (
      <div className={h.tile} data-testid="inl-head-tile" data-fig={v.fig} data-dash="" title={`${v.label}: ${v.reason ?? ''}`}>
        <span className={h.label} title={v.label}>{v.label}</span>
        <span className={h.value} data-testid="inl-head-value">
          <span className={h.big}>{DASH}</span>
        </span>
        <span className={h.sub} data-testid="inl-head-why" title={v.reason ?? undefined}>{v.reason}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      className={h.tile}
      data-testid="inl-head-tile"
      data-fig={v.fig}
      data-home={v.home ?? undefined}
      data-folded={v.folded ? '' : undefined}
      data-unit={v.unit ?? undefined}
      data-state={v.state ?? undefined}
      title={sub ? `${v.label}: ${v.value} · ${sub}` : `${v.label}: ${v.value}`}
      onClick={() => onOpen(v)}
    >
      <span className={h.label} title={v.label}>{v.label}</span>
      <span className={h.value} data-testid="inl-head-value">
        <span className={h.big}>{v.big}</span>
        {v.rest && <span className={h.rest}>{v.rest}</span>}
      </span>
      <span className={h.sub} title={sub || undefined}>{sub}</span>
    </button>
  );
}

export default function HeadlineStrip({ doc, input, phone, openRail }: { doc: HeadDoc; input: HeadInput; phone: boolean; openRail(): void }) {
  const { t } = useI18n();
  const shown = shownTiles(doc, input.kind);
  const views = stripView(t, { kind: input.kind, tiles: input.tiles, limits: input.limits, name: input.name }, shown);
  const rowRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState('');
  const measure = useCallback(() => {
    const r = rowRef.current;
    if (!r) return;
    const m = [r.scrollLeft > 1 ? 'start' : '', r.scrollLeft + r.clientWidth < r.scrollWidth - 1 ? 'end' : ''].filter(Boolean).join(' ');
    setMore((o) => (o === m ? o : m));
  }, []);
  useEffect(() => {
    const r = rowRef.current;
    if (!r) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(r);
    for (const c of r.children) ro.observe(c);
    return () => ro.disconnect();
  }, [measure, views.length]);
  useEffect(measure);
  const onOpen = (v: TileView) => {
    openRail();
    openRow(v);
  };
  return (
    <section
      className={h.strip}
      role="region"
      aria-label={t('inl.head.region', { name: input.name })}
      data-testid="inl-headline"
      data-preset={presetOf(shown.tiles)}
      data-source={input.id}
      data-kind={input.kind}
      data-phone={phone ? '' : undefined}
      data-more={more || undefined}
    >
      <div className={h.row} ref={rowRef} onScroll={measure}>
        {views.map((v) => <Tile key={v.fig} v={v} onOpen={onOpen} />)}
      </div>
      {more.includes('end') && (
        <span className={h.moreHint} aria-hidden="true" title={t('inl.head.moreHint')} data-testid="inl-headline-more">
          ›
        </span>
      )}
    </section>
  );
}
