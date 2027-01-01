// A saved log's details and the actions that stay with the file (U3a, R17, D421; U3b, D466): the facts (name, logger,
// port, format, size, lines, state, where it is saved, start and end, which visit), shown by the Details toggle in a
// Logs view tab's head (LogTabs.tsx), and Download, Save to folder and Delete (which asks), each off with its reason.
// A file being written follows its logger's counters (LiveCounts, the only part that re-renders with them).
import { useSyncExternalStore } from 'react';
import { openCounts } from '../../lib/logging/page/logTree';
import { rowActions, type LogRow } from '../../lib/logging/page/logs';
import type { TFunc } from '../../lib/ui/i18n';
import lg from '../../styles/Loggers.module.css';
import v from '../../styles/SerialLogView.module.css';
import { portLabel } from './loggerHost';
import { formatBytes } from '../../lib/logging/page/bytes';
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
  onAsk: (row: LogRow) => void;
}

/** Download, Save to folder (where a folder can be picked) and Delete (asks), each off with its reason. */
export function LogFileActions({ t, lo, row, onAsk }: LogFileActionsProps) {
  const L = lo.logs;
  const a = rowActions(row, L.canPick);
  return (
    <>
      <button type="button" className={lg.act} disabled={!a.download} onClick={() => void L.download(row)} title={t(row.status === 'writing' ? 'serialLogView.downloadWriting' : 'serialLogView.downloadTitle')} data-testid="serial-log-download">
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
    </>
  );
}

function whereText(t: TFunc, r: LogRow): string {
  if (r.status === 'folder' && r.entry.target) return t('serialLogView.where.folder', { name: r.entry.target });
  if (r.status === 'downloaded') return t('serialLogView.where.downloaded', { name: r.entry.target || r.entry.name });
  if (r.status === 'browser' && r.entry.dest === 'browser') return t('serialLogView.where.browser');
  return t(`serialLogs.where.${r.entry.dest === 'folder' ? 'folder' : r.entry.dest === 'download' ? 'download' : 'browser'}`);
}

/** The file's name as shown (a folder log's name in the folder). */
export const rowName = (r: LogRow): string => (r.status === 'folder' && r.entry.target ? r.entry.target : r.entry.name);

/** The log's facts as a definition list (U3a's details). */
export function LogFacts({ t, lo, row }: { t: TFunc; lo: Loggers; row: LogRow }) {
  const e = row.entry;
  const logger = lo.list.find((x) => x.spec.name === e.logger);
  const fmt = e.format === 'json' ? 'JSON' : e.format.toUpperCase();
  return (
    <dl className={v.facts}>
      <dt>{t('serialLogView.d.logger')}</dt>
      <dd data-testid="serial-logview-logger">{logger ? e.logger : t('serialLogView.d.noLogger', { name: e.logger })}</dd>
      {logger && (
        <>
          <dt>{t('serialLogView.d.port')}</dt>
          <dd>{portLabel(logger)}</dd>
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
  );
}
