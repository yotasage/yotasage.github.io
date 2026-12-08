// "Coherent setup…" panel of the FFT tool (BL227): the tone frequency fitted over the record from Start, then record
// lengths N holding a whole, coprime number of periods M (lib/fft/dsp/coherent.ts). Every choice is applied at once
// through the page's own analysis (DFT, Auto window), so the spectrum behind updates; Cancel restores the setup.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult, ParsedDataset, Setup, SignalDef } from '../../lib/fft/types';
import {
  coherentCandidates,
  nearestCoherent,
  stepCoherent,
  type CoherentOptions,
  type CoherentSetup as Coherent,
  type CoherentTarget,
} from '../../lib/fft/dsp/coherent';
import type { RecordToneFit } from '../../lib/fft/dsp/coherentRecord';
import { fitToneAsync } from '../../lib/fft/worker/client';
import { formatSi, MAX_FFT_N } from '../../lib/fft/metrics/analyze';
import fft from '../../styles/Fft.module.css';
import { fftLeftText, useFftWaits, useWaitNow } from './FftWait';
import styles from '../../styles/FftCoherent.module.css';

export type CoherentLock = 'm' | 'n' | 'bin' | 'span';
const LOCKS: CoherentLock[] = ['m', 'n', 'bin', 'span'];

export interface CoherentSetupProps {
  dataset: ParsedDataset;
  signal: SignalDef;
  /** The setup in use (changes as choices are applied). */
  setup: Setup;
  result: AnalysisResult;
  /** An analysis of the setup in use is still running. */
  analysing: boolean;
  /** Use record length n (DFT, Auto window, Start kept). */
  onApply: (n: number) => void;
  onCancel: () => void;
  onDone: () => void;
}

/** Waits shorter than this show nothing. */
const SHOW_AFTER_MS = 150;
const ROWS = 13;
const TYPE_PAUSE_MS = 400;

const PREFIX: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, μ: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };

/** A number with an optional SI prefix and unit ("1.22 kHz", "820u", "820 µs", "1 024 999", "0,5"); null when not one. */
export function parseSi(text: string): number | null {
  let s = text.replace(/[\s   ]/g, '');
  if (!s.includes('.') && /^[+-]?\d*,\d+/.test(s)) s = s.replace(',', '.');
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(.*)$/.exec(s);
  if (!m) return null;
  let rest = m[2].replace(/(hz|s)$/i, '');
  let scale = 1;
  if (rest.length === 1 && rest in PREFIX) {
    scale = PREFIX[rest];
    rest = '';
  }
  if (rest !== '') return null;
  const v = Number(m[1]) * scale;
  return Number.isFinite(v) ? v : null;
}

/** Hz with as many decimals as the standard error asks for (one more digit than the error's first). */
function hzText(f: number, err?: number): string {
  const dec = err && err > 0 && Number.isFinite(err) ? Math.min(9, Math.max(0, 1 - Math.floor(Math.log10(err)))) : 6;
  return f.toFixed(dec);
}

function useDelayed(on: boolean, ms: number): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!on) {
      setShown(false);
      return undefined;
    }
    const id = window.setTimeout(() => setShown(true), ms);
    return () => window.clearTimeout(id);
  }, [on, ms]);
  return on && shown;
}

/** `value` once it has stayed the same for `ms` (at once when `ms` ≤ 0). */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (ms <= 0) {
      setSettled(value);
      return undefined;
    }
    const id = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return ms <= 0 ? value : settled;
}

function lockValue(s: Coherent, lock: CoherentLock): number {
  return lock === 'm' ? s.m : lock === 'n' ? s.n : lock === 'bin' ? s.binWidthHz : s.spanS;
}

function lockText(v: number, lock: CoherentLock): string {
  if (!Number.isFinite(v)) return '';
  if (lock === 'm' || lock === 'n') return String(Math.round(v));
  return formatSi(v, lock === 'bin' ? 'Hz' : 's', 6);
}

