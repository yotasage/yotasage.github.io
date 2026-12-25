import React, { memo, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { BenchSettings } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import tools from '../../styles/BenchTools.module.css';
import Confirm from './Confirm';
import { DebugChip } from './DebugLogCard';
import type { DebugLogControl } from './debugLog';
import Icon from './frame/icons';
import Popover from './frame/Popover';
import { fmtBytes, fmtDuration, type LiveBus, LiveWriter } from './live';
import { plansOf, SizeTag, sizeAll, sizeAllUpper } from './LogPlan';
import { applyPending, clockText, spanText, StopField, StopTag, stopWhy, useKeptStops, useRunPending } from './StopAfter';

interface Props {
  logging: boolean;
  /** A data file of this session exists: only then is the size a statement about logs. */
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
  /** New warnings of every instrument, and the way to them (the Diagnostics view). */
  unseen: number;
  onWarnings: () => void;
  /** G3: the opt-in debug log; its chip shows while it is on, and leads to its card in Settings. */
  debugLog: DebugLogControl;
  onDebugCard: () => void;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The run bar, in sight in every view, arranged as the Gemini redesign's (step C2): at the left the run's state in
 * words with a mark (not by colour alone) and the time, the size so far and "n of m logging" (or, while nothing logs,
 * "n of m connected"), then what needs a look (new warnings, the page was hidden while logging, a reload dropped a
 * stop time); at the right the run's tools as chips that open a small panel each (the stop time, D69; the note for the
 * events file; the advice for long runs, D51), and after a rule Start all with its size and Stop all (D25; it asks
 * first once a run is long, and the question takes the bar).
 */
function SessionBar({ logging, hasRun, since, runAll, eventsBytes, canStart, hiddenMs, guard, bus, client, run, settings, instruments, stopAt, unseen, onWarnings, debugLog, onDebugCard }: Props) {
  const { t, locale } = useI18n();
  const kept = useKeptStops(stopAt, instruments);
  const runChosen = useRunPending();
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

  paint.current = () => {
    const w = writer.current as LiveWriter;
    let bytes = eventsBytes;
    for (const l of bus.live.values()) bytes += l.bytes;
    w.set('total', fmtBytes(bytes));
    w.set('elapsed', since > 0 ? fmtDuration(Date.now() - since) : '');
    if (stopAt !== null) w.set('stopleft', t('bench.run.stopIn', { left: fmtDuration(Math.max(0, stopAt - Date.now())) }));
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

  const on = instruments.reduce((n, i) => n + (i.logging ? 1 : 0), 0);
  const linked = instruments.reduce((n, i) => n + (i.status === 'connected' || i.status === 'starting' ? 1 : 0), 0);
  const stopLabel: React.ReactNode = stopAt !== null
    ? <span data-live="stopleft" />
    : runChosen !== undefined
      ? (runChosen.kind === 'at' ? t('bench.run.stopAt', { at: clockText(runChosen.at, locale) }) : t('bench.run.stopAfter', { span: spanText(runChosen.ms) }))
      : t('bench.run.stop');

  const debugOn = debugLog.view !== null && debugLog.view.on;
  const chipsOn = hiddenMs > 0 || kept.dropped.length > 0 || unseen > 0 || debugOn;

  return (
    <section className={frame.run} data-logging={logging ? '' : undefined} ref={root} aria-label={t('bench.session.title')} data-testid="bench-session">
      <span className={frame.runLeft}>
        <p className={frame.runState} data-state={logging ? 'on' : 'off'}>
          <span className={frame.runMark} aria-hidden="true" />
          {logging && since > 0
            ? <><span className={frame.runWord}>{t('bench.session.elapsed')}</span><b className={frame.elapsed} data-live="elapsed" aria-label={t('bench.session.elapsed')} /></>
            : logging ? t('bench.log.on') : t('bench.log.off')}
        </p>
        {(logging || hasRun || instruments.length > 0) && (
          <span className={frame.runFacts}>
            {(logging || hasRun) && <span className={frame.runFact} title={t('bench.session.total')}><b data-live="total" /> {t('bench.run.written')}</span>}
            {logging && instruments.length > 1 && <span className={`${frame.runFact} ${frame.roomy}`}>{t('bench.run.of', { n: on, m: instruments.length })}</span>}
            {!logging && instruments.length > 0 && <span className={`${frame.runFact} ${frame.roomy}`}>{t('bench.run.linked', { n: linked, m: instruments.length })}</span>}
          </span>
        )}
        {chipsOn && (
          <span className={frame.runAlerts}>
            {debugOn && <DebugChip ctl={debugLog} onCard={onDebugCard} />}
            {unseen > 0 && (
              <button type="button" className={frame.chip} data-tone="warn" data-act="run-warnings" title={t('bench.diag.openHelp')} onClick={onWarnings}>
                <Icon name="warn" size={15} />
                <span className={frame.chipText}>{unseen === 1 ? t('bench.run.warnOne') : t('bench.run.warnMany', { n: unseen })}</span>
              </button>
            )}
            {hiddenMs > 0 && (
              <Popover label={t('bench.run.hidden', { time: fmtDuration(hiddenMs) })} icon="eye" tone="warn" act="run-hidden" keep>
                <p className={frame.popText} role="status" data-testid="bench-was-hidden">{t('bench.session.wasHidden', { time: fmtDuration(hiddenMs) })}</p>
              </Popover>
            )}
            {kept.dropped.length > 0 && (
              <Popover label={t('bench.run.dropped')} icon="timer" tone="warn" act="run-dropped" keep>
                <p className={frame.popText} role="status" data-testid="bench-stop-dropped">{t('bench.stop.dropped', { list: kept.dropped.map((at) => clockText(at, locale)).join(', ') })}</p>
                <div className={frame.popRow}>
                  <button type="button" className={styles.btnPrimary} data-act="stop-dropped-ok" onClick={kept.ok}>{t('bench.stop.droppedOk')}</button>
                </div>
              </Popover>
            )}
          </span>
        )}
      </span>

      <span className={frame.runTools}>
        <Popover label={stopLabel} aria={stopAt === null && runChosen === undefined ? undefined : t('bench.run.stop')} icon="timer" tone={stopAt !== null || runChosen !== undefined ? 'set' : undefined} act="run-stop" keep title={t('bench.stop.title')} align="end">
          <StopField active={stopAt} logging={logging} client={client} />
        </Popover>
        <Popover label={t('bench.run.note')} icon="note" act="run-note" keep title={t('bench.session.note')} align="end">
          <form className={styles.noteForm} onSubmit={addNote}>
            <div className={styles.noteLabel}>
              <span className={styles.noteHead}>
                <label htmlFor={noteId}>{t('bench.session.note')}</label>
                <span className={styles.noteDone} role="status">{noted ? `✓ ${t('bench.session.noteDone')}` : ''}</span>
              </span>
              <input id={noteId} className={styles.input} type="text" value={note} maxLength={500} enterKeyHint="done" placeholder={t('bench.session.notePlaceholder')} onChange={(e) => { setNote(e.target.value); setNoted(false); }} />
            </div>
            <button type="submit" className={styles.btnPrimary} disabled={note.trim() === ''}>{t('bench.session.noteAdd')}</button>
          </form>
          <p className={tools.note}>{t('bench.run.noteHelp')}</p>
        </Popover>
        <Popover label="" aria={t('bench.run.about')} title={t('bench.run.about')} icon="info" kind="icon" act="run-about" keep heading={t('bench.run.about')} width={400} align="end">
          {logging && runAll ? <p className={frame.popText} data-testid="bench-joins">{t('bench.session.joins')}</p> : <p className={frame.popText}>{t('bench.session.joinsIdle')}</p>}
          <p className={frame.popText}>{t('bench.session.longRun')}</p>
        </Popover>
      </span>

      <span className={frame.runEnd}>
        <span className={tools.start}>
          {canStart && <SizeTag bytes={sizeAll(settings, instruments)} all upper={sizeAllUpper(settings, instruments)} />}
          <button type="button" className={styles.btnGo} disabled={!canStart} onClick={startAll}><Icon name="play" size={13} />{t('bench.session.startAll')}</button>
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
    </section>
  );
}

/**
 * A phone's thin strip above the views' bar while a log runs (step U5): the time and Stop all, which asks first once
 * the run is long, as everywhere. Wider windows do not show it (the run bar is in sight there). While it is there,
 * what is scrolled to or focused stops above it.
 */
export function LogStrip({ since, guard, bus, client, run, stop }: Pick<Props, 'since' | 'guard' | 'bus' | 'client' | 'run'> & { stop: { at: number; name?: string } | null }) {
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
    const set = (): void => { root.style.scrollPaddingBottom = narrow.matches ? '128px' : ''; };
    set();
    narrow.addEventListener('change', set);
    return () => {
      narrow.removeEventListener('change', set);
      root.style.scrollPaddingBottom = '';
    };
  }, []);
  return (
    <div className={styles.logStrip} role="group" aria-label={t('bench.session.title')} data-testid="bench-log-strip">
      <span className={styles.logStripState} data-state="on">
        <span className={frame.runMark} aria-hidden="true" />
        {t('bench.session.strip')} <b className={styles.mono} ref={time} />
      </span>
      {stop !== null && <StopTag at={stop.at} name={stop.name} compact />}
      <Confirm label={t('bench.session.stopAll')} className={styles.btnStop} act="strip-stop" guard={guard} question={(d) => t('bench.guard.stop', { time: d })} yes={t('bench.guard.yesStop')} no={t('bench.guard.no')} onYes={() => run(() => client.stopLog())}>
        <span className={styles.stopMark} aria-hidden="true" />
      </Confirm>
    </div>
  );
}

export default memo(SessionBar);
