// Noise, timing jitter, rail clamping, and quantization controls.
import type {
  ImpairmentConfig,
  JitterTimeAxisMode,
  NoiseSpecMode,
  NoiseType,
  StimulusStats,
} from '../../lib/stimulus/types';
import { useI18n } from '../../lib/ui/i18n';
import SiInput from './SiInput';
import styles from '../../styles/Stimulus.module.css';

const QUANTIZE_OPTIONS = [0, 8, 10, 12, 14, 16, 20, 24] as const;

const DAC_RANGE_PRESETS = [
  { label: '0…63 (6b)', min: 0, max: 63 },
  { label: '0…255 (8b)', min: 0, max: 255 },
  { label: '0…4095 (12b)', min: 0, max: 4095 },
  { label: '−32…31 (6b ±)', min: -32, max: 31 },
] as const;

export interface ImpairmentControlsProps {
  impairments: ImpairmentConfig;
  stats: StimulusStats;
  onChange: (next: ImpairmentConfig) => void;
  onSelectDacRange?: (min: number, max: number) => void;
}

export default function ImpairmentControls({
  impairments,
  stats,
  onChange,
  onSelectDacRange,
}: ImpairmentControlsProps) {
  const { t } = useI18n();

  function patch(partial: Partial<ImpairmentConfig>) {
    onChange({ ...impairments, ...partial });
  }

  function handleRandomizeSeed() {
    const nextSeed = Math.floor(Math.random() * 999_999) + 1;
    patch({ rngSeed: nextSeed });
  }

  function handleNoiseModeChange(mode: NoiseSpecMode) {
    let defaultVal = impairments.noiseValue;
    if (mode === 'snr' && impairments.noiseSpecMode !== 'snr') defaultVal = 70;
    else if (mode === 'rms' && impairments.noiseSpecMode !== 'rms') defaultVal = 1e-3;
    else if (mode === 'nsd' && impairments.noiseSpecMode !== 'nsd') defaultVal = 1e-6;
    patch({ noiseSpecMode: mode, noiseValue: defaultVal });
  }

  function applyDacPreset(min: number, max: number) {
    patch({
      normalizeEnabled: true,
      normalizeMin: min,
      normalizeMax: max,
      integerStepsEnabled: true,
    });
    onSelectDacRange?.(min, max);
  }

  return (
    <section className={styles.card} aria-labelledby="stim-imp-title">
      <div className={styles.cardHeader}>
        <h2 id="stim-imp-title" className={styles.cardTitle}>
          {t('stim.imp.title')}
        </h2>
      </div>

      {/* Deterministic PRNG seed */}
      <div className={styles.seedRow}>
        <label className={styles.field} htmlFor="stim-rng-seed">
          <span className={styles.fieldLabel}>{t('stim.imp.seed')}</span>
          <input
            id="stim-rng-seed"
            type="number"
            min={0}
            step={1}
            className={styles.input}
            value={impairments.rngSeed}
            onChange={(e) => {
              const v = Math.floor(Number(e.target.value));
              if (Number.isFinite(v) && v >= 0) patch({ rngSeed: v });
            }}
          />
        </label>
        <button type="button" className={styles.btnSecondary} onClick={handleRandomizeSeed}>
          {t('stim.imp.randomize')}
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* Normalization & Integer Steps (DAC / ADC codes) */}
        <div className={styles.impBlock}>
          <div className={styles.impBlockHeader}>
            <label className={styles.checkLabel}>
              <input
                id="stim-norm-toggle"
                type="checkbox"
                checked={impairments.normalizeEnabled}
                onChange={(e) => patch({ normalizeEnabled: e.target.checked })}
              />
              <span>{t('stim.imp.normToggle')}</span>
            </label>
            {stats.isInteger && (
              <span className={[styles.statusBadge, styles.statusGood].join(' ')}>
                {t('stim.imp.intBadge', {
                  bits: stats.requiredBits,
                  min: Math.round(stats.min),
                  max: Math.round(stats.max),
                })}
              </span>
            )}
          </div>

          {impairments.normalizeEnabled && (
            <div className={styles.formGrid2}>
              <label className={styles.field} htmlFor="stim-norm-min">
                <span className={styles.fieldLabel}>{t('stim.imp.normMin')}</span>
                <input
                  id="stim-norm-min"
                  type="number"
                  step="any"
                  className={styles.input}
                  value={impairments.normalizeMin}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) patch({ normalizeMin: v });
                  }}
                />
              </label>

              <label className={styles.field} htmlFor="stim-norm-max">
                <span className={styles.fieldLabel}>{t('stim.imp.normMax')}</span>
                <input
                  id="stim-norm-max"
                  type="number"
                  step="any"
                  className={styles.input}
                  value={impairments.normalizeMax}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) patch({ normalizeMax: v });
                  }}
                />
              </label>
            </div>
          )}

          <label className={styles.checkLabel}>
            <input
              id="stim-int-steps-toggle"
              type="checkbox"
              checked={impairments.integerStepsEnabled}
              onChange={(e) => patch({ integerStepsEnabled: e.target.checked })}
            />
            <span>{t('stim.imp.intStepsToggle')}</span>
          </label>
          <span className={styles.fieldHint}>{t('stim.imp.intStepsHint')}</span>

          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t('stim.imp.quickRanges')}</span>
            <div className={styles.chipRow}>
              {DAC_RANGE_PRESETS.map((p) => {
                const active =
                  impairments.normalizeEnabled &&
                  impairments.integerStepsEnabled &&
                  impairments.normalizeMin === p.min &&
                  impairments.normalizeMax === p.max;
                return (
                  <button
                    key={p.label}
                    type="button"
                    className={[styles.chipBtn, active ? styles.chipBtnActive : '']
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => applyDacPreset(p.min, p.max)}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Additive noise */}
        <div className={styles.impBlock}>
          <div className={styles.impBlockHeader}>
            <label className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={impairments.noiseEnabled}
                onChange={(e) => patch({ noiseEnabled: e.target.checked })}
              />
              <span>{t('stim.imp.noiseToggle')}</span>
            </label>
          </div>

          {impairments.noiseEnabled && (
            <div className={styles.formGrid2}>
              <label className={styles.field} htmlFor="stim-noise-type">
                <span className={styles.fieldLabel}>{t('stim.imp.noiseType')}</span>
                <select
                  id="stim-noise-type"
                  className={styles.select}
                  value={impairments.noiseType}
                  onChange={(e) => patch({ noiseType: e.target.value as NoiseType })}
                >
                  <option value="white">{t('stim.imp.noiseWhite')}</option>
                  <option value="pink">{t('stim.imp.noisePink')}</option>
                  <option value="uniform">{t('stim.imp.noiseUniform')}</option>
                </select>
              </label>

              <label className={styles.field} htmlFor="stim-noise-mode">
                <span className={styles.fieldLabel}>{t('stim.imp.noiseMode')}</span>
                <select
                  id="stim-noise-mode"
                  className={styles.select}
                  value={impairments.noiseSpecMode}
                  onChange={(e) => handleNoiseModeChange(e.target.value as NoiseSpecMode)}
                >
                  <option value="rms">{t('stim.imp.noiseModeRms')}</option>
                  <option value="snr">{t('stim.imp.noiseModeSnr')}</option>
                  <option value="nsd">{t('stim.imp.noiseModeNsd')}</option>
                </select>
              </label>

              <label className={styles.field} htmlFor="stim-noise-val" style={{ gridColumn: '1 / -1' }}>
                <span className={styles.fieldLabel}>{t('stim.imp.noiseVal')}</span>
                {impairments.noiseSpecMode === 'snr' ? (
                  <input
                    id="stim-noise-val"
                    type="number"
                    step="1"
                    className={styles.input}
                    value={impairments.noiseValue}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) patch({ noiseValue: v });
                    }}
                  />
                ) : (
                  <SiInput
                    id="stim-noise-val"
                    value={impairments.noiseValue}
                    unit=""
                    min={0}
                    allowZero
                    onChange={(noiseValue) => patch({ noiseValue })}
                  />
                )}
              </label>
            </div>
          )}
        </div>

        {/* Timing jitter */}
        <div className={styles.impBlock}>
          <div className={styles.impBlockHeader}>
            <label className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={impairments.jitterEnabled}
                onChange={(e) => patch({ jitterEnabled: e.target.checked })}
              />
              <span>{t('stim.imp.jitterToggle')}</span>
            </label>
          </div>

          {impairments.jitterEnabled && (
            <div className={styles.formGrid2}>
              <label className={styles.field} htmlFor="stim-rj-rms">
                <span className={styles.fieldLabel}>{t('stim.imp.rjRms')}</span>
                <SiInput
                  id="stim-rj-rms"
                  value={impairments.rjRmsSec}
                  unit="s"
                  min={0}
                  allowZero
                  onChange={(rjRmsSec) => patch({ rjRmsSec })}
                />
              </label>

              <label className={styles.field} htmlFor="stim-pj-amp">
                <span className={styles.fieldLabel}>{t('stim.imp.pjAmp')}</span>
                <SiInput
                  id="stim-pj-amp"
                  value={impairments.pjAmpSec}
                  unit="s"
                  min={0}
                  allowZero
                  onChange={(pjAmpSec) => patch({ pjAmpSec })}
                />
              </label>

              <label className={styles.field} htmlFor="stim-pj-freq">
                <span className={styles.fieldLabel}>{t('stim.imp.pjFreq')}</span>
                <SiInput
                  id="stim-pj-freq"
                  value={impairments.pjFreqHz}
                  unit="Hz"
                  min={0}
                  allowZero
                  onChange={(pjFreqHz) => patch({ pjFreqHz })}
                />
              </label>

              <label className={styles.field} htmlFor="stim-jitter-axis">
                <span className={styles.fieldLabel}>{t('stim.imp.jitterAxis')}</span>
                <select
                  id="stim-jitter-axis"
                  className={styles.select}
                  value={impairments.jitterTimeAxis}
                  onChange={(e) =>
                    patch({ jitterTimeAxis: e.target.value as JitterTimeAxisMode })
                  }
                >
                  <option value="uniform">{t('stim.imp.jitterAxisUniform')}</option>
                  <option value="perturbed">{t('stim.imp.jitterAxisPerturbed')}</option>
                </select>
              </label>
            </div>
          )}
        </div>

        {/* Rail clamp & Quantization */}
        <div className={styles.impBlock}>
          <div className={styles.impBlockHeader}>
            <label className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={impairments.clipEnabled}
                onChange={(e) => patch({ clipEnabled: e.target.checked })}
              />
              <span>{t('stim.imp.clipToggle')}</span>
            </label>
          </div>

          <div className={styles.formGrid2}>
            {impairments.clipEnabled && (
              <>
                <label className={styles.field} htmlFor="stim-clip-min">
                  <span className={styles.fieldLabel}>{t('stim.imp.clipMin')}</span>
                  <input
                    id="stim-clip-min"
                    type="number"
                    step="0.1"
                    className={styles.input}
                    value={impairments.clipMin}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) patch({ clipMin: v });
                    }}
                  />
                </label>

                <label className={styles.field} htmlFor="stim-clip-max">
                  <span className={styles.fieldLabel}>{t('stim.imp.clipMax')}</span>
                  <input
                    id="stim-clip-max"
                    type="number"
                    step="0.1"
                    className={styles.input}
                    value={impairments.clipMax}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) patch({ clipMax: v });
                    }}
                  />
                </label>
              </>
            )}

            <label
              className={styles.field}
              htmlFor="stim-quant-bits"
              style={impairments.clipEnabled ? { gridColumn: '1 / -1' } : { gridColumn: '1 / -1' }}
            >
              <span className={styles.fieldLabel}>{t('stim.imp.quantize')}</span>
              <select
                id="stim-quant-bits"
                className={styles.select}
                value={impairments.quantizeBits}
                onChange={(e) => patch({ quantizeBits: Number(e.target.value) })}
              >
                {QUANTIZE_OPTIONS.map((bits) => (
                  <option key={bits} value={bits}>
                    {bits === 0 ? t('stim.imp.quantizeOff') : `${bits}-bit`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}
