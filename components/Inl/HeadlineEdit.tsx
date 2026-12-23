/**
 * H2b (D41, D43, D44; notes-H0.md §2, §3): the headline strip's editors, a part of their own loaded on first use (D46)
 * by HeadlineStrip.tsx. **Customize…** (`inl-head-cz`, a dialog with the focus kept inside, Escape closes): the presets
 * as radios (By source, DAC static, ADC static, Production; Custom when edited), every figure of the shown source's kind
 * with a tick box, the strip's own first with a drag handle and ↑ ↓ (the focus stays on the moved figure's button), a
 * unit switch where a figure has two, "(not in this source)" where its tile would be "—", and Reset. **A tile's menu**
 * (`inl-head-menu-list`, arrow keys, Escape): its units, Move left and right, Remove, Limit… and Customize…. **Limit…**
 * (`inl-head-limit`): lo and hi in the unit shown, "must be monotonic", or for INL and DNL the Inspector's own limit
 * (one state, both ways in: the same stage setting and undo words as its field). Every change is one undo entry
 * (HeadlineSlot.tsx's `edit`, or the Inspector's `commitStages`).
 * H2c (D45): "Compare with" in Customize… (`inl-head-ref`, a select) and in each tile's menu (`inl-head-menu-ref`,
 * `data-ref`; "No comparison" is `inl-head-menu-ref` with `data-ref=""`): the other sources of the shown kind.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import '../../lib/ui/i18nRegister/inlLater';
import { useI18n } from '../../lib/ui/i18n';
import { FIG_IDS, FIGS, goodLimit, PRESET_IDS, type FigId, type HeadDoc, type HeadLimit, type HeadUnit } from '../../lib/inl/headline/config';
import { tileView, unitsHere, type HeadRows, type TileView } from '../../lib/inl/headline/view';
import { limitsOf } from './stageEdit';
import { limitUnitText } from './limitWords';
import { formOf } from '../../lib/inl/limits';
import { commitStages, parseIn } from './stageOps';
import { unitPower } from '../../lib/inl/headline/ownUnit';
import type { HeadEditFn, HeadOpen, RefSource } from './HeadlineStrip';
import type { InlSession } from './useInlSession';
import PlSelect from '../Plotter/PlSelect';
import e from '../../styles/InlHeadEdit.module.css';

export interface HeadPopProps {
  open: HeadOpen;
  x: InlSession;
  doc: HeadDoc;
  /** The strip as the shown source kind shows it (what an edit changes). */
  shown: HeadDoc;
  rows: HeadRows;
  views: readonly TileView[];
  preset: string;
  edit: HeadEditFn;
  close(focus: boolean): void;
  /** H2c: the sources the strip may compare with, and the reference shown (null: none). */
  refs: readonly RefSource[];
  reference: string | null;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A box placed under its anchor (inside the window), in the studio shell so it keeps the theme's tokens; Escape and
 *  a press outside close it; Tab stays inside while `trap`. */
