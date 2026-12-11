// U2b-2 (P15): the plot's legend, drawn by the page over the canvas (the figure's own is off on the page and kept in the
// exports): draggable by its grip or its frame (arrow keys on the grip move it, a double click puts it back in its
// corner), its place kept per tab in the view (outside undo, autosaved), and each series shown or hidden by a click on
// its entry, a hidden one listed dimmed. One home for each series' visibility (notes-U2b-2.md "The legend's rule"): a
// Compare overlay is the Compare dock's show/hide (`datasets.compareIds`), "Window at f0" the Show menu's toggle, and
// every other series (the analysed spectrum, the Time tab's signal and common mode, Integrated noise's two curves, the
// Window tab's curves) the view's `hidden` list. A series hidden here through another home stays listed dimmed while the
// page is open, so the same click brings it back; after a reload its home (the dock, the Show menu) is the way back.
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { PlotTabId } from '../../lib/fft/types';
import type { LegendLook, LegendSeries } from '../../lib/fft/plot/scene';
import type { LegendOffset } from '../../lib/fft/state/doc';
import type { FftState } from '../../lib/fft/state/store';
import { useFft, useStore } from './fftStore';
import { IconGripVertical } from '../Plotter/PlotterIcons';
import p from '../../styles/FftPlot.module.css';

type Home = 'view' | 'compare' | 'winAtF0';
interface Entry extends LegendSeries {
  key: string;
  home: Home;
  /** A Compare overlay's dataset. */
  ds?: string;
}
interface Lingering extends Entry {
  tab: PlotTabId;
  order: number;
}

export interface PlotLegendProps {
  look: LegendLook;
  /** The view has a legend (more than one series); a hidden series shows it anyway, as its way back. */
  wanted: boolean;
  tab: PlotTabId;
  area: { x: number; y: number; width: number; height: number };
  width: number;
  height: number;
  /** The Compare overlays' datasets in the order of their traces (`cmp-k`); null while no overlays are drawn. */
  compareIds: readonly string[] | null;
  windowAtF0: boolean;
  onToggleWindowAtF0: () => void;
}

const MARGIN = 10;
const STEP = 10;
const NONE: LegendOffset = { x: 0, y: 0 };
const selectDatasets = (s: FftState) => s.history.present.datasets;

