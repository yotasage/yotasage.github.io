/**
 * K13c (BL454): a chart's context menu (the part `chartMenu`), drawn as the plotter's canvas menu (Plotter.module.css
 * `contextMenu`, `contextMenuHeader`, `contextMenuItem`, `contextMenuSep`; the plotter's CanvasContextMenu.tsx is welded
 * to its own model, markers and Send to FFT, so it is not imported). Opened by usePlotView.ts through menuStore.ts: a
 * right click without a drag, a long press, Shift+F10 or the Menu key on a focused chart (`at`). The header names the
 * trace it acts on (the legend entry under the point, else the panel's first shown trace) and the values at the point.
 * Items: Fit, Back (the view's own history, as the toolbar's), the trace's properties (the Inspector's section Trace)
 * and hide or show it (one undo entry, as the legend), Add a note here (a text box with its editor, as the Text tool;
 * one undo entry once written), Export the figure… (the toolbar's export button: the Export tab with this chart).
 * Keys as the WAI-ARIA menu: the first item focused, ↓ ↑ wrap, Home, End, Enter or Space chooses, Escape and Tab
 * close and give the focus back to the chart. A press outside, a scroll or a resize closes it.
 */
import '../../lib/ui/i18nRegister/inlMenu';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { legendHit, type LegendLayout } from '../../lib/inl/plot/legend';
import { menuNumber, menuPlace, menuStep, menuTrace, panelValueAt } from '../../lib/inl/plot/chartMenu';
import { canBack, fitAll } from '../../lib/inl/plot/view';
import { PLOTS_LIMITS } from '../../lib/inl/plot/plotState';
import { changeView, getViews, subscribeViews, viewBack } from './plotViews';
import { closeChartMenu, type MenuAt } from './menuStore';
import { hideTrace, openTrace, styleFor, useShownTraces } from './plotLooks';
import { askNoteAt, notesFor, useNoteCaps } from './plotNotes';
import { canExportShown, exportShown } from './FigureButton';
import { IconArrowLeft, IconDownload, IconEye, IconEyeOff, IconResetView, IconSliders, IconType } from '../Plotter/PlotterIcons';
import pl from '../../styles/Plotter.module.css';
import rs from '../../styles/InlResults.module.css';

interface Item {
  id: string;
  label: string;
  icon: ReactNode;
  run(): void;
  why?: string | null;
}

