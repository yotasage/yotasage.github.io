// Analysis Setup Panel: fs, N, snap-to-cycles, estimator, windows, full scale,
// band, interleaving, two-tone, resampling, conventions, and /simsetup/main bridge.
// A4a (D19): every number field keeps a draft and commits on Enter, Tab, blur or a step button (one analysis per
// commit, none while typing); SI prefixes and exponents parse; a bad value says why and keeps the last good one;
// a value the engine cuts says so under its field (E39). D18: fs and N that followed the data show as chips.
import Link from 'next/link';
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult, EstimatorKind, Setup, WindowKind } from '../../lib/fft/types';
import { WINDOW_CATALOGUE } from '../../lib/dsp/windows';
import { welchLayout } from '../../lib/dsp/welch';
import { CHEBYSHEV_DB, FFT_N, GAUSSIAN_SIGMA, KAISER_BETA, TUKEY_ALPHA, WELCH_SEGMENTS } from '../../lib/dsp/limits';
import { buildSimSetupHref, parseSiNumber } from '../../lib/fft/state/settings';
import { formatSi, MAX_FFT_N } from '../../lib/fft/metrics/analyze';
import { plannedLength } from '../../lib/fft/metrics/record';
import styles from '../../styles/Fft.module.css';

/** D18: a value the data set (fs, N) and the visitor's own one before it, for the chip's way back (lib/fft/state/doc.ts). */
export type { FollowedValue } from '../../lib/fft/state/doc';
import type { FollowedValue } from '../../lib/fft/state/doc';
import { usePanel } from './fftStore';

export interface SetupPanelProps {
  setup: Setup;
  maxRows: number;
  result: AnalysisResult | null;
  onChange: (next: Setup) => void;
  onSnapIntegerCycles: () => void;
  /** Opens the "Coherent setup…" panel (BL227). */
  onOpenCoherent?: () => void;
  /** D18: fs and N that followed the opened data, with the visitor's own value to go back to. */
  followed?: { fs?: FollowedValue; n?: FollowedValue };
  onUseOwn?: (key: 'fs' | 'n') => void;
  /** E38: what a loaded saved setup could not use. */
  presetNote?: string | null;
  onDismissPresetNote?: () => void;
}

/** A number as the field shows it when not being edited: plain digits the parser and Number() both read. */
function plain(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '';
  return String(Number(v.toPrecision(12)));
}

/** A number in a message: grouped digits for integers, six significant digits otherwise. */
function shown(v: number): string {
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return v.toLocaleString('en-US').replace(/,/g, ' ');
  return String(Number(v.toPrecision(6)));
}

interface NumFieldProps {
  id: string;
  value: number | null;
  onCommit: (v: number | null) => void;
  /** Inclusive limits; `above` is an exclusive lower one (> 0). */
  min?: number;
  max?: number;
  above?: number;
  integer?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
  /** Step buttons and arrow keys: the next value from `v` in direction `dir`. */
  step?: (v: number, dir: 1 | -1) => number;
  /** A further check of a parsed value: the message, or null when it is fine. */
  check?: (v: number) => string | null;
  /** E39: what the engine does with the value in use, said under the field. */
  note?: string | null;
  /** P42: a control beside the field (the N field's "Coherent setup…"), wrapping under it when the column is narrow. */
  beside?: ReactNode;
}

