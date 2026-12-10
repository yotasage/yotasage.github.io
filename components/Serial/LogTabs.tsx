// The Logs view's tabbed reader (U3b, R17, D460–D467): the right side of the view, several saved logs open at once,
// each read-only in its own tab with the Monitor's terminal, find, filters, selection and copy. A press in the tree
// previews a log in one reused tab (its name in italics); a double-click, Enter on the tab, Keep open, a find or a
// filter keeps it. The tab list follows the WAI-ARIA tabs pattern (one Tab stop; ← → Home End show the next tab, Delete
// closes it, Enter keeps it); × and a middle-click close a tab. Each tab's head has the log's name and state, Details
// (U3a's facts), Download, Save to folder and Delete (asks, through the view); a log still being written says up to
// when it was read, with Reload (D465). While a log is read the tab shows the share and the time left, with Stop. On a
// phone one log at a time with a picker of the open ones. The tabs live in logViewer.ts for the visit (D462).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type Ref } from 'react';
import { ColorRuleSet } from '../../lib/serial/page/colorRules';
import { tabMove } from '../../lib/serial/page/logTabs';
import type { LogRow } from '../../lib/serial/page/logs';
import type { TFunc } from '../../lib/ui/i18n';
import { useTheme } from '../../lib/ui/theme';
import { estimateTimeLeft } from '../../lib/waits/timeLeft';
import lg from '../../styles/SerialLoggers.module.css';
import v from '../../styles/SerialLogView.module.css';
import tc from '../../styles/SerialTerminal.module.css';
import { copySelection, type CopyMode } from './copySelection';
import { IconClose } from './icons';
import { FilterBar, FindBar } from './lazy';
import { LogFacts, LogFileActions, rowName, stampText } from './LogDetails';
import { clearNote, closeLog, keepLog, reloadLog, setDetails, setFilters, setTop, showLog, stopLog, viewer, type TabRun } from './logViewer';
import Terminal from './Terminal';
import type { TerminalView } from './terminalView';
import { useLogReading } from './useLogReading';
import type { Loggers } from './useLoggers';
import { formatBytes } from './usePorts';
import type { Reading } from './useReading';

export interface LogTabsProps {
  t: TFunc;
  lo: Loggers;
  rd: Reading;
  wrap: boolean;
  /** Delete through the view's question. */
  onAsk: (row: LogRow) => void;
  /** The phone's way back to the browser. */
  onBack: () => void;
  /** Takes the focus when the reader replaces the browser on a phone. */
  headRef: Ref<HTMLHeadingElement>;
}

const tabId = (i: number) => `serial-lv-tab-${i}`;
const pct = (x: number) => `${Math.floor(Math.min(1, Math.max(0, x)) * 100)} %`;
const NO_FROZEN = () => undefined;

/** The read under way: what, its share and the time left, with Stop. */
function Progress({ t, run, name, onStop }: { t: TFunc; run: TabRun; name: string; onStop: () => void }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  const share = run.of > 0 ? run.done / run.of : 0;
  const left = estimateTimeLeft(run.progress, now);
  const leftText = !left ? '' : left.unit === 's' ? t('serial.wait.left.s', { n: left.n }) : left.unit === 'min' ? t('serial.wait.left.min', { n: left.n }) : t('serial.wait.left.under');
  return (
    <div className={v.reading} role="status" data-testid="serial-logtab-progress" data-phase={run.phase}>
      <span className={v.readingWhat}>{t(run.phase === 'copying' ? 'serialLogView.tab.copying' : 'serialLogView.tab.reading', { name })}</span>
      <span className={v.readingNum}>{run.of > 0 ? `${pct(share)} · ${formatBytes(run.done)} / ${formatBytes(run.of)}` : ''}</span>
      {leftText && <span className={v.readingNum}>{leftText}</span>}
      <progress className={v.readingBar} max={1} value={run.of > 0 ? share : undefined} aria-label={t('serialLogView.tab.reading', { name })} />
      {run.phase === 'reading' && (
        <button type="button" className={lg.act} onClick={onStop} data-testid="serial-logtab-stop">{t('serialLogView.tab.stop')}</button>
      )}
    </div>
  );
}

