import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { DIAG_KINDS, type KindFilter, WARNING_KINDS, filterEntries, fmtClock, fmtStamp, mergeEntries } from '../../lib/bench/view/diag';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { DiagEntry, DiagKind, InstrumentStatus, InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import d from '../../styles/BenchDiag.module.css';
import frame from '../../styles/BenchFrame.module.css';
import Icon from './frame/icons';
import { fmtCount } from './live';
import { sensorNoteKey } from '../../lib/bench/view/sensorView';

/** An entry's message in the page's language where the page has its words (BL566b: SENSOR?), else as the worker wrote it. */
function said(message: string, t: TFunc): string {
  const k = sensorNoteKey(message);
  return k === null ? message : t(k);
}

interface Props {
  client: BenchClient;
  /** The page's instruments (sorted as on the page). */
  instruments: readonly InstrumentView[];
  /** The instrument it opens on; null: all. */
  start: string | null;
  onDebug: () => void;
}

interface Listed {
  key: string;
  model: string;
  serial: string;
  nickname?: string;
  status: InstrumentStatus | null;
  unseen: number;
  last: number;
  acked: number;
}

interface Meta {
  counts: Partial<Record<DiagKind, number>>;
  dropped: number;
}

/** Row heights of the windowed list: a table row, and a stacked card on a phone (the same as the CSS). */
const ROW_H = 34;
const CARD_H = 104;
const PHONE = '(max-width: 759px)';
/** Rows drawn above and below what shows. */
const OVER = 8;
/** New entries are fetched at most this often while they come. */
const FETCH_GAP_MS = 250;
/** A wait shorter than this shows nothing. */
const QUIET_MS = 150;

function usePhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(PHONE);
    const on = (): void => setPhone(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}

const label = (l: { model: string; serial: string; nickname?: string }): string => (l.nickname !== undefined && l.nickname !== '' ? `${l.nickname} (${l.model} ${l.serial})` : `${l.model} ${l.serial}`);

/**
 * The diagnostics view (step X5, R1's W1): every entry each instrument reported since it connected (the worker's
 * history, worker/diagnostics.ts), newest first, one instrument or all, with filters by kind and by text, the counts
 * per kind and Acknowledge. It is the Diagnostics view (a tab of the page, not a dialog): the instruments as a
 * column at its left, the table filling the rest and scrolling inside itself. Opened by its tab, the run bar's
 * warnings, or an instrument's Warnings block (its inspector), which opens it on that instrument. New entries are fetched as the snapshots say they came (`diag.last`), never polled; the
 * list is windowed, so 2 000 entries of each of four instruments draw as fast as twenty.
 */
export default function DiagnosticsDialog({ client, instruments, start, onDebug }: Props) {
  const { t } = useI18n();
  const [key, setKey] = useState<string | null>(start);
  const [byKey, setByKey] = useState<ReadonlyMap<string, readonly DiagEntry[]>>(() => new Map());
  const [meta, setMeta] = useState<ReadonlyMap<string, Meta>>(() => new Map());
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const [kind, setKind] = useState<KindFilter>('all');
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<number | null>(null);
  const phone = usePhone();

  // ---- The entries: all at first, then those after the newest one held, whenever a snapshot says more came ------
  const newest = useRef(0);
  const busy = useRef(false);
  const timer = useRef<number | null>(null);
  const target = instruments.reduce((m, i) => Math.max(m, i.diag !== undefined ? i.diag.last : 0), 0);
  const targetRef = useRef(target);
  targetRef.current = target;
  const fetchMore = useCallback((): void => {
    if (busy.current) return;
    busy.current = true;
    const since = newest.current;
    client.diagnostics(since > 0 ? { since } : {}).then(
      (r) => {
        let top = newest.current;
        for (const i of r.instruments) for (const e of i.entries) if (e.seq > top) top = e.seq;
        newest.current = top;
        setByKey((prev) => {
          let next: Map<string, readonly DiagEntry[]> | null = null;
          for (const i of r.instruments) {
            const old = prev.get(i.key) ?? [];
            const merged = mergeEntries(old, i.entries);
            if (merged !== old || !prev.has(i.key)) (next ??= new Map(prev)).set(i.key, merged);
          }
          return next ?? prev;
        });
        setMeta((prev) => {
          const next = new Map(prev);
          for (const i of r.instruments) next.set(i.key, { counts: i.counts, dropped: i.dropped });
          return next;
        });
        setLoaded(true);
      },
      () => setLoaded(true),
    ).finally(() => {
      busy.current = false;
      if (targetRef.current > newest.current && timer.current === null) {
        timer.current = window.setTimeout(() => { timer.current = null; fetchMore(); }, FETCH_GAP_MS);
      }
    });
  }, [client]);
  useEffect(() => {
    fetchMore();
    const quiet = window.setTimeout(() => setSlow(true), QUIET_MS);
    return () => {
      window.clearTimeout(quiet);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
    };
  }, [fetchMore]);
  useEffect(() => {
    if (target > newest.current && !busy.current && timer.current === null) {
      timer.current = window.setTimeout(() => { timer.current = null; fetchMore(); }, FETCH_GAP_MS);
    }
  }, [target, fetchMore]);

  // ---- The instruments: those on the page (not merely remembered), and any the history knows that left -----------
  const listed = useMemo<Listed[]>(() => {
    const out: Listed[] = instruments
      .filter((i) => i.status !== 'absent' || (i.diag !== undefined && i.diag.total > 0))
      .map((i) => ({ key: i.key, model: i.model, serial: i.serial, nickname: i.nickname, status: i.status, unseen: i.diag?.unseen ?? 0, last: i.diag?.last ?? 0, acked: i.diag?.acked ?? 0 }));
    for (const k of byKey.keys()) {
      if (out.some((o) => o.key === k)) continue;
      const at = k.indexOf(':');
      out.push({ key: k, model: k.slice(0, at), serial: k.slice(at + 1), status: null, unseen: 0, last: 0, acked: 0 });
    }
    return out;
  }, [instruments, byKey]);
  const shown = key !== null && listed.some((l) => l.key === key) ? key : null;
  const one = shown !== null ? listed.find((l) => l.key === shown) ?? null : null;
  const unseenAll = listed.reduce((n, l) => n + l.unseen, 0);
  const lastAll = listed.reduce((n, l) => Math.max(n, l.last), 0);
  // Changes only when an acknowledge mark moves, so the rows are not drawn again for every snapshot.
  const ackSig = listed.map((l) => `${l.key}=${l.acked}`).join(',');
  const acked = useMemo(() => new Map(ackSig.split(',').filter((s) => s !== '').map((s) => {
    const at = s.lastIndexOf('=');
    return [s.slice(0, at), Number(s.slice(at + 1))] as const;
  })), [ackSig]);
  const names = useMemo(() => new Map(listed.map((l) => [l.key, label(l)])), [listed]);

  // ---- Counts per kind and the filtered rows -----------------------------------------------------------------------
  const counts = useMemo(() => {
    const c = new Map<DiagKind, number>();
    for (const [k, m] of meta) {
      if (shown !== null && k !== shown) continue;
      for (const kd of DIAG_KINDS) c.set(kd, (c.get(kd) ?? 0) + (m.counts[kd] ?? 0));
    }
    return c;
  }, [meta, shown]);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const warnings = WARNING_KINDS.reduce((a, k) => a + (counts.get(k) ?? 0), 0);
  const dropped = [...meta].reduce((n, [k, m]) => (shown === null || k === shown ? n + m.dropped : n), 0);
  const kindWord = useCallback((k: DiagKind): string => t(`bench.diag.k.${k}`), [t]);
  const query = useDeferredValue(text);
  const rows = useMemo(() => filterEntries(byKey, shown === null ? null : [shown], kind, query, kindWord), [byKey, shown, kind, query, kindWord]);
  let kept = 0;
  for (const [k, list] of byKey) if (shown === null || k === shown) kept += list.length;
  let entry: DiagEntry | null = null;
  if (chosen !== null) {
    for (const list of byKey.values()) {
      const e = list.find((x) => x.seq === chosen);
      if (e !== undefined) { entry = e; break; }
    }
  }

  const ack = (upTo: number, k?: string): void => {
    if (upTo > 0) void client.ackDiagnostics(upTo, k).catch(() => {});
  };
  const chips: { id: KindFilter; n: number; word: string }[] = [
    { id: 'all', n: total, word: t('bench.diag.kindAll') },
    { id: 'warnings', n: warnings, word: t('bench.diag.kindWarnings') },
    ...DIAG_KINDS.filter((k) => (counts.get(k) ?? 0) > 0 || kind === k).map((k) => ({ id: k as KindFilter, n: counts.get(k) ?? 0, word: kindWord(k) })),
  ];

  return (
    <div className={d.view} data-testid="bench-diag" role="region" aria-labelledby="bench-diag-title" aria-describedby="bench-diag-sub">
      <div className={frame.toolbar}>
        <h2 id="bench-diag-title" className={frame.viewTitle}>{t('bench.diag.title')}</h2>
        <p id="bench-diag-sub" className={frame.viewNote} title={t('bench.diag.sub')}>{t('bench.diag.sub')}</p>
        <span className={frame.toolbarEnd}>
          {one !== null && (
            <button type="button" className={styles.btn} data-act="diag-ack" disabled={one.unseen === 0} title={t('bench.diag.ackHelp')} onClick={() => ack(one.last, one.key)}>{t('bench.diag.ackOne')}</button>
          )}
          <button type="button" className={styles.btn} data-act="diag-ack-all" disabled={unseenAll === 0} title={t('bench.diag.ackHelp')} onClick={() => ack(lastAll)}><Icon name="check" size={14} />{t('bench.diag.ackAll')}</button>
          <button type="button" className={styles.btn} data-act="diag-debug" title={t('bench.debug.openHelp')} onClick={onDebug}><Icon name="copy" size={14} />{t('bench.debug.open')}</button>
        </span>
      </div>

      <div className={d.body}>
        <nav className={d.insts} aria-label={t('bench.diag.instruments')} data-testid="bench-diag-insts">
          <button type="button" className={d.inst} data-inst="" aria-pressed={shown === null} onClick={() => setKey(null)}>
            <span className={d.instName}>{t('bench.diag.all')}</span>
            <span className={d.instState} data-unseen={unseenAll > 0 ? '' : undefined}>
              {unseenAll > 0 ? <><span className={styles.troubleMark} aria-hidden="true" /> {t('bench.diag.unseen', { n: unseenAll })}</> : t('bench.diag.noUnseen')}
            </span>
          </button>
          {listed.map((l) => (
            <button key={l.key} type="button" className={d.inst} data-inst={l.key} data-status={l.status ?? 'gone'} aria-pressed={shown === l.key} onClick={() => setKey(l.key)}>
              <span className={d.instName}>{label(l)}</span>
              <span className={d.instState} data-unseen={l.unseen > 0 ? '' : undefined}>
                <span className={d.dot} aria-hidden="true" />
                {t(`bench.diag.st.${l.status ?? 'gone'}`)}
                {l.unseen > 0 && <> · <span className={styles.troubleMark} aria-hidden="true" /> {t('bench.diag.unseen', { n: l.unseen })}</>}
              </span>
            </button>
          ))}
        </nav>

        <div className={d.main}>
          <div className={d.filters}>
            <div className={d.chips} role="group" aria-label={t('bench.diag.kinds')} title={t('bench.diag.countsHelp')}>
              {chips.map((c) => (
                <button key={c.id} type="button" className={d.chip} data-kind={c.id} aria-pressed={kind === c.id} onClick={() => setKind(c.id)}>
                  {c.word} <b>{fmtCount(c.n)}</b>
                </button>
              ))}
            </div>
            <label className={d.search}>
              <span className={styles.srOnly}>{t('bench.diag.search')}</span>
              <Icon name="search" size={14} />
              <input type="search" className={styles.input} data-act="diag-find" value={text} placeholder={t('bench.diag.searchHint')} onChange={(e) => setText(e.target.value)} />
            </label>
          </div>

          <Rows rows={rows} names={names} acked={acked} rowH={phone ? CARD_H : ROW_H} chosen={chosen} onChoose={setChosen} t={t} kindWord={kindWord}
            empty={loaded ? t(kept === 0 ? 'bench.diag.empty' : 'bench.diag.noMatch') : ''} />

          {entry !== null && (
            <section className={d.entry} data-testid="bench-diag-entry" aria-label={t('bench.diag.entry')}>
              <dl>
                <dt>{t('bench.diag.date')}</dt><dd>{fmtStamp(entry.t)}</dd>
                <dt>{t('bench.diag.col.instrument')}</dt><dd>{names.get(entry.key) ?? entry.key}</dd>
                <dt>{t('bench.diag.col.kind')}</dt><dd>{kindWord(entry.kind)}{entry.warning ? ` (${t('bench.diag.warning')})` : ''}</dd>
                <dt>{t('bench.diag.col.message')}</dt><dd>{said(entry.message, t)}</dd>
                <dt>{t('bench.diag.col.command')}</dt><dd className={d.mono}>{entry.command ?? t('bench.diag.none')}</dd>
                <dt>{t('bench.diag.col.raw')}</dt><dd className={d.mono}>{entry.raw !== '' ? entry.raw : t('bench.diag.none')}</dd>
              </dl>
              <button type="button" className={frame.iconBtn} aria-label={t('bench.diag.entryClose')} title={t('bench.diag.entryClose')} onClick={() => setChosen(null)}><Icon name="close" /></button>
            </section>
          )}

          <div className={d.summary}>
            <p className={d.showing} role="status" data-testid="bench-diag-showing">
              {!loaded ? (slow ? t('bench.diag.loading') : '') : t('bench.diag.showing', { shown: fmtCount(rows.length), kept: fmtCount(kept) })}
              {loaded && dropped > 0 && <span className={styles.dim}> {t('bench.diag.dropped', { n: fmtCount(dropped) })}</span>}
            </p>
            <p className={d.note} title={t('bench.diag.missedNote')}>{t('bench.diag.missedNote')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

interface RowsProps {
  rows: readonly DiagEntry[];
  names: ReadonlyMap<string, string>;
  acked: ReadonlyMap<string, number>;
  rowH: number;
  chosen: number | null;
  onChoose: (seq: number | null) => void;
  t: TFunc;
  kindWord: (k: DiagKind) => string;
  empty: string;
}

/** The entries as a table (stacked cards on a phone), windowed: only the rows in sight and a few more are drawn. */
const Rows = memo(function Rows({ rows, names, acked, rowH, chosen, onChoose, t, kindWord, empty }: RowsProps) {
  const box = useRef<HTMLDivElement | null>(null);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(480);
  const frame = useRef(0);
  useEffect(() => {
    const el = box.current;
    if (el === null) return undefined;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(frame.current); };
  }, []);
  const onScroll = (): void => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => { if (box.current !== null) setTop(box.current.scrollTop); });
  };
  const n = rows.length;
  const first = Math.max(0, Math.floor(top / rowH) - OVER);
  const end = Math.min(n, Math.ceil((top + height) / rowH) + OVER);
  const drawn: React.ReactNode[] = [];
  for (let r = first; r < end; r++) {
    const e = rows[r];
    const isNew = e.warning && e.seq > (acked.get(e.key) ?? 0);
    drawn.push(
      <div key={e.seq} role="row" aria-rowindex={r + 2} className={d.row} data-seq={e.seq} data-kind={e.kind} data-warning={e.warning ? '' : undefined}
        data-new={isNew ? '' : undefined} data-chosen={chosen === e.seq ? '' : undefined} style={{ transform: `translateY(${r * rowH}px)` }}>
        <span role="cell" className={d.cTime}>
          <button type="button" className={d.timeBtn} aria-pressed={chosen === e.seq} title={t('bench.diag.showEntry')} onClick={() => onChoose(chosen === e.seq ? null : e.seq)}>{fmtClock(e.t)}</button>
        </span>
        <span role="cell" className={d.cInst}>{names.get(e.key) ?? e.key}</span>
        <span role="cell" className={d.cKind}>
          {e.warning && <span className={d.warnMark} aria-hidden="true" />}
          {kindWord(e.kind)}
          {isNew && <span className={d.newTag}>{t('bench.diag.new')}</span>}
        </span>
        <span role="cell" className={d.cMsg} title={said(e.message, t)}>{said(e.message, t)}</span>
        <span role="cell" className={d.cCmd} title={e.command ?? undefined}>{e.command ?? ''}</span>
        <span role="cell" className={d.cRaw} title={e.raw !== '' ? e.raw : undefined}>{e.raw}</span>
      </div>,
    );
  }
  return (
    <div role="table" className={d.table} aria-label={t('bench.diag.table')} aria-rowcount={n + 1} data-testid="bench-diag-table" data-rows={n}>
      <div role="rowgroup" className={d.thead}>
        <div role="row" aria-rowindex={1} className={d.headRow}>
          <span role="columnheader">{t('bench.diag.col.time')}</span>
          <span role="columnheader">{t('bench.diag.col.instrument')}</span>
          <span role="columnheader">{t('bench.diag.col.kind')}</span>
          <span role="columnheader">{t('bench.diag.col.message')}</span>
          <span role="columnheader">{t('bench.diag.col.command')}</span>
          <span role="columnheader">{t('bench.diag.col.raw')}</span>
        </div>
      </div>
      <div role="rowgroup" ref={box} className={d.scroller} tabIndex={0} aria-label={t('bench.diag.table')} onScroll={onScroll}>
        <div role="presentation" className={d.spacer} style={{ height: `${n * rowH}px`, ['--row-h' as string]: `${rowH}px` }}>{drawn}</div>
        {n === 0 && empty !== '' && <p className={d.empty}>{empty}</p>}
      </div>
    </div>
  );
});
