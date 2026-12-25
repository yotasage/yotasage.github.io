import React from 'react';
import { CATEGORIES } from '../../lib/debuglog';
import { capText } from '../../lib/bench/view/debugFields';
import type { BenchSettings } from '../../lib/bench/view/settings';
import { useI18n } from '../../lib/ui/i18n';
import { SITE_REPOSITORY } from '../../lib/ui/pageHeadMeta';
import styles from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import dl from '../../styles/BenchDebugLog.module.css';
import { capturesRun, type DebugLogControl } from './debugLog';
import DebugLogSettings, { capturesWords, retentionWords, spanWords } from './DebugLogSettings';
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
export default function DebugLogCard({ ctl, onFiles, update }: { ctl: DebugLogControl; onFiles: () => void; update: (change: (s: BenchSettings) => BenchSettings) => void }) {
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
            {v.retention !== null && <span data-dlog="kept">{retentionWords(t, v, Date.now())}</span>}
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

      <DebugLogSettings settings={ctl.settings} update={update} view={v} />
    </section>
  );
}

/**
 * The run bar's chip while the debug log is on: "Debug log on · 41 MB · 12 captures" (its stored size; the captures
 * while they run), opening a small panel with the file, what it keeps, Mark now (G9b: writing, then written, or why
 * not), an open fault episode, the free-space guard's lower caps when it acted, whether it was kept on across a reload
 * of the tab, the way to its card and Stop.
 */
export function DebugChip({ ctl, onCard }: { ctl: DebugLogControl; onCard: () => void }) {
  const { t, locale } = useI18n();
  const v = ctl.view;
  if (v === null || !v.on) return null;
  const r = v.retention;
  const size = fmtBytes(r !== null ? v.stored : v.bytes);
  const runs = capturesRun(v.categories, r !== null ? r.settings : ctl.settings);
  const label = r !== null && runs ? t('bench.dlog.chipCaps', { size, captures: capturesWords(t, { ...r.captures, dropped: 0, limited: 0 }) }) : t('bench.dlog.chip', { size });
  const markSpan = spanWords(t, (r !== null ? r.settings : ctl.settings).windows.markMs);
  const m = ctl.marking;
  const ep = r !== null ? r.episode : null;
  const faults = ep !== null ? ep.faults.map((f) => `${f.trigger} ${f.source} ×${fmtCount(f.n)}`).join(', ') : '';
  const q = r !== null ? r.quota : null;
  return (
    <Popover label={label} aria={t('bench.dlog.chipAria', { size })} icon="pulse" tone="set" act="run-debug-log" testId="bench-debug-chip" keep width={360} heading={t('bench.dlog.title')}>
      {v.file !== null && <p className={dl.chipFile} data-dlog="chip-file">{v.file.name}</p>}
      <p className={frame.popText}>{t('bench.dlog.facts', { size: fmtBytes(v.bytes), lines: fmtCount(v.lines) })}</p>
      {r !== null && <p className={frame.popText} data-dlog="chip-kept">{retentionWords(t, v, Date.now())}</p>}
      {ep !== null && ep.open && ep.since !== null && (
        <p className={frame.popText} data-dlog="chip-episode" data-long={ep.long ? '' : undefined}>
          {t(ep.long ? 'bench.dlog.episode' : 'bench.dlog.episodeOpening', { time: clockText(ep.since, locale), faults })}
        </p>
      )}
      {q !== null && q.scaled && (
        <p className={frame.popText} data-dlog="chip-quota">{t('bench.dlog.quota', { events: capText(q.caps.events), trace: capText(q.caps.trace), captures: capText(q.caps.captures) })}</p>
      )}
      {ctl.carried && <p className={frame.popText} data-dlog="chip-carried">{t('bench.dlog.chipCarried')}</p>}
      <div className={frame.popRow}>
        <button type="button" className={styles.btn} data-act="dlog-mark" disabled={!runs || (m !== null && (m.state === 'asking' || m.state === 'writing'))} title={runs ? t('bench.dlog.markHelp', { span: markSpan }) : t('bench.dlog.markNone')} onClick={ctl.mark}>
          <Icon name="pin" size={14} />{t('bench.dlog.mark')}
        </button>
      </div>
      {(m !== null || !runs) && (
        <p className={frame.popText} role="status" data-dlog="chip-mark" data-state={m === null ? 'none' : m.state}>
          {m === null || m.state === 'none' ? t('bench.dlog.markNone')
            : m.state === 'asking' || m.state === 'writing' ? t('bench.dlog.marking', { span: markSpan })
              : m.state === 'written' ? t('bench.dlog.marked', { name: m.name })
                : t('bench.dlog.markFailed', { why: m.why })}
        </p>
      )}
      <div className={frame.popRow}>
        <button type="button" className={styles.btn} data-act="dlog-card" onClick={onCard}>{t('bench.dlog.toCard')}</button>
        <button type="button" className={styles.btnStop} data-act="dlog-chip-stop" disabled={ctl.pending !== null} onClick={ctl.stop}>
          <span className={styles.stopMark} aria-hidden="true" />{t('bench.dlog.stop')}
        </button>
      </div>
    </Popover>
  );
}