export default function LogTabs({ t, lo, rd, wrap, onAsk, onBack, headRef }: LogTabsProps) {
  const s = useSyncExternalStore(viewer.subscribe, viewer.get, viewer.get);
  const L = lo.logs;
  const { theme } = useTheme();
  const viewRef = useRef<TerminalView | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const focusTab = useRef<string | null>(null);
  const active = s.list.active;
  const run = active ? s.runs[active] ?? null : null;
  const byKey = useMemo(() => new Map(L.rows.map((r) => [r.key, r])), [L.rows]);
  const rowOf = (k: string): LogRow | null => byKey.get(k) ?? s.rows[k] ?? null;
  const row = active ? rowOf(active) : null;
  const mirror = run?.mirror ?? null;
  const deps = useMemo(() => ({ kept: L.kept }), [L.kept]);
  const c = viewer.client();

  const rr = useLogReading({
    t, client: viewer.client, viewRef, tab: active, src: run?.src ?? null, mirror, filters: run?.filters ?? [],
    setFilters, keep: keepLog, say: rd.say,
  });

  // the page's colour rules, as on the Monitor
  const rules = rd.settings.rules.list;
  const ruleSet = useMemo(() => {
    const list = rules.filter((r) => r.on);
    return list.length ? new ColorRuleSet(list, theme) : null;
  }, [rules, theme]);
  useEffect(() => viewRef.current?.setRules(ruleSet), [ruleSet, mirror]);
  // no "Log this value" here: no logger runs over a saved log (D253, BL601); the terminal's menu reads the same flag
  useEffect(() => {
    if (viewRef.current) viewRef.current.picks = false;
  }, [mirror]);

  // batches of the tabs' sources reach this view (the Monitor's schedules only its own)
  useEffect(() => {
    if (!c) return undefined;
    const offs = [c.on('batch', () => viewRef.current?.schedule()), c.on('restart', () => viewRef.current?.schedule())];
    return () => offs.forEach((f) => f());
  }, [c]);

  // back to where the tab was left (the view unmounts on the Monitor); where it is, when leaving
  const shownSrc = run?.src ?? null;
  useEffect(() => {
    const key = active, top = key ? viewer.get().runs[key]?.top ?? -1 : -1;
    if (key && mirror && top >= 0) requestAnimationFrame(() => viewRef.current?.scrollToLine(top, 'start'));
    return () => {
      const vw = viewRef.current;
      if (key && vw && mirror) setTop(key, vw.following ? -1 : vw.topLine());
    };
  }, [active, shownSrc, mirror]);

  // Ctrl+F and Ctrl+Shift+F in the Logs view: find and filter in the shown tab; Escape in the tab closes them (the shell
  // keeps Escape from React's handlers in this view, D349)
  const keys = useRef({ rr, mirror });
  keys.current = { rr, mirror };
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const k = keys.current;
      if (!k.mirror || !(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'f') return;
      e.preventDefault();
      if (e.shiftKey) k.rr.openFilter();
      else k.rr.openFind();
    };
    window.addEventListener('keydown', onKey);
    const body = bodyRef.current;
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const k = keys.current.rr;
      if (k.find.open) k.closeFind();
      else if (k.filterOpen) {
        k.setFilterOpen(false);
        body?.querySelector<HTMLElement>('[data-testid=serial-scroller]')?.focus({ preventScroll: true });
      }
    };
    body?.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('keydown', onKey);
      body?.removeEventListener('keydown', onEsc);
    };
  }, [active]);

  useEffect(() => {
    const k = focusTab.current;
    focusTab.current = null;
    if (k) listRef.current?.querySelector<HTMLElement>(`[role=tab][data-key="${CSS.escape(k)}"]`)?.focus();
  });

  const close = (key: string, focus: boolean) => {
    const i = s.list.tabs.findIndex((x) => x.key === key);
    closeLog(key);
    if (focus) {
      const next = viewer.get().list;
      focusTab.current = next.tabs[Math.min(i, next.tabs.length - 1)]?.key ?? null;
    }
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, key: string) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Delete') {
      e.preventDefault();
      close(key, true);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      keepLog(key);
      return;
    }
    const to = tabMove(s.list, key, e.key);
    if (!to) return;
    e.preventDefault();
    showLog(to);
    focusTab.current = to;
  };
  const onCopy = (mode?: CopyMode) => void copySelection(viewRef.current, viewer.client(), typeof mode === 'string' ? mode : 'shown', t, rd.say);

  if (!s.list.tabs.length || !active || !row || !run) {
    return (
      <p className={v.empty} data-testid="serial-logview-empty">
        {t('serialLogView.pick')}
      </p>
    );
  }

  const name = rowName(row);
  const reading = run.phase === 'copying' || run.phase === 'reading';
  const stillWriting = row.status === 'writing';
  const ai = s.list.tabs.findIndex((x) => x.key === active);
  const preview = s.list.tabs[ai]?.preview ?? false;
  const source = run.src ? [{ id: run.src, name, kind: 'file' as const, file: name, settings: t('serialFiles.readOnly') }] : [];
  return (
    <div className={v.reader} data-testid="serial-logtabs">
      <div ref={listRef} className={`${tc.tabs} ${v.tabs}`} role="tablist" aria-label={t('serialLogView.tab.list')} data-testid="serial-logtab-list">
        {s.list.tabs.map((x, i) => {
          const r = rowOf(x.key);
          const n = r ? rowName(r) : x.key;
          const on = x.key === active;
          return (
            <div key={x.key} className={v.tabWrap} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close(x.key, false); } }} onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}>
              <button
                type="button"
                role="tab"
                id={tabId(i)}
                className={`${tc.tab} ${x.preview ? v.preview : ''}`}
                aria-selected={on}
                aria-controls="serial-lv-panel"
                tabIndex={on ? 0 : -1}
                title={x.preview ? t('serialLogView.tab.previewTitle', { name: n }) : n}
                onClick={() => showLog(x.key)}
                onDoubleClick={() => keepLog(x.key)}
                onKeyDown={(e) => onTabKey(e, x.key)}
                data-testid="serial-logtab"
                data-key={x.key}
                data-preview={x.preview ? '' : undefined}
              >
                {r?.status === 'writing' && <span className={tc.dot} data-state="open" aria-hidden="true" />}
                <span className={tc.tabName}>{n}</span>
              </button>
              <button type="button" className={tc.tabClose} tabIndex={-1} aria-label={t('serialLogView.tab.close', { name: n })} title={t('serialLogView.tab.closeTitle', { name: n })} onClick={() => close(x.key, false)} data-testid="serial-logtab-close">
                <IconClose />
              </button>
            </div>
          );
        })}
      </div>
      <div ref={bodyRef} id="serial-lv-panel" className={v.panel} role="tabpanel" aria-labelledby={tabId(ai)} data-testid="serial-logtab-body">
        <div data-testid="serial-logview-details" data-key={row.key} data-status={row.status} data-phase={run.phase} className={v.tabHead}>
          <div className={v.headRow}>
            <button type="button" className={`${lg.act} ${v.back}`} onClick={onBack} data-testid="serial-logview-back">
              ‹ {t('serialLogView.back')}
            </button>
            {s.list.tabs.length > 1 && (
              <label className={v.picker}>
                <span className={v.srOnly}>{t('serialLogView.tab.pick')}</span>
                <select value={active} onChange={(e) => showLog(e.target.value)} data-testid="serial-logtab-pick">
                  {s.list.tabs.map((x) => {
                    const r = rowOf(x.key);
                    return <option key={x.key} value={x.key}>{r ? rowName(r) : x.key}</option>;
                  })}
                </select>
              </label>
            )}
            <button type="button" className={`${lg.act} ${v.phoneClose}`} onClick={() => close(active, false)} aria-label={t('serialLogView.tab.close', { name })} data-testid="serial-logtab-close-phone">
              <IconClose />
            </button>
          </div>
          <div className={v.headRow}>
            <h3 ref={headRef} className={`${v.detailHead} ${preview ? v.preview : ''}`} tabIndex={-1} data-testid="serial-logview-name">{name}</h3>
            <span className={v.chip} data-status={row.status}>{t(`serialLogView.short.${row.status}`)}</span>
            <span className={v.meta} data-testid="serial-logtab-count">
              {run.phase === 'ready' || run.phase === 'stopped' ? t(run.lines === 1 ? 'serialLogView.tab.lines1' : 'serialLogView.tab.lines', { n: run.lines.toLocaleString(), size: formatBytes(run.bytes) }) : ''}
            </span>
          </div>
          <div className={v.acts}>
            <button type="button" className={lg.act} aria-expanded={s.details} aria-controls="serial-lv-facts" onClick={() => setDetails(!s.details)} data-testid="serial-logtab-details">
              {t('serialLogView.tab.details')}
            </button>
            {preview && (
              <button type="button" className={lg.act} onClick={() => keepLog(active)} title={t('serialLogView.tab.keepTitle')} data-testid="serial-logtab-keep">
                {t('serialLogView.tab.keep')}
              </button>
            )}
            <LogFileActions t={t} lo={lo} row={row} onAsk={onAsk} />
          </div>
          <div id="serial-lv-facts" className={v.factsBox} hidden={!s.details} data-testid="serial-logtab-facts">
            <LogFacts t={t} lo={lo} row={row} />
          </div>
        </div>
        {s.note && (
          <p className={v.tabNote} role="status" data-testid="serial-logtab-note">
            {t('serialLogView.tab.room', { names: s.note.names.join(', ') })}
            <button type="button" className={lg.act} onClick={clearNote}>{t('serialLogView.tab.ok')}</button>
          </p>
        )}
        {run.writing && run.phase !== 'failed' && (
          <p className={v.tabNote} data-testid="serial-logtab-writing" data-still={stillWriting ? '' : undefined}>
            <span>{t(stillWriting ? 'serialLogView.tab.writing' : 'serialLogView.tab.closedSince', { time: stampText(run.readAt).slice(11) })}</span>
            <button type="button" className={lg.act} data-primary="" onClick={() => reloadLog(row, deps)} data-testid="serial-logtab-reload">{t('serialLogView.tab.reload')}</button>
          </p>
        )}
        {run.phase === 'stopped' && (
          <p className={v.tabNote} data-testid="serial-logtab-stopped">
            <span>{t('serialLogView.tab.stopped', { share: pct(run.of > 0 ? run.done / run.of : 0) })}</span>
            <button type="button" className={lg.act} onClick={() => reloadLog(row, deps)} data-testid="serial-logtab-reload">{t('serialLogView.tab.readAll')}</button>
          </p>
        )}
        {run.cut && run.phase === 'ready' && (
          <p className={v.tabNote} data-testid="serial-logtab-cut">{t('serialLogView.tab.cut', { n: run.lines.toLocaleString(), max: run.max.toLocaleString() })}</p>
        )}
        {reading && <Progress t={t} run={run} name={name} onStop={() => stopLog(active)} />}
        {run.phase === 'failed' && (
          <p className={v.tabNote} role="alert" data-testid="serial-logtab-failed">
            <span>{run.error === '@elsewhere' ? t('serialLogView.tab.elsewhere') : t('serialLogView.tab.failed', { message: run.error ?? '' })}</span>
            <button type="button" className={lg.act} onClick={() => reloadLog(row, deps)} data-testid="serial-logtab-reload">{t('serialLogView.tab.retry')}</button>
          </p>
        )}
        {run.phase === 'empty' && <p className={v.tabNote} data-testid="serial-logtab-emptylog">{t(stillWriting ? 'serialLogView.tab.emptyWriting' : 'serialLogView.tab.empty')}</p>}
        {run.phase === 'raw' && <p className={v.tabNote} data-testid="serial-logtab-raw">{t('serialLogView.tab.raw')}</p>}
        {mirror && rr.find.open && <FindBar rd={rr} />}
        {mirror && (rr.filterOpen || rr.filterList.length > 0) && <FilterBar rd={rr} />}
        {mirror && (
          <div className={v.term}>
            <Terminal
              t={t}
              sources={source}
              active={run.src}
              states={{}}
              onActivate={NO_FROZEN}
              onClose={NO_FROZEN}
              mirror={mirror}
              view={rd.settings.view}
              wrap={wrap}
              start={row.start}
              frozen={false}
              onFrozen={NO_FROZEN}
              viewRef={viewRef}
              onCopy={onCopy}
            />
          </div>
        )}
      </div>
    </div>
  );
}
