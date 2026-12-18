import React, { createContext, useContext, useEffect, useId, useState, useSyncExternalStore } from 'react';
import { nextClockTime, stopAtRefusal } from '../../lib/bench/log/plan';
import { droppedStops, parseAfter, parseClock, type PendingStop, pendingAt, readKept, syncKept } from '../../lib/bench/view/logPlan';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import HelpNote from './frame/HelpNote';
import Icon from './frame/icons';
import { fmtDuration } from './live';

// Step M2 (D25, D69): "Stop after h:mm" and "Stop at hh:mm", for the run (the session bar) and for one instrument
// (its card's back, the bench view's details). While a log runs a time is set on the worker at once, which holds it
// on its own clock; before a start the page holds it (`pending`, for the visit) and sets it right after Start.
// The times the worker holds are kept in sessionStorage too, so a reloaded page can say that they were dropped.

const RUN = '';
const KEPT = 'bench.stopTimes';

// ---- the stops chosen before a start, by scope ('' the run, else an instrument key) ----------------------------------
const pending = new Map<string, PendingStop>();
const listeners = new Set<() => void>();
let version = 0;
const changed = (): void => {
  version++;
  for (const l of listeners) l();
};
const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
function usePending(scope: string): PendingStop | undefined {
  useSyncExternalStore(subscribe, () => version, () => 0);
  return pending.get(scope);
}

/** The run's stop chosen before a start, if any (the session bar shows it in sight, not folded on a phone). */
export const useRunPending = (): PendingStop | undefined => usePending(RUN);

/** After a start: the stops chosen before it, for the run (`keys` undefined: Start all, which also takes every
 * instrument's own) or the instruments named. Each is taken whether the worker sets it or not; a refusal is thrown
 * in English for the caller's words. */
export async function applyPending(client: BenchClient, keys: readonly string[] | undefined): Promise<void> {
  const now = Date.now();
  const jobs: [string[] | undefined, number][] = [];
  for (const [scope, p] of [...pending]) {
    if (scope === RUN ? keys !== undefined : keys !== undefined && !keys.includes(scope)) continue;
    pending.delete(scope);
    jobs.push([scope === RUN ? undefined : [scope], pendingAt(p, now)]);
  }
  if (jobs.length === 0) return;
  changed();
  let why: unknown = null;
  for (const [k, at] of jobs) {
    try {
      await client.stopAfter(at, k);
    } catch (e) {
      why = e;
    }
  }
  if (why !== null) throw why;
}

/** A worker's or the page's English reason as the visitor's words. */
export function stopWhy(e: unknown, t: TFunc): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/has passed/.test(text)) return t('bench.stop.why.past');
  if (/7 days/.test(text)) return t('bench.stop.why.far');
  if (/not logging|Nothing is logging/.test(text)) return t('bench.stop.why.idle');
  return t('bench.stop.why.other', { why: text });
}

