import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BenchSettings } from '../../lib/bench/view/settings';
import { DEFAULT_PARTS, DIAG_KEEP, type DebugParts, type PageInfo, debugCsv, debugExport, debugFileName, fmtStamp } from '../../lib/bench/view/diag';
import type { BenchClient } from '../../lib/bench/worker/client';
import { type DebugLogView, type DebugReport, errorText } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import { getPageHeadMeta } from '../../lib/ui/pageHeadMeta';
import styles from '../../styles/Bench.module.css';
import d from '../../styles/BenchDiag.module.css';
import { fmtBytes, fmtCount } from './live';
import { useModal } from './diagOpen';

interface Props {
  client: BenchClient;
  settings: BenchSettings;
  /** What else the page shows now (the view, whether the diagnostics view is open), for the report's page part. */
  view: Record<string, unknown>;
  /** G3: the opt-in debug log as the snapshot has it; its state and summary are one more part (never its lines). */
  log: DebugLogView | null;
  onClose: () => void;
}

/** The visitor's choice of parts, remembered in this browser. */
const PARTS_KEY = 'bench.debug.parts';
const QUIET_MS = 150;
const COPIED_MS = 2000;
type Flag = Exclude<keyof DebugParts, 'entries'>;
const FLAGS: readonly Flag[] = ['instruments', 'counters', 'diagnostics', 'session', 'page', 'debugLog'];

function readParts(): DebugParts {
  try {
    const o = JSON.parse(window.localStorage.getItem(PARTS_KEY) ?? 'null') as Partial<DebugParts> | null;
    if (o === null || typeof o !== 'object') return DEFAULT_PARTS;
    const p: DebugParts = { ...DEFAULT_PARTS };
    for (const f of FLAGS) if (typeof o[f] === 'boolean') p[f] = o[f] as boolean;
    if (typeof o.entries === 'number' && Number.isFinite(o.entries)) p.entries = Math.max(0, Math.min(DIAG_KEEP, Math.round(o.entries)));
    return p;
  } catch {
    return DEFAULT_PARTS;
  }
}

function pageInfo(settings: BenchSettings, view: Record<string, unknown>): PageInfo {
  const meta = getPageHeadMeta(window.location.pathname);
  return {
    route: meta.route,
    commit: meta.commitShort,
    lastChanged: meta.lastChanged,
    userAgent: navigator.userAgent,
    language: document.documentElement.lang || navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen: { width: window.screen.width, height: window.screen.height, pixelRatio: window.devicePixelRatio },
    window: { width: window.innerWidth, height: window.innerHeight },
    theme: document.documentElement.getAttribute('data-ds-theme') ?? '',
    settings,
    view,
  };
}

/** Offers a download from inside the dialog (the page behind a modal dialog is inert). */
function save(text: string, type: string, name: string, inside: HTMLElement | null): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.hidden = true;
  (inside ?? document.body).appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * "Copy debug" (step X5, R1's W2): the worker's debug report (worker/debug.ts) taken when the dialog opens, plus
 * the page's own settings and environment, with the parts the visitor ticks (never a file's contents), its size,
 * and Copy to clipboard (JSON, the main button), Download JSON and Download CSV. A refused clipboard shows the text
 * selected in a field to copy by hand.
 */
