/**
 * H2a (D40, D42, D45, D46; notes-H0.md §1, §5, §7): the headline strip, the stage's first row on every tab and at every
 * width (`inl-headline`, `data-preset`, `data-source`), a `lazyPart` of its own (HeadlineSlot.tsx holds its place).
 * Each tile (`inl-head-tile`, `data-fig`) is a view of one rail row of the shown source (lib/inl/headline/view.ts): the
 * label, the row's value with its leading number in large type, one sub-line in words (the button's name reads the
 * three, axe's label-content rule), the whole in its title; a press opens the Results rail
 * (the overlay or the phone's sheet when closed), unfolds More figures when the row is there, scrolls the rail to the
 * row, flashes it (`data-flash`) and gives it the focus. A figure the source has not is "—" with its reason, no button.
 * The tiles share one row; when they do not fit it scrolls sideways with a fade on the side that has more (a phone
 * swipes it, one snap per tile), nothing cut (H2c: tiles grow to their label and sub-line).
 * H2b: each tile has a ⋮ (`inl-head-menu`, also its context menu) and the strip ends in Customize… (`inl-head-customize`,
 * its name says the preset); both open HeadlineEdit.tsx, a part of its own loaded on first use (D46). A tile with a
 * limit says Pass or Fail in words before the limit, in the studio's good and bad colours.
 * H2c (D45): **compare**: a reference source of the shown kind (Customize…'s "Compare with", a tile's ⋮; the reference is
 * the session's, in undo and the session file, never kept) adds its Δ to each numeric tile's sub-line after the limit;
 * the chip "Δ B ×" stops comparing in one click; a reference whose source goes away is dropped with a note. The
 * sub-line shows short forms ("Pass · ≤ 0.4 % FS · Δ +0.012 LSB") and tiles grow to their text (the row scrolls), so
 * nothing is cut; the whole words are in the title and read by screen readers. **The meter view**
 * (`inl-headline-meter`, a view kept with the strip, no undo entry): the strip lifted over the whole stage, the tiles in
 * near-square cells in the largest type the longest value allows, the shown source and reference named; again or
 * Escape gives the chart back as it was (it stays mounted under it).
 * K13b (BL446): the tiles' row is one toolbar (`role=toolbar`), one Tab stop: ← and → move between its buttons (each
 * tile and its ⋮), Home and End to the ends (a roving tabindex set on the buttons, kept on the one last focused).
 * K13b (BL447): the preset's name (or Custom) under Customize… (`inl-head-preset`) while the tiles still fit the row
 * with it (lib/inl/headline/roving.ts `presetFits`, the tiles measured at their own widths); else only in its name and tooltip.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent } from 'react';
import '../../lib/ui/i18nRegister/inlHeadView';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import type { Limits } from '../../lib/inl/limits';
import { editHead, figOf, headUndoLabel } from '../../lib/inl/headline/edit';
import { presetFits, rovingIndex } from '../../lib/inl/headline/roving';
import { autoHead, DEFAULT_HEAD, presetOf, type FigId, type HeadDoc, type HeadEdit, type SourceKind } from '../../lib/inl/headline/config';
import type { HeadWords } from '../../lib/inl/headline/config';
import { DASH, shownTiles, stripView, type HeadRows, type TileView } from '../../lib/inl/headline/view';
import type { RailTile } from './railRows';
import type { HeadlineSlotProps, RailOf } from './HeadlineSlot';
import type { AdcShown } from './adcView';
import type { ResultSource } from './resultSources';
import { headTiles, setHeadFlags } from './headState';
import type { InlSession } from './useInlSession';
import type * as HeadEditModule from './HeadlineEdit';
import { part, PartLoading, usePart } from './lazyPart';
import { analyserOff } from './useTheoryTab';
import h from '../../styles/InlHeadline.module.css';
import m from '../../styles/InlHeadMeter.module.css';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
const EDIT = part('headEdit', () => import('./HeadlineEdit') as Promise<typeof HeadEditModule>);

/** An edit of the strip shown on a source kind. */
export type HeadEditFn = (e: HeadEdit, kind?: SourceKind) => void;

/** H2b (D43): an edit of the strip as one undo entry with `headUndoLabel`'s words (none when nothing changes); collapse
 *  and the meter view are views (headState.ts, no entry). A preset and the reference change the strip itself, any other
 *  edit the strip shown on `kind` (By source shows ADC static on an ADC log; an edit there keeps that strip). */