/** A time of the clock: `14:05:00`, with the date before it when it is not today. */
export function clockText(at: number, locale: string): string {
  const d = new Date(at);
  const two = (n: number): string => (n < 10 ? `0${n}` : String(n));
  const time = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  if (d.toDateString() === new Date().toDateString()) return time;
  const day = new Intl.DateTimeFormat(locale === 'nb' ? 'nb-NO' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  return `${day} ${time}`;
}

/** A span as `h:mm`. */
export const spanText = (ms: number): string => {
  const m = Math.round(ms / 60_000);
  return `${Math.floor(m / 60)}:${m % 60 < 10 ? '0' : ''}${m % 60}`;
};

/**
 * The stop times the worker holds, kept in sessionStorage while it holds them; on the first state after a reload,
 * those still ahead were dropped with the old page (the worker ends with it), and the page says so until OK.
 */
export function useKeptStops(stopAt: number | null, instruments: readonly InstrumentView[]): { dropped: number[]; ok: () => void } {
  const [dropped, setDropped] = useState<number[] | null>(null);
  useEffect(() => {
    if (dropped === null) {
      let text: string | null = null;
      try { text = sessionStorage.getItem(KEPT); } catch { /* storage off: nothing to say */ }
      setDropped(droppedStops(readKept(text), Date.now()));
      return;
    }
    const kept = syncKept(stopAt, instruments.map((i) => [i.key, i.stopAt] as const));
    try {
      if (kept.run === null && Object.keys(kept.each).length === 0) sessionStorage.removeItem(KEPT);
      else sessionStorage.setItem(KEPT, JSON.stringify(kept));
    } catch { /* storage off */ }
  }, [dropped, stopAt, instruments]);
  return { dropped: dropped ?? [], ok: () => setDropped([]) };
}

interface FieldProps {
  /** The instrument's key, or undefined for the run. */
  inst?: string;
  /** The time the worker holds for it, Unix ms, or null. */
  active: number | null;
  /** It logs now: a time is set on the worker at once. */
  logging: boolean;
  client: BenchClient;
}

/**
 * Set, show and cancel a stop time. Set: "Stop after" (h:mm from now, or from the start) or "Stop at" (the next time
 * the clock shows hh:mm). Shown: the time left, ticking, and the time of the clock, with Cancel; before a start,
 * what will happen with Cancel. Refusals are said in place and nothing changes.
 */
export function StopField({ inst, active, logging, client }: FieldProps) {
  const { t, locale } = useI18n();
  const scope = inst ?? RUN;
  const keys = inst === undefined ? undefined : [inst];
  const chosen = usePending(scope);
  const [mode, setMode] = useState<'after' | 'at'>('after');
  const [text, setText] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const id = useId();
  useEffect(() => {
    if (active === null) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [active]);
  useEffect(() => setWhy(''), [mode]);

  const set = (e: React.FormEvent): void => {
    e.preventDefault();
    const now = Date.now();
    let p: PendingStop;
    if (mode === 'after') {
      const ms = parseAfter(text);
      if (ms === null) return setWhy(t('bench.stop.why.format'));
      p = { kind: 'after', ms };
    } else {
      const c = parseClock(text);
      if (c === null) return setWhy(t('bench.stop.why.clock'));
      p = { kind: 'at', at: nextClockTime(c.h, c.m, now) };
    }
    if (!logging) {
      pending.set(scope, p);
      changed();
      setWhy('');
      setText('');
      return;
    }
    const at = pendingAt(p, now);
    const refused = stopAtRefusal(at, now);
    if (refused !== '') return setWhy(stopWhy(new Error(refused), t));
    setBusy(true);
    setWhy('');
    client.stopAfter(at, keys).then(
      () => { setBusy(false); setText(''); },
      (err: unknown) => { setBusy(false); setWhy(stopWhy(err, t)); },
    );
  };
  const cancel = (): void => {
    if (active !== null) {
      setBusy(true);
      client.stopAfter(null, keys).then(() => setBusy(false), (err: unknown) => { setBusy(false); setWhy(stopWhy(err, t)); });
    } else if (pending.delete(scope)) changed();
  };

  const left = active !== null ? fmtDuration(active - Date.now()) : '';
  let said = '';
  if (active !== null) said = t('bench.stop.left', { left, at: clockText(active, locale) });
  else if (chosen !== undefined) {
    said = chosen.kind === 'at' ? t('bench.stop.pendingAt', { at: clockText(chosen.at, locale) })
      : t(inst === undefined ? 'bench.stop.pendingAfterAll' : 'bench.stop.pendingAfter', { span: spanText(chosen.ms) });
  }
  return (
    <div className={tools.block} data-testid="bench-stop" data-stop={active !== null ? 'set' : chosen !== undefined ? 'chosen' : 'none'} data-inst={inst}>
      <p className={tools.label} id={`${id}-t`}>{t('bench.stop.title')}</p>
      <HelpNote about={t('bench.stop.title')}>{t('bench.stop.help')}</HelpNote>
      {said !== '' ? (
        <div className={tools.row}>
          <span className={tools.stopSaid} role="status" data-left={active !== null ? Math.max(0, Math.round((active - Date.now()) / 1000)) : undefined}>{said}</span>
          <button type="button" className={styles.btnSmall} data-act="stop-cancel" aria-label={t('bench.stop.cancelAria')} disabled={busy} onClick={cancel}>{t('bench.stop.cancel')}</button>
        </div>
      ) : (
        <form className={tools.row} onSubmit={set} aria-labelledby={`${id}-t`}>
          <select className={styles.select} aria-label={t('bench.stop.mode')} data-act="stop-mode" value={mode} onChange={(e) => { setMode(e.target.value === 'at' ? 'at' : 'after'); setText(''); }}>
            <option value="after">{t('bench.stop.mode.after')}</option>
            <option value="at">{t('bench.stop.mode.at')}</option>
          </select>
          {mode === 'after' ? (
            <input className={`${tools.field} ${tools.time}`} type="text" inputMode="numeric" placeholder="1:30" data-act="stop-time" aria-label={t('bench.stop.afterField')} value={text} onChange={(e) => { setText(e.target.value); setWhy(''); }} />
          ) : (
            <input className={`${tools.field} ${tools.time}`} type="time" data-act="stop-time" aria-label={t('bench.stop.atField')} value={text} onChange={(e) => { setText(e.target.value); setWhy(''); }} />
          )}
          <button type="submit" className={styles.btnSmall} data-act="stop-set" disabled={busy || text.trim() === ''}>{t('bench.stop.set')}</button>
        </form>
      )}
      {why !== '' && <p className={tools.refused} role="alert" data-said="refused">{why}</p>}
    </div>
  );
}

/** BL531: the run's stop time (Unix ms, or null) for the fronts' lines; BenchTool provides it. */
export const RunStopContext = createContext<number | null>(null);

/** BL531: on a front's line while it logs, the time left of the stop that comes first: its own or the run's. */
export function FrontStop({ own, logging }: { own: number | null; logging: boolean }) {
  const run = useContext(RunStopContext);
  if (!logging || (own === null && run === null)) return null;
  const self = own !== null && (run === null || own <= run);
  return <StopTag at={self ? (own as number) : (run as number)} self={self} />;
}

/** BL531: the stop that comes first of the run's and the logging instruments' own, for the phone's log strip. */
export function soonestStop(run: number | null, instruments: readonly InstrumentView[]): { at: number; name?: string } | null {
  let best: { at: number; name?: string } | null = run === null ? null : { at: run };
  for (const i of instruments) {
    if (i.logging && i.stopAt !== null && (best === null || i.stopAt < best.at)) best = { at: i.stopAt, name: `${i.model} ${i.serial}` };
  }
  return best;
}

/**
 * BL531: a stop's time left, ticking, on a front's line and the phone's log strip (set and cancelled with StopField,
 * on the card's back, in the details and in the run bar). `self`: the instrument's own on its front; `name`: an
 * instrument's on the strip ("Next stop in"); neither: the run's. The time of the clock is in the title. `compact`
 * (the phone's strip, which stays one line at 390 px): a timer mark and the time, the words for screen readers.
 */
export function StopTag({ at, self = false, name, compact = false }: { at: number; self?: boolean; name?: string; compact?: boolean }) {
  const { t, locale } = useI18n();
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const ms = Math.max(0, at - Date.now());
  const when = clockText(at, locale);
  const words = t(name !== undefined ? 'bench.stop.nextIn' : 'bench.run.stopIn', { left: fmtDuration(ms) });
  const title = self ? t('bench.stop.tagSelf', { at: when }) : name !== undefined ? t('bench.stop.tagInst', { name, at: when }) : t('bench.stop.tagRun', { at: when });
  return (
    <span className={tools.stopTag} data-testid="bench-stop-tag" data-scope={self || name !== undefined ? 'inst' : 'run'} data-left={Math.round(ms / 1000)} title={title}>
      {compact ? <><Icon name="timer" size={13} /><span className={styles.srOnly}>{words}</span><span data-visible="" aria-hidden="true">{fmtDuration(ms)}</span></> : words}
      <span className={styles.srOnly}> {title}</span>
    </span>
  );
}