export default function PlotLegend({ look, wanted, tab, area, width, height, compareIds, windowAtF0, onToggleWindowAtF0 }: PlotLegendProps) {
  const { t } = useI18n();
  const store = useStore();
  const stored = useFft(useCallback((s: FftState) => s.view.legend?.[tab] ?? null, [tab]));
  const datasets = useFft(selectDatasets);
  const [linger, setLinger] = useState<ReadonlyMap<string, Lingering>>(new Map());
  const boxRef = useRef<HTMLDivElement>(null);

  const entries: Entry[] = look.series.map((s) => {
    if (s.id.startsWith('cmp-')) return { ...s, key: `cmp:${compareIds?.[Number(s.id.slice(4))] ?? s.id}`, home: 'compare', ds: compareIds?.[Number(s.id.slice(4))] };
    if (s.id === 'win-at-f0') return { ...s, key: s.id, home: 'winAtF0' };
    return { ...s, key: s.id, home: 'view' };
  });
  const keys = new Set(entries.map((e) => e.key));
  for (const l of [...linger.values()].sort((a, b) => a.order - b.order)) {
    if (l.tab !== tab || keys.has(l.key)) continue;
    const still = l.home === 'compare'
      ? compareIds !== null && !!l.ds && datasets.list.some((d) => d.id === l.ds) && !datasets.compareIds.includes(l.ds)
      : tab === 'spectrum' && !windowAtF0;
    if (still) entries.splice(Math.min(l.order, entries.length), 0, l);
  }
  // The box's place: its corner (the plot's upper right) moved by the offset, kept inside the plot's box.
  const anchorRight = width - (area.x + area.width) + MARGIN;
  const anchorTop = area.y + MARGIN;
  const fit = (o: LegendOffset): LegendOffset => {
    const el = boxRef.current;
    const w = el?.offsetWidth ?? 120;
    const h = el?.offsetHeight ?? 40;
    const right = Math.max(0, Math.min(width - w, anchorRight - o.x));
    const top = Math.max(0, Math.min(height - h, anchorTop + o.y));
    return { x: anchorRight - right, y: top - anchorTop };
  };
  const place = (el: HTMLElement, o: LegendOffset) => {
    el.style.setProperty('--lg-right', `${Math.max(0, anchorRight - o.x)}px`);
    el.style.setProperty('--lg-top', `${Math.max(0, anchorTop + o.y)}px`);
  };
  // U7b (BL313): until moved, the box sits in the corner when it fits above the reference lines' labels, else just
  // under them when it fits there (the Shape view's coherent-gain note on a phone).
  const home = (): LegendOffset => {
    const n = look.notes;
    const h = boxRef.current?.offsetHeight ?? 40;
    if (!n || anchorTop + h + 4 <= n.top || n.bottom + 4 + h + MARGIN > area.y + area.height) return NONE;
    return { x: 0, y: n.bottom + 4 - anchorTop };
  };
  const offset = stored ?? home();
  // The first render places the box by a guessed size; once measured it is placed again.
  useLayoutEffect(() => {
    if (boxRef.current) place(boxRef.current, fit(stored ?? home()));
  });

  if (!(wanted || entries.some((e) => !e.shown)) || entries.length === 0) return null;

  const toggle = (e: Entry, order: number) => {
    if (e.home === 'view') store.dispatch({ type: 'hideSeries', id: e.id, hidden: e.shown });
    else if (e.home === 'winAtF0') onToggleWindowAtF0();
    else if (e.ds) {
      const ids = store.getState().history.present.datasets.compareIds;
      store.dispatch({ type: 'compare', ids: e.shown ? ids.filter((x) => x !== e.ds) : [...ids, e.ds] });
    }
    if (e.home !== 'view') {
      setLinger((m) => {
        const n = new Map(m);
        if (e.shown) n.set(e.key, { ...e, shown: false, tab, order });
        else n.delete(e.key);
        return n;
      });
    }
  };

  const commit = (o: LegendOffset | null) => store.dispatch({ type: 'legend', tab, offset: o && (o.x !== 0 || o.y !== 0) ? o : null });

  // A drag follows the pointer through window listeners (no capture), so a click or double click on the grip still
  // reaches it.
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('[data-entry]')) return;
    const el = e.currentTarget;
    const d = { id: e.pointerId, x0: e.clientX, y0: e.clientY, o: offset, moved: false };
    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== d.id) return;
      if (!d.moved && Math.abs(ev.clientX - d.x0) + Math.abs(ev.clientY - d.y0) <= 2) return;
      d.moved = true;
      ev.preventDefault();
      d.o = fit({ x: offset.x + (ev.clientX - d.x0), y: offset.y + (ev.clientY - d.y0) });
      place(el, d.o);
    };
    const up = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== d.id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (d.moved) commit(d.o);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    const k = e.shiftKey ? 1 : STEP;
    commit(fit({ x: offset.x + dir[0] * k, y: offset.y + dir[1] * k }));
  };

  const o = boxRef.current ? fit(offset) : offset;
  return (
    <div
      ref={boxRef}
      className={p.legend}
      role="group"
      aria-label={t('fft.legend.label')}
      data-testid="fft-legend"
      data-offset={`${offset.x},${offset.y}`}
      data-notes={look.notes ? `${look.notes.top},${look.notes.bottom}` : undefined}
      style={{ '--lg-right': `${Math.max(0, anchorRight - o.x)}px`, '--lg-top': `${Math.max(0, anchorTop + o.y)}px`, '--lg-bg': look.bg, '--lg-line': look.border, '--lg-ink': look.fg } as CSSProperties}
      onPointerDown={onDown}
    >
      <button type="button" className={p.legendGrip} title={t('fft.legend.move')} aria-label={t('fft.legend.move')} data-testid="fft-legend-grip" onKeyDown={onKey} onDoubleClick={() => commit(null)}>
        <IconGripVertical />
      </button>
      {entries.map((e, i) => (
        <button
          key={e.key}
          type="button"
          className={p.legendEntry}
          data-entry={e.key}
          data-testid={`fft-legend-${e.key}`}
          aria-pressed={e.shown}
          title={t(e.shown ? 'fft.legend.hide' : 'fft.legend.show', { name: e.label })}
          onClick={() => toggle(e, i)}
        >
          <span className={p.legendSwatch} data-dashed={e.dashed ? '1' : undefined} style={e.shown ? ({ '--sw': e.color } as CSSProperties) : undefined} />
          <span className={p.legendLabel}>{e.label}</span>
        </button>
      ))}
    </div>
  );
}
