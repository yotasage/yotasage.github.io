/**
 * K13c (BL431): the legend's keys (the part `chartMenu`): one button over each entry of the legend drawn in the canvas
 * (useChartLegend.tsx hands the layout over as drawn), so a keyboard reaches the legend in the chart itself, not only
 * through Traces ▾. A toolbar of one Tab stop after the chart (a roving tabindex): ↑ ↓ (and ← →) between the entries,
 * Home and End; Space shows or hides the trace (its click, one undo entry, as a click on its name), Enter opens its
 * colour (the legend's popover, the focus back here when it closes), Shift+F10 or the Menu key the chart's menu for that
 * trace; "+ n more" opens the Traces tab. Each button is named by its trace with `aria-pressed` while shown. The buttons
 * are seen only while focused (a ring over the entry) and let the pointer through to the canvas, whose legend keeps
 * its clicks and drags.
 */
import '../../lib/ui/i18nRegister/inlMenu';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { LegendLayout, LegendRow, Rect } from '../../lib/inl/plot/legend';
import { legendStep } from '../../lib/inl/plot/chartMenu';
import { isMenuKey } from '../../lib/inl/plot/menuKeys';
import { hideTrace } from './plotLooks';
import { openTracesTab } from './LeftPanel';
import { openChartMenu } from './menuStore';
import type { Pop } from './useChartLegend';
import rs from '../../styles/InlResults.module.css';

const MORE = '\u0000more';

/** The entry's box over the legend: its swatch and name together, in the legend's own px. */
function entryBox(L: LegendLayout, r: { swatch: Rect; name: Rect } | { rect: Rect }): Rect {
  const a = 'rect' in r ? [r.rect] : [r.swatch, r.name];
  const x0 = Math.min(...a.map((q) => q.x));
  const y0 = Math.min(...a.map((q) => q.y));
  const x1 = Math.max(...a.map((q) => q.x + q.w));
  const y1 = Math.max(...a.map((q) => q.y + q.h));
  return { x: x0 - L.x, y: y0 - L.y, w: x1 - x0, h: y1 - y0 };
}

export function LegendKeys({ L, chartKey, kind, wrap, onColour }: { L: LegendLayout; chartKey: string; kind: string; wrap: RefObject<HTMLElement | null>; onColour(p: Pop): void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const ids = [...L.rows.map((r) => r.id), ...(L.more ? [MORE] : [])];
  const at = Math.max(0, ids.indexOf(cur ?? ''));

  // Over the drawn legend: the chart box's place in this toolbar's containing block, plus the legend's.
  const place = () => {
    const el = ref.current;
    const box = wrap.current;
    const cb = el?.offsetParent as HTMLElement | null | undefined;
    if (!el || !box || !cb) return;
    const b = box.getBoundingClientRect();
    const c = cb.getBoundingClientRect();
    el.style.left = `${b.left - c.left - cb.clientLeft + cb.scrollLeft + L.x}px`;
    el.style.top = `${b.top - c.top - cb.clientTop + cb.scrollTop + L.y}px`;
  };
  useLayoutEffect(place);

  const buttons = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>(':scope > button') ?? [])];
  const viewport = (r: Rect) => {
    const b = wrap.current?.getBoundingClientRect();
    return { x: (b?.left ?? 0) + r.x, y: (b?.top ?? 0) + r.y };
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number, row: LegendRow | null) => {
    const next = legendStep(i, e.key, ids.length);
    if (next !== null) {
      e.preventDefault();
      e.stopPropagation();
      setCur(ids[next]);
      buttons()[next]?.focus();
      return;
    }
    if (isMenuKey(e) && row) {
      e.preventDefault();
      e.stopPropagation();
      const v = viewport(row.name);
      openChartMenu({
        key: chartKey, x: v.x, y: v.y + row.name.h, px: row.name.x + 1, py: row.name.y + row.name.h / 2, panel: null, keyboard: true, back: e.currentTarget,
      });
      return;
    }
    if (e.key === 'Enter' && row) {
      // Enter is the colour; Space stays the button's own press (its click shows or hides).
      e.preventDefault();
      e.stopPropagation();
      const v = viewport(row.swatch);
      onColour({ id: row.id, name: row.label, colour: row.colour, x: v.x, y: v.y + row.swatch.h, back: e.currentTarget });
    }
  };

  // The chart's name: its box's own, without the keys it describes after the first ';'.
  const chart = (wrap.current?.getAttribute('aria-label') ?? '').split(';')[0].trim();
  return (
    <div
      ref={ref}
      role="toolbar"
      aria-orientation="vertical"
      aria-label={t('inl.legendKeys.label', { chart })}
      className={rs.legendKeys}
      style={{ width: L.w, height: L.h }}
      data-testid="inl-legend-keys"
      data-key={chartKey}
    >
      {L.rows.map((r, i) => {
        const bx = entryBox(L, r);
        return (
          <button
            key={r.id}
            type="button"
            className={rs.legendKey}
            style={{ left: bx.x, top: bx.y, width: bx.w, height: bx.h }}
            tabIndex={i === at ? 0 : -1}
            aria-pressed={!r.hidden}
            aria-label={r.label}
            data-testid={`inl-legend-key-${r.id}`}
            data-trace={r.id}
            onFocus={() => {
              setCur(r.id);
              place();
            }}
            onKeyDown={(e) => onKey(e, i, r)}
            onClick={() => hideTrace(kind, r.id, !r.hidden, r.label)}
          />
        );
      })}
      {L.more && (() => {
        const bx = entryBox(L, L.more);
        const i = ids.length - 1;
        return (
          <button
            type="button"
            className={rs.legendKey}
            style={{ left: bx.x, top: bx.y, width: bx.w, height: bx.h }}
            tabIndex={i === at ? 0 : -1}
            aria-label={t('inl.legendKeys.more', { label: L.more.label })}
            data-testid="inl-legend-key-more"
            onFocus={() => {
              setCur(MORE);
              place();
            }}
            onKeyDown={(e) => onKey(e, i, null)}
            onClick={openTracesTab}
          />
        );
      })()}
    </div>
  );
}
