// The left panel's Logs section (S5e1, design.md "The shell": *Logs*, the logs saved in this browser, folds under
// Ports and Loggers): the folder in use (choose, change, stop using; Firefox's words where no folder can be picked),
// "Reconnect folder" while a logger waits for it, and every journal file of this visit and of earlier ones, newest
// first, with what became of it, its size and times, and Download, Save to the folder and Delete (which asks first).
import { useEffect, useRef, useState } from 'react';
import { rowActions, type LogRow } from '../../lib/serial/page/logs';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import lgs from '../../styles/SerialLogs.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { folderWanted, NoteText, ReconnectBar } from './LogsFolder';
import { formatBytes } from './usePorts';
import type { Loggers } from './useLoggers';

const OPEN_KEY = 'serial.logsOpen';
const pad = (n: number) => String(n).padStart(2, '0');

/** `14:03`, or `2026-12-09 14:03` when not today; a range with its end. */
export function timeText(start: number, end: number, now = Date.now()): string {
  const f = (ms: number, withDay: boolean) => {
    const d = new Date(ms);
    const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return withDay ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}` : hm;
  };
  const today = new Date(now).toDateString();
  const a = f(start, new Date(start).toDateString() !== today);
  if (!end) return `${a} –`;
  return `${a}–${f(end, new Date(end).toDateString() !== new Date(start).toDateString())}`;
}

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function LogsPanel({ t, lo }: { t: TFunc; lo: Loggers }) {
  const L = lo.logs;
  const [open, setOpenState] = useState(false);
  const [confirm, setConfirm] = useState<LogRow | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => setOpenState(readOpen()), []);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    try {
      localStorage.setItem(OPEN_KEY, v ? '1' : '0');
    } catch {
      // private mode: not kept
    }
  };
  const scan = L.scan;
  useEffect(() => {
    if (open) void scan();
  }, [open, scan]);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (confirm && !d.open) d.showModal();
    else if (!confirm && d.open) d.close();
  }, [confirm]);

  const f = L.folder;
  const rows = L.rows;
  const kept = confirm && (confirm.status === 'browser' || confirm.status === 'interrupted' || confirm.status === 'unsaved' || confirm.status === 'waiting');
  return (
    <section className={lgs.section} data-open={open ? '' : undefined} data-testid="serial-logs" aria-label={t('serialLogs.title')}>
      {folderWanted(lo) && <ReconnectBar t={t} lo={lo} />}
      <button type="button" className={lgs.foldHead} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="serial-logs-head">
        <span className={lgs.caret} aria-hidden="true">›</span>
        {t('serialLogs.title')}
        <span className={lgs.count}>{rows.length > 0 ? rows.length : ''}</span>
      </button>
      {open && (
        <div className={lgs.body}>
          {L.canPick ? (
            <div className={lgs.folder} data-testid="serial-logs-folder" data-state={f.kind}>
              {f.kind === 'none' ? (
                <span>{t('serialLogs.folder.none')}</span>
              ) : (
                <>
                  <span>{t('serialLogs.folder.label')}</span>
                  <span className={lgs.folderName} title={f.name}>{f.name}</span>
                  {f.kind === 'ask' && <span>{t('serialLogs.folder.asks')}</span>}
                </>
              )}
              <button type="button" className={lg.act} onClick={() => void L.choose()} data-testid="serial-logs-choose">
                {f.kind === 'none' ? t('serialLogs.folder.choose') : t('serialLogs.folder.other')}
              </button>
              {f.kind !== 'none' && (
                <button type="button" className={lg.act} onClick={L.forget} title={t('serialLogs.folder.forgetTitle')} data-testid="serial-logs-forget">
                  {t('serialLogs.folder.forget')}
                </button>
              )}
            </div>
          ) : (
            <p className={lgs.note} data-testid="serial-logs-firefox">{t('serialLogs.firefox')}</p>
          )}
          <NoteText t={t} note={L.note} onClose={L.clearNote} />
          {rows.length === 0 ? (
            <p className={s.empty} data-testid="serial-logs-none">{L.scanned ? t('serialLogs.none') : t('serialLogs.looking')}</p>
          ) : (
            <ul className={lgs.logs} data-testid="serial-logs-list">
              {rows.map((r) => {
                const a = rowActions(r, L.canPick);
                const name = r.status === 'folder' && r.entry.target ? r.entry.target : r.entry.name;
                return (
                  <li key={r.key} className={lgs.logRow} data-key={r.key} data-id={r.entry.id} data-status={r.status} data-live={r.live ? '' : undefined} data-testid="serial-log-row">
                    <span className={lgs.logName} title={name}>{name}</span>
                    <span className={lgs.logMeta}>
                      <span className={lgs.chip} data-status={r.status}>{t(`serialLogs.status.${r.status}`)}</span>
                      <span>{formatBytes(r.size)}</span>
                      <span>{timeText(r.start, r.end)}</span>
                      {!r.live && <span>{t('serialLogs.earlier')}</span>}
                    </span>
                    <span className={lgs.logActs}>
                      <button type="button" className={lg.act} disabled={r.status === 'writing' || r.entry.format === 'raw'} onClick={() => void L.openInTab(r)} title={t('serialFiles.openRowTitle')} data-testid="serial-log-openrow">
                        {t('serialFiles.openRow')}
                      </button>
                      <button type="button" className={lg.act} disabled={!a.download} onClick={() => void L.download(r)} title={t('serialLogs.downloadTitle')} data-testid="serial-log-download">
                        {t('serialLogs.download')}
                      </button>
                      {L.canPick && (
                        <button type="button" className={lg.act} disabled={!a.save} onClick={() => void L.save(r)} title={t('serialLogs.saveTitle')} data-testid="serial-log-save">
                          {t('serialLogs.save')}
                        </button>
                      )}
                      <button type="button" className={lg.act} disabled={!a.remove} onClick={() => setConfirm(r)} title={a.remove ? t('serialLogs.deleteTitle') : t('serialLogs.deleteOpen')} data-testid="serial-log-delete">
                        {t('serialLogs.delete')}
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      <dialog ref={dialog} className={pp.dialog} aria-labelledby="serial-logdel-title" data-testid="serial-logdel-dialog" onCancel={(ev) => { ev.preventDefault(); setConfirm(null); }}>
        <h2 id="serial-logdel-title" className={pp.dialogTitle}>{t('serialLogs.del.title', { name: confirm?.entry.name ?? '' })}</h2>
        <p className={pp.dialogText}>{t(kept ? 'serialLogs.del.only' : 'serialLogs.del.copy', { size: formatBytes(confirm?.size ?? 0) })}</p>
        <div className={pp.dialogRow}>
          <button type="button" className={pp.btn} onClick={() => setConfirm(null)} data-testid="serial-logdel-cancel" autoFocus>
            {t('serialLogs.del.cancel')}
          </button>
          <button type="button" className={pp.btn} data-primary="" onClick={() => {
              const r = confirm;
              setConfirm(null);
              if (r) void L.remove(r);
            }} data-testid="serial-logdel-go">
            {t('serialLogs.del.go')}
          </button>
        </div>
      </dialog>
    </section>
  );
}