export function headEdit(x: InlSession, t: HeadWords, e: HeadEdit, kind: SourceKind = 'dac', label = headUndoLabel(e, t)): void {
  if (e.kind === 'collapse' || e.kind === 'meter') return setHeadFlags(e.kind === 'collapse' ? { collapsed: e.on } : { meter: e.on });
  const cur = headTiles(x.edit.head ?? DEFAULT_HEAD);
  const base = e.kind === 'preset' || e.kind === 'reference' ? cur : shownTiles(cur, kind);
  const next = editHead(base, e);
  if (next !== base && label) x.commitWith(label, (c) => ({ ...c, head: next }));
}

/** H2c: a source the strip may compare with (the other sources of the shown kind), by its short name ("B0", "A0 − B0"). */
export interface RefSource {
  id: string;
  name: string;
}

const shortName = (s: ResultSource): string => (s.pn ? `${s.pn[0]} − ${s.pn[1]}` : s.name);

/** The sources of the shown kind a strip may compare with: the other DAC sources, or the other ADC logs with a result. */
function refsOf(kind: SourceKind, id: string, sources: readonly ResultSource[], adcAll: readonly AdcShown[]): RefSource[] {
  return kind === 'dac' ? sources.filter((q) => q.id !== id).map((q) => ({ id: q.id, name: shortName(q) })) : adcAll.filter((a) => a.result && a.id !== id).map((a) => ({ id: a.id, name: a.name }));
}

/** The reference's rows exactly as its rail group draws them (no pick: a pick has no Δ), null when it is not of the kind. */
function refRows(t: TFunc, x: InlSession, input: HeadInput, ref: string | undefined, sources: readonly ResultSource[], adcAll: readonly AdcShown[], rail: RailOf): HeadRows | null {
  if (!ref || ref === input.id) return null;
  if (input.kind === 'dac') {
    const s = sources.find((q) => q.id === ref);
    return s ? { kind: 'dac', tiles: rail.dac(t, x, s, null), limits: input.limits, name: shortName(s) } : null;
  }
  const a = adcAll.find((q) => q.id === ref && q.result);
  return a ? { kind: 'adc', tiles: rail.adc(t, a), limits: input.limits, name: a.name } : null;
}

/** H2c: the meter view's grid: the columns and the value's size (px) that let the longest value fit its cell. */
export interface MeterFit {
  cols: number;
  rows: number;
  fs: number;
  /** The rest of each value (its uncertainty and unit) on a line of its own under the number. */
  stack: boolean;
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Lays `n` tiles out in a `w` × `h` box: for each number of columns, and with the rest of the value beside the number
 *  or under it, the largest value size whose label, value (its number at `fs`, the rest at 0.42 em, measured in the
 *  value's own font) and two lines of sub-line fit a cell; the largest size wins (the squarer cell on a tie). */
export function meterFit(w: number, h: number, values: readonly { big: string; rest: string }[], family: string): MeterFit {
  const n = Math.max(1, values.length);
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const wide = (text: string, weight: number, px: number) => {
    if (!measureCtx || !text) return text.length * px * 0.62;
    measureCtx.font = `${weight} ${px}px ${family}`;
    return measureCtx.measureText(text).width;
  };
  // Width of each value per px of `fs` (measured at 100 px), the rest beside the number or under it.
  const parts = values.map((v) => [wide(v.big, 600, 100) / 100, wide(v.rest.trim(), 400, 42) / 100]);
  const perIn = Math.max(0.6, ...parts.map(([b, r]) => b + (r ? r + 0.12 : 0)));
  const perStack = Math.max(0.6, ...parts.map(([b, r]) => Math.max(b, r)));
  const anyRest = parts.some(([, r]) => r > 0);
  const gap = 8;
  const padX = 34; // the tile's padding (14 + 14), border and a margin
  const fits = (fs: number, ch: number, stack: boolean) => fs * (stack && anyRest ? 1.7 : 1.15) + 1.3 * Math.max(13, fs * 0.24) + 2.6 * Math.max(12, fs * 0.2) + 24 + fs * 0.16 <= ch;
  let best: MeterFit = { cols: 1, rows: n, fs: 0, stack: false };
  let bestSkew = Infinity;
  for (const stack of anyRest ? [false, true] : [false]) {
    const per = stack ? perStack : perIn;
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c);
      const cw = (w - gap * (c - 1)) / c;
      const ch = (h - gap * (r - 1)) / r;
      if (cw <= 0 || ch <= 0) continue;
      let lo = 0;
      let hi = Math.min(240, ((cw - padX) * 0.97) / per);
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid, ch, stack)) lo = mid;
        else hi = mid;
      }
      const fs = Math.floor(lo);
      const skew = Math.abs(Math.log(cw / ch));
      // The rest beside the number unless under it gains a tenth.
      const better = stack ? fs > best.fs * 1.1 : fs > best.fs || (fs === best.fs && skew < bestSkew);
      if (better) {
        best = { cols: c, rows: r, fs, stack };
        bestSkew = skew;
      }
    }
  }
  return best;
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