function Pop({ anchor, close, trap, children, label, role, testid, wide }: {
  anchor: HTMLElement; close(focus: boolean): void; trap: boolean; children: ReactNode; label: string; role: 'dialog' | 'menu'; testid: string; wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      if (!el) return;
      const a = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const left = Math.max(8, Math.min(a.right - w, innerWidth - w - 8));
      const below = innerHeight - a.bottom - 12;
      const top = below >= 220 ? a.bottom + 4 : 8;
      const maxH = innerHeight - top - 8;
      setPos((o) => (o && o.left === left && o.top === top && o.maxH === maxH ? o : { left, top, maxH }));
    };
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [anchor, children]);
  useEffect(() => {
    const down = (ev: PointerEvent) => {
      const tgt = ev.target as Node;
      if (!ref.current?.contains(tgt) && !anchor.contains(tgt)) close(false);
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [anchor, close]);
  // Escape closes from anywhere (also while the focus is still on the button that opened it).
  useEffect(() => {
    const esc = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      // An open select inside the box (PlSelect: the focus stays on its button) closes its own list first.
      if ((ev.target as HTMLElement | null)?.closest?.('[aria-haspopup=listbox][aria-expanded=true]')) return;
      ev.stopPropagation();
      ev.preventDefault();
      close(true);
    };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, [close]);
  // The focus moves in once the box is placed (a hidden box takes none): the chosen item, else the first.
  const placed = pos !== null;
  useEffect(() => {
    if (!placed) return;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>(role === 'menu' ? '[role^=menuitem]:not([aria-disabled=true])' : '[data-first]') ?? el?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus({ preventScroll: true });
  }, [placed, testid, role]);
  const onKey = (ev: KeyboardEvent) => {
    if (role === 'menu' && ref.current) {
      // A menu: the arrow keys, Home and End move between its items (out of the Tab order); Tab closes it.
      const items = [...ref.current.querySelectorAll<HTMLElement>('[role^=menuitem]:not([aria-disabled=true])')];
      const k = items.indexOf(document.activeElement as HTMLElement);
      const go = ev.key === 'ArrowDown' ? k + 1 : ev.key === 'ArrowUp' ? k - 1 : ev.key === 'Home' ? 0 : ev.key === 'End' ? items.length - 1 : null;
      if (go !== null && items.length) {
        ev.preventDefault();
        items[(go + items.length) % items.length].focus();
        return;
      }
    }
    if (ev.key !== 'Tab' || !ref.current) return;
    if (!trap) {
      ev.preventDefault();
      close(true);
      return;
    }
    const all = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((q) => q.getClientRects().length);
    if (!all.length) return;
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (ev.shiftKey && i <= 0) {
      ev.preventDefault();
      all[all.length - 1].focus();
    } else if (!ev.shiftKey && i === all.length - 1) {
      ev.preventDefault();
      all[0].focus();
    }
  };
  // K8 (BL410): inside the page's main landmark (its tokens are the shell's), so axe finds no content outside one.
  const host = anchor.closest<HTMLElement>('main') ?? anchor.closest<HTMLElement>('[data-testid=inl-shell]') ?? document.body;
  return createPortal(
    <div ref={ref} className={`${e.pop} ${wide ? e.wide : ''}`} role={role} aria-modal={role === 'dialog' ? true : undefined} aria-label={label} data-testid={testid} onKeyDown={onKey}
      style={pos ? { left: pos.left, top: pos.top, maxHeight: pos.maxH } : { visibility: 'hidden', left: 0, top: 0 }}>
      {children}
    </div>,
    host,
  );
}

/** The unit a tile shows on this kind (the stored one when the kind has it, else the row's own). */
function unitShown(doc: HeadDoc, fig: FigId, rows: HeadRows): HeadUnit | undefined {
  const us = unitsHere(rows, fig);
  const u = doc.tiles.find((q) => q.fig === fig)?.unit;
  return u && us.includes(u) ? u : us[0];
}

function Customize({ p }: { p: HeadPopProps }) {
  const { t } = useI18n();
  const { shown, rows, edit, close } = p;
  const kind = rows.kind;
  const id = useId();
  const on = shown.tiles.map((q) => q.fig);
  const others = FIG_IDS.filter((f) => !on.includes(f) && FIGS[f][kind]);
  const [drag, setDrag] = useState<{ fig: FigId; to: number } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const refocus = useRef<{ fig: FigId; which: 'up' | 'down' | 'drag' } | null>(null);
  useLayoutEffect(() => {
    const r = refocus.current;
    if (!r || !listRef.current) return;
    refocus.current = null;
    const li = listRef.current.querySelector(`li[data-fig=${r.fig}]`);
    const want = li?.querySelector<HTMLButtonElement>(`[data-testid=inl-head-cz-${r.which}]`);
    const other = li?.querySelector<HTMLButtonElement>(`[data-testid=inl-head-cz-${r.which === 'up' ? 'down' : r.which === 'down' ? 'up' : 'drag'}]`);
    (want && !want.disabled ? want : other)?.focus();
  });
  const move = (fig: FigId, to: number, which?: 'up' | 'down' | 'drag') => {
    if (which) refocus.current = { fig, which };
    edit({ kind: 'move', fig, to }, kind);
  };
  const order = drag ? (() => {
    const o = on.filter((f) => f !== drag.fig);
    o.splice(drag.to, 0, drag.fig);
    return o;
  })() : on;
  const startDrag = (ev: ReactPointerEvent, fig: FigId) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const from = on.indexOf(fig);
    let to = from;
    setDrag({ fig, to });
    const moveTo = (y: number) => {
      const lis = [...(listRef.current?.querySelectorAll<HTMLElement>('li[data-on]') ?? [])].filter((li) => li.dataset.fig !== fig);
      to = lis.filter((li) => {
        const b = li.getBoundingClientRect();
        return b.top + b.height / 2 < y;
      }).length;
      setDrag((d) => (d && d.to === to ? d : { fig, to }));
    };
    const mv = (m: PointerEvent) => moveTo(m.clientY);
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      setDrag(null);
      if (to !== from) edit({ kind: 'move', fig, to }, kind);
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  };
  const notHere = (fig: FigId) => !FIGS[fig][kind] || tileView(t, rows, { fig }).value === null;
  const label = (fig: FigId) => t(`inl.head.fig.${fig}`);
  const row = (fig: FigId, i: number, ticked: boolean) => {
    const what = label(fig);
    const us = unitsHere(p.rows, fig);
    const away = notHere(fig);
    return (
      <li key={fig} className={e.fig} data-fig={fig} data-on={ticked ? '' : undefined} data-dragging={drag?.fig === fig ? '' : undefined}>
        {ticked ? (
          <button type="button" className={e.handle} aria-label={t('inl.head.cz.drag', { what })} title={t('inl.head.cz.drag', { what })} data-testid="inl-head-cz-drag"
            onPointerDown={(ev) => startDrag(ev, fig)}
            onKeyDown={(ev) => {
              if (ev.key === 'ArrowUp' && i > 0) move(fig, i - 1, 'drag');
              else if (ev.key === 'ArrowDown' && i < on.length - 1) move(fig, i + 1, 'drag');
              else return;
              ev.preventDefault();
            }}>
            <svg viewBox="0 0 8 14" width="8" height="14" aria-hidden="true"><circle cx="2" cy="2" r="1.2" /><circle cx="6" cy="2" r="1.2" /><circle cx="2" cy="7" r="1.2" /><circle cx="6" cy="7" r="1.2" /><circle cx="2" cy="12" r="1.2" /><circle cx="6" cy="12" r="1.2" /></svg>
          </button>
        ) : (
          <span className={e.handleGap} />
        )}
        <label className={e.tick}>
          <input type="checkbox" checked={ticked} data-testid="inl-head-cz-tick" onChange={() => edit(ticked ? { kind: 'remove', fig } : { kind: 'add', fig }, kind)} />
          <span>{what}</span>
          {away && <span className={e.away}>{t('inl.head.cz.notHere')}</span>}
        </label>
        {ticked && us.length > 1 && (
          <PlSelect<HeadUnit> className={e.unitPick} ariaLabel={t('inl.head.cz.unit', { what })} value={unitShown(p.shown, fig, p.rows)} testId="inl-head-cz-unit"
            options={us.map((u): readonly [HeadUnit, string] => [u, t(`inl.head.unit.${u}`)])} onChange={(unit) => edit({ kind: 'unit', fig, unit }, kind)} />
        )}
        {ticked && (
          <span className={e.moves}>
            <button type="button" className={e.small} disabled={i === 0} aria-label={t('inl.head.cz.up', { what })} title={t('inl.head.cz.up', { what })} data-testid="inl-head-cz-up" onClick={() => move(fig, i - 1, 'up')}>↑</button>
            <button type="button" className={e.small} disabled={i === on.length - 1} aria-label={t('inl.head.cz.down', { what })} title={t('inl.head.cz.down', { what })} data-testid="inl-head-cz-down" onClick={() => move(fig, i + 1, 'down')}>↓</button>
          </span>
        )}
      </li>
    );
  };
  const presets = ['auto', ...PRESET_IDS] as const;
  return (
    <Pop anchor={p.open.anchor} close={close} trap label={t('inl.head.cz.title')} role="dialog" testid="inl-head-cz" wide>
      <div className={e.head}>
        <h2 className={e.title} id={`${id}-t`}>{t('inl.head.cz.title')}</h2>
        <button type="button" className={e.small} aria-label={t('inl.head.cz.close')} title={t('inl.head.cz.close')} data-testid="inl-head-cz-close" onClick={() => close(true)}>×</button>
      </div>
      <fieldset className={e.presets}>
        <legend className={e.legend}>{t('inl.head.cz.preset')}</legend>
        {presets.map((q) => (
          <label key={q} className={e.radio}>
            <input type="radio" name={`${id}-preset`} checked={p.preset === q} data-first={p.preset === q ? '' : undefined} data-testid={`inl-head-preset-${q}`} onChange={() => edit({ kind: 'preset', preset: q }, kind)} />
            <span>{t(`inl.head.preset.${q}`)}</span>
            {q === 'auto' && <span className={e.away}>{t('inl.head.cz.autoHint')}</span>}
          </label>
        ))}
        <label className={e.radio}>
          <input type="radio" name={`${id}-preset`} checked={p.preset === 'custom'} disabled data-first={p.preset === 'custom' ? '' : undefined} data-testid="inl-head-preset-custom" />
          <span>{t('inl.head.preset.custom')}</span>
        </label>
      </fieldset>
      {p.refs.length > 0 && (
        <label className={e.compare}>
          <span className={e.legend}>{t('inl.head.compare')}</span>
          <span className={e.refPick} title={t('inl.head.compareHint')}>
            <PlSelect<string> ariaLabel={t('inl.head.compare')} value={p.reference ?? ''} testId="inl-head-ref"
              options={[['', t('inl.head.compareNone')], ...p.refs.map((q): readonly [string, string] => [q.id, q.name])]} onChange={(ref) => edit({ kind: 'reference', ref: ref || null })} />
          </span>
        </label>
      )}
      <p className={e.legend} id={`${id}-f`}>{t('inl.head.cz.figs', { name: rows.name })}</p>
      <p className={e.hint}>{t('inl.head.cz.hint')}</p>
      <ul className={e.list} ref={listRef} aria-labelledby={`${id}-f`} data-testid="inl-head-cz-list">
        {order.map((f, i) => row(f, i, true))}
        {others.map((f) => row(f, -1, false))}
      </ul>
      <div className={e.foot}>
        <button type="button" className={e.btn} data-testid="inl-head-reset" onClick={() => edit({ kind: 'preset', preset: 'auto' }, kind)}>{t('inl.head.cz.reset')}</button>
      </div>
    </Pop>
  );
}

