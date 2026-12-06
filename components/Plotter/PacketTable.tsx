import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { PACKET_PROTOCOLS, packetZoomRange, type PacketQuery, type PacketRow } from '../../lib/plotter/packetView';
import { formatEng, type FigureConfig, type ProtocolKind } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/PlotterPackets.module.css';
import type { PlotHostLink } from './usePlotHost';

/** A click on a decoder's ribbon (N10): the decoder, the time under the pointer and the pill's least width in time. */
export interface PacketFocus {
  decoderId: string;
  t: number;
  tol: number;
}

interface PacketTableProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  xUnit: string;
  /** A new object per click on the plot: the table selects that frame's row and scrolls it into view. */
  focus: PacketFocus | null;
  onZoom: (t0: number, t1: number) => void;
}

const ROW_H = 24;
const PAGE = 200;
const OVERSCAN = 6;
const MAX_IN_FLIGHT = 2;
const PROTO_LABEL: Record<ProtocolKind, string> = { uart: 'UART', spi: 'SPI', i2c: 'I2C', can: 'CAN' };

/**
 * The protocol packet table (N10, BL216): the frames of the figure's enabled decoders, decoded in the data core and
 * read in pages of 200 rows as they scroll into view (only the visible rows are in the DOM), searchable by text and
 * protocol. A row click or Enter zooms the plot to the frame (an animated view jump); a click on a frame on the plot
 * selects its row (`focus`). Keys on the list: arrows, Page Up/Down, Home/End move the selection, Enter zooms.
 */
