// The logger editor's Saves to (S5e1, D10, ux.md "Saves to"): in this browser, or in the picked folder; in Firefox, which
// has no folder picker, in this browser and downloads (research-storage-view §1.4). A file of its own since L9b, so that it
// loads with the editor, the only one that shows it, and not with the page.
import type { LoggerDest, LoggerEntry } from '../../lib/logging/page/loggers';
import type { TFunc } from '../../lib/ui/i18n';
import ins from '../../styles/PlotterInspector.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import lgs from '../../styles/LoggingFolder.module.css';
import { NoteText, ReconnectBar } from './LogsFolder';
import type { LoggersHost } from './host';

/** The editor's Saves to: choices applied at once (one undo entry each, D180), the folder's state and its words. */
export function DestSection({ t, lo, e, isNew }: { t: TFunc; lo: Pick<LoggersHost, 'logs' | 'setDraft' | 'setDest'>; e: LoggerEntry; isNew: boolean }) {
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