function Tile({ v, onOpen, onMenu, menuOpen, meter }: { v: TileView; onOpen(v: TileView): void; onMenu(fig: FigId, anchor: HTMLElement): void; menuOpen: boolean; meter: boolean }) {
  const { t } = useI18n();
  // H2c: the strip shows the short limit and Δ, the meter view (which has room) the whole words.
  const full = [v.limit ?? v.sub, v.delta].filter(Boolean).join(' · ');
  const sub = meter ? full : [v.limitShort ?? v.sub, v.deltaShort].filter(Boolean).join(' · ');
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
  const whole = state ? `${state} · ${full}` : full;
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
        data-number={v.number ?? undefined}
        data-delta={v.deltaValue ?? undefined}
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
          {state && sub && ' · '}
          {sub}
        </span>
        {full !== sub && <span className={m.sr}> ({full})</span>}
      </button>
      {menu}
    </div>
  );
}

export default function HeadlineStrip({ x, doc, input, phone, openRail, sources, adcAll, note, railOf }: HeadlineSlotProps & { input: HeadInput; railOf: RailOf }) {
  const { t } = useI18n();
  const shown = shownTiles(doc, input.kind);
  const rows = { kind: input.kind, tiles: input.tiles, limits: input.limits, name: input.name };
  // H2c: the reference of the shown kind and its rows (the other kind's reference shows no Δ until its kind is shown).
  const refs = refsOf(input.kind, input.id, sources, adcAll);
  const ref = refRows(t, x, input, doc.reference, sources, adcAll, railOf);
  const edit: HeadEditFn = (e, kind) =>
    headEdit(x, t, e, kind, e.kind === 'reference' && e.ref !== null ? t('inl.head.undo.ref', { name: refs.find((q) => q.id === e.ref)?.name ?? e.ref }) : undefined);
  const views = stripView(t, rows, shown, ref);
  const meter = !!doc.meter;
  const [open, setOpen] = useState<HeadOpen | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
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
  const stripRef = useRef<HTMLElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState('');
  const [toolsW, setToolsW] = useState(36);
  // BL447: whether the preset's name shows under Customize… (its width read from `probeRef`, never shown).
  const probeRef = useRef<HTMLSpanElement>(null);
  const [named, setNamed] = useState(false);
  const namedRef = useRef(named);
  namedRef.current = named;
  const fitName = useCallback(() => {
    const r = rowRef.current;
    const probe = probeRef.current;
    if (!r || !probe || r.dataset.meter !== undefined) {
      setNamed(false);
      return;
    }
    // The tiles at their own widths: grown cells set back for one reading.
    r.setAttribute('data-measure', '');
    const cs = getComputedStyle(r);
    const cells = [...r.children] as HTMLElement[];
    let natural = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + Math.max(0, cells.length - 1) * (parseFloat(cs.columnGap) || 0);
    for (const c of cells) natural += c.getBoundingClientRect().width;
    r.removeAttribute('data-measure');
    const extra = probe.offsetWidth - 28;
    const fits = presetFits(natural, r.clientWidth, extra, namedRef.current);
    setNamed((o) => (o === fits ? o : fits));
  }, []);
  const measure = useCallback(() => {
    const r = rowRef.current;
    if (!r) return;
    // The fade and "›" sit just left of the tools (the reference's chip, the meter view, Customize…).
    const tw = (toolsRef.current?.offsetWidth ?? 28) + 8;
    setToolsW((o) => (o === tw ? o : tw));
    const sides = [r.scrollLeft > 1 ? 'start' : '', r.scrollLeft + r.clientWidth < r.scrollWidth - 1 ? 'end' : ''].filter(Boolean).join(' ');
    setMore((o) => (o === sides ? o : sides));
  }, []);
  useEffect(() => {
    const r = rowRef.current;
    if (!r) return;
    measure();
    fitName();
    const ro = new ResizeObserver(() => {
      measure();
      fitName();
    });
    ro.observe(r);
    for (const c of r.children) ro.observe(c);
    if (toolsRef.current) ro.observe(toolsRef.current);
    return () => ro.disconnect();
  }, [measure, fitName, views.length]);
  useEffect(measure);
  const tilesKey = views.map((v) => `${v.fig}\u0000${v.big}${v.rest}\u0000${v.sub ?? ''}`).join('\u0001');
  useLayoutEffect(fitName, [fitName, tilesKey, preset, meter]);

  // BL446: one Tab stop in the row, kept on the button last focused (the first while none was).
  const roveAt = useRef<string | null>(null);
  const roveKey = (b: HTMLElement) => `${b.dataset.fig}:${b.dataset.testid === 'inl-head-menu' ? 'm' : 't'}`;
  const roveItems = () => [...(rowRef.current?.querySelectorAll<HTMLButtonElement>(':scope > div > button') ?? [])];
  useLayoutEffect(() => {
    const items = roveItems();
    const cur = items.find((b) => roveKey(b) === roveAt.current) ?? items[0];
    for (const b of items) b.tabIndex = b === cur ? 0 : -1;
  });
  const onRowFocus = (e: ReactFocusEvent<HTMLDivElement>) => {
    const items = roveItems();
    const b = e.target as unknown as HTMLButtonElement;
    if (!items.includes(b)) return;
    roveAt.current = roveKey(b);
    for (const o of items) o.tabIndex = o === b ? 0 : -1;
  };
  const onRowKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const items = roveItems();
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const j = i < 0 ? null : rovingIndex(items.length, i, e.key);
    if (j === null) return;
    e.preventDefault();
    items[j].focus();
  };

  // H2c: a reference whose source goes away (a log closed, the logs replaced) is dropped once, with a note; read only
  // when the analysis has settled, so a source missing while it runs is not taken for gone.
  const seen = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (x.phase !== 'ready' || x.busy) return;
    const now = new Map<string, string>([...sources.map((q): [string, string] => [q.id, shortName(q)]), ...adcAll.map((a): [string, string] => [a.id, a.name])]);
    const before = seen.current;
    seen.current = now;
    const r = doc.reference;
    if (r && before?.has(r) && !now.has(r)) {
      headEdit(x, t, { kind: 'reference', ref: null });
      note(t('inl.head.refGone', { name: before.get(r) ?? r }));
    }
  });

  // H2c: the meter view's grid and value size, from the stage's box and the longest value; Escape gives the chart back.
  const [fit, setFit] = useState<MeterFit | null>(null);
  const bigs = views.map((v) => `${v.big}\u0000${v.rest}`).join('\u0001');
  useLayoutEffect(() => {
    const r = rowRef.current;
    if (!meter || !r) {
      setFit(null);
      return;
    }
    const lay = () => {
      const cs = getComputedStyle(r);
      const w = r.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const hh = r.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const val = r.querySelector<HTMLElement>('[data-testid=inl-head-value]');
      const family = val ? getComputedStyle(val).fontFamily : 'monospace';
      const f = meterFit(w, hh, views.map((v) => ({ big: v.big, rest: v.rest })), family);
      setFit((o) => (o && o.cols === f.cols && o.rows === f.rows && o.fs === f.fs && o.stack === f.stack ? o : f));
    };
    lay();
    const ro = new ResizeObserver(lay);
    ro.observe(r);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meter, bigs]);
  useEffect(() => {
    if (!meter) return;
    const stage = stripRef.current?.closest<HTMLElement>('[data-testid=inl-stage]');
    const top = stage?.scrollTop ?? 0;
    const over = stage?.style.overflow ?? '';
    if (stage) {
      stage.scrollTop = 0;
      stage.style.overflow = 'hidden';
    }
    // Before the page's own Escape (the pick, fullscreen), not while typing or with Customize… or a menu open.
    const key = (e: KeyboardEvent) => {
      // P3 (D49): not while the Theory tab shows (its Escape returns to the analyser).
      if (e.key !== 'Escape' || e.defaultPrevented || openRef.current || analyserOff() || (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable=true]')) return;
      e.preventDefault();
      setHeadFlags({ meter: false });
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      if (stage) {
        stage.style.overflow = over;
        stage.scrollTop = top;
      }
    };
  }, [meter]);

  const onOpen = (v: TileView) => {
    openRail();
    openRow(v);
  };
  const refName = ref?.name ?? null;
  const gridStyle = meter && fit ? ({ gridTemplateColumns: `repeat(${fit.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${fit.rows}, minmax(0, 1fr))`, '--fs': `${fit.fs}px`, '--lf': `${Math.round(Math.min(26, Math.max(13, fit.fs * 0.24)))}px`, '--sf': `${Math.round(Math.min(22, Math.max(12, fit.fs * 0.2)))}px` } as CSSProperties) : undefined;
  const meterName = meter ? t('inl.head.meterOff') : t('inl.head.meter');
  return (
    <>
      {meter && <div className={h.slot} data-phone={phone ? '' : undefined} aria-hidden="true" />}
      <section
        ref={stripRef}
        className={meter ? `${h.strip} ${m.meter}` : h.strip}
        role="region"
        aria-label={t('inl.head.region', { name: input.name })}
        data-testid="inl-headline"
        data-preset={presetOf(shown.tiles)}
        data-source={input.id}
        data-kind={input.kind}
        data-reference={ref ? doc.reference : undefined}
        data-meter={meter ? '' : undefined}
        data-fs={meter && fit ? fit.fs : undefined}
        data-phone={phone ? '' : undefined}
        data-more={(!meter && more) || undefined}
        style={{ '--tools': `${toolsW}px` } as CSSProperties}
      >
        {meter && (
          <div className={m.head} data-testid="inl-head-meter-name">
            {input.name}
            {refName && <span>{t('inl.head.meterRef', { name: refName })}</span>}
          </div>
        )}
        <div className={meter ? `${h.row} ${m.grid}` : h.row} ref={rowRef} onScroll={measure} style={gridStyle} data-stack={meter && fit?.stack ? '' : undefined} data-meter={meter ? '' : undefined}
          role="toolbar" aria-label={t('inl.head.tiles')} onFocus={onRowFocus} onKeyDown={onRowKey} data-testid="inl-head-row">
          {views.map((v) => (
            <Tile key={v.fig} v={v} meter={meter} onOpen={onOpen} menuOpen={open?.what === 'menu' && open.fig === v.fig} onMenu={(fig, anchor) => toggle({ what: 'menu', fig, anchor })} />
          ))}
        </div>
        <div className={m.tools} ref={toolsRef}>
          {refName && (
            <button type="button" className={m.chip} title={t('inl.head.refClear', { name: refName })} data-testid="inl-head-ref-clear" onClick={() => edit({ kind: 'reference', ref: null })}>
              {t('inl.head.refChip', { name: refName })}
              <span aria-hidden="true">✕</span>
              <span className={m.sr}> ({t('inl.head.refClear', { name: refName })})</span>
            </button>
          )}
          <div className={m.stack} data-named={named && !meter ? '' : undefined}>
            <button type="button" className={`${h.customize} ${m.meterBtn}`} aria-pressed={meter} aria-label={meterName} title={meterName} data-testid="inl-headline-meter" onClick={() => setHeadFlags({ meter: !meter })}>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">{meter ? <path d="M3 3l10 10M13 3L3 13" /> : <path d="M2 4h5v4H2zM9 4h5v4H9zM2 10h5v3H2zM9 10h5v3H9z" />}</svg>
            </button>
            <button type="button" className={h.customize} aria-label={t('inl.head.customize', { preset: t(`inl.head.preset.${preset}`) })} title={t('inl.head.customize', { preset: t(`inl.head.preset.${preset}`) })}
              aria-haspopup="dialog" aria-expanded={open?.what === 'customize'} data-testid="inl-head-customize" data-preset={preset} onClick={(e) => toggle({ what: 'customize', anchor: e.currentTarget })}>
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 4h7M13 4h1M2 8h2M8 8h6M2 12h8M14 12h0" /><circle cx="11" cy="4" r="1.6" /><circle cx="6" cy="8" r="1.6" /><circle cx="12" cy="12" r="1.6" /></svg>
            </button>
            {named && !meter && (
              <span className={m.preset} aria-hidden="true" title={t('inl.head.customize', { preset: t(`inl.head.preset.${preset}`) })} data-testid="inl-head-preset" onClick={() => document.querySelector<HTMLButtonElement>('[data-testid=inl-head-customize]')?.click()}>
                {t(`inl.head.preset.${preset}`)}
              </span>
            )}
            <span className={m.probe} ref={probeRef} aria-hidden="true">{t(`inl.head.preset.${preset}`)}</span>
          </div>
        </div>
        {open && !Pop && (
          <div className={h.loading}>
            <PartLoading name="headEdit" failed={ed.failed} />
          </div>
        )}
        {open && Pop && <Pop open={open} x={x} doc={doc} shown={shown} rows={rows} views={views} preset={preset} edit={edit} close={close} refs={refs} reference={ref ? doc.reference ?? null : null} />}
        {!meter && more.includes('end') && (
          <span className={h.moreHint} aria-hidden="true" title={t('inl.head.moreHint')} data-testid="inl-headline-more">
            ›
          </span>
        )}
      </section>
    </>
  );
}
