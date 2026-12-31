// The left panel's Loggers section and the toolbar's Record (S5c2, design.md "The shell": each logger with its state
// dot in its colour, name, state and why, lines and bytes written, the file it writes and where it saves, Start/Stop,
// Edit and Delete; D28's Record with "include the lines already shown"). Live counters come from LoggerLive at most
// four times a second, so a busy logger never re-renders the page.
import { useRef, useState, useSyncExternalStore } from 'react';
import type { LoggerEntry } from '../../lib/logging/page/loggers';
import type { LoggerInfo } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import tb from '../../styles/PlotterToolbar.module.css';
import s from '../../styles/Serial.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import Popover from './Popover';
import { formatBytes } from './usePorts';
import type { Loggers } from './useLoggers';
import { FolderAsk, folderWanted, ReconnectBar, RemoveQuestion } from '../Logging/LogsFolder';
import { FoldHead, LoggersLight } from './SectionFold';
import { activeLoggers } from '../../lib/serial/page/values';
import { shownPort } from '../../lib/serial/simPorts';

const HISTORY_KEY = 'serial.recordShown';

/** "1 line · 82 B", "1 234 lines · 1.2 MB" (S6c1: the singular, finding 14). */
export const countText = (t: TFunc, n: number, bytes: number): string =>
  n === 1 ? t('serialLoggers.count1', { size: formatBytes(bytes) }) : t('serialLoggers.count', { n: n.toLocaleString(), size: formatBytes(bytes) });

/**
 * A logger's port as shown (S6c1, D287): an example by its device id in the page's language (the name kept with the
 * entry is in the language it was made in), any other port by the name kept.
 */
/** The port a logger names (W2, D661: a simulated one by its port name, SCOMn). */
export function portLabel(_t: TFunc, e: Pick<LoggerEntry, 'port' | 'portName'>): string {
  return shownPort(e.port, e.portName);
}

/** The state words of a logger (D153): what it does and, when held, why. */
export function stateText(t: TFunc, e: LoggerEntry, info: LoggerInfo | undefined, port: { state: string } | null, missing?: readonly string[]): { kind: string; text: string } {
  // V2a (D556, D567): a logger picking a value the list no longer has is not started; it says which
  if (e.on && missing?.length) return { kind: 'blocked', text: t('serialLoggers.state.blocked', { names: missing.join(', ') }) };
  if (!port) return { kind: 'waiting', text: t('serialLoggers.state.noPort', { port: portLabel(t, e) }) };
  if (!e.on) return { kind: 'stopped', text: t('serialLoggers.state.stopped') };
  if (!info) return { kind: 'waiting', text: t('serialLoggers.state.starting') };
  if (info.state === 'paused' && info.pause) {
    const p = info.pause;
    const why = p.kind === 'batch' ? t('serialLoggers.pause.batch', { ms: Math.round(p.ms) }) : p.kind === 'share' ? t('serialLoggers.pause.share', { pct: Math.round((p.ms / Math.max(1, p.span)) * 100) }) : t('serialLoggers.pause.restart', { s: (p.ms / 1000).toFixed(1) });
    return { kind: 'paused', text: why };
  }
  if (info.state === 'armed') return { kind: 'armed', text: t('serialLoggers.state.armed') };
  if (info.state === 'stopped') return { kind: 'stopped', text: t('serialLoggers.state.done') };
  if (port.state !== 'open') return { kind: 'waiting', text: t('serialLoggers.state.portWaits', { port: portLabel(t, e) }) };
  return { kind: 'running', text: t('serialLoggers.state.running') };
}

/**
 * U1a (R21, D350, D351): `folded` leaves the section its header, with the writing light and the running count. U3a
 * (R22, D427): the saved logs are the Logs tab's; the section ends with one line to it (`onLogs`), and "Reconnect
 * folder" stays in the column while a folder logger waits for it.
 */
