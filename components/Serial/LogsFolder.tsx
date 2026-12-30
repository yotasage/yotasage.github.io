// The folder's controls (S5e1, D10, ux.md "Saves to"): the logger editor's Saves to choices (in this browser, or in the
// picked folder; in Firefox, which has no folder picker, in this browser and downloads, research-storage-view §1.4),
// "Reconnect folder" after a browser restart (one click, in the editor, the Logs section and on the toolbar, where it
// is reachable at every width), the words for a refused or cancelled pick, and the question before a logger with lines
// kept only in this browser is deleted.
import { useEffect, useRef } from 'react';
import type { LoggerDest, LoggerEntry } from '../../lib/logging/page/loggers';
import type { TFunc } from '../../lib/ui/i18n';
import ins from '../../styles/PlotterInspector.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import lgs from '../../styles/SerialLogs.module.css';
import pp from '../../styles/SerialPorts.module.css';
import type { Loggers } from './useLoggers';
import type { FolderNote } from './useLogs';

/** Whether any logger saves to the folder (then a folder that needs its permission again asks). */
export const folderWanted = (lo: Loggers): boolean => lo.list.some((e) => e.dest === 'folder');

/** The words of the last pick that gave no folder. */
export function NoteText({ t, note, onClose }: { t: TFunc; note: FolderNote | null; onClose: () => void }) {
  if (!note) return null;
  return (
    <p className={lgs.note} role="status" data-testid="serial-folder-note" data-why={note.why}>
      {t(`serialLogs.pick.${note.why}`, { message: note.message })}{' '}
      <button type="button" className={lg.link} onClick={onClose}>{t('serialLogs.pick.ok')}</button>
    </p>
  );
}

/** "Reconnect folder" as a bar (the Logs section and the editor). */
export function ReconnectBar({ t, lo, testId = 'serial-folder-ask' }: { t: TFunc; lo: Loggers; testId?: string }) {
  const f = lo.logs.folder;
  if (f.kind !== 'ask') return null;
  return (
    <div className={lgs.bar} role="alert" data-testid={testId}>
      <p>{t(f.refused ? 'serialLogs.ask.refused' : 'serialLogs.ask.text', { name: f.name })}</p>
      <button type="button" className={lg.act} data-primary="" onClick={() => void lo.logs.reconnect()} data-testid={`${testId}-go`}>
        {t('serialLogs.ask.go')}
      </button>
      {f.refused && (
        <button type="button" className={lg.act} onClick={() => void lo.logs.choose()} data-testid={`${testId}-choose`}>
          {t('serialLogs.folder.other')}
        </button>
      )}
    </div>
  );
}

/** The toolbar's "Reconnect folder" while a folder logger waits for it (every width; S5d's sheets host the rest). */
export function FolderAsk({ t, lo }: { t: TFunc; lo: Loggers }) {
  const f = lo.logs.folder;
  if (f.kind !== 'ask' || !folderWanted(lo)) return null;
  return (
    <button type="button" className={lgs.askBtn} onClick={() => void lo.logs.reconnect()} title={t('serialLogs.ask.text', { name: f.name })} data-testid="serial-folder-ask-tool">
      {t('serialLogs.ask.go')}
    </button>
  );
}

/** The editor's Saves to: choices applied at once (one undo entry each, D180), the folder's state and its words. */
export function DestSection({ t, lo, e, isNew }: { t: TFunc; lo: Loggers; e: LoggerEntry; isNew: boolean }) {
  const L = lo.logs;
  const cur: LoggerDest = !L.canPick && e.dest === 'folder' ? 'download' : e.dest;
  const options: LoggerDest[] = L.canPick ? ['browser', 'folder'] : ['browser', 'download'];
  if (!options.includes(cur)) options.push(cur);
  const set = (dest: LoggerDest) => (isNew ? lo.setDraft((x) => ({ ...x, dest })) : lo.setDest(e.id, dest));
  // The picker needs the click: choose() is called before anything is awaited.
  const pick = async (dest: LoggerDest) => {
    if (dest === 'folder' && L.folder.kind === 'none' && !(await L.choose())) return;
    set(dest);
  };
  const label = (o: LoggerDest) =>
    o === 'folder' ? (L.folder.kind === 'none' ? t('serialLogs.dest.folderPick') : t('serialLogs.dest.folder', { name: L.folder.name })) : t(`serialLogs.dest.${o}`);
  const file = `${e.spec.name.trim() || 'log'}-YYYY-MM-DD-HHmmss`;
  return (
    <>
      <fieldset className={lgs.radios} data-testid="serial-le-dest-choice">
        <legend className={ins.hint}>{t('serialLoggers.ed.dest')}</legend>
        {options.map((o) => (
          <label key={o} className={lgs.radio}>
            <input type="radio" name={`serial-dest-${e.id}`} checked={cur === o} onChange={() => void pick(o)} data-testid={`serial-le-dest-${o}`} />
            {label(o)}
          </label>
        ))}
      </fieldset>
      {cur === 'folder' && L.folder.kind === 'ask' && <ReconnectBar t={t} lo={lo} testId="serial-le-ask" />}
      <p className={ins.hint} data-testid="serial-le-dest-hint">
        {cur === 'browser' && t('serialLogs.dest.browserHint')}
        {cur === 'folder' && L.folder.kind === 'ready' && t('serialLogs.dest.folderHint', { file })}
        {cur === 'folder' && L.folder.kind === 'none' && t('serialLogs.dest.folderNone')}
        {cur === 'folder' && L.folder.kind === 'ask' && t('serialLogs.dest.folderAsk')}
        {cur === 'download' && t(L.canPick ? 'serialLogs.dest.downloadHint' : 'serialLogs.firefox')}
      </p>
      {L.canPick && (
        <div className={lgs.destRow}>
          <button type="button" className={lg.act} onClick={() => void L.choose()} data-testid="serial-le-folder-choose">
            {L.folder.kind === 'none' ? t('serialLogs.folder.choose') : t('serialLogs.folder.other')}
          </button>
        </div>
      )}
      {L.canPick && L.folder.kind === 'none' && !L.note && <p className={ins.hint}>{t('serialLogs.folder.system')}</p>}
      <NoteText t={t} note={L.note} onClose={L.clearNote} />
    </>
  );
}

/** ux.md: "deleting one with unsaved lines asks". The lines stay in Logs; undo brings the logger back. */
export function RemoveQuestion({ t, lo }: { t: TFunc; lo: Loggers }) {
  const ref = useRef<HTMLDialogElement>(null);
  const a = lo.asking;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (a && !d.open) d.showModal();
    else if (!a && d.open) d.close();
  }, [a]);
  return (
    <dialog ref={ref} className={pp.dialog} aria-labelledby="serial-remove-title" data-testid="serial-remove-dialog" onCancel={(ev) => { ev.preventDefault(); lo.cancelRemove(); }}>
      <h2 id="serial-remove-title" className={pp.dialogTitle}>{t('serialLogs.remove.title', { name: a?.name ?? '' })}</h2>
      <p className={pp.dialogText}>{t('serialLogs.remove.text', { n: (a?.lines ?? 0).toLocaleString() })}</p>
      <div className={pp.dialogRow}>
        <button type="button" className={pp.btn} onClick={lo.cancelRemove} data-testid="serial-remove-cancel" autoFocus>
          {t('serialLogs.remove.cancel')}
        </button>
        <button type="button" className={pp.btn} data-primary="" onClick={() => a && lo.remove(a.id, true)} data-testid="serial-remove-go">
          {t('serialLogs.remove.go')}
        </button>
      </div>
    </dialog>
  );
}
