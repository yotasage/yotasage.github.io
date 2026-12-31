// The folder's controls (S5e1, D10, ux.md "Saves to"): "Reconnect folder" after a browser restart (one click, in the
// editor, the Logs section and on the toolbar, where it is reachable at every width), the words for a refused or
// cancelled pick, and the question before a logger with lines kept only in this browser is deleted. The editor's Saves
// to choices are in DestSection.tsx, loaded with the editor.
import { useEffect, useRef } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import lg from '../../styles/SerialLoggers.module.css';
import lgs from '../../styles/LoggingFolder.module.css';
import pp from '../../styles/SerialPorts.module.css';
import type { FolderNote, LoggersHost } from './host';

/** Whether any logger saves to the folder (then a folder that needs its permission again asks). */
export const folderWanted = (lo: Pick<LoggersHost, 'list'>): boolean => lo.list.some((e) => e.dest === 'folder');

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
export function ReconnectBar({ t, lo, testId = 'serial-folder-ask' }: { t: TFunc; lo: Pick<LoggersHost, 'logs'>; testId?: string }) {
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
export function FolderAsk({ t, lo }: { t: TFunc; lo: Pick<LoggersHost, 'list' | 'logs'> }) {
  const f = lo.logs.folder;
  if (f.kind !== 'ask' || !folderWanted(lo)) return null;
  return (
    <button type="button" className={lgs.askBtn} onClick={() => void lo.logs.reconnect()} title={t('serialLogs.ask.text', { name: f.name })} data-testid="serial-folder-ask-tool">
      {t('serialLogs.ask.go')}
    </button>
  );
}

/** ux.md: "deleting one with unsaved lines asks". The lines stay in Logs; undo brings the logger back. */
export function RemoveQuestion({ t, lo }: { t: TFunc; lo: Pick<LoggersHost, 'asking' | 'cancelRemove' | 'remove'> }) {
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
