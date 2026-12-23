/**
 * K29 (BL723): the question after a session opened on other logs, a strip under the title bar that blocks nothing: which
 * open log takes the place of each linked log (reference, code, auxiliary) that is not open, first of the analysed log
 * itself when that is not open either. Everything starts at "Leave out", but a log the session names that is open is
 * offered as it was; nothing is linked before the button is pressed, and that is one undo entry. With `ask.files` it says
 * instead what a waiting session needs, with a button to use it on the logs that are open.
 */
import { useState } from 'react';
import '../../lib/ui/i18nRegister/inlLater';
import { hostNow, linkKey, linksChosen, type AskAnswer } from '../../lib/inl/export/sessionLinks';
import { useI18n } from '../../lib/ui/i18n';
import { IconX } from './InlIcons';
import { EVERY } from './links';
import { logName } from './LogsPanel';
import type { SessionAskState } from './sessionApply';
import { Pick } from './SettingFields';
import type { InlSession } from './useInlSession';
import a from '../../styles/InlAsk.module.css';
import s from '../../styles/InlSettings.module.css';
import sh from '../../styles/InlShell.module.css';

export default function SessionAsk({ x, ask: st, onClose }: { x: InlSession; ask: SessionAskState; onClose(): void }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState<{ hosts: Record<string, string>; links: Record<string, string> }>({ hosts: {}, links: {} });
  const logs = x.logs?.logs ?? [];
  if (x.phase !== 'ready' || !logs.length) return null;
  const { ask } = st;
  const open = new Set(logs.map((l) => l.id));
  // A log closed since is no choice any more; one of the session's opened since is offered as it was.
  const valid = (v: string | undefined, was: string) => (v !== undefined && (v === '' || open.has(v)) ? v : open.has(was) ? was : '');
  const now: AskAnswer = {
    hosts: Object.fromEntries(ask.hosts.flatMap((h) => { const v = valid(typed.hosts[h.id], h.id); return v ? [[h.id, v]] : []; })),
    links: Object.fromEntries(ask.links.map((l) => [linkKey(l), valid(typed.links[linkKey(l)], l.was.id)])),
  };
  const next = linksChosen(x.edit.links, ask, now, open);
  const options = (not: string | null) => [['', t('inl.ask.out')] as [string, string], ...logs.filter((l) => l.id !== not).map((l): [string, string] => [l.id, logName(x.edit, l)])];
  const row = (id: string, label: string, value: string, not: string | null, onSet: (v: string) => void) => (
    <div key={id} className={a.row} data-testid="inl-ask-row" data-ask={id}>
      <label htmlFor={`inl-ask-${id}`} className={a.label}>{label}</label>
      <Pick id={`inl-ask-${id}`} label={label} value={value} options={options(not)} onChange={onSet} />
    </div>
  );
  const linkRow = (l: (typeof ask.links)[number]) => {
    const host = hostNow(ask, l, now);
    if (!host || (host !== EVERY && !open.has(host))) return null;
    const k = linkKey(l);
    const q = logs.find((z) => z.id === host);
    const label = host === EVERY ? t('inl.ask.every', { was: l.was.name }) : t(`inl.ask.${l.kind}`, { name: q ? logName(x.edit, q) : host, was: l.was.name });
    return row(`link-${ask.links.indexOf(l)}`, label, now.links[k] === host ? '' : now.links[k], host, (v) => setTyped((p) => ({ ...p, links: { ...p.links, [k]: v } })));
  };
  return (
    <section className={a.ask} aria-label={t('inl.ask.head')} data-testid="inl-session-ask" data-kind={st.here ? 'files' : 'links'}>
      <div className={a.head}>
        <p>{st.here ? t('inl.ask.files', { name: st.name, files: st.files.join(', ') }) : t(ask.hosts.length ? 'inl.ask.hosts' : 'inl.ask.links', { name: st.name })}</p>
        <button type="button" className={sh.titleBtn} onClick={onClose} aria-label={t('inl.exp.close')} title={t('inl.exp.close')} data-testid="inl-ask-close"><IconX /></button>
      </div>
      {!st.here && (
        <div className={a.rows}>
          {ask.hosts.map((h, i) => (
            <div key={h.id} className={a.group}>
              {row(`host-${i}`, t('inl.ask.host', { name: h.name }), now.hosts[h.id] ?? '', null, (v) => setTyped((p) => ({ ...p, hosts: { ...p.hosts, [h.id]: v } })))}
              {ask.links.filter((l) => l.of.id === h.id).map(linkRow)}
            </div>
          ))}
          {ask.links.filter((l) => !ask.hosts.some((h) => h.id === l.of.id)).map(linkRow)}
        </div>
      )}
      <div className={a.foot}>
        {st.here ? (
          <button type="button" className={s.back} onClick={st.here} data-testid="inl-ask-here">{t('inl.ask.here')}</button>
        ) : (
          <>
            <button type="button" className={s.back} disabled={!next} data-testid="inl-ask-link"
              onClick={() => {
                if (!next) return;
                x.commit(t('inl.ask.undo', { name: st.name }), { ...x.edit, links: next });
                onClose();
              }}>
              {t('inl.ask.do')}
            </button>
            <button type="button" className={s.back} onClick={onClose} data-testid="inl-ask-none">{t('inl.ask.none')}</button>
          </>
        )}
      </div>
    </section>
  );
}
