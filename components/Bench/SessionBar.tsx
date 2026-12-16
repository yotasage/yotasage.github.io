import React, { memo, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { BenchSettings } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import Confirm from './Confirm';
import { fmtBytes, fmtDuration, type LiveBus, LiveWriter } from './live';
import { plansOf, SizeTag, sizeAll } from './LogPlan';
import { applyPending, clockText, StopField, stopWhy, useKeptStops, useRunPending } from './StopAfter';

interface Props {
  logging: boolean;
  /** A data file of this session exists: only then is "Written this session" a statement about logs. */
  hasRun: boolean;
  /** Unix ms since when logging has gone on (`Snapshot.logSince`); 0 when nothing is logged. */
  since: number;
  /** The run was started with "Start all": instruments that connect join it. */
  runAll: boolean;
  /** Bytes of this session's events file as of the snapshot. */
  eventsBytes: number;
  /** Some instrument could be started. */
  canStart: boolean;
  /** How long the page was hidden while logging, ms (D51). */
  hiddenMs: number;
  /** The time a long run has logged for, else null: Stop all then asks first (Confirm.tsx). */
  guard: () => string | null;
  bus: LiveBus;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
  /** M2: each instrument's plan (D70, D71) is sent with Start all; the run's stop time (D69), Unix ms or null. */
  settings: BenchSettings;
  instruments: readonly InstrumentView[];
  stopAt: number | null;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The run's state in large (in words and with a mark, not by colour alone), the time and size so far, Start all and,
 * apart from it at the row's end, Stop all (D25; it asks first once a run is long), a note for the events file, and
 * the advice for long runs (D51), shown before a run too so that nothing moves when one starts.
 */
function SessionBar({ logging, hasRun, since, runAll, eventsBytes, canStart, hiddenMs, guard, bus, client, run, settings, instruments, stopAt }: Props) {
  const { t, locale } = useI18n();
  const kept = useKeptStops(stopAt, instruments);
  // A stop time set or chosen stays in sight; the field to set one folds with the note on a phone.
  const runChosen = useRunPending();
  const stopOut = stopAt !== null || runChosen !== undefined;
  const startAll = (): void =>
    run(async () => {
      await client.startLog(undefined, plansOf(settings, instruments));
      try {
        await applyPending(client, undefined);
      } catch (e) {
        throw new Error(t('bench.stop.notSet', { why: stopWhy(e, t) }));
      }
    });
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const [note, setNote] = useState('');
  const [noted, setNoted] = useState(false);
  const noteId = useId();
  const [tips, setTips] = useState(false);

  paint.current = () => {
    const w = writer.current as LiveWriter;
    let bytes = eventsBytes;
    for (const l of bus.live.values()) bytes += l.bytes;
    w.set('total', fmtBytes(bytes));
    w.set('elapsed', since > 0 ? fmtDuration(Date.now() - since) : '');
  };
  useIsoLayoutEffect(() => {
    (writer.current as LiveWriter).collect(root.current);
    paint.current();
  });
  useEffect(() => bus.listen(() => paint.current()), [bus]);

  const addNote = (e: React.FormEvent) => {
    e.preventDefault();
    const text = note.trim();
    if (text === '') return;
    setNoted(false);
    run(() => client.note(text).then(() => { setNote(''); setNoted(true); }));
  };

  return (
    <section className={styles.session} data-logging={logging ? '' : undefined} ref={root} aria-label={t('bench.session.title')} data-testid="bench-session">
      <div className={styles.sessionRow}>
        <p className={styles.runState} data-state={logging ? 'on' : 'off'}>
          <span className={styles.mark} aria-hidden="true" />
          {logging && since > 0 ? <>{t('bench.session.elapsed')} <b className={styles.elapsed} data-live="elapsed" /></> : logging ? t('bench.log.on') : t('bench.session.idle')}
        </p>
        {(logging || hasRun) && (
          <span className={styles.sessionFacts}>
            {t('bench.session.total')} <b className={styles.mono} data-live="total" />
          </span>
        )}
        <span className={styles.sessionButtons}>
          <span className={tools.start}>
            <button type="button" className={styles.btnPrimary} disabled={!canStart} onClick={startAll}>{t('bench.session.startAll')}</button>
            {canStart && <SizeTag bytes={sizeAll(settings, instruments)} all />}
          </span>
          <Confirm
            label={t('bench.session.stopAll')}
            className={styles.btnStop}
            disabled={!logging}
            act="stop-all"
            guard={guard}
            question={(time) => t('bench.guard.stop', { time })}
            yes={t('bench.guard.yesStop')}
            no={t('bench.guard.no')}
            onYes={() => run(() => client.stopLog())}
          >
            <span className={styles.stopMark} aria-hidden="true" />
          </Confirm>
        </span>
      </div>
      {stopOut && <StopField active={stopAt} logging={logging} client={client} />}
      {kept.dropped.length > 0 && (
        <p className={tools.dropped} role="status" data-testid="bench-stop-dropped">
          <span>{t('bench.stop.dropped', { list: kept.dropped.map((at) => clockText(at, locale)).join(', ') })}</span>
          <button type="button" className={styles.btnSmall} data-act="stop-dropped-ok" onClick={kept.ok}>{t('bench.stop.droppedOk')}</button>
        </p>
      )}
      <button type="button" className={styles.tipsToggle} data-act="session-tips" aria-expanded={tips} aria-controls="bench-session-more" onClick={() => setTips(!tips)}>{t('bench.session.tips')}</button>
      <div className={styles.sessionMore} id="bench-session-more" data-closed={tips ? undefined : ''}>
      {!stopOut && <StopField active={stopAt} logging={logging} client={client} />}
      <form className={styles.noteForm} onSubmit={addNote}>
        <div className={styles.noteLabel}>
          <span className={styles.noteHead}>
            <label htmlFor={noteId}>{t('bench.session.note')}</label>
            <span className={styles.noteDone} role="status">{noted ? `✓ ${t('bench.session.noteDone')}` : ''}</span>
          </span>
          <input id={noteId} className={styles.input} type="text" value={note} maxLength={500} enterKeyHint="done" placeholder={t('bench.session.notePlaceholder')} onChange={(e) => { setNote(e.target.value); setNoted(false); }} />
        </div>
        <button type="submit" className={styles.btn} disabled={note.trim() === ''}>{t('bench.session.noteAdd')}</button>
      </form>
      <div className={styles.sessionHints}>
        {logging && runAll ? <p className={styles.tip} data-testid="bench-joins">{t('bench.session.joins')}</p> : <p className={styles.tip}>{t('bench.session.joinsIdle')}</p>}
        <p className={styles.tip}>{t('bench.session.longRun')}</p>
      </div>
      </div>
      {hiddenMs > 0 && <p className={styles.warn} role="status" data-testid="bench-was-hidden">{t('bench.session.wasHidden', { time: fmtDuration(hiddenMs) })}</p>}
    </section>
  );
}

/**
 * A phone's thin strip at the bottom of the window while a log runs (step U5): the time and Stop all, which asks
 * first once the run is long, as everywhere. Wider windows do not show it (the session bar is in reach there).
 * While it is there, what is scrolled to or focused stops above it.
 */
export function LogStrip({ since, guard, bus, client, run }: Pick<Props, 'since' | 'guard' | 'bus' | 'client' | 'run'>) {
  const { t } = useI18n();
  const time = useRef<HTMLElement | null>(null);
  useEffect(() => {
    let last = '';
    const paint = (): void => {
      const text = fmtDuration(Date.now() - since);
      if (text !== last && time.current !== null) time.current.textContent = last = text;
    };
    paint();
    return bus.listen(paint);
  }, [bus, since]);
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 759px)');
    const root = document.documentElement;
    const set = (): void => { root.style.scrollPaddingBottom = narrow.matches ? '72px' : ''; };
    set();
    narrow.addEventListener('change', set);
    return () => {
      narrow.removeEventListener('change', set);
      root.style.scrollPaddingBottom = '';
    };
  }, []);
  return (
    <div className={styles.logStrip} role="group" aria-label={t('bench.session.title')} data-testid="bench-log-strip">
      <span className={styles.logStripState}>
        <span className={styles.mark} aria-hidden="true" />
        {t('bench.session.strip')} <b className={styles.mono} ref={time} />
      </span>
      <Confirm label={t('bench.session.stopAll')} className={styles.btnStop} act="strip-stop" guard={guard} question={(d) => t('bench.guard.stop', { time: d })} yes={t('bench.guard.yesStop')} no={t('bench.guard.no')} onYes={() => run(() => client.stopLog())}>
        <span className={styles.stopMark} aria-hidden="true" />
      </Confirm>
    </div>
  );
}

export default memo(SessionBar);
