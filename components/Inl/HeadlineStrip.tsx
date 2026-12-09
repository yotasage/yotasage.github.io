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
 * H2b: each tile has a ⋮ (`inl-head-menu`, also its context menu) and the strip ends in Customize… (`inl-head-customize`,
 * its name says the preset); both open HeadlineEdit.tsx, a part of its own loaded on first use (D46). A tile with a
 * limit says Pass or Fail in words before the limit, in the studio's good and bad colours.
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import '../../lib/ui/i18nRegister/inlHeadView';
import { useI18n } from '../../lib/ui/i18n';
import type { Limits } from '../../lib/inl/noise';
import { autoHead, DEFAULT_HEAD, editHead, figOf, headUndoLabel, presetOf, type FigId, type HeadDoc, type HeadEdit, type SourceKind } from '../../lib/inl/headline/config';
import type { HeadWords } from '../../lib/inl/headline/config';
import { DASH, shownTiles, stripView, type TileView } from '../../lib/inl/headline/view';
import type { RailTile } from './railRows';
import { headTiles, setHeadFlags } from './headState';
import type { InlSession } from './useInlSession';
import type * as HeadEditModule from './HeadlineEdit';
import { part, PartLoading, usePart } from './lazyPart';
import h from '../../styles/InlHeadline.module.css';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
const EDIT = part('headEdit', () => import('./HeadlineEdit') as Promise<typeof HeadEditModule>);

/** An edit of the strip shown on a source kind. */
export type HeadEditFn = (e: HeadEdit, kind?: SourceKind) => void;

/** H2b (D43): an edit of the strip as one undo entry with `headUndoLabel`'s words (none when nothing changes); collapse
 *  and the meter view are views (headState.ts, no entry). A preset and the reference change the strip itself, any other
 *  edit the strip shown on `kind` (By source shows ADC static on an ADC log; an edit there keeps that strip). */
export function headEdit(x: InlSession, t: HeadWords, e: HeadEdit, kind: SourceKind = 'dac'): void {
  if (e.kind === 'collapse' || e.kind === 'meter') return setHeadFlags(e.kind === 'collapse' ? { collapsed: e.on } : { meter: e.on });
  const cur = headTiles(x.edit.head ?? DEFAULT_HEAD);
  const base = e.kind === 'preset' || e.kind === 'reference' ? cur : shownTiles(cur, kind);
  const next = editHead(base, e);
  const label = headUndoLabel(e, t);
  if (next !== base && label) x.commitWith(label, (c) => ({ ...c, head: next }));
}

/** H2b: a rail row's pin (`inl-pin-<fig>`, ResultsRail.tsx draws it once this chunk is there), pressed while its
 *  figure is on the strip shown for the kind; a press adds or removes it (one undo entry). */
export function Pin({ x, doc, k, kind }: { x: InlSession; doc: HeadDoc; k: string; kind: SourceKind }) {
  const { t } = useI18n();
  const fig = figOf(kind, k);
  if (!fig) return null;
  const on = shownTiles(doc, kind).tiles.some((q) => q.fig === fig);
  const what = t(`inl.head.fig.${fig}`);
  return (
    <button type="button" className={h.pin} aria-pressed={on} aria-label={t('inl.head.pin', { what })} title={on ? t('inl.head.unpin', { what }) : t('inl.head.pin', { what })} data-testid={`inl-pin-${fig}`}
      onClick={() => headEdit(x, t, on ? { kind: 'remove', fig } : { kind: 'add', fig }, kind)}>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5 1.5h6l-1 4 2.5 3h-9L6 5.5zM8 8.5v6" /></svg>
    </button>
  );
}

/** What is open: Customize… or a tile's menu, with the button that opened it (the focus goes back there). */
export type HeadOpen = { what: 'customize'; anchor: HTMLElement } | { what: 'menu'; fig: FigId; anchor: HTMLElement };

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