export function LoggersPanel({ t, lo, active, folded, onFold, onLogs }: { t: TFunc; lo: Loggers; active: string | null; folded: boolean; onFold: (fold: boolean) => void; onLogs: () => void }) {
  useSyncExternalStore(lo.live.subscribe, lo.live.get, () => 0);
  const selected = lo.draft && !lo.draft.isNew ? lo.draft.entry.id : null;
  const nLogs = lo.logs.rows.length;
  return (
    <>
    <section className={`${lg.panel} ${s.foldable}`} data-testid="serial-loggers" aria-label={t('serialLoggers.title')} data-folded={folded ? '' : undefined}>
      <div className={`${s.panelHead} ${lg.head}`}>
        <FoldHead
          title={t('serialLoggers.title')}
          folded={folded}
          onFold={onFold}
          testId="serial-loggers-fold"
          controls="serial-loggers-body"
          summary={<LoggersLight t={t} infos={lo.live.infos} running={activeLoggers([...lo.live.infos.values()])} />}
        />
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
            const st = stateText(t, e, info, port, lo.blocked[e.id]);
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
                    {lo.list.some((x) => x.port !== e.port) ? ` · ${portLabel(t, e)}` : ''}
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
                    <button type="button" className={lg.act} data-primary="" onClick={() => lo.start(e.id)} disabled={!!refused} title={port ? t('serialLoggers.startTitle') : t('serialLoggers.startLater', { port: portLabel(t, e) })} data-testid="serial-logger-start">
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
      {!folded && (
        <button type="button" className={`${lg.link} ${lg.logsLink}`} onClick={onLogs} title={t('serialLogs.openTitle')} data-testid="serial-logs-open">
          {nLogs === 0 ? t('serialLogs.open') : nLogs === 1 ? t('serialLogs.open1') : t('serialLogs.openN', { n: nLogs.toLocaleString() })}
        </button>
      )}
    </section>
    {/* S5e1: the question before a logger with unsaved lines goes; U3a: Reconnect folder stays here, the logs are the Logs tab's */}
    {folderWanted(lo) && <ReconnectBar t={t} lo={lo} />}
    <RemoveQuestion t={t} lo={lo} />
    </>
  );
}

const IconRecord = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="4.5" fill="currentColor" />
  </svg>
);

function readShown(): boolean {
  try {
    return localStorage.getItem(HISTORY_KEY) === '1';
  } catch {
    return false;
  }
}

/** The toolbar's Record (D28, D151): one click records every line of the port shown; ▾ holds "include the lines already shown". */
export function RecordTools({ t, lo, active, shown }: { t: TFunc; lo: Loggers; active: string | null; shown: () => number }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [withShown, setWithShown] = useState(readShown);
  const ref = useRef<HTMLButtonElement | null>(null);
  const keep = (v: boolean) => {
    setWithShown(v);
    try {
      localStorage.setItem(HISTORY_KEY, v ? '1' : '0');
    } catch {
      // private mode: only not kept
    }
  };
  const go = (h: boolean) => {
    setOpen(false);
    lo.record(h);
  };
  // S6c1 (D286): a saved log's tab is read-only and no logger runs over a finished file, so Record says why it is off
  const file = lo.isFile(active);
  // U2b (R14, D398): with no port shown Record opens its logger in the editor, which asks which port
  const off = file;
  return (
    <div className={tb.group}>
      <button type="button" className={`${tb.btn} ${lg.record}`} disabled={off} title={file ? t('serialLoggers.recordFile') : withShown ? t('serialLoggers.recordShownTitle') : t('serialLoggers.recordTitle')} onClick={() => go(withShown)} data-testid="serial-record">
        <IconRecord />
        {t('serialLoggers.record')}
      </button>
      <button ref={ref} type="button" className={tb.btn} disabled={off || !active} aria-haspopup="dialog" aria-expanded={open && !off && !!active} aria-label={t('serialLoggers.recordOptions')} title={file ? t('serialLoggers.recordFile') : t('serialLoggers.recordOptions')} onClick={() => {
          setCount(shown());
          setOpen(!open);
        }} data-testid="serial-record-menu">
        ▾
      </button>
      <Popover open={open && !off && !!active} label={t('serialLoggers.recordOptions')} anchor={ref} onClose={() => setOpen(false)} testId="serial-record-pop">
        <div className={lg.recordPop}>
          <label className={lg.check}>
            <input type="checkbox" checked={withShown} onChange={(e) => keep(e.target.checked)} data-testid="serial-record-shown" />
            {count === 1 ? t('serialLoggers.includeShown1') : t('serialLoggers.includeShown', { n: count.toLocaleString() })}
          </label>
          <p className={lg.hint}>{t('serialLoggers.recordHint')}</p>
          <button type="button" className={lg.act} data-primary="" onClick={() => go(withShown)} data-testid="serial-record-go">
            {t('serialLoggers.recordNow')}
          </button>
        </div>
      </Popover>
      <FolderAsk t={t} lo={lo} />
    </div>
  );
}
