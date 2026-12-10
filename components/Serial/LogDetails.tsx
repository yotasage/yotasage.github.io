// The Logs view's right side (U3a, R17, D426): the selected log's details (name, logger, port, format, size, lines,
// state, where it is saved, start and end, which visit) and the actions that stay with the file (Open as a read-only
// tab on the Monitor, Download, Save to folder, Delete, which asks). U3b puts its tabbed reader in this place: LogsView
// renders `LogPane` (this file's default) with `LogPaneProps`; LogFileActions and LiveCounts are for its tabs' heads.
import { type Ref, useSyncExternalStore } from 'react';
import { openCounts } from '../../lib/serial/page/logTree';
import { rowActions, type LogRow } from '../../lib/serial/page/logs';
import type { TFunc } from '../../lib/ui/i18n';
import lg from '../../styles/SerialLoggers.module.css';
import v from '../../styles/SerialLogView.module.css';
import { portLabel } from './LoggersPanel';
import { formatBytes } from './usePorts';
import type { LoggerLive, Loggers } from './useLoggers';

const pad = (n: number) => String(n).padStart(2, '0');

/** `2026-12-10 14:03:05` in local time. */
export function stampText(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Bytes and lines of a row; a file being written follows its logger's counters (D422), the only part that re-renders. */
export function useRowCounts(live: LoggerLive, row: LogRow): { bytes: number; records: number } {
  useSyncExternalStore(live.subscribe, live.get, () => 0);
  if (row.status !== 'writing' || !row.live) return { bytes: row.size, records: row.entry.records };
  return openCounts(row.entry, live.infos.values(), live.files.get(row.entry.logger));
}

/** A writing file's size (and lines), live at most four times a second (LoggerLive). */
export function LiveCounts({ live, row, lines = false }: { live: LoggerLive; row: LogRow; lines?: boolean }) {
  const c = useRowCounts(live, row);
  return <>{lines ? c.records.toLocaleString() : formatBytes(c.bytes)}</>;
}

export interface LogFileActionsProps {
  t: TFunc;
  lo: Loggers;
  row: LogRow;
  onOpen: (row: LogRow) => void;
  onAsk: (row: LogRow) => void;
}

/** Open, Download, Save to folder (where a folder can be picked) and Delete (asks), each off with its reason. */
export function LogFileActions({ t, lo, row, onOpen, onAsk }: LogFileActionsProps) {
  const L = lo.logs;
  const a = rowActions(row, L.canPick);
  const writing = row.status === 'writing';
  const raw = row.entry.format === 'raw';
  return (
    <div className={v.acts} data-testid="serial-logview-acts">
      <button type="button" className={lg.act} data-primary="" disabled={writing || raw} onClick={() => onOpen(row)} title={t(writing ? 'serialLogView.openWriting' : raw ? 'serialLogView.openRaw' : 'serialLogView.openTitle')} data-testid="serial-log-openrow">
        {t('serialLogView.open')}
      </button>
      <button type="button" className={lg.act} disabled={!a.download} onClick={() => void L.download(row)} title={t('serialLogView.downloadTitle')} data-testid="serial-log-download">
        {t('serialLogView.download')}
      </button>
      {L.canPick && (
        <button type="button" className={lg.act} disabled={!a.save} onClick={() => void L.save(row)} title={t('serialLogView.saveTitle')} data-testid="serial-log-save">
          {t('serialLogView.save')}
        </button>
      )}
      <button type="button" className={lg.act} disabled={!a.remove} onClick={() => onAsk(row)} title={a.remove ? t('serialLogView.deleteTitle') : t('serialLogView.deleteOpen')} data-testid="serial-log-delete">
        {t('serialLogView.delete')}
      </button>
    </div>
  );
}

export interface LogPaneProps extends Omit<LogFileActionsProps, 'row'> {
  /** The selected log, or null. */
  row: LogRow | null;
  /** The phone's way back to the browser (hidden above 768 px). */
  onBack: () => void;
  /** Takes the focus when the pane replaces the browser on a phone. */
  headRef: Ref<HTMLHeadingElement>;
}

function whereText(t: TFunc, r: LogRow): string {
  if (r.status === 'folder' && r.entry.target) return t('serialLogView.where.folder', { name: r.entry.target });
  if (r.status === 'downloaded') return t('serialLogView.where.downloaded', { name: r.entry.target || r.entry.name });
  if (r.status === 'browser' && r.entry.dest === 'browser') return t('serialLogView.where.browser');
  return t(`serialLogs.where.${r.entry.dest === 'folder' ? 'folder' : r.entry.dest === 'download' ? 'download' : 'browser'}`);
}

/** The right side: the selected log's details and actions, or a line saying to choose one. */
export default function LogPane({ t, lo, row, onOpen, onAsk, onBack, headRef }: LogPaneProps) {
  if (!row) {
    return (
      <p className={v.empty} data-testid="serial-logview-empty">
        {t('serialLogView.pick')}
      </p>
    );
  }
  const e = row.entry;
  const logger = lo.list.find((x) => x.spec.name === e.logger);
  const name = row.status === 'folder' && e.target ? e.target : e.name;
  const fmt = e.format === 'json' ? 'JSON' : e.format.toUpperCase();
  return (
    <div data-testid="serial-logview-details" data-key={row.key} data-status={row.status}>
      <button type="button" className={`${lg.act} ${v.back}`} onClick={onBack} data-testid="serial-logview-back">
        ‹ {t('serialLogView.back')}
      </button>
      <h3 ref={headRef} className={v.detailHead} tabIndex={-1} data-testid="serial-logview-name">{name}</h3>
      <dl className={v.facts}>
        <dt>{t('serialLogView.d.logger')}</dt>
        <dd data-testid="serial-logview-logger">{logger ? e.logger : t('serialLogView.d.noLogger', { name: e.logger })}</dd>
        {logger && (
          <>
            <dt>{t('serialLogView.d.port')}</dt>
            <dd>{portLabel(t, logger)}</dd>
          </>
        )}
        <dt>{t('serialLogView.d.format')}</dt>
        <dd>{fmt}</dd>
        <dt>{t('serialLogView.d.size')}</dt>
        <dd data-testid="serial-logview-size">{row.status === 'writing' ? <LiveCounts live={lo.live} row={row} /> : formatBytes(row.size)}</dd>
        <dt>{t('serialLogView.d.lines')}</dt>
        <dd data-testid="serial-logview-lines">{row.status === 'writing' ? <LiveCounts live={lo.live} row={row} lines /> : e.records.toLocaleString()}</dd>
        <dt>{t('serialLogView.d.state')}</dt>
        <dd><span className={v.chip} data-status={row.status}>{t(`serialLogView.status.${row.status}`)}</span></dd>
        <dt>{t('serialLogView.d.where')}</dt>
        <dd>{whereText(t, row)}</dd>
        <dt>{t('serialLogView.d.started')}</dt>
        <dd>{stampText(row.start)}</dd>
        <dt>{t('serialLogView.d.ended')}</dt>
        <dd>{row.end ? stampText(row.end) : row.status === 'writing' ? t('serialLogView.d.open') : '—'}</dd>
        <dt>{t('serialLogView.d.visit')}</dt>
        <dd>{row.live ? t('serialLogView.thisVisit') : t('serialLogView.earlier')}</dd>
      </dl>
      <LogFileActions t={t} lo={lo} row={row} onOpen={onOpen} onAsk={onAsk} />
    </div>
  );
}