function LimitForm({ p, fig, back }: { p: HeadPopProps; fig: FigId; back(): void }) {
  const { t } = useI18n();
  const id = useId();
  const kind = p.rows.kind;
  const lk = FIGS[fig].limit;
  const tile = p.shown.tiles.find((q) => q.fig === fig);
  const what = t(`inl.head.fig.${fig}`);
  // K22 (BL442): a volt limit on an ADC log is in its input's own unit; one typed in a unit that cannot be compared with
  // it starts afresh.
  const rowUnit = p.rows.tiles.find((q) => q.k === FIGS[fig][kind])?.data?.unit;
  const kept = tile?.limit && !('mono' in tile.limit) ? tile.limit : null;
  const cur = kept && kept.unit === 'v' && rowUnit !== undefined && unitPower(rowUnit, kept.own ?? 'V') === null ? null : kept;
  const unit = cur?.unit ?? unitShown(p.shown, fig, p.rows) ?? 'n';
  const insp = lk === 'inspector' && (fig === 'inl' || fig === 'dnl') ? fig : null;
  // K15 (BL273): the Inspector's INL and DNL limits are in their own unit (LSB, % FS or V).
  const iu = insp ? limitUnitText(formOf(limitsOf(p.x.edit.stages), insp).unit) : '';
  const own = unit === 'v' ? (cur ? cur.own : rowUnit) : undefined;
  const uw = insp ? iu : own ?? (unit === 'n' ? '' : t(`inl.head.unit.${unit}`));
  const [lo, setLo] = useState(cur?.lo !== undefined ? String(cur.lo) : '');
  const [hi, setHi] = useState(insp ? String(limitsOf(p.x.edit.stages)[insp] ?? '') : cur?.hi !== undefined ? String(cur.hi) : '');
  const [mono, setMono] = useState(!!tile?.limit && 'mono' in tile.limit);
  const [bad, setBad] = useState(false);
  const setInspector = (v: number | null) => {
    const k = insp!;
    const name = t(`inl.lim.${k}`);
    commitStages(p.x, v === null ? t('inl.lim.undoClear', { what: name }) : t('inl.undo.setTo', { what: name, to: `± ${v} ${iu}` }), { limits: { ...limitsOf(p.x.edit.stages), [k]: v } });
  };
  const num = (s: string): number | undefined | null => (s.trim() === '' ? undefined : parseIn(s, uw));
  const set = () => {
    if (insp) {
      const v = num(hi);
      if (v === undefined) setInspector(null);
      else if (v === null || !(v > 0)) return setBad(true);
      else setInspector(v);
      return p.close(true);
    }
    if (lk === 'mono') {
      p.edit({ kind: 'limit', fig, limit: mono ? { mono: true } : null }, kind);
      return p.close(true);
    }
    const a = lk === 'hi' ? undefined : num(lo);
    const b = lk === 'lo' ? undefined : num(hi);
    if (a === null || b === null) return setBad(true);
    const lim = a === undefined && b === undefined ? null : goodLimit(fig, { ...(a !== undefined ? { lo: a } : {}), ...(b !== undefined ? { hi: b } : {}), unit, ...(own !== undefined ? { own } : {}) });
    if (lim === undefined) return setBad(true);
    p.edit({ kind: 'limit', fig, limit: lim as HeadLimit | null }, kind);
    p.close(true);
  };
  const clear = () => {
    if (insp) setInspector(null);
    else p.edit({ kind: 'limit', fig, limit: null }, kind);
    p.close(true);
  };
  const field = (k: 'lo' | 'hi', v: string, setV: (s: string) => void, text: string) => (
    <label className={e.field}>
      <span>{text}</span>
      <input type="text" inputMode="decimal" value={v} data-first={k === (lk === 'hi' || insp ? 'hi' : 'lo') ? '' : undefined} data-testid={`inl-head-limit-${k}`} aria-invalid={bad || undefined}
        aria-describedby={bad ? `${id}-bad` : undefined} onChange={(ev) => { setV(ev.target.value); setBad(false); }}
        onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); set(); } }} />
    </label>
  );
  return (
    <Pop anchor={p.open.anchor} close={p.close} trap label={t('inl.head.le.title', { what })} role="dialog" testid="inl-head-limit">
      <p className={e.title}>{t('inl.head.le.title', { what })}</p>
      {insp ? (
        <>
          {field('hi', hi, setHi, t('inl.head.le.each'))}
          <p className={e.hint}>{t('inl.head.le.eachHint', { what: t(`inl.lim.${insp}`) })}</p>
        </>
      ) : lk === 'mono' ? (
        <label className={e.tick}>
          <input type="checkbox" checked={mono} data-first="" data-testid="inl-head-limit-mono" onChange={(ev) => setMono(ev.target.checked)} />
          <span>{t('inl.head.le.mono')}</span>
        </label>
      ) : (
        <>
          {lk !== 'hi' && field('lo', lo, setLo, t('inl.head.le.lo', { u: uw ? ` (${uw})` : '' }))}
          {lk !== 'lo' && field('hi', hi, setHi, t('inl.head.le.hi', { u: uw ? ` (${uw})` : '' }))}
        </>
      )}
      {bad && <p className={e.bad} id={`${id}-bad`} role="alert">{t('inl.head.le.bad')}</p>}
      <div className={e.foot}>
        <button type="button" className={e.btn} data-testid="inl-head-limit-set" onClick={set}>{t('inl.head.le.set')}</button>
        <button type="button" className={e.btn} data-testid="inl-head-limit-clear" onClick={clear}>{t('inl.head.le.clear')}</button>
        <button type="button" className={e.btn} data-testid="inl-head-limit-cancel" onClick={back}>{t('inl.head.le.cancel')}</button>
      </div>
    </Pop>
  );
}