export default function PacketTable({ plotHost, traces, figure, xUnit, focus, onZoom }: PacketTableProps) {
  const { t } = useI18n();
  const decoders = figure.decoders ?? [];
  const decKey = JSON.stringify(decoders.filter((d) => d.enabled).map((d) => [d.id, d.label, d.protocol, d.channels, d.baudRate, d.threshold]));
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [protocols, setProtocols] = useState<ProtocolKind[]>([]);
  const [info, setInfo] = useState<{ total: number; all: number; decoders: number } | null>(null);
  const [sel, setSel] = useState(-1);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(240);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const listRef = useRef<HTMLDivElement>(null);
  const pages = useRef(new Map<number, PacketRow[]>());
  const asked = useRef(new Set<number>());
  const inFlight = useRef(0);
  const gen = useRef(0);
  const lastFocus = useRef<PacketFocus | null>(null);
  const pendingRow = useRef(-1);

  // The search waits for a pause in typing (150 ms).
  useEffect(() => {
    const id = window.setTimeout(() => setQuery(text.trim()), 150);
    return () => window.clearTimeout(id);
  }, [text]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight || 240));
    ro.observe(el);
    setViewH(el.clientHeight || 240);
    return () => ro.disconnect();
  }, []);

  const scrollToRow = useCallback((i: number, center: boolean) => {
    const el = listRef.current;
    if (!el || i < 0) return;
    // Row i is (i + 1) rows down the scrolled content, under the sticky header row.
    const top = (i + 1) * ROW_H;
    if (center) el.scrollTop = Math.max(0, top - (el.clientHeight + ROW_H) / 2 + ROW_H / 2);
    else if (top < el.scrollTop + ROW_H) el.scrollTop = top - ROW_H;
    else if (top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H - el.clientHeight;
    setScrollTop(el.scrollTop);
  }, []);

  const ask = useCallback(
    (q: PacketQuery) => {
      const g = gen.current;
      const pi = Math.floor(q.offset / PAGE);
      asked.current.add(pi);
      inFlight.current++;
      return plotHost.packets(q).then(
        (r) => {
          if (g !== gen.current) return null;
          inFlight.current--;
          const at = Math.floor(r.offset / PAGE);
          asked.current.add(at);
          pages.current.set(at, r.rows);
          setInfo({ total: r.total, all: r.all, decoders: r.decoders });
          bump();
          return r;
        },
        () => {
          if (g !== gen.current) return null;
          inFlight.current--;
          asked.current.delete(pi);
          return null;
        }
      );
    },
    [plotHost]
  );

  // A new source (decoders, data), filter or a click on the plot: the cached pages go; the visible page (or the
  // clicked frame's) is asked for again. A clicked frame hidden by the filter clears the filter and is asked for by row.
  useEffect(() => {
    gen.current++;
    pages.current.clear();
    asked.current.clear();
    inFlight.current = 0;
    const f = focus !== lastFocus.current ? focus : null;
    lastFocus.current = focus;
    const row = pendingRow.current;
    pendingRow.current = -1;
    const first = Math.floor((listRef.current?.scrollTop ?? 0) / ROW_H);
    const located = !!f || row >= 0;
    if (!located) setSel(-1);
    void ask({ offset: Math.floor(first / PAGE) * PAGE, limit: PAGE, text: query, protocols, ...(f ? { find: f } : row >= 0 ? { row } : {}) }).then((r) => {
      if (!r || !located) return;
      if (r.at >= 0) {
        setSel(r.at);
        scrollToRow(r.at, true);
      } else if (r.hit >= 0 && (query || protocols.length > 0)) {
        pendingRow.current = r.hit;
        setText('');
        setQuery('');
        setProtocols([]);
      }
    });
    // `traces` changes identity when the data does (useResolvedTraces.ts).
  }, [decKey, traces, query, protocols, focus, ask, scrollToRow]);

  const total = info?.total ?? 0;
  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const last = Math.min(total - 1, Math.ceil((scrollTop + viewH) / ROW_H) + OVERSCAN);

  // The pages under the visible rows, at most two asks in flight (a reply runs this again through `bump`).
  useEffect(() => {
    if (!info || total === 0) return;
    for (let pi = Math.floor(first / PAGE); pi <= Math.floor(last / PAGE); pi++) {
      if (inFlight.current >= MAX_IN_FLIGHT) break;
      if (asked.current.has(pi)) continue;
      void ask({ offset: pi * PAGE, limit: PAGE, text: query, protocols });
    }
  });

  const rowAt = (i: number): PacketRow | undefined => pages.current.get(Math.floor(i / PAGE))?.[i % PAGE];

  const zoomTo = (i: number) => {
    const r = rowAt(i);
    if (!r) return;
    const [a, b] = packetZoomRange(r);
    onZoom(a, b);
  };

  const move = (i: number) => {
    if (total === 0) return;
    const n = Math.max(0, Math.min(total - 1, i));
    setSel(n);
    scrollToRow(n, false);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const pageRows = Math.max(1, Math.floor(viewH / ROW_H) - 1);
    const from = sel < 0 ? first : sel;
    let handled = true;
    if (e.key === 'ArrowDown') move(sel < 0 ? Math.floor(scrollTop / ROW_H) : sel + 1);
    else if (e.key === 'ArrowUp') move(sel < 0 ? Math.floor(scrollTop / ROW_H) : sel - 1);
    else if (e.key === 'PageDown') move(from + pageRows);
    else if (e.key === 'PageUp') move(from - pageRows);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(total - 1);
    else if (e.key === 'Enter' && sel >= 0) zoomTo(sel);
    else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const toggleProtocol = (p: ProtocolKind) => setProtocols((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  const present = new Set(decoders.filter((d) => d.enabled).map((d) => d.protocol));
  const enabled = decoders.filter((d) => d.enabled).length;

  const rows: ReactElement[] = [];
  for (let i = first; i <= last; i++) {
    const r = rowAt(i);
    rows.push(
      <div
        key={i}
        id={`plotter-packet-${i}`}
        role="row"
        aria-rowindex={i + 2}
        aria-selected={i === sel}
        className={styles.row}
        style={{ transform: `translateY(${i * ROW_H}px)` }}
        data-row={i}
        data-n={r?.n}
        data-t0={r?.t0}
        data-t1={r?.t1}
        data-error={r?.error ? '' : undefined}
        data-selected={i === sel ? '' : undefined}
        onClick={() => {
          setSel(i);
          listRef.current?.focus({ preventScroll: true });
          zoomTo(i);
        }}
      >
        {r ? (
          <>
            <span role="gridcell" className={styles.num}>{r.n + 1}</span>
            <span role="gridcell">{formatEng(r.t0, xUnit, 6)}</span>
            <span role="gridcell" title={r.decoder}>{PROTO_LABEL[r.protocol]}</span>
            <span role="gridcell">{r.addr}</span>
            <span role="gridcell" className={styles.data}>{r.hex}</span>
            <span role="gridcell" className={styles.data}>{r.ascii}</span>
            <span role="gridcell" className={styles.flags}>{r.flags}</span>
          </>
        ) : (
          <span role="gridcell" className={styles.wait}>…</span>
        )}
      </div>
    );
  }

  const message = enabled === 0 ? t('plotter.packets.none') : !info ? t('plotter.packets.loading') : info.all === 0 ? t('plotter.packets.empty') : total === 0 ? t('plotter.packets.noMatch') : null;

  return (
    <div className={styles.wrap} data-testid="plotter-packets">
      <div className={styles.bar}>
        <input
          type="search"
          className={styles.search}
          data-testid="plotter-packets-search"
          aria-label={t('plotter.packets.search')}
          placeholder={t('plotter.packets.search')}
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
        />
        <div className={styles.protos} role="group" aria-label={t('plotter.packets.protocols')}>
          {PACKET_PROTOCOLS.map((p) => (
            <button
              key={p}
              type="button"
              className={styles.proto}
              aria-pressed={protocols.includes(p)}
              data-protocol={p}
              data-present={present.has(p) ? '' : undefined}
              onClick={() => toggleProtocol(p)}
            >
              {PROTO_LABEL[p]}
            </button>
          ))}
        </div>
        <span className={styles.count} data-testid="plotter-packets-count" aria-live="polite">
          {info ? t('plotter.packets.count', { shown: String(total), all: String(info.all) }) : ''}
        </span>
      </div>
      {message && <p className={styles.message} data-testid="plotter-packets-message">{message}</p>}
      <div
        ref={listRef}
        className={styles.grid}
        role="grid"
        tabIndex={0}
        aria-label={t('plotter.packets.list')}
        aria-rowcount={total + 1}
        aria-describedby="plotter-packets-hint"
        aria-activedescendant={sel >= first && sel <= last ? `plotter-packet-${sel}` : undefined}
        data-testid="plotter-packets-list"
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        onKeyDown={onKey}
      >
        <div className={`${styles.row} ${styles.head}`} role="row" aria-rowindex={1}>
          <span role="columnheader">#</span>
          <span role="columnheader">{t('plotter.packets.col.time')}</span>
          <span role="columnheader">{t('plotter.packets.col.protocol')}</span>
          <span role="columnheader">{t('plotter.packets.col.addr')}</span>
          <span role="columnheader">{t('plotter.packets.col.data')}</span>
          <span role="columnheader">{t('plotter.packets.col.ascii')}</span>
          <span role="columnheader">{t('plotter.packets.col.flags')}</span>
        </div>
        <div className={styles.spacer} role="rowgroup" style={{ height: total * ROW_H }}>
          {rows}
        </div>
      </div>
      <p id="plotter-packets-hint" className={styles.hint}>{t('plotter.packets.hint')}</p>
    </div>
  );
}