function Tile({ v, onOpen, onMenu, menuOpen }: { v: TileView; onOpen(v: TileView): void; onMenu(fig: FigId, anchor: HTMLElement): void; menuOpen: boolean }) {
  const { t } = useI18n();
  const sub = v.limit ?? v.sub;
  const btn = useRef<HTMLButtonElement>(null);
  const menu = (
    <button type="button" ref={btn} className={h.menuBtn} aria-label={t('inl.head.menu', { what: v.label })} title={t('inl.head.menu', { what: v.label })} aria-haspopup="menu" aria-expanded={menuOpen}
      data-testid="inl-head-menu" data-fig={v.fig} onClick={(e) => onMenu(v.fig, e.currentTarget)}>
      <svg viewBox="0 0 4 14" width="4" height="14" aria-hidden="true"><circle cx="2" cy="2" r="1.4" /><circle cx="2" cy="7" r="1.4" /><circle cx="2" cy="12" r="1.4" /></svg>
    </button>
  );
  const context = (e: MouseEvent) => {
    if (!btn.current) return;
    e.preventDefault();
    onMenu(v.fig, btn.current);
  };
  if (v.value === null) {
    return (
      <div className={h.cell} onContextMenu={context}>
        <div className={h.tile} data-testid="inl-head-tile" data-fig={v.fig} data-dash="" title={`${v.label}: ${v.reason ?? ''}`}>
          <span className={h.label} title={v.label}>{v.label}</span>
          <span className={h.value} data-testid="inl-head-value">
            <span className={h.big}>{DASH}</span>
          </span>
          <span className={h.sub} data-testid="inl-head-why" title={v.reason ?? undefined}>{v.reason}</span>
        </div>
        {menu}
      </div>
    );
  }
  const state = v.state ? t(`inl.head.state.${v.state}`) : null;
  const whole = state ? `${state} · ${sub}` : sub;
  return (
    <div className={h.cell} onContextMenu={context}>
      <button
        type="button"
        className={h.tile}
        data-testid="inl-head-tile"
        data-fig={v.fig}
        data-home={v.home ?? undefined}
        data-folded={v.folded ? '' : undefined}
        data-unit={v.unit ?? undefined}
        data-state={v.state ?? undefined}
        title={whole ? `${v.label}: ${v.value} · ${whole}` : `${v.label}: ${v.value}`}
        onClick={() => onOpen(v)}
      >
        <span className={h.label} title={v.label}>{v.label}</span>
        <span className={h.value} data-testid="inl-head-value">
          <span className={h.big}>{v.big}</span>
          {v.rest && <span className={h.rest}>{v.rest}</span>}
        </span>
        <span className={h.sub} title={whole || undefined} data-testid="inl-head-sub">
          {state && <span className={h.verdict} data-testid="inl-head-verdict">{state}</span>}
          {state && ' · '}
          {sub}
        </span>
      </button>
      {menu}
    </div>
  );
}

export default function HeadlineStrip({ x, doc, input, phone, openRail }: { x: InlSession; doc: HeadDoc; input: HeadInput; phone: boolean; openRail(): void }) {
  const { t } = useI18n();
  const edit: HeadEditFn = (e, kind) => headEdit(x, t, e, kind);
  const shown = shownTiles(doc, input.kind);
  const rows = { kind: input.kind, tiles: input.tiles, limits: input.limits, name: input.name };
  const views = stripView(t, rows, shown);
  const [open, setOpen] = useState<HeadOpen | null>(null);
  const ed = usePart(EDIT, open !== null);
  const preset = autoHead(doc) ? 'auto' : presetOf(doc.tiles);
  const close = useCallback((focus: boolean) => {
    setOpen((o) => {
      if (focus && o) {
        const back = o.anchor.isConnected ? o.anchor : document.querySelector<HTMLElement>('[data-testid=inl-head-customize]');
        requestAnimationFrame(() => back?.focus());
      }
      return null;
    });
  }, []);
  const toggle = (next: HeadOpen) => setOpen((o) => (o && o.what === next.what && (o.what === 'customize' || (next.what === 'menu' && o.fig === next.fig)) ? null : next));
  const Pop = ed.mod?.default;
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
        {views.map((v) => (
          <Tile key={v.fig} v={v} onOpen={onOpen} menuOpen={open?.what === 'menu' && open.fig === v.fig} onMenu={(fig, anchor) => toggle({ what: 'menu', fig, anchor })} />
        ))}
      </div>
      <button type="button" className={h.customize} aria-label={t('inl.head.customize', { preset: t(`inl.head.preset.${preset}`) })} title={t('inl.head.customize', { preset: t(`inl.head.preset.${preset}`) })}
        aria-haspopup="dialog" aria-expanded={open?.what === 'customize'} data-testid="inl-head-customize" data-preset={preset} onClick={(e) => toggle({ what: 'customize', anchor: e.currentTarget })}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 4h7M13 4h1M2 8h2M8 8h6M2 12h8M14 12h0" /><circle cx="11" cy="4" r="1.6" /><circle cx="6" cy="8" r="1.6" /><circle cx="12" cy="12" r="1.6" /></svg>
      </button>
      {open && !Pop && (
        <div className={h.loading}>
          <PartLoading name="headEdit" failed={ed.failed} />
        </div>
      )}
      {open && Pop && <Pop open={open} x={x} doc={doc} shown={shown} rows={rows} views={views} preset={preset} edit={edit} close={close} />}
      {more.includes('end') && (
        <span className={h.moreHint} aria-hidden="true" title={t('inl.head.moreHint')} data-testid="inl-headline-more">
          ›
        </span>
      )}
    </section>
  );
}
