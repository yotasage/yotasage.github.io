import React from 'react';
import { CATEGORIES } from '../../lib/debuglog';
import { useI18n } from '../../lib/ui/i18n';
import { SITE_REPOSITORY } from '../../lib/ui/pageHeadMeta';
import styles from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import dl from '../../styles/BenchDebugLog.module.css';
import type { DebugLogControl } from './debugLog';
import Icon from './frame/icons';
import Popover from './frame/Popover';
import { fmtBytes, fmtCount } from './live';
import { clockText } from './StopAfter';

/** The card's element id: the chip's "Open its settings" scrolls to it. */
export const DEBUG_CARD_ID = 'bench-set-debug-log';

/**
 * Settings' "Debug log" card (step G3, docs/debug-log/plan.md): what it is (a local record, never sent; download
 * it from Files and attach it yourself), a tick per category with its line in words (the defaults of
 * lib/debuglog: all but idle and the SCPI trace; the SCPI trace marked large, idle asking the browser at the click
 * and saying so when it is refused or missing), Start and Stop, and while on the file, its size and lines, what the
 * cap removed and the summary so far. Every tick can be changed back, also while it records.
 */
export default function DebugLogCard({ ctl, onFiles }: { ctl: DebugLogControl; onFiles: () => void }) {
  const { t, locale } = useI18n();
  const v = ctl.view;
  const on = v !== null && v.on;
  const busy = ctl.pending !== null;
  return (
    <section className={styles.setCard} data-wide="" id={DEBUG_CARD_ID} tabIndex={-1} aria-labelledby="bench-set-dlog-title" data-testid="bench-debug-log" data-on={on ? '' : undefined}>
      <h3 className={styles.setTitle} id="bench-set-dlog-title"><Icon name="pulse" />{t('bench.dlog.title')}</h3>
      <p className={styles.backNote}>{t('bench.dlog.about')}</p>
      <p className={styles.backNote}>{t('bench.dlog.scope')}</p>

      <fieldset className={dl.cats} disabled={busy}>
        <legend>{t('bench.dlog.what')}</legend>
        {CATEGORIES.map((c) => {
          const ticked = ctl.ticks.includes(c.id);
          const asking = c.id === 'idle' && ctl.idle === 'asking';
          const said = c.id !== 'idle' ? null : ctl.idle === 'refused' ? t('bench.dlog.idleRefused') : ctl.idle === 'missing' ? t('bench.dlog.idleMissing') : asking ? t('bench.dlog.idleAsking') : null;
          return (
            <label key={c.id} className={dl.cat} data-cat={c.id}>
              <input type="checkbox" checked={ticked} disabled={asking} onChange={(e) => ctl.tick(c.id, e.target.checked)} />
              <span className={dl.catText}>
                {t(`bench.dlog.cat.${c.id}`)}
                {c.large && <span className={dl.tag}>{t('bench.dlog.large')}</span>}
                {c.permission && <span className={dl.tag}>{t('bench.dlog.asks')}</span>}
              </span>
              {said !== null && <span className={dl.said} role="status" data-said={ctl.idle} data-tone={ctl.idle === 'refused' || ctl.idle === 'missing' ? 'warn' : undefined}>{said}</span>}
            </label>
          );
        })}
      </fieldset>
      {on && <p className={styles.backNote}>{t('bench.dlog.ticksLive')}</p>}

      <div className={dl.state} data-on={on ? '' : undefined} role="status" data-testid="bench-debug-log-state">
        {on && v !== null ? (
          <>
            <span>{v.since !== null ? t('bench.dlog.onSince', { time: clockText(v.since, locale) }) : t('bench.log.on')} <b data-dlog="facts">{t('bench.dlog.facts', { size: fmtBytes(v.bytes), lines: fmtCount(v.lines) })}</b></span>
            {v.file !== null && <span>{t('bench.dlog.file')}: <span className={dl.file} data-dlog="file">{v.file.name}</span></span>}
            {ctl.carried && <span data-dlog="carried">{t('bench.dlog.carried')}</span>}
            {v.dropped > 0 && <span>{t('bench.dlog.dropped', { size: fmtBytes(v.dropped) })}</span>}
          </>
        ) : (
          <>
            <span>{t('bench.dlog.off')}</span>
            {v !== null && v.file !== null && <span>{t('bench.dlog.last', { file: v.file.name, size: fmtBytes(v.bytes) })}</span>}
          </>
        )}
        {v !== null && v.error !== null && <span className={styles.trip}>{t('bench.dlog.error', { why: v.error })}</span>}
        {ctl.error !== null && <span className={styles.trip} role="alert">{t('bench.dlog.error', { why: ctl.error })}</span>}
      </div>

      <div className={styles.actions}>
        {on ? (
          <button type="button" className={styles.btnStop} data-act="dlog-stop" disabled={busy} onClick={ctl.stop}>
            <span className={styles.stopMark} aria-hidden="true" />{ctl.pending === 'stop' ? t('bench.dlog.stopping') : t('bench.dlog.stop')}
          </button>
        ) : (
          <button type="button" className={styles.btnPrimary} data-act="dlog-start" disabled={busy || ctl.ticks.length === 0} onClick={ctl.start}>
            <Icon name="play" size={13} />{ctl.pending === 'start' ? t('bench.dlog.starting') : t('bench.dlog.start')}
          </button>
        )}
        {v !== null && v.file !== null && <button type="button" className={styles.btn} data-act="dlog-files" onClick={onFiles}><Icon name="files" size={14} />{t('bench.dlog.toFiles')}</button>}
        <a className={styles.btnQuiet} href={`${SITE_REPOSITORY}/blob/main/docs/debug-log/howto.md`} target="_blank" rel="noopener">{t('bench.dlog.guide')}<Icon name="external" size={13} /></a>
      </div>
      {!on && ctl.ticks.length === 0 && <p className={styles.backNote}>{t('bench.dlog.none')}</p>}

      {on && v !== null && v.summary.length > 0 && (
        <details className={dl.summary}>
          <summary>{t('bench.dlog.summary')}</summary>
          <pre data-testid="bench-debug-log-summary">{v.summary.join('\n')}</pre>
        </details>
      )}
    </section>
  );
}