function NumField({ id, value, onCommit, min, max, above, integer, allowEmpty, placeholder, step, check, note, beside }: NumFieldProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A value set from elsewhere (a dataset, a preset, the Coherent setup) ends any draft and its message.
  useEffect(() => {
    setDraft(null);
    setError(null);
  }, [value]);

  const kept = value === null ? '—' : shown(value);
  const fail = (msg: string) => setError(msg);
  const apply = (v: number | null) => {
    setError(null);
    setDraft(null);
    if (v !== value) onCommit(v);
  };
  const validate = (v: number): string | null => {
    const lo = min ?? -Infinity;
    const hi = max ?? Infinity;
    if (v < lo || v > hi) {
      if (Number.isFinite(hi) && Number.isFinite(lo)) return t('fft.field.range', { min: shown(lo), max: shown(hi), value: kept });
      return v > hi ? t('fft.field.max', { max: shown(hi), value: kept }) : t('fft.field.min', { min: shown(lo), value: kept });
    }
    if (above !== undefined && !(v > above)) return t('fft.field.above', { min: shown(above), value: kept });
    return check ? check(v) : null;
  };
  const commit = (text: string) => {
    if (text.trim() === '') {
      if (allowEmpty) apply(null);
      else fail(t('fft.field.empty', { value: kept }));
      return;
    }
    let v = parseSiNumber(text);
    if (v === null) {
      fail(t('fft.field.invalid', { text: text.trim().slice(0, 24), value: kept }));
      return;
    }
    if (integer) v = Math.round(v);
    const msg = validate(v);
    if (msg) fail(msg);
    else apply(v);
  };
  const stepBy = (dir: 1 | -1) => {
    if (!step) return;
    const from = draft !== null ? (parseSiNumber(draft) ?? value) : value;
    let v = step(from ?? min ?? 0, dir);
    if (integer) v = Math.round(v);
    v = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
    if (above !== undefined && !(v > above)) return;
    if (!check || !check(v)) apply(v);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (draft !== null) commit(draft);
    } else if (e.key === 'Escape') {
      if (draft !== null || error) e.stopPropagation();
      setDraft(null);
      setError(null);
    } else if (step && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      stepBy(e.key === 'ArrowUp' ? 1 : -1);
    }
  };
  const input = (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className={`${styles.input} ${error ? styles.inputBad : ''}`}
      placeholder={placeholder}
      aria-invalid={error ? true : undefined}
      aria-describedby={error || note ? `${id}-msg` : undefined}
      value={draft ?? plain(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) commit(draft);
      }}
      onKeyDown={onKeyDown}
    />
  );
  const field =
    step && integer ? (
      <div className={styles.numWrap}>
        <button type="button" className={styles.stepBtn} aria-label={t('fft.field.smaller')} onClick={() => stepBy(-1)} tabIndex={-1}>
          −
        </button>
        {input}
        <button type="button" className={styles.stepBtn} aria-label={t('fft.field.larger')} onClick={() => stepBy(1)} tabIndex={-1}>
          +
        </button>
      </div>
    ) : (
      input
    );
  return (
    <>
      {beside ? (
        <div className={styles.fieldWithBtn}>
          {field}
          {beside}
        </div>
      ) : (
        field
      )}
      {(error || note) && (
        <span id={`${id}-msg`} className={error ? styles.fieldMsg : styles.fieldNote} role={error ? 'alert' : undefined}>
          {error ?? note}
        </span>
      )}
    </>
  );
}

const by1 = (v: number, dir: 1 | -1) => v + dir;
const byPow2 = (v: number, dir: 1 | -1) => (dir > 0 ? Math.max(16, 2 ** Math.floor(Math.log2(v) + 1)) : 2 ** Math.ceil(Math.log2(v) - 1));