function TileMenu({ p, fig, onLimit, onCustomize }: { p: HeadPopProps; fig: FigId; onLimit(): void; onCustomize(): void }) {
  const { t } = useI18n();
  const kind = p.rows.kind;
  const i = p.shown.tiles.findIndex((q) => q.fig === fig);
  const n = p.shown.tiles.length;
  const us = unitsHere(p.rows, fig);
  const cur = unitShown(p.shown, fig, p.rows);
  const lk = FIGS[fig].limit;
  const what = t(`inl.head.fig.${fig}`);
  const act = (f: () => void) => () => {
    f();
    p.close(true);
  };
  const item = (key: string, text: string, onClick: () => void, opts: { disabled?: boolean; checked?: boolean; ref?: string } = {}) => (
    <button type="button" key={opts.ref === undefined ? key : `ref:${opts.ref}`} role={opts.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={opts.checked} className={e.item} tabIndex={-1}
      aria-disabled={opts.disabled || undefined} data-testid={`inl-head-menu-${key}`} data-ref={opts.ref} onClick={opts.disabled ? undefined : onClick}>
      {opts.checked !== undefined && <span className={e.check} aria-hidden="true">{opts.checked ? '●' : ''}</span>}
      {text}
    </button>
  );
  return (
    <Pop anchor={p.open.anchor} close={p.close} trap={false} label={t('inl.head.menu', { what })} role="menu" testid="inl-head-menu-list">
        {us.length > 1 && us.map((u) => item(`unit-${u}`, t('inl.head.menu.unit', { u: t(`inl.head.unit.${u}`) }), act(() => p.edit({ kind: 'unit', fig, unit: u }, kind)), { checked: u === cur }))}
        {us.length > 1 && <div role="separator" className={e.sep} />}
        {item('left', t('inl.head.menu.left'), act(() => p.edit({ kind: 'move', fig, to: i - 1 }, kind)), { disabled: i <= 0 })}
        {item('right', t('inl.head.menu.right'), act(() => p.edit({ kind: 'move', fig, to: i + 1 }, kind)), { disabled: i < 0 || i >= n - 1 })}
        {item('remove', t('inl.head.menu.remove'), act(() => p.edit({ kind: 'remove', fig }, kind)))}
        {(lk === 'inspector' || lk === 'mono' || lk === 'lohi' || lk === 'lo' || lk === 'hi') && item('limit', t('inl.head.menu.limit'), onLimit)}
        {p.refs.length > 0 && <div role="separator" className={e.sep} />}
        {p.refs.map((q) => item('ref', t('inl.head.menu.compare', { name: q.name }), act(() => p.edit({ kind: 'reference', ref: q.id })), { checked: p.reference === q.id, ref: q.id }))}
        {p.reference !== null && item('ref', t('inl.head.compareNone'), act(() => p.edit({ kind: 'reference', ref: null })), { checked: false, ref: '' })}
        <div role="separator" className={e.sep} />
        {item('customize', t('inl.head.menu.customize'), onCustomize)}
    </Pop>
  );
}

/** What HeadlineStrip shows while something is open: Customize…, a tile's menu, or its Limit… form. */
export default function HeadPop(p: HeadPopProps) {
  const [limit, setLimit] = useState<FigId | null>(null);
  const [cz, setCz] = useState(false);
  const o = p.open;
  useEffect(() => {
    setLimit(null);
    setCz(false);
  }, [o]);
  if (o.what === 'customize' || cz) return <Customize p={p} />;
  if (limit) return <LimitForm p={p} fig={limit} back={() => p.close(true)} />;
  return <TileMenu p={p} fig={o.fig} onLimit={() => setLimit(o.fig)} onCustomize={() => setCz(true)} />;
}
