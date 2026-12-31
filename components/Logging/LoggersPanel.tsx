// The list of a tool's loggers (S5c2, design.md "The shell": each logger with its state dot in its colour, name, state
// and why, lines and bytes written, the file it writes and where it saves, Start/Stop, Edit and Delete), with the
// question before one is deleted. Shared since step L5b of docs/log-hub/engine-steps.md; what it shows and does comes
// from the host (./host.ts). Live counters come from `live`, the serial monitor's at most four times a second, so a
// busy logger never re-renders the page.
import { useSyncExternalStore, type ReactNode } from 'react';
import { formatBytes } from '../../lib/logging/page/bytes';
import type { LoggerEntry } from '../../lib/logging/page/loggers';
import type { LoggerInfo } from '../../lib/logging/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import lg from '../../styles/Loggers.module.css';
import type { LoggerEditorHost, LoggersHost } from './host';
import { folderWanted, ReconnectBar, RemoveQuestion } from './LogsFolder';

/** "1 line · 82 B", "1 234 lines · 1.2 MB" (S6c1: the singular, finding 14). */
export const countText = (t: TFunc, n: number, bytes: number): string =>
  n === 1 ? t('serialLoggers.count1', { size: formatBytes(bytes) }) : t('serialLoggers.count', { n: n.toLocaleString(), size: formatBytes(bytes) });

/** The state words of a logger (D153): what it does and, when held, why. `label`: its source's name as shown. */
export function stateText(t: TFunc, e: LoggerEntry, info: LoggerInfo | undefined, port: { state: string } | null, label: string, missing?: readonly string[]): { kind: string; text: string } {
  // V2a (D556, D567): a logger picking a value the list no longer has is not started; it says which
  if (e.on && missing?.length) return { kind: 'blocked', text: t('serialLoggers.state.blocked', { names: missing.join(', ') }) };
  if (!port) return { kind: 'waiting', text: t('serialLoggers.state.noPort', { port: label }) };
  if (!e.on) return { kind: 'stopped', text: t('serialLoggers.state.stopped') };
  if (!info) return { kind: 'waiting', text: t('serialLoggers.state.starting') };
  if (info.state === 'paused' && info.pause) {
    const p = info.pause;
    const why = p.kind === 'batch' ? t('serialLoggers.pause.batch', { ms: Math.round(p.ms) }) : p.kind === 'share' ? t('serialLoggers.pause.share', { pct: Math.round((p.ms / Math.max(1, p.span)) * 100) }) : t('serialLoggers.pause.restart', { s: (p.ms / 1000).toFixed(1) });
    return { kind: 'paused', text: why };
  }
  if (info.state === 'armed') return { kind: 'armed', text: t('serialLoggers.state.armed') };
  if (info.state === 'stopped') return { kind: 'stopped', text: t('serialLoggers.state.done') };
  if (port.state !== 'open') return { kind: 'waiting', text: t('serialLoggers.state.portWaits', { port: label }) };
  return { kind: 'running', text: t('serialLoggers.state.running') };
}

/** What the list needs of the editor's host; a tool without an editor open gives a `draft` of null. */
export type LoggersPanelHost = LoggersHost & Pick<LoggerEditorHost, 'live' | 'draft' | 'blocked' | 'refusals' | 'sourceFor' | 'sourceLabel' | 'edit' | 'newLogger' | 'start' | 'stop' | 'resume'>;

/**
 * U1a (R21, D350): `folded` leaves the section its header. U3a (R22, D427): the saved logs are a view of their own; the
 * section ends with one line to it, and "Reconnect folder" stays here while a folder logger waits for it.
 */