export default function SetupPanel({
  setup,
  maxRows,
  result,
  onChange,
  onSnapIntegerCycles,
  onOpenCoherent,
  followed,
  onUseOwn,
  presetNote,
  onDismissPresetNote,
}: SetupPanelProps) {
  const { t } = useI18n();
  const conventionsPanel = usePanel('setup.conventions');

  const patch = (partial: Partial<Setup>) => onChange({ ...setup, ...partial });
  const patchConv = (partial: Partial<Setup['conventions']>) =>
    onChange({ ...setup, conventions: { ...setup.conventions, ...partial } });
  const patchWin = (partial: Partial<Setup['windowParams']>) =>
    onChange({ ...setup, windowParams: { ...setup.windowParams, ...partial } });

  const simHref = buildSimSetupHref(setup.fs, result?.tone.refinedFreqHz ?? setup.f0Hint, setup.n);
  const needsResample = result?.timeGrid.kind === 'nonuniform' || result?.timeGrid.kind === 'gaps';

  // E39: what the engine does with the values in use, said under their fields.
  const nyq = setup.fs / 2;
  const nyqText = formatSi(nyq, 'Hz', 4);
  const nUsed = plannedLength(maxRows, setup);
  const rowsLeft = maxRows - Math.max(0, Math.floor(setup.start));
  const nNote =
    nUsed < setup.n
      ? setup.estimator !== 'welch' && nUsed === MAX_FFT_N && rowsLeft > MAX_FFT_N
        ? t('fft.field.cutFft', { max: shown(MAX_FFT_N), used: shown(nUsed) })
        : t('fft.field.cutRecord', { used: shown(nUsed) })
      : null;
  const welch = setup.estimator === 'welch' ? welchLayout(nUsed, setup.welchSegments, setup.welchOverlap) : null;
  const segNote =
    welch && welch.count < setup.welchSegments ? t('fft.field.cutSegments', { count: welch.count, len: shown(welch.segLen) }) : null;
  const pastNyq = (v: number | null, key: 'fft.field.cutNyquist' | 'fft.field.cutCzt') =>
    v !== null && v > nyq ? t(key, { nyq: nyqText }) : null;
  const bandLo = setup.band ? setup.band[0] : null;
  const bandHi = setup.band ? setup.band[1] : null;

  const chip = (key: 'fs' | 'n', label: string, own: string) => (
    <div className={styles.chipRow}>
      <span className={styles.chip} data-testid={`fft-chip-${key}`}>
        {label}
      </span>
      {onUseOwn && (
        <button type="button" className={styles.chipBtn} title={t('fft.chip.useTitle')} onClick={() => onUseOwn(key)}>
          {t('fft.chip.use', { value: own })}
        </button>
      )}
    </div>
  );

  return (
    <section className={styles.card} aria-label={t('fft.setup.title')}>
      <div className={styles.cardHeader}>
        <h2 className={styles.cardTitle}>{t('fft.setup.title')}</h2>
        {result && (
          <span className={styles.datasetMeta}>
            Δf = {formatSi(result.spectrum.df, 'Hz', 3)}
          </span>
        )}
      </div>

      {presetNote && (
        <div className={styles.noticeBanner} role="status" data-testid="fft-preset-note">
          {presetNote}{' '}
          {onDismissPresetNote && (
            <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={onDismissPresetNote}>
              {t('fft.preset.dismiss')}
            </button>
          )}
        </div>
      )}

      {needsResample && result?.resample && (
        <div className={styles.noticeBanner}>
          <strong>{result.timeGrid.kind === 'gaps' ? 'Gapped time grid' : 'Variable-step grid'}:</strong>{' '}
          resampled ({result.resample.method}) to {formatSi(result.resample.targetFs, 'Hz', 3)},
          est. bound {result.resample.errorBoundDbBelowSig.toFixed(1)} dB.
        </div>
      )}

      <div className={styles.formGrid}>
        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-fs">
            {t('fft.setup.fs')}
          </label>
          <NumField id="fft-fs" value={setup.fs} above={0} max={1e15} onCommit={(v) => v !== null && patch({ fs: v })} />
          {followed?.fs && chip('fs', t('fft.chip.fs'), formatSi(followed.fs.own, 'Hz', 6).replace(/(\.\d*?)0+(?=\D*$)/, '$1').replace(/\.(?=\D*$)/, ''))}
        </div>

        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-n">
            {t('fft.setup.n')}
          </label>
          <NumField
            id="fft-n"
            value={setup.n}
            integer
            min={FFT_N.min}
            max={Math.max(FFT_N.min, maxRows)}
            step={byPow2}
            note={nNote}
            onCommit={(v) => v !== null && patch({ n: v })}
            beside={
              onOpenCoherent && (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.fieldBtn}`}
                  onClick={onOpenCoherent}
                  aria-haspopup="dialog"
                  data-testid="fft-open-coherent"
                >
                  {t('fft.setup.coherent')}
                </button>
              )
            }
          />
          {followed?.n && chip('n', t('fft.chip.n'), shown(followed.n.own))}
        </div>

        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-start">
            {t('fft.setup.start')}
          </label>
          <NumField
            id="fft-start"
            value={setup.start}
            integer
            min={0}
            max={Math.max(0, maxRows - FFT_N.min)}
            step={by1}
            onCommit={(v) => v !== null && patch({ start: v })}
          />
        </div>

        <div className={styles.formRow} style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSmall}`}
            onClick={onSnapIntegerCycles}
            style={{ marginTop: 'auto', height: 31 }}
          >
            {t('fft.setup.snapCycles')}
          </button>
        </div>

        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-est">
            {t('fft.setup.estimator')}
          </label>
          <select
            id="fft-est"
            className={styles.select}
            value={setup.estimator}
            onChange={(e) => patch({ estimator: e.target.value as EstimatorKind })}
          >
            <option value="dft">{t('fft.setup.estDft')}</option>
            <option value="welch">{t('fft.setup.estWelch')}</option>
            <option value="czt">{t('fft.setup.estCzt')}</option>
          </select>
        </div>

        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-window">
            {t('fft.setup.window')}
          </label>
          <select
            id="fft-window"
            className={styles.select}
            value={setup.window}
            onChange={(e) => patch({ window: e.target.value as WindowKind })}
          >
            <option value="auto">
              Auto ({result ? result.resolvedWindow : 'rect / BH4'})
            </option>
            {WINDOW_CATALOGUE.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        </div>

        {setup.window === 'kaiser' && (
          <div className={`${styles.formRow} ${styles.formRowFull}`}>
            <label className={styles.label} htmlFor="fft-kaiser-beta">
              <span>Kaiser β</span>
              <span className={styles.mono}>{setup.windowParams.kaiserBeta.toFixed(1)}</span>
            </label>
            <input
              id="fft-kaiser-beta"
              type="range"
              min={KAISER_BETA.min}
              max={KAISER_BETA.max}
              step={0.5}
              value={setup.windowParams.kaiserBeta}
              onChange={(e) => patchWin({ kaiserBeta: Number(e.target.value) })}
            />
          </div>
        )}

        {setup.window === 'chebyshev' && (
          <div className={`${styles.formRow} ${styles.formRowFull}`}>
            <label className={styles.label} htmlFor="fft-cheb-db">
              <span>Dolph–Chebyshev sidelobe (dB)</span>
              <span className={styles.mono}>{setup.windowParams.chebyshevDb} dB</span>
            </label>
            <input
              id="fft-cheb-db"
              type="range"
              min={CHEBYSHEV_DB.min}
              max={CHEBYSHEV_DB.max}
              step={5}
              value={setup.windowParams.chebyshevDb}
              onChange={(e) => patchWin({ chebyshevDb: Number(e.target.value) })}
            />
          </div>
        )}

        {setup.window === 'gaussian' && (
          <div className={`${styles.formRow} ${styles.formRowFull}`}>
            <label className={styles.label} htmlFor="fft-gauss-sigma">
              <span>Gaussian σ</span>
              <span className={styles.mono}>{setup.windowParams.gaussianSigma.toFixed(2)}</span>
            </label>
            <input
              id="fft-gauss-sigma"
              type="range"
              min={GAUSSIAN_SIGMA.min}
              max={GAUSSIAN_SIGMA.max}
              step={0.05}
              value={setup.windowParams.gaussianSigma}
              onChange={(e) => patchWin({ gaussianSigma: Number(e.target.value) })}
            />
          </div>
        )}

        {setup.window === 'tukey' && (
          <div className={`${styles.formRow} ${styles.formRowFull}`}>
            <label className={styles.label} htmlFor="fft-tukey-alpha">
              <span>Tukey α</span>
              <span className={styles.mono}>{setup.windowParams.tukeyAlpha.toFixed(2)}</span>
            </label>
            <input
              id="fft-tukey-alpha"
              type="range"
              min={TUKEY_ALPHA.min}
              max={TUKEY_ALPHA.max}
              step={0.05}
              value={setup.windowParams.tukeyAlpha}
              onChange={(e) => patchWin({ tukeyAlpha: Number(e.target.value) })}
            />
          </div>
        )}

        {setup.estimator === 'welch' && (
          <>
            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-w-seg">
                {t('fft.setup.welchSegments')}
              </label>
              <NumField
                id="fft-w-seg"
                value={setup.welchSegments}
                integer
                min={WELCH_SEGMENTS.min}
                max={WELCH_SEGMENTS.max}
                step={by1}
                note={segNote}
                onCommit={(v) => v !== null && patch({ welchSegments: v })}
              />
            </div>
            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-w-ov">
                {t('fft.setup.welchOverlap')}
              </label>
              <select
                id="fft-w-ov"
                className={styles.select}
                value={setup.welchOverlap}
                onChange={(e) => patch({ welchOverlap: Number(e.target.value) })}
              >
                <option value={0}>0% (Bartlett)</option>
                <option value={0.25}>25%</option>
                <option value={0.5}>50%</option>
                <option value={0.75}>75%</option>
              </select>
            </div>
          </>
        )}

        {setup.estimator === 'czt' && (
          <>
            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-czt-f1">
                CZT f1 (Hz)
              </label>
              <NumField
                id="fft-czt-f1"
                value={setup.cztF1}
                allowEmpty
                min={0}
                placeholder="Auto"
                note={pastNyq(setup.cztF1, 'fft.field.cutCzt')}
                onCommit={(v) => patch({ cztF1: v })}
              />
            </div>
            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-czt-f2">
                CZT f2 (Hz)
              </label>
              <NumField
                id="fft-czt-f2"
                value={setup.cztF2}
                allowEmpty
                min={0}
                placeholder="Auto"
                note={pastNyq(setup.cztF2, 'fft.field.cutCzt')}
                onCommit={(v) => patch({ cztF2: v })}
              />
            </div>
          </>
        )}

        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-fs-scale">
            {t('fft.setup.fullScale')}
          </label>
          <NumField
            id="fft-fs-scale"
            value={setup.fullScale}
            allowEmpty
            above={0}
            placeholder="None"
            onCommit={(v) => patch({ fullScale: v })}
          />
        </div>

        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-bits">
            {t('fft.setup.bits')}
          </label>
          <NumField
            id="fft-bits"
            value={setup.bits}
            allowEmpty
            integer
            min={1}
            max={32}
            step={by1}
            placeholder="e.g. 12"
            onCommit={(v) => patch({ bits: v })}
          />
        </div>

        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-band-lo">
            Band f1 (Hz)
          </label>
          <NumField
            id="fft-band-lo"
            value={bandLo}
            allowEmpty
            min={0}
            max={nyq}
            placeholder="0"
            check={(v) => (bandHi !== null && v >= bandHi ? t('fft.field.bandBelow', { f2: formatSi(bandHi, 'Hz', 4), value: bandLo === null ? '0' : shown(bandLo) }) : null)}
            note={pastNyq(bandLo, 'fft.field.cutNyquist')}
            onCommit={(v) => {
              if (v === null || v === 0) patch({ band: bandHi === null || bandHi >= nyq ? null : [0, bandHi] });
              else patch({ band: [v, bandHi ?? nyq] });
            }}
          />
        </div>

        <div className={styles.formRow}>
          <label className={styles.label} htmlFor="fft-band-hi">
            Band f2 (Hz)
          </label>
          <NumField
            id="fft-band-hi"
            value={bandHi}
            allowEmpty
            above={0}
            max={nyq}
            placeholder={t('fft.setup.bandFull')}
            check={(v) => (bandLo !== null && v <= bandLo ? t('fft.field.bandAbove', { f1: formatSi(bandLo, 'Hz', 4), value: bandHi === null ? '—' : shown(bandHi) }) : null)}
            note={pastNyq(bandHi, 'fft.field.cutNyquist')}
            onCommit={(v) => {
              if (v === null) patch({ band: bandLo !== null && bandLo > 0 ? [bandLo, nyq] : null });
              else patch({ band: [bandLo ?? 0, v] });
            }}
          />
        </div>

        {needsResample && (
          <div className={`${styles.formRow} ${styles.formRowFull}`}>
            <label className={styles.label} htmlFor="fft-rs-method">
              {t('fft.setup.resampleMethod')}
            </label>
            <select
              id="fft-rs-method"
              className={styles.select}
              value={setup.resampleMethod}
              onChange={(e) => patch({ resampleMethod: e.target.value as 'linear' | 'cubic' })}
            >
              <option value="cubic">{t('fft.setup.resampleCubic')}</option>
              <option value="linear">{t('fft.setup.resampleLinear')}</option>
            </select>
          </div>
        )}
      </div>

      <details className={styles.detailsBox} open={conventionsPanel.open} onToggle={conventionsPanel.onToggle}>
        <summary className={styles.detailsSummary}>{t('fft.setup.conventions')}</summary>
        <div className={styles.detailsBody}>
          <div className={styles.formGrid}>
            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-harm-count">
                {t('fft.setup.harmonics')}
              </label>
              <NumField
                id="fft-harm-count"
                value={setup.conventions.harmonicsCount}
                integer
                min={2}
                max={50}
                step={by1}
                onCommit={(v) => v !== null && patchConv({ harmonicsCount: v })}
              />
            </div>

            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-interleave">
                {t('fft.setup.interleave')}
              </label>
              <NumField
                id="fft-interleave"
                value={setup.interleaveChannels}
                integer
                min={1}
                max={64}
                step={by1}
                onCommit={(v) => v !== null && patch({ interleaveChannels: v })}
              />
            </div>

            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-in-gain">
                {t('fft.setup.inputGain')}
              </label>
              <NumField
                id="fft-in-gain"
                value={setup.inputGain}
                min={1e-9}
                max={1e9}
                onCommit={(v) => v !== null && patch({ inputGain: v })}
              />
            </div>

            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-power">
                {t('fft.setup.powerWatts')}
              </label>
              <NumField
                id="fft-power"
                value={setup.powerWatts}
                allowEmpty
                above={0}
                placeholder="e.g. 0.001"
                onCommit={(v) => patch({ powerWatts: v })}
              />
            </div>

            <div className={styles.formRow}>
              <label className={styles.label} htmlFor="fft-zref">
                {t('fft.setup.convImpedance')}
              </label>
              <NumField
                id="fft-zref"
                value={setup.conventions.refImpedanceOhm}
                min={1}
                max={1e6}
                onCommit={(v) => v !== null && patchConv({ refImpedanceOhm: v })}
              />
            </div>
          </div>

          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={setup.twoToneMode}
              onChange={(e) => patch({ twoToneMode: e.target.checked })}
            />
            {t('fft.setup.twoTone')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={setup.conventions.snrExcludesHarmonics}
              onChange={(e) => patchConv({ snrExcludesHarmonics: e.target.checked })}
            />
            {t('fft.setup.convSnrExcl')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={setup.conventions.thdNegativeDb}
              onChange={(e) => patchConv({ thdNegativeDb: e.target.checked })}
            />
            {t('fft.setup.convThdNeg')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={setup.conventions.enobFsCorrection}
              onChange={(e) => patchConv({ enobFsCorrection: e.target.checked })}
            />
            {t('fft.setup.convEnobFs')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={setup.conventions.noiseBinCompensation}
              onChange={(e) => patchConv({ noiseBinCompensation: e.target.checked })}
            />
            {t('fft.setup.convNoiseComp')}
          </label>
        </div>
      </details>

      <Link href={simHref} className={styles.bridgeLink}>
        {t('fft.setup.checkSimsetup')}
      </Link>
    </section>
  );
}
