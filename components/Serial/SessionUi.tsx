// The serial monitor's sessions on screen (S5e2): Save ▾ on the toolbar (design.md "The shell": Save session…,
// Open session…, Save the terminal: all lines or the filtered view, with or without times), the note on load about
// logs an earlier visit left (D195, D196), and the review an opened session file gets before anything runs (D198).
import { useEffect, useRef, useState } from 'react';
import type { Problem } from '../../lib/serial/page/session';
import type { TFunc } from '../../lib/ui/i18n';
import lg from '../../styles/SerialLoggers.module.css';
import css from '../../styles/SerialSession.module.css';
import tb from '../../styles/PlotterToolbar.module.css';
import ToolbarMenu, { MenuItem, MenuLabel, MenuSeparator } from '../Plotter/ToolbarMenu';
import type { SessionApi } from './useSession';

const TIMES_KEY = 'serial.saveTimes';

const IconSave = () => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M3 2.5h8l2.5 2.5v8.5h-10.5Z" /><path d="M5.5 2.5v3h4.5v-3" /><path d="M5.5 13.5v-4h5v4" />
  </svg>
);

/** Save ▾: the session file and the terminal's lines. */
export function SaveMenu({ t, s, shown, filtered, hasSource }: { t: TFunc; s: SessionApi; shown: number; filtered: number | null; hasSource: boolean }) {
  const input = useRef<HTMLInputElement | null>(null);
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
    <div className={tb.group}>
      <ToolbarMenu label={t('serialSession.menuLabel')} testId="serial-save-menu" icon={<IconSave />} text={t('serialSession.menu')}>
        <MenuItem onSelect={() => void s.saveSession()} title={t('serialSession.saveTitle')} testId="serial-session-save">
          {t('serialSession.save')}
        </MenuItem>
        <MenuItem onSelect={() => input.current?.click()} title={t('serialSession.openTitle')} testId="serial-session-open">
          {t('serialSession.open')}
        </MenuItem>
        <MenuSeparator />
        <MenuLabel>{t('serialSession.terminal')}</MenuLabel>
        <MenuItem onSelect={() => s.saveLines(false, times)} disabled={!hasSource} testId="serial-save-all">
          {t('serialSession.all', { n: shown.toLocaleString() })}
        </MenuItem>
        <MenuItem onSelect={() => s.saveLines(true, times)} disabled={!hasSource || filtered === null} testId="serial-save-filtered">
          {filtered === null ? t('serialSession.filteredNone') : t('serialSession.filtered', { n: filtered.toLocaleString() })}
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
          const parts = e.dest === 'folder' && e.parts > 0 && !saved && e.target ? t('serialSession.rec.parts', { n: e.parts, dir: e.target.replace(/\.[^.]*$/, '') + '.parts' }) : '';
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

function problemText(t: TFunc, p: Problem): string {
  const what = t(`serialSession.part.${p.part}`);
  const name = p.name ? ` “${p.name}”` : p.index !== undefined ? ` ${p.index + 1}` : '';
  let why: string;
  const [kind, where, ...rest] = (p.detail ?? '').split(':');
  if (p.code === 'regex' && kind === 'runaway') why = t('serialSession.code.runaway', { where, ms: rest[0] ?? '' });
  else if (p.code === 'regex' && kind === 'error') why = t('serialSession.code.error', { where, message: rest.join(':') });
  else if (p.detail === 'port') why = t('serialSession.code.port');
  else why = t(`serialSession.code.${p.code}`) + (p.detail && p.code !== 'newer' ? ` (${p.detail})` : '');
  return `${what}${name}: ${why}`;
}

/** The review of an opened session file (D198): what it holds, what was left out and why, what will start, be sent and
 * repeat; Open applies it as one undo entry. A native modal dialog (focus kept inside, Escape cancels). */
export function SessionReview({ t, s }: { t: TFunc; s: SessionApi }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const rv = s.review;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (rv && !d.open) d.showModal();
    else if (!rv && d.open) d.close();
  }, [rv]);
  const sum = rv?.summary;
  const problems = rv ? [...rv.problems, ...s.planProblems] : [];
  const folderReady = s.folder.kind === 'ready';
  return (
    <dialog ref={ref} className={css.dialog} aria-labelledby="serial-review-title" onCancel={(e) => { e.preventDefault(); s.cancelReview(); }} data-testid="serial-review">
      {rv && (
        <>
          <h2 id="serial-review-title" className={css.head}>{t('serialSession.review.title', { name: rv.name })}</h2>
          {rv.saved && <p className={`${css.sec} ${css.muted}`}>{t('serialSession.review.saved', { when: new Date(rv.saved).toLocaleString() })}</p>}
          {!sum && (
            <p className={css.sec} role="status" data-testid="serial-review-trying">
              {t('serialSession.review.trying', { n: rv.trial.n })} {rv.trial.n > 0 ? `${rv.trial.done} / ${rv.trial.n}` : ''}
            </p>
          )}
          {sum && (
            <>
              <section className={css.sec}>
                <h3>{t('serialSession.review.holds')}</h3>
                <ul data-testid="serial-review-holds">
                  {sum.examples.length > 0 && <li>{t('serialSession.review.examples', { list: sum.examples.map((d) => t(`serial.dev.${d}`)).join(', ') })}</li>}
                  {sum.ports.length > 0 && <li>{t('serialSession.review.ports', { list: sum.ports.join(', ') })}</li>}
                  {sum.loggers.length > 0 && <li>{t('serialSession.review.loggers', { list: sum.loggers.join(', ') })}</li>}
                  <li>{t('serialSession.review.counts', { macros: sum.macros, colours: sum.colours, tiles: sum.tiles, filters: sum.filters })}</li>
                  {sum.view && <li>{t('serialSession.review.view')}</li>}
                </ul>
                <p className={css.muted}>{t('serialSession.review.replace')}</p>
              </section>
              {problems.length > 0 && (
                <section className={`${css.sec} ${css.left}`} data-testid="serial-review-left">
                  <h3>{t('serialSession.review.left')}</h3>
                  <ul>
                    {problems.map((p, i) => <li key={i} data-testid="serial-review-problem" data-part={p.part} data-code={p.code}>{problemText(t, p)}</li>)}
                  </ul>
                </section>
              )}
              <section className={css.sec}>
                <h3>{t('serialSession.review.runs')}</h3>
                <label className={css.check}>
                  <input type="checkbox" checked={rv.startLoggers} onChange={(e) => s.setStartLoggers(e.target.checked)} data-testid="serial-review-start" />
                  {t('serialSession.review.start')}
                </label>
                <p data-testid="serial-review-autostart">{sum.autoStart.length ? t('serialSession.review.autoStart', { list: sum.autoStart.join(', ') }) : t('serialSession.review.noStart')}</p>
                {sum.onConnect.length > 0 && (
                  <>
                    <p>{t('serialSession.review.onConnect')}</p>
                    <ul data-testid="serial-review-connect">
                      {sum.onConnect.map((c, i) => <li key={i}><span className={css.muted}>{c.where}:</span> <span className={css.code}>{c.text}</span></li>)}
                    </ul>
                  </>
                )}
                {sum.repeating.length > 0 && (
                  <p data-testid="serial-review-repeat">{t('serialSession.review.repeat', { list: sum.repeating.map((m) => t('serialSession.review.every', { name: m.name, s: m.every / 1000 })).join(', ') })}</p>
                )}
                {sum.toFolder.length > 0 && (
                  <p data-testid="serial-review-folder">
                    {folderReady && s.folder.kind === 'ready'
                      ? t('serialSession.review.folderReady', { list: sum.toFolder.join(', '), folder: s.folder.name })
                      : t('serialSession.review.folder', { list: sum.toFolder.join(', ') })}{' '}
                    {!folderReady && s.canPick && (
                      <button type="button" className={lg.act} onClick={() => void s.chooseFolder()} data-testid="serial-review-choose">
                        {t('serialSession.review.chooseFolder')}
                      </button>
                    )}
                  </p>
                )}
                <p className={css.muted}>{t(rv.trial.untried ? 'serialSession.review.untried' : 'serialSession.review.tried')}</p>
              </section>
            </>
          )}
          <div className={css.foot}>
            <button type="button" className={lg.act} onClick={s.cancelReview} data-testid="serial-review-cancel">{t('serialSession.review.cancel')}</button>
            <button type="button" className={lg.act} data-primary="" disabled={!sum} onClick={() => void s.confirm()} data-testid="serial-review-ok">{t('serialSession.review.ok')}</button>
          </div>
        </>
      )}
    </dialog>
  );
}
