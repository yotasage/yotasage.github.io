// The serial monitor's sessions on screen (S5e2): Save ▾ on the toolbar (design.md "The shell": Save session…,
// Open session…, Save the terminal: all lines or the filtered view, with or without times), the note on load about
// logs an earlier visit left (D195, D196); the review an opened session file gets before anything runs (D198) is in
// SessionReview.tsx, loaded on first use (S5d1).
import { useEffect, useRef, useState } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import lg from '../../styles/SerialLoggers.module.css';
import css from '../../styles/SerialSession.module.css';
import tb from '../../styles/PlotterToolbar.module.css';
import ss from '../../styles/Serial.module.css';
import ToolbarMenu, { MenuItem, MenuLabel, MenuSeparator } from '../Plotter/ToolbarMenu';
import { lineCount } from './counts';
import type { SessionApi } from './useSession';

const TIMES_KEY = 'serial.saveTimes';

const IconSave = () => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M3 2.5h8l2.5 2.5v8.5h-10.5Z" /><path d="M5.5 2.5v3h4.5v-3" /><path d="M5.5 13.5v-4h5v4" />
  </svg>
);

/** Save ▾: the session file and the terminal's lines. */
export function SaveMenu({ t, s, shown, filtered, hasSource, onOpenLog }: { t: TFunc; s: SessionApi; shown: number; filtered: number | null; hasSource: boolean; onOpenLog?: (file: Blob, name: string, modified?: number) => unknown }) {
  const input = useRef<HTMLInputElement | null>(null);
  const logInput = useRef<HTMLInputElement | null>(null);
  const [times, setTimes] = useState(true);
  useEffect(() => {
    try {
      setTimes(localStorage.getItem(TIMES_KEY) !== 'off');
    } catch {
      // kept only for the page's life
    }
  }, []);
  const flip = () => {
    setTimes(!times);
    try {
      localStorage.setItem(TIMES_KEY, times ? 'off' : 'on');
    } catch {
      // as above
    }
  };
  return (
    <div className={`${tb.group} ${ss.saveGroup}`}>
      <ToolbarMenu label={t('serialSession.menuLabel')} testId="serial-save-menu" icon={<IconSave />} text={t('serialSession.menu')}>
        <MenuItem onSelect={() => void s.saveSession()} title={t('serialSession.saveTitle')} testId="serial-session-save">
          {t('serialSession.save')}
        </MenuItem>
        <MenuItem onSelect={() => input.current?.click()} title={t('serialSession.openTitle')} testId="serial-session-open">
          {t('serialSession.open')}
        </MenuItem>
        <MenuItem onSelect={() => void s.copyLink()} title={t('serialFiles.link.copyTitle')} testId="serial-link-copy">
          {t('serialFiles.link.copy')}
        </MenuItem>
        {onOpenLog && (
          <MenuItem onSelect={() => logInput.current?.click()} title={t('serialFiles.openTitle')} testId="serial-log-open">
            {t('serialFiles.open')}
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuLabel>{t('serialSession.terminal')}</MenuLabel>
        <MenuItem onSelect={() => s.saveLines(false, times)} disabled={!hasSource} testId="serial-save-all">
          {t('serialSession.all', { n: shown.toLocaleString() })}
        </MenuItem>
        <MenuItem onSelect={() => s.saveLines(true, times)} disabled={!hasSource || filtered === null} testId="serial-save-filtered">
          {filtered === null ? t('serialSession.filteredNone') : t('serialSession.filtered', { lines: lineCount(t, filtered) })}
        </MenuItem>
        <MenuItem role="menuitemcheckbox" checked={times} onSelect={flip} testId="serial-save-times">
          {t('serialSession.times')}
        </MenuItem>
      </ToolbarMenu>
      <span className={css.file}>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="serial-session-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void s.openFile(f);
          }}
        />
        <input
          ref={logInput}
          type="file"
          accept=".txt,.log,.csv,.tsv,.jsonl,text/plain,text/csv"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="serial-log-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onOpenLog?.(f, f.name, f.lastModified);
          }}
        />
      </span>
    </div>
  );
}

/** The note on load: logs an earlier visit left, each offered once (D195, D196). */
export function RecoverBar({ t, s }: { t: TFunc; s: SessionApi }) {
  if (s.offers.length === 0) return null;
  return (
    <section className={css.bar} aria-label={t('serialSession.rec.title')} data-testid="serial-recover">
      <p className={css.barHead}>{t('serialSession.rec.title')}</p>
      <ul className={css.offers}>
        {s.offers.map((o) => {
          const e = o.row.entry;
          const saved = o.row.status === 'folder' && e.target;
          const parts = e.dest === 'folder' && e.parts > 0 && !saved && e.target ? t(e.parts === 1 ? 'serialSession.rec.parts1' : 'serialSession.rec.parts', { n: e.parts, dir: e.target.replace(/\.[^.]*$/, '') + '.parts' }) : '';
          return (
            <li key={o.row.key} className={css.offer} data-testid="serial-recover-row" data-key={o.row.key} data-kind={o.kind} data-state={o.state}>
              <p className={css.offerText}>
                <span className={css.file}>{e.name}</span>{' '}
                <span className={css.muted}>
                  {t(`serialSession.rec.${o.row.status === 'unsaved' ? 'unsaved' : 'interrupted'}`)} · {(o.row.size / 1024).toFixed(1)} kB
                </span>
                {saved ? <> · <span data-testid="serial-recover-saved">{t(o.kind === 'resume' ? 'serialSession.rec.resumed' : 'serialSession.rec.savedAs', { name: e.target })}</span></> : null}
                {!saved && o.state === 'saving' && <> · {t('serialSession.rec.resuming')}</>}
                {!saved && o.kind === 'wait' && <> · {t('serialSession.rec.wait')}</>}
                {parts && <><br />{parts}</>}
              </p>
              {!saved && o.state !== 'saving' && o.kind !== 'download' && o.kind !== 'wait' && (
                <button type="button" className={lg.act} data-primary="" title={t('serialSession.rec.keptTitle')} onClick={() => void s.keep(o)} data-testid="serial-recover-keep">
                  {t('serialSession.rec.kept')}
                </button>
              )}
              {!saved && (
                <button type="button" className={lg.act} data-primary={o.kind === 'download' ? '' : undefined} onClick={() => void s.download(o.row)} data-testid="serial-recover-download">
                  {t('serialSession.rec.download')}
                </button>
              )}
              <button type="button" className={lg.act} title={t('serialSession.rec.dismissTitle')} onClick={() => s.dismiss(o.row.key)} data-testid="serial-recover-dismiss">
                {t('serialSession.rec.dismiss')}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
