import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import { fmtBytes, fmtDuration, type LiveBus, LiveWriter } from './live';

interface Props {
  logging: boolean;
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
  bus: LiveBus;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Start all and Stop all (D25), a note for the events file, the time and size so far, and the long-run warning (D51). */
function SessionBar({ logging, since, runAll, eventsBytes, canStart, hiddenMs, bus, client, run }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const [note, setNote] = useState('');
  const [noted, setNoted] = useState(false);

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
        <button type="button" className={styles.btnPrimary} disabled={!canStart} onClick={() => run(() => client.startLog())}>{t('bench.session.startAll')}</button>
        <button type="button" className={styles.btn} disabled={!logging} onClick={() => run(() => client.stopLog())}>{t('bench.session.stopAll')}</button>
        <span className={styles.sessionFacts}>
          {logging && since > 0 ? <>{t('bench.session.elapsed')} <b className={styles.mono} data-live="elapsed" /> · </> : !logging && <>{t('bench.session.idle')} </>}
          {t('bench.session.total')} <b className={styles.mono} data-live="total" />
        </span>
      </div>
      <form className={styles.noteForm} onSubmit={addNote}>
        <label className={styles.noteLabel}>
          <span>{t('bench.session.note')}</span>
          <input className={styles.input} type="text" value={note} maxLength={500} placeholder={t('bench.session.notePlaceholder')} onChange={(e) => { setNote(e.target.value); setNoted(false); }} />
        </label>
        <button type="submit" className={styles.btn} disabled={note.trim() === ''}>{t('bench.session.noteAdd')}</button>
        {noted && <span className={styles.dim} role="status">{t('bench.session.noteDone')}</span>}
      </form>
      {logging && runAll && <p className={styles.hint} data-testid="bench-joins">{t('bench.session.joins')}</p>}
      {logging && <p className={styles.warn}>{t('bench.session.longRun')}</p>}
      {hiddenMs > 0 && <p className={styles.warn} role="status" data-testid="bench-was-hidden">{t('bench.session.wasHidden', { time: fmtDuration(hiddenMs) })}</p>}
    </section>
  );
}

export default memo(SessionBar);