function targetOf(v: number, lock: CoherentLock, fs: number): CoherentTarget | null {
  if (!(v > 0)) return null;
  if (lock === 'm') return { m: Math.max(1, Math.round(v)) };
  const n = lock === 'n' ? v : lock === 'bin' ? fs / v : v * fs;
  return Number.isFinite(n) && n > 0 ? { n } : null;
}

function leakText(db: number): string {
  if (db === -Infinity) return '—';
  if (!Number.isFinite(db)) return '—';
  if (db < -300) return '< −300 dBc';
  return `${db.toFixed(1).replace('-', '−')} dBc`;
}

export default function CoherentSetup({ dataset, signal, setup, result, analysing, onApply, onCancel, onDone }: CoherentSetupProps) {
  const { t } = useI18n();
  const [opened] = useState(() => ({ setup, fallbackF0: result.tone.refinedFreqHz }));
  const fs = setup.fs;
  const available = Math.max(0, (result.resample?.applied ? result.resample.resampledSamples : dataset.rows) - setup.start);

  // --- the tone's frequency ------------------------------------------------------------------------------------------
  const [fit, setFit] = useState<RecordToneFit | null>(null);
  useEffect(() => {
    let live = true;
    fitToneAsync(dataset, signal, opened.setup)
      .then((f) => live && setFit(f))
      .catch(() => live && setFit({ ok: false, reason: 'no-signal', crossings: 0, samples: 0, fs: opened.setup.fs }));
    return () => {
      live = false;
    };
  }, [dataset, signal, opened]);
  const showFitting = useDelayed(fit === null, SHOW_AFTER_MS);
  const failReason = fit && !fit.ok ? (fit as { reason: string }).reason : null;
  const fallbackOk = Number.isFinite(opened.fallbackF0) && opened.fallbackF0 > 0;
  const fittedF0 = fit ? (fit.ok ? fit.f0 : fallbackOk ? opened.fallbackF0 : null) : null;
  const [f0Text, setF0Text] = useState('');
  const typedF0 = f0Text.trim() === '' ? null : parseSi(f0Text);
  const f0Bad = f0Text.trim() !== '' && !(typedF0 !== null && typedF0 > 0);
  const f0 = typedF0 !== null && typedF0 > 0 ? typedF0 : fittedF0;

  // --- options -------------------------------------------------------------------------------------------------------
  const [lock, setLock] = useState<CoherentLock>('m');
  const [primeOnly, setPrimeOnly] = useState(false);
  const defaultMaxN = Math.max(16, Math.min(MAX_FFT_N, available));
  const [maxNText, setMaxNText] = useState(String(defaultMaxN));
  const maxNParsed = parseSi(maxNText);
  const maxN = maxNParsed !== null && maxNParsed >= 16 ? Math.min(MAX_FFT_N, available, Math.floor(maxNParsed)) : defaultMaxN;
  // Typed f0 and largest N count once typing pauses: each new setup starts an FFT of up to 2^20 points.
  const f0Settled = useSettled(f0, f0Text === '' ? 0 : TYPE_PAUSE_MS);
  const maxNSettled = useSettled(maxN, TYPE_PAUSE_MS);
  const opts = useMemo<CoherentOptions | null>(
    () =>
      f0Settled && f0Settled > 0 && fs > 0
        ? { fs, f0: f0Settled, primeOnly, maxN: maxNSettled, tol: setup.conventions.coherenceTol, bits: setup.bits }
        : null,
    [fs, f0Settled, primeOnly, maxNSettled, setup.conventions.coherenceTol, setup.bits],
  );

  // --- the setup chosen ----------------------------------------------------------------------------------------------
  const [applied, setApplied] = useState<Coherent | null>(null);
  const [text, setText] = useState('');
  const typeTimer = useRef<number | null>(null);
  const clearTypeTimer = () => {
    if (typeTimer.current !== null) window.clearTimeout(typeTimer.current);
    typeTimer.current = null;
  };
  useEffect(() => clearTypeTimer, []);

  /** The value of `l` for the setup in use when nothing was chosen here yet. */
  const currentValue = useCallback(
    (l: CoherentLock): number => {
      if (applied) return lockValue(applied, l);
      if (l === 'm') return f0 ? Math.max(1, Math.round((setup.n * f0) / fs)) : NaN;
      return l === 'n' ? setup.n : l === 'bin' ? fs / setup.n : setup.n / fs;
    },
    [applied, f0, fs, setup.n],
  );

  // The locked field starts at the setup in use once f0 is known.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !f0) return;
    started.current = true;
    setText(lockText(currentValue(lock), lock));
  }, [f0, currentValue, lock]);

  const apply = useCallback(
    (s: Coherent | null, showText: boolean) => {
      if (!s) return;
      setApplied(s);
      onApply(s.n);
      if (showText) setText(lockText(lockValue(s, lock), lock));
    },
    [onApply, lock],
  );

  const pickTyped = useCallback(
    (raw: string, showText: boolean) => {
      if (!opts) return;
      const v = parseSi(raw);
      const target = v === null ? null : targetOf(v, lock, fs);
      if (target) apply(nearestCoherent(target, opts), showText);
    },
    [opts, lock, fs, apply],
  );

  // A new f0, prime filter or largest N: the setup nearest the locked value under them, if one was chosen here.
  const optsKey = opts ? `${opts.f0}|${opts.primeOnly}|${opts.maxN}|${opts.bits ?? ''}` : '';
  const lastKey = useRef(optsKey);
  useEffect(() => {
    if (lastKey.current === optsKey) return;
    lastKey.current = optsKey;
    if (!applied || !opts) return;
    const v = parseSi(text);
    const target = targetOf(v ?? lockValue(applied, lock), lock, fs);
    if (target) apply(nearestCoherent(target, opts), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optsKey]);

  const step = (dir: 1 | -1) => {
    if (!opts) return;
    clearTypeTimer();
    const cur = applied ? applied.m : currentValue('m');
    if (!Number.isFinite(cur)) return;
    apply(stepCoherent(cur, dir, opts), true);
  };

  const candidates = useMemo(() => {
    if (!opts) return [];
    const around: CoherentTarget = applied ? { m: applied.m } : { n: Math.min(setup.n, maxN) };
    return coherentCandidates({ ...opts, around, count: ROWS });
  }, [opts, applied, setup.n, maxN]);

  // --- waits ---------------------------------------------------------------------------------------------------------
  const showComputing = useDelayed(analysing, SHOW_AFTER_MS);
  const [estimate] = useState(() => ({ t0: 0, ms: 0 }));
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!analysing) return undefined;
    // About how long a DFT of N points takes, from the last DFT shown (N log N).
    const last = result.setup.estimator === 'dft' && result.setup.n > 16 ? result : null;
    estimate.t0 = performance.now();
    estimate.ms = last ? (last.computeMs * setup.n * Math.log2(setup.n)) / (last.setup.n * Math.log2(last.setup.n)) : 0;
    const id = window.setInterval(() => setTick((x) => x + 1), 250);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysing, setup]);
  const leftMs = estimate.ms > 0 ? estimate.ms - (performance.now() - estimate.t0) : 0;
  // O3c: the analysis's own share and time left from the worker (lib/fft/waits.ts), the N log N guess until it is steady.
  const analysisWait = useFftWaits().find((w) => w.what.kind === 'analysis') ?? null;
  const waitNow = useWaitNow(!!analysisWait);
  const sharePct = analysisWait && analysisWait.progress.done !== null ? Math.floor(analysisWait.progress.done * 100) : null;
  const waitLeft = analysisWait ? fftLeftText(t, analysisWait.progress, waitNow) : null;

  // --- focus ---------------------------------------------------------------------------------------------------------
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => {
      if (before && document.contains(before)) before.focus();
    };
  }, []);
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), tr[tabindex="0"]'),
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const ready = !!opts;
  const lockLabel = t(`fft.coh.lock.${lock}`);

  return (
    <>
      <div className={styles.backdrop} onClick={onCancel} aria-hidden="true" />
      <div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fft-coh-title"
        aria-describedby="fft-coh-lead"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-testid="fft-coherent"
      >
        <div className={styles.head}>
          <h2 id="fft-coh-title" className={styles.title}>
            {t('fft.coh.title')}
          </h2>
          <p id="fft-coh-lead" className={styles.lead}>
            {t('fft.coh.lead')}
          </p>
        </div>

        <div className={styles.body}>
          <section className={styles.block}>
            <div className={styles.f0Row}>
              <label className={fft.label} htmlFor="fft-coh-f0">
                {t('fft.coh.f0')}
              </label>
              <div className={styles.inline}>
                <input
                  id="fft-coh-f0"
                  className={fft.input}
                  type="text"
                  inputMode="decimal"
                  spellCheck={false}
                  aria-invalid={f0Bad || undefined}
                  value={f0Text !== '' ? f0Text : fittedF0 ? hzText(fittedF0, fit?.ok ? fit.stdErrHz : undefined) : ''}
                  placeholder={fit === null ? '…' : ''}
                  disabled={fit === null}
                  data-testid="fft-coh-f0"
                  data-f0={f0 ?? ''}
                  onChange={(e) => setF0Text(e.target.value)}
                />
                {f0Text !== '' && (
                  <button type="button" className={`${fft.btn} ${fft.btnSmall}`} onClick={() => setF0Text('')}>
                    {t('fft.coh.useFitted')}
                  </button>
                )}
              </div>
              <div className={styles.note} role="status" data-testid="fft-coh-fit">
                {fit === null && showFitting && <span className={styles.wait}>{t('fft.coh.fitting')}</span>}
                {f0Text !== '' && <span>{t('fft.coh.typed')} </span>}
                {fit?.ok && f0Text === '' && (
                  <span>
                    {t('fft.coh.fitted', { crossings: fit.crossings, err: formatSi(fit.stdErrHz, 'Hz', 2) })}
                    {fit.dropped > 0 && ` ${t('fft.coh.dropped', { dropped: fit.dropped })}`}
                  </span>
                )}
                {failReason && (
                  <span className={fft.statusWarn}>
                    {t(`fft.coh.fail.${failReason}`)}
                    {fallbackOk && ` ${t('fft.coh.fallback', { f0: formatSi(opened.fallbackF0, 'Hz', 4) })}`}
                  </span>
                )}
              </div>
            </div>
            <dl className={styles.facts}>
              <div>
                <dt>{t('fft.coh.fs')}</dt>
                <dd>{formatSi(fs, 'S/s', 4)}</dd>
              </div>
              <div>
                <dt>{t('fft.coh.available')}</dt>
                <dd data-testid="fft-coh-available">{available.toLocaleString('en-US').replace(/,/g, ' ')}</dd>
              </div>
            </dl>
          </section>

          <section className={styles.block}>
            <fieldset className={styles.locks} disabled={!ready}>
              <legend className={fft.label}>{t('fft.coh.lock')}</legend>
              {LOCKS.map((l) => (
                <label key={l} className={styles.lockOption}>
                  <input
                    type="radio"
                    name="fft-coh-lock"
                    value={l}
                    checked={lock === l}
                    data-testid={`fft-coh-lock-${l}`}
                    onChange={() => {
                      clearTypeTimer();
                      setLock(l);
                      setText(lockText(currentValue(l), l));
                    }}
                  />
                  {t(`fft.coh.lock.${l}`)}
                </label>
              ))}
            </fieldset>
            <div className={styles.stepRow}>
              <button
                type="button"
                className={fft.btn}
                aria-label={t('fft.coh.prev')}
                title={t('fft.coh.prev')}
                disabled={!ready}
                data-testid="fft-coh-prev"
                onClick={() => step(-1)}
              >
                ◀
              </button>
              <input
                className={`${fft.input} ${styles.target}`}
                type="text"
                inputMode="decimal"
                spellCheck={false}
                aria-label={lockLabel}
                disabled={!ready}
                value={text}
                data-testid="fft-coh-target"
                onChange={(e) => {
                  const v = e.target.value;
                  setText(v);
                  clearTypeTimer();
                  typeTimer.current = window.setTimeout(() => {
                    typeTimer.current = null;
                    pickTyped(v, false);
                  }, TYPE_PAUSE_MS);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    clearTypeTimer();
                    pickTyped(text, true);
                  }
                }}
                onBlur={() => {
                  if (typeTimer.current !== null) {
                    clearTypeTimer();
                    pickTyped(text, true);
                  } else if (applied && parseSi(text) !== null) {
                    setText(lockText(lockValue(applied, lock), lock));
                  }
                }}
              />
              <button
                type="button"
                className={fft.btn}
                aria-label={t('fft.coh.next')}
                title={t('fft.coh.next')}
                disabled={!ready}
                data-testid="fft-coh-next"
                onClick={() => step(1)}
              >
                ▶
              </button>
            </div>
            <div className={styles.optRow}>
              <label className={fft.checkLabel}>
                <input
                  type="checkbox"
                  checked={primeOnly}
                  disabled={!ready}
                  data-testid="fft-coh-prime"
                  onChange={(e) => setPrimeOnly(e.target.checked)}
                />
                {t('fft.coh.primeOnly')}
              </label>
              <label className={styles.maxN}>
                <span>{t('fft.coh.maxN')}</span>
                <input
                  className={fft.input}
                  type="text"
                  inputMode="numeric"
                  value={maxNText}
                  disabled={!ready}
                  data-testid="fft-coh-maxn"
                  onChange={(e) => setMaxNText(e.target.value)}
                />
              </label>
            </div>
          </section>

          <section className={styles.block}>
            <p id="fft-coh-caption" className={styles.note}>
              {t('fft.coh.caption')}
            </p>
            <div className={styles.tableWrap}>
              <table className={styles.table} aria-describedby="fft-coh-caption" data-testid="fft-coh-table">
                <thead>
                  <tr>
                    <th scope="col">M</th>
                    <th scope="col">N</th>
                    <th scope="col">{t('fft.coh.col.err')}</th>
                    <th scope="col">{t('fft.coh.col.bin')}</th>
                    <th scope="col">{t('fft.coh.col.span')}</th>
                    <th scope="col">{t('fft.coh.col.leak')}</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((s) => {
                    const inUse = s.n === setup.n;
                    return (
                      <tr
                        key={s.m}
                        tabIndex={0}
                        className={inUse ? styles.inUse : undefined}
                        aria-current={inUse ? 'true' : undefined}
                        data-m={s.m}
                        data-n={s.n}
                        onClick={() => apply(s, true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            apply(s, true);
                          }
                        }}
                      >
                        <td>
                          {s.m}
                          {inUse && <span className={styles.inUseTag}>{t('fft.coh.inUse')}</span>}
                        </td>
                        <td>{s.n}</td>
                        <td>{s.errorCycles.toExponential(1).replace('-', '−')}</td>
                        <td>{formatSi(s.binWidthHz, 'Hz', 4)}</td>
                        <td>{formatSi(s.spanS, 's', 4)}</td>
                        <td>{leakText(s.leakageDbc)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {ready && candidates.length === 0 && <p className={styles.note}>{t('fft.coh.none')}</p>}
            <p className={styles.note}>{t('fft.coh.leakHint')}</p>
            <p className={styles.note}>{t('fft.coh.note')}</p>
          </section>
        </div>

        <div className={styles.foot}>
          <div className={styles.status} role="status" aria-live="polite" data-testid="fft-coh-status">
            {showComputing &&
              (waitLeft
                ? `${t('fft.coh.computing')} ${waitLeft}`
                : leftMs > 1000
                  ? t('fft.coh.computingLeft', { time: formatSi(leftMs / 1000, 's', 1) })
                  : t('fft.coh.computing'))}
            {showComputing && sharePct !== null && <span data-testid="fft-coh-progress"> · {t('fft.wait.percent', { pct: sharePct })}</span>}
          </div>
          <div className={styles.footButtons}>
            <button type="button" className={fft.btn} onClick={onCancel} data-testid="fft-coh-cancel">
              {t('fft.coh.cancel')}
            </button>
            <button type="button" className={`${fft.btn} ${fft.btnPrimary}`} onClick={onDone} data-testid="fft-coh-done">
              {t('fft.coh.done')}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
