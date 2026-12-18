import React, { useEffect, useRef, useState } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import { errorText, type HiddenView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import rm from '../../styles/BenchRemove.module.css';
import Confirm from './Confirm';
import Icon from './frame/icons';
import { whyText } from './Nickname';

interface Props {
  hidden: readonly HiddenView[];
  client: BenchClient | null;
  /** C7e: an instrument forgotten completely leaves the cards' and the fronts' orders. */
  onForgotten?: (key: string) => void;
}

type Doing = { key: string; what: 'show' | 'forget' };

/**
 * Step C6b: the Settings view's "Hidden instruments" card. Every instrument Remove hid, connected or not: its name,
 * model and serial, the simulated tag, when it was last seen and whether its port is here in this visit, and a note
 * when its port's permission waits to be given up. **Show again** lists it at the next Connect all; **Forget
 * completely** (behind a short question) drops it from the page's lists. Both act at once; the row says it is
 * working while the worker answers (after 150 ms), and why when it refused.
 */
export default function HiddenList({ hidden, client, onForgotten }: Props) {
  const { t, locale } = useI18n();
  const [doing, setDoing] = useState<Doing | null>(null);
  const [failed, setFailed] = useState<{ key: string; why: string } | null>(null);
  const list = useRef<HTMLUListElement | null>(null);
  const title = useRef<HTMLHeadingElement | null>(null);
  // The row leaves with its buttons: the focus goes to the row that took its place, else to the card's title.
  const refocus = useRef<{ key: string; at: number } | null>(null);
  useEffect(() => {
    const r = refocus.current;
    if (r === null || hidden.some((h) => h.key === r.key)) return;
    refocus.current = null;
    const rows = list.current !== null ? list.current.querySelectorAll<HTMLButtonElement>('button[data-act="hidden-show"]') : null;
    const next = rows !== null && rows.length > 0 ? rows[Math.min(r.at, rows.length - 1)] : title.current;
    if (next !== null) next.focus({ preventScroll: true });
  }, [hidden, doing]);
  const when = (ms: number): string => new Date(ms).toLocaleString(locale === 'nb' ? 'nb-NO' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

  const act = (h: HiddenView, what: Doing['what'], at: number): void => {
    if (client === null) return;
    setDoing({ key: h.key, what });
    setFailed(null);
    (what === 'show' ? client.show(h.key) : client.forgetHidden(h.key)).then(
      () => { refocus.current = { key: h.key, at }; setDoing(null); if (what === 'forget' && onForgotten !== undefined) onForgotten(h.key); },
      (e: unknown) => { setDoing(null); setFailed({ key: h.key, why: whyText(errorText(e), t) }); },
    );
  };

  return (
    <section className={styles.setCard} data-wide="" aria-labelledby="bench-hidden-title" data-set="hidden" data-count={hidden.length}>
      <h3 className={styles.setTitle} id="bench-hidden-title" tabIndex={-1} ref={title}><Icon name="eye" />{t('bench.hid.title')}</h3>
      {hidden.length === 0 ? (
        <p className={styles.backNote} data-testid="hidden-list" data-hidden="none">{t('bench.hid.none')}</p>
      ) : (
        <>
          <ul className={rm.hiddenList} data-testid="hidden-list" ref={list}>
            {hidden.map((h, i) => {
              const busy = doing !== null && doing.key === h.key ? doing.what : null;
              const name = h.nickname !== '' ? h.nickname : h.model;
              return (
                <li key={h.key} data-key={h.key} data-present={h.present ? '' : undefined} data-sim={h.simulated ? '' : undefined} aria-busy={busy !== null}>
                  <span className={rm.hiddenWho}>
                    <b>{name}</b>
                    <span className={rm.hiddenSub}>{h.nickname !== '' ? `${h.model} · ` : ''}{h.serial}</span>
                    {h.simulated && <span className={frame.tag} data-sim="" title={t('bench.sim.badge')}>{t('bench.sim.short')}<span className={styles.srOnly}> {t('bench.sim.badge')}</span></span>}
                  </span>
                  <span className={rm.hiddenFacts}>
                    <span className={rm.here} data-here={h.present ? 'yes' : 'no'}>{t(h.present ? (h.simulated ? 'bench.hid.simOn' : 'bench.hid.present') : 'bench.hid.away')}</span>
                    <span>{h.lastSeen > 0 ? t('bench.hid.seen', { when: when(h.lastSeen) }) : t('bench.hid.never')}</span>
                  </span>
                  {h.forgetPort && <span className={rm.pending} data-said="pending">{t('bench.hid.pending')}</span>}
                  <span className={rm.hiddenActs}>
                    {busy !== null && (
                      <span className={`${styles.busy} ${rm.wait}`} role="status" data-said="working">
                        <span className={styles.spinner} aria-hidden="true" />{t(busy === 'show' ? 'bench.hid.showing' : 'bench.hid.forgetting')}
                      </span>
                    )}
                    <button type="button" className={styles.btnSmall} data-act="hidden-show" disabled={busy !== null || client === null} aria-label={`${t('bench.hid.show')}: ${name} ${h.serial}`} onClick={() => act(h, 'show', i)}>
                      <Icon name="eye" size={13} />{t('bench.hid.show')}
                    </button>
                    <Confirm
                      label={t('bench.hid.forget')}
                      className={styles.btnSmall}
                      act="hidden-forget"
                      disabled={busy !== null || client === null}
                      guard={() => ''}
                      question={() => t(h.simulated ? 'bench.hid.forgetAsk' : 'bench.hid.forgetAskReal', { name: `${name} ${h.serial}` })}
                      yes={t('bench.hid.forget')}
                      no={t('bench.hid.forgetNo')}
                      onYes={() => act(h, 'forget', i)}
                    />
                  </span>
                  {failed !== null && failed.key === h.key && <span className={rm.failed} role="alert" data-said="failed">{t('bench.hid.failed', { why: failed.why })}</span>}
                </li>
              );
            })}
          </ul>
          <p className={styles.backNote}>{t('bench.hid.note')}</p>
        </>
      )}
    </section>
  );
}