export default function DebugDialog({ client, settings, view, log, onClose }: Props) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement | null>(null);
  const copyRef = useRef<HTMLButtonElement | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const [report, setReport] = useState<DebugReport | null>(null);
  const [page, setPage] = useState<PageInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [parts, setParts] = useState<DebugParts>(DEFAULT_PARTS);
  const [copied, setCopied] = useState(false);
  const [refused, setRefused] = useState(false);
  useModal(ref, () => copyRef.current);
  useEffect(() => setParts(readParts()), []);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const viewRef = useRef(view);
  viewRef.current = view;
  const take = useCallback((): (() => void) => {
    let gone = false;
    setSlow(false);
    setError(null);
    setReport(null);
    const quiet = window.setTimeout(() => { if (!gone) setSlow(true); }, QUIET_MS);
    client.debug(DIAG_KEEP).then(
      (r) => { if (!gone) { setReport(r); setPage(pageInfo(settingsRef.current, viewRef.current)); } },
      (e) => { if (!gone) setError(errorText(e)); },
    ).finally(() => window.clearTimeout(quiet));
    return () => { gone = true; window.clearTimeout(quiet); };
  }, [client]);
  useEffect(() => take(), [take]);
  useEffect(() => {
    if (!copied) return undefined;
    const h = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(h);
  }, [copied]);

  const change = (p: Partial<DebugParts>): void => {
    setParts((old) => {
      const next = { ...old, ...p };
      try { window.localStorage.setItem(PARTS_KEY, JSON.stringify(next)); } catch { /* this visit only */ }
      return next;
    });
    setRefused(false);
  };

  // The debug log's part as it was when the report was taken (Again takes both anew).
  const logRef = useRef(log);
  logRef.current = log;
  const [logAt, setLogAt] = useState<DebugLogView | null>(null);
  useEffect(() => { if (report !== null) setLogAt(logRef.current); }, [report]);
  const exported = useMemo(() => (report !== null && page !== null ? debugExport(report, parts, page, logAt) : null), [report, page, parts, logAt]);
  const json = useMemo(() => (exported !== null ? JSON.stringify(exported, null, 2) : ''), [exported]);
  const bytes = useMemo(() => new TextEncoder().encode(json).length, [json]);
  let entries = 0;
  if (exported !== null && Array.isArray(exported.instruments)) {
    for (const i of exported.instruments as { diagnostics?: { entries: unknown[] } }[]) entries += i.diagnostics !== undefined ? i.diagnostics.entries.length : 0;
  }

  // The main button takes the focus once there is something to copy (it is disabled while the report is taken),
  // unless the visitor has moved it already.
  const ready = exported !== null;
  useEffect(() => {
    const a = document.activeElement;
    if (ready && copyRef.current !== null && (a === ref.current || (a instanceof HTMLElement && a.dataset.act === 'debug-close'))) copyRef.current.focus();
  }, [ready]);

  const copy = (): void => {
    if (json === '') return;
    const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    const p = clip !== undefined && typeof clip.writeText === 'function' ? clip.writeText(json) : Promise.reject(new Error('no clipboard'));
    p.then(() => { setRefused(false); setCopied(true); }, () => setRefused(true));
  };
  useEffect(() => {
    if (refused && areaRef.current !== null) {
      areaRef.current.focus();
      areaRef.current.select();
    }
  }, [refused]);
  const stamp = report !== null ? report.t : Date.now();

  return (
    <dialog
      ref={ref}
      className={`${d.dialog} ${d.small}`}
      data-testid="bench-debug"
      aria-labelledby="bench-debug-title"
      aria-describedby="bench-debug-sub"
      onClose={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className={d.surface}>
        <header className={d.head}>
          <div className={d.headText}>
            <h2 id="bench-debug-title" className={d.title}>{t('bench.debug.title')}</h2>
            <p id="bench-debug-sub" className={d.sub}>
              {report !== null ? t('bench.debug.sub', { time: fmtStamp(report.t) }) : slow ? t('bench.debug.taking') : ' '}
            </p>
          </div>
          <button type="button" className={styles.btn} data-act="debug-close" onClick={onClose}>{t('bench.diag.close')}</button>
        </header>
        {error !== null && <p className={styles.alert} role="alert">{t('bench.debug.failed', { why: error })}</p>}

        <fieldset className={d.parts}>
          <legend>{t('bench.debug.parts')}</legend>
          {FLAGS.map((f) => (
            <label key={f} className={d.part}>
              <input type="checkbox" data-part={f} checked={parts[f] === true} onChange={(e) => change({ [f]: e.target.checked })} />
              <span>{t(`bench.debug.p.${f}`)}</span>
            </label>
          ))}
          <label className={d.entriesField}>
            <span>{t('bench.debug.p.entries')}</span>
            <input type="number" className={`${styles.input} ${d.num}`} data-part="entries" min={0} max={DIAG_KEEP} step={50} disabled={!parts.diagnostics} value={parts.entries}
              onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) change({ entries: Math.max(0, Math.min(DIAG_KEEP, Math.round(v))) }); }} />
          </label>
        </fieldset>

        <p className={d.size} data-testid="bench-debug-size" data-bytes={exported !== null ? bytes : undefined}>
          {exported !== null && <>{t('bench.debug.size', { size: fmtBytes(bytes) })}{parts.diagnostics && <span className={styles.dim}> · {t('bench.debug.entries', { n: fmtCount(entries) })}</span>}</>}
        </p>

        <div className={d.debugActions}>
          <button type="button" ref={copyRef} className={styles.btnPrimary} data-act="debug-copy" disabled={exported === null} onClick={copy}>{t('bench.debug.copy')}</button>
          <button type="button" className={styles.btn} data-act="debug-json" disabled={exported === null}
            onClick={() => save(json, 'application/json', debugFileName(stamp, 'json'), ref.current)}>{t('bench.debug.json')}</button>
          <button type="button" className={styles.btn} data-act="debug-csv" disabled={exported === null} title={t('bench.debug.csvHelp')}
            onClick={() => exported !== null && save(debugCsv(exported), 'text/csv', debugFileName(stamp, 'csv'), ref.current)}>{t('bench.debug.csv')}</button>
          <button type="button" className={styles.btnQuiet} data-act="debug-again" onClick={() => { take(); }}>{t('bench.debug.again')}</button>
          <span className={d.copied} role="status" data-testid="bench-debug-copied">{copied ? t('bench.debug.copied') : ''}</span>
        </div>

        {refused && (
          <div className={d.refused}>
            <p role="alert">{t('bench.debug.refused')}</p>
            <textarea ref={areaRef} className={d.area} readOnly value={json} aria-label={t('bench.debug.text')} data-testid="bench-debug-text" rows={10} />
          </div>
        )}
      </div>
    </dialog>
  );
}
