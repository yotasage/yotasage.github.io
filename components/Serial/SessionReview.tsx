// The review an opened session file gets before anything runs (S5e2, D198), moved out of SessionUi.tsx by S5d1 so it
// loads on first use (lazy.tsx, B-JS): the page mounts it only while a file is under review.
import { useEffect, useRef } from 'react';
import type { Problem } from '../../lib/serial/page/session';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialReview';
import lg from '../../styles/SerialLoggers.module.css';
import css from '../../styles/SerialSession.module.css';
import type { SessionApi } from './useSession';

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
export default function SessionReview({ t, s }: { t: TFunc; s: SessionApi }) {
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
              {t(rv.trial.n === 1 ? 'serialSession.review.trying1' : 'serialSession.review.trying', { n: rv.trial.n })} {rv.trial.n > 0 ? `${rv.trial.done} / ${rv.trial.n}` : ''}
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