export function ChartMenu({ at, chartKey, kind, legend }: { at: MenuAt; chartKey: string; kind: string; legend: LegendLayout | null }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const shown = useShownTraces(chartKey);
  const caps = useNoteCaps(chartKey);
  const back = useSyncExternalStore(subscribeViews, () => canBack(getViews(), chartKey), () => false);

  const hit = legend ? legendHit(legend, at.px, at.py) : null;
  const legendId = hit && hit.part !== 'more' ? hit.id : null;
  const style = styleFor(kind);
  const hiddenOf = (id: string) => legend?.rows.find((r) => r.id === id)?.hidden ?? !!style.traces[id]?.hidden;
  const trace = menuTrace(shown?.traces ?? [], hiddenOf, at.panel?.id ?? null, legendId);
  const label = trace ? legend?.rows.find((r) => r.id === trace.id)?.label ?? trace.label : '';
  const hidden = trace ? hiddenOf(trace.id) : false;
  const p = at.panel;
  const value = p ? panelValueAt(p, at.px, at.py) : null;
  const inPlot = !!p && at.px >= p.x && at.px <= p.x + p.w && at.py >= p.y && at.py <= p.y + p.h;
  const full = notesFor(chartKey).length >= PLOTS_LIMITS.notes;

  const items: (Item | 'sep')[] = [
    { id: 'fit', label: t('inl.menu.fit'), icon: <IconResetView size={13} />, run: () => changeView(chartKey, fitAll()) },
    { id: 'back', label: t('inl.menu.back'), icon: <IconArrowLeft size={13} />, run: () => viewBack(chartKey), why: back ? null : t('inl.menu.noBack') },
    'sep',
    {
      id: 'props', label: trace ? t('inl.menu.props', { name: label }) : t('inl.menu.noTrace'), icon: <IconSliders size={13} />,
      run: () => trace && openTrace(chartKey, kind, trace.id, label), why: trace ? null : t('inl.menu.noTrace'),
    },
    {
      id: 'hide', label: t(hidden ? 'inl.menu.show' : 'inl.menu.hide', { name: label || '…' }), icon: hidden ? <IconEye size={13} /> : <IconEyeOff size={13} />,
      run: () => trace && hideTrace(kind, trace.id, !hidden, label), why: trace ? null : t('inl.menu.noTrace'),
    },
    {
      id: 'note', label: t('inl.menu.note'), icon: <IconType size={13} />, run: () => askNoteAt(chartKey, at.px, at.py),
      why: !caps ? t('inl.view.noNotes') : full ? t('inl.menu.notesFull', { n: PLOTS_LIMITS.notes }) : !inPlot ? t('inl.menu.noteOff') : null,
    },
    'sep',
    { id: 'export', label: t('inl.menu.export'), icon: <IconDownload size={13} />, run: exportShown, why: canExportShown() ? null : t('inl.view.noFigure') },
  ];

  const buttons = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]') ?? [])];
  const close = (focusBack: boolean) => {
    closeChartMenu();
    const b = at.back;
    if (focusBack && b?.isConnected) b.focus({ preventScroll: true });
  };

  // Placed inside the window once its size is known, then (shown) the first item focused.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPos(menuPlace(at.x, at.y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight));
  }, [at]);
  const placed = !!pos;
  useLayoutEffect(() => {
    if (placed) buttons().find((b) => !b.disabled)?.focus({ preventScroll: true });
  }, [placed, at]);

  useEffect(() => {
    const outside = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) closeChartMenu();
    };
    const gone = () => closeChartMenu();
    // Escape wherever the focus is (a press elsewhere may have taken it): closed, the focus back on the chart.
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || ref.current?.contains(e.target as Node)) return;
      e.preventDefault();
      close(true);
    };
    window.addEventListener('keydown', esc, true);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', gone, { capture: true, passive: true });
    window.addEventListener('resize', gone);
    window.addEventListener('blur', gone);
    return () => {
      window.removeEventListener('keydown', esc, true);
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', gone, { capture: true });
      window.removeEventListener('resize', gone);
      window.removeEventListener('blur', gone);
    };
  }, []);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    const bs = buttons();
    const i = menuStep(bs.indexOf(document.activeElement as HTMLButtonElement), e.key, bs.map((b) => !b.disabled));
    if (i === null) return;
    e.preventDefault();
    e.stopPropagation();
    bs[i].focus();
  };

  const head = [label, value ? t('inl.menu.at', { x: menuNumber(value.x), y: menuNumber(value.y) }) : ''].filter(Boolean).join(' · ');
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={head ? `${t('inl.menu.label')}: ${head}` : t('inl.menu.label')}
      className={`${pl.contextMenu} ${rs.ctxMenu}`}
      style={pos ? { left: pos.left, top: pos.top } : { left: at.x, top: at.y, visibility: 'hidden' }}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="inl-chart-menu"
      data-key={chartKey}
      data-trace={trace?.id ?? ''}
      data-keyboard={at.keyboard ? '' : undefined}
    >
      {head && <div className={pl.contextMenuHeader} aria-hidden="true">{head}</div>}
      {items.map((it, k) =>
        it === 'sep' ? (
          <div key={`sep${k}`} role="separator" className={pl.contextMenuSep} />
        ) : (
          <button
            key={it.id}
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={`${pl.contextMenuItem} ${rs.ctxItem}`}
            disabled={!!it.why}
            title={it.why ?? undefined}
            data-testid={`inl-menu-${it.id}`}
            onClick={() => {
              close(true);
              it.run();
            }}
          >
            {it.icon}
            <span>{it.label}</span>
          </button>
        ),
      )}
    </div>
  );
}