export function LoggersPanel({ t, lo, head, folded, logCount = 0, onLogs }: {
  t: TFunc;
  lo: LoggersPanelHost;
  /** The section's title when it does more than say it (the serial monitor's folds the section and has a light). */
  head?: ReactNode;
  folded?: boolean;
  /** Opens the view of the saved logs, `logCount` of them; without it that line is not there. */
  logCount?: number;
  onLogs?: () => void;
}) {
  useSyncExternalStore(lo.live.subscribe, lo.live.get, () => 0);
  const selected = lo.draft && !lo.draft.isNew ? lo.draft.entry.id : null;
  return (
    <>
    <section className={`${lg.panel} ${s.foldable}`} data-testid="serial-loggers" aria-label={t('serialLoggers.title')} data-folded={folded ? '' : undefined}>
      <div className={`${s.panelHead} ${lg.head}`}>
        {head ?? <span>{t('serialLoggers.title')}</span>}
        <button type="button" className={lg.headBtn} onClick={lo.newLogger} title={t('serialLoggers.newTitle')} aria-label={t('serialLoggers.new')} data-testid="serial-logger-new">
          +
        </button>
      </div>
      {folded ? null : lo.list.length === 0 ? (
        <p className={s.empty} id="serial-loggers-body">{t('serialLoggers.none')}</p>
      ) : (
        <ul className={lg.list} id="serial-loggers-body">
          {lo.list.map((e) => {
            const info = lo.live.infos.get(e.id);
            const port = lo.sourceFor(e);
            const label = lo.sourceLabel(e);
            const st = stateText(t, e, info, port, label, lo.blocked[e.id]);
            const running = e.on && info && info.state !== 'stopped';
            const files = lo.live.files.get(e.spec.name);
            const file = info?.file ?? files?.[files.length - 1]?.name ?? null;
            const refused = lo.refusals[e.id];
            return (
              <li key={e.id} className={lg.row} data-id={e.id} data-state={st.kind} data-selected={selected === e.id ? '' : undefined} data-testid="serial-logger-row">
                <span className={lg.colour} style={{ background: e.colour }} title={t('serialLoggers.colour', { name: e.spec.name })} data-testid="serial-logger-colour" />
                <button type="button" className={lg.main} onClick={() => lo.edit(e.id)} title={t('serialLoggers.editTitle', { name: e.spec.name })} data-testid="serial-logger-edit">
                  <span className={lg.name}>
                    <span className={lg.dot} data-state={st.kind} aria-hidden="true" />
                    {e.spec.name}
                    <span className={lg.fmt}>{e.spec.format === 'json' ? 'JSON' : e.spec.format.toUpperCase()}</span>
                  </span>
                  <span className={lg.line} data-testid="serial-logger-state">
                    {refused ? t('serialLoggers.state.refused', { message: refused }) : st.text}
                    {lo.list.some((x) => x.port !== e.port) ? ` · ${label}` : ''}
                  </span>
                  {info && (
                    <span className={lg.line} data-testid="serial-logger-count">
                      {countText(t, info.records, info.bytes)}
                      {info.unmatched > 0 ? ` · ${t('serialLoggers.unmatched', { n: info.unmatched.toLocaleString() })}` : ''}
                    </span>
                  )}
                  {file && (
                    <span className={lg.file} title={t(`serialLogs.where.${e.dest}`)} data-testid="serial-logger-file">
                      {file}
                    </span>
                  )}
                </button>
                <span className={lg.acts}>
                  {info?.state === 'paused' ? (
                    <button type="button" className={lg.act} onClick={() => lo.resume(e.id)} title={t('serialLoggers.resumeTitle')} data-testid="serial-logger-resume">
                      {t('serialLoggers.resume')}
                    </button>
                  ) : null}
                  {running ? (
                    <button type="button" className={lg.act} onClick={() => lo.stop(e.id)} title={t('serialLoggers.stopTitle')} data-testid="serial-logger-stop">
                      {t('serialLoggers.stop')}
                    </button>
                  ) : (
                    <button type="button" className={lg.act} data-primary="" onClick={() => lo.start(e.id)} disabled={!!refused} title={port ? t('serialLoggers.startTitle') : t('serialLoggers.startLater', { port: label })} data-testid="serial-logger-start">
                      {t('serialLoggers.start')}
                    </button>
                  )}
                  <button type="button" className={`${s.railBtn} ${lg.x}`} onClick={() => lo.remove(e.id)} aria-label={t('serialLoggers.delete', { name: e.spec.name })} title={t('serialLoggers.deleteTitle')} data-testid="serial-logger-delete">
                    ×
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!folded && onLogs && (
        <button type="button" className={`${lg.link} ${lg.logsLink}`} onClick={onLogs} title={t('serialLogs.openTitle')} data-testid="serial-logs-open">
          {logCount === 0 ? t('serialLogs.open') : logCount === 1 ? t('serialLogs.open1') : t('serialLogs.openN', { n: logCount.toLocaleString() })}
        </button>
      )}
    </section>
    {/* S5e1: the question before a logger with unsaved lines goes; U3a: Reconnect folder stays here, the logs are the Logs tab's */}
    {folderWanted(lo) && <ReconnectBar t={t} lo={lo} />}
    <RemoveQuestion t={t} lo={lo} />
    </>
  );
}
