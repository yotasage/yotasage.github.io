/**
 * L7b: the dock's virtualised table (the pattern of components/Plotter/PacketTable.tsx): fixed-height rows placed by
 * `translateY` in a spacer as tall as every row, only the rows in view (plus a few) rendered; a sticky header whose
 * buttons sort by a column (again: the other way, a third time: the table's own order); a click or Enter selects a
 * row, the arrow keys, Page Up/Down, Home and End move the selection; a row selected from elsewhere (`scrollTo`)
 * scrolls into view. Wide tables scroll sideways inside the dock, never the page.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import s from '../../styles/InlTables.module.css';

export interface TableCol<R> {
  id: string;
  label: string;
  title?: string;
  /** Width in px; numbers are right-aligned in a monospace face. */
  width: number;
  num?: boolean;
  text(r: R): string;
  /** The sort key (the text when left out). */
  sort?(r: R): number | string;
}

export const ROW_H = 24;
const OVERSCAN = 8;

export default function InlTable<R>({
  rows, cols, label, testId, selected, marked, onSelect, scrollTo, rowTitle,
}: {
  rows: readonly R[];
  cols: ReadonlyArray<TableCol<R>>;
  label: string;
  testId: string;
  /** The selected row's index in `rows` (−1: none). */
  selected: number;
  /** Rows shown as part of the selection (the selected code's visits). */
  marked?(r: R, i: number): boolean;
  onSelect(i: number): void;
  /** Changes when a selection made elsewhere should scroll its row into view. */
  scrollTo?: unknown;
  rowTitle?(r: R): string | undefined;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(240);
  const [sort, setSort] = useState<{ col: string; dir: 1 | -1 } | null>(null);

  const order = useMemo(() => {
    const idx = rows.map((_, i) => i);
    const c = sort && cols.find((q) => q.id === sort.col);
    if (!c) return idx;
    const key = rows.map((r) => (c.sort ? c.sort(r) : c.text(r)));
    return idx.sort((a, b) => {
      const ka = key[a];
      const kb = key[b];
      const na = typeof ka === 'number' && !Number.isFinite(ka);
      const nb = typeof kb === 'number' && !Number.isFinite(kb);
      if (na || nb) return na === nb ? a - b : na ? 1 : -1;
      const d = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : String(ka).localeCompare(String(kb), undefined, { numeric: true });
      return d ? d * sort!.dir : a - b;
    });
  }, [rows, cols, sort]);
  const posOf = useMemo(() => {
    const p = new Int32Array(rows.length);
    order.forEach((i, k) => (p[i] = k));
    return p;
  }, [order, rows.length]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight));
    ro.observe(el);
    setViewH(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const reveal = (k: number) => {
    const el = boxRef.current;
    if (!el || k < 0) return;
    const top = (k + 1) * ROW_H;
    if (top < el.scrollTop + ROW_H) el.scrollTop = top - ROW_H;
    else if (top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top + ROW_H - el.clientHeight + ROW_H);
    setScrollTop(el.scrollTop);
  };
  // A selection made elsewhere (the overview, a warning) scrolls its row into view.
  useEffect(() => {
    let i = selected >= 0 && selected < rows.length ? selected : -1;
    if (i < 0 && marked) i = rows.findIndex((r, k) => marked(r, k));
    if (i >= 0) reveal(posOf[i]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollTo]);

  const total = rows.length;
  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const last = Math.min(total - 1, Math.ceil((scrollTop + viewH) / ROW_H) + OVERSCAN);
  const width = cols.reduce((a, c) => a + c.width, 0);
  const grid = cols.map((c) => `${c.width}px`).join(' ');

  const move = (k: number) => {
    if (!total) return;
    const q = Math.max(0, Math.min(total - 1, k));
    onSelect(order[q]);
    reveal(q);
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const cur = selected >= 0 ? posOf[selected] : -1;
    const page = Math.max(1, Math.floor(viewH / ROW_H) - 2);
    if (e.key === 'ArrowDown') move(cur + 1);
    else if (e.key === 'ArrowUp') move(cur < 0 ? 0 : cur - 1);
    else if (e.key === 'PageDown') move(cur + page);
    else if (e.key === 'PageUp') move(cur - page);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(total - 1);
    else return;
    e.preventDefault();
  };

  const rowsOut = [];
  for (let k = first; k <= last; k++) {
    const i = order[k];
    const r = rows[i];
    const sel = i === selected;
    const mark = !sel && !!marked?.(r, i);
    rowsOut.push(
      <div
        key={i}
        role="row"
        aria-rowindex={k + 2}
        aria-selected={sel}
        className={s.row}
        data-marked={mark ? '' : undefined}
        data-testid={`${testId}-row`}
        data-i={i}
        title={rowTitle?.(r)}
        style={{ transform: `translateY(${(k + 1) * ROW_H}px)`, gridTemplateColumns: grid, width }}
        onClick={() => onSelect(i)}
      >
        {cols.map((c) => (
          <span key={c.id} role="gridcell" className={c.num ? s.num : s.cell} data-col={c.id}>
            {c.text(r)}
          </span>
        ))}
      </div>,
    );
  }

  return (
    <div
      ref={boxRef}
      className={s.box}
      role="grid"
      aria-label={label}
      aria-rowcount={total + 1}
      tabIndex={0}
      onKeyDown={onKey}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      data-testid={testId}
      data-count={total}
    >
      <div className={s.spacer} style={{ height: (total + 1) * ROW_H, width }}>
        <div className={s.head} role="row" aria-rowindex={1} style={{ gridTemplateColumns: grid, width }}>
          {cols.map((c) => {
            const on = sort?.col === c.id;
            return (
              <span key={c.id} role="columnheader" aria-sort={on ? (sort!.dir > 0 ? 'ascending' : 'descending') : 'none'} className={c.num ? s.num : s.cell}>
                <button
                  type="button"
                  className={s.sortBtn}
                  title={c.title ?? c.label}
                  data-testid={`${testId}-sort-${c.id}`}
                  onClick={() => setSort(!on ? { col: c.id, dir: 1 } : sort!.dir > 0 ? { col: c.id, dir: -1 } : null)}
                >
                  {c.label}
                  {on ? (sort!.dir > 0 ? ' ▲' : ' ▼') : ''}
                </button>
              </span>
            );
          })}
        </div>
        {rowsOut}
      </div>
    </div>
  );
}