/**
 * The run bar's chip while the debug log is on: "Debug log on · 2.3 MB" (the size as the run bar's), opening a small
 * panel with the file, whether it was kept on across a reload of the tab, the way to its card and Stop.
 */
export function DebugChip({ ctl, onCard }: { ctl: DebugLogControl; onCard: () => void }) {
  const { t } = useI18n();
  const v = ctl.view;
  if (v === null || !v.on) return null;
  const size = fmtBytes(v.bytes);
  return (
    <Popover label={t('bench.dlog.chip', { size })} aria={t('bench.dlog.chipAria', { size })} icon="pulse" tone="set" act="run-debug-log" testId="bench-debug-chip" keep width={340} heading={t('bench.dlog.title')}>
      {v.file !== null && <p className={dl.chipFile} data-dlog="chip-file">{v.file.name}</p>}
      <p className={frame.popText}>{t('bench.dlog.facts', { size, lines: fmtCount(v.lines) })}</p>
      {ctl.carried && <p className={frame.popText} data-dlog="chip-carried">{t('bench.dlog.chipCarried')}</p>}
      <div className={frame.popRow}>
        <button type="button" className={styles.btn} data-act="dlog-card" onClick={onCard}>{t('bench.dlog.toCard')}</button>
        <button type="button" className={styles.btnStop} data-act="dlog-chip-stop" disabled={ctl.pending !== null} onClick={ctl.stop}>
          <span className={styles.stopMark} aria-hidden="true" />{t('bench.dlog.stop')}
        </button>
      </div>
    </Popover>
  );
}
