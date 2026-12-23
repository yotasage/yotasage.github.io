// Signal & timebase controls (Multi-tone, PRBS, Ramp) for the Stimulus Generator.
import { formatQuantity } from '../../lib/simsetup/numbers';
import {
  buildMultitoneComb,
  clampSamples,
  computeSchroederPhases,
  resolveToneFreqHz,
  snapTonesToPrimeBins,
} from '../../lib/stimulus/generate';
import { PRBS_ORDERS, PRBS_SPECS, prbsMask } from '../../lib/stimulus/prbs';
import type {
  PrbsEdgeShape,
  PrbsOrder,
  RampMode,
  StimulusConfig,
  StimulusKind,
  StimulusStats,
  ToneSpec,
} from '../../lib/stimulus/types';
import { useI18n } from '../../lib/ui/i18n';
import PillTabs, { type PillTabItem } from '../UI/PillTabs';
import SiInput from './SiInput';
import styles from '../../styles/Stimulus.module.css';
import { NumberInput } from '../UI/Fields';

const SAMPLE_PRESETS = [512, 1024, 4096, 16384] as const;

export interface SignalControlsProps {
  config: StimulusConfig;
  stats: StimulusStats;
  onChange: (next: StimulusConfig) => void;
}

export default function SignalControls({ config, stats, onChange }: SignalControlsProps) {
  const { t } = useI18n();

  const kindTabs: readonly PillTabItem<StimulusKind>[] = [
    { id: 'multitone', label: t('stim.kind.multitone') },
    { id: 'prbs', label: t('stim.kind.prbs') },
    { id: 'ramp', label: t('stim.kind.ramp') },
  ];

  function updateMultitone(patch: Partial<StimulusConfig['multitone']>) {
    onChange({ ...config, multitone: { ...config.multitone, ...patch } });
  }

  function updateTone(id: string, patch: Partial<ToneSpec>) {
    const nextTones = config.multitone.tones.map((tone) =>
      tone.id === id ? { ...tone, ...patch } : tone,
    );
    updateMultitone({ tones: nextTones });
  }

  function addTone() {
    const existing = config.multitone.tones;
    const maxCycles = existing.reduce((m, x) => Math.max(m, x.cycles), 29);
    const nextCycles = Math.min(Math.floor(config.nSamples / 2) - 1, maxCycles + 16);
    const cycles = Math.max(1, nextCycles);
    const newTone: ToneSpec = {
      id: `tone-${Date.now()}-${existing.length + 1}`,
      enabled: true,
      cycles,
      freqHz: (cycles * config.fs) / config.nSamples,
      amplitude: 0.35,
      phaseDeg: 0,
    };
    updateMultitone({ tones: [...existing, newTone] });
  }

  function removeTone(id: string) {
    if (config.multitone.tones.length <= 1) return;
    updateMultitone({ tones: config.multitone.tones.filter((x) => x.id !== id) });
  }

  function handleSnapPrimes() {
    const snapped = snapTonesToPrimeBins(config.multitone.tones, config.fs, config.nSamples);
    updateMultitone({ coherentSnap: true, tones: snapped });
  }

  function handleOptimizePhases() {
    const optimized = computeSchroederPhases(
      config.multitone.tones,
      config.fs,
      config.nSamples,
      config.multitone.coherentSnap,
    );
    updateMultitone({ tones: optimized });
  }

  function handleComb(count: number) {
    const comb = buildMultitoneComb(count, config.fs, config.nSamples, 0.9);
    updateMultitone({ coherentSnap: true, tones: comb });
  }

  function handlePrbsSeedChange(raw: string) {
    const trimmed = raw.trim();
    const parsed = /^0x/i.test(trimmed) ? parseInt(trimmed, 16) : parseInt(trimmed, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      onChange({ ...config, prbs: { ...config.prbs, seed: parsed >>> 0 } });
    }
  }

  const prbsSpec = PRBS_SPECS[config.prbs.order];

  function handleKindChange(kind: StimulusKind) {
    if (kind === 'prbs' && config.prbs.bitRateHz > config.fs / 2) {
      const bitRateHz = Math.max(1, config.fs / 10);
      const edgeTimeSec = 0.1 / bitRateHz;
      onChange({
        ...config,
        kind,
        prbs: { ...config.prbs, bitRateHz, edgeTimeSec },
      });
      return;
    }
    onChange({ ...config, kind });
  }

  return (
    <section className={styles.card} aria-labelledby="stim-signal-title">
      <div className={styles.cardHeader}>
        <h2 id="stim-signal-title" className={styles.cardTitle}>
          {t('stim.sec.signal')}
        </h2>
        <PillTabs<StimulusKind>
          items={kindTabs}
          value={config.kind}
          onChange={handleKindChange}
          ariaLabel={t('stim.kindAria')}
          size="sm"
          idPrefix="stim-kind"
        />
      </div>

      {/* Timebase */}
      <div className={styles.formGrid2}>
        <label className={styles.field} htmlFor="stim-fs-input">
          <span className={styles.fieldLabel}>{t('stim.fs')}</span>
          <SiInput
            id="stim-fs-input"
            value={config.fs}
            unit="Hz"
            allowZero={false}
            onChange={(fs) => onChange({ ...config, fs })}
          />
          <span className={styles.fieldHint}>{t('stim.fsHint')}</span>
        </label>

        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="stim-n-input">
            {t('stim.samples')}
          </label>
          <NumberInput
            id="stim-n-input"
            min={16}
            max={131072}
            step={1}
            integer
            className={styles.input}
            value={config.nSamples}
            onChange={(v) => onChange({ ...config, nSamples: clampSamples(v) })}
          />
          <div className={styles.chipRow}>
            {SAMPLE_PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                className={[styles.chipBtn, config.nSamples === n ? styles.chipBtnActive : '']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => onChange({ ...config, nSamples: n })}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <label className={styles.field} htmlFor="stim-t0-input">
          <span className={styles.fieldLabel}>{t('stim.tStart')}</span>
          <SiInput
            id="stim-t0-input"
            value={config.tStart}
            unit="s"
            min={0}
            allowZero
            onChange={(tStart) => onChange({ ...config, tStart })}
          />
        </label>

        <label className={styles.field} htmlFor="stim-dc-input">
          <span className={styles.fieldLabel}>{t('stim.dcOffset')}</span>
          <NumberInput
            id="stim-dc-input"
            step={0.05}
            className={styles.input}
            value={config.dcOffset}
            onChange={(dcOffset) => onChange({ ...config, dcOffset })}
          />
        </label>
      </div>

      {/* Derived timebase summary */}
      <div className={styles.derivedBar}>
        <div className={styles.derivedItem}>
          <span className={styles.derivedLabel}>{t('stim.duration')}</span>
          <span className={styles.derivedValue}>
            {formatQuantity(stats.durationSec, 's', 4, 'si', 'none')}
          </span>
        </div>
        <div className={styles.derivedItem}>
          <span className={styles.derivedLabel}>{t('stim.binSpacing')}</span>
          <span className={styles.derivedValue}>
            {formatQuantity(stats.dfHz, 'Hz', 4, 'si', 'none')}
          </span>
        </div>
        <div className={styles.derivedItem}>
          <span className={styles.derivedLabel}>{t('stim.nyquist')}</span>
          <span className={styles.derivedValue}>
            {formatQuantity(stats.nyquistHz, 'Hz', 4, 'si', 'none')}
          </span>
        </div>
      </div>

      <div className={styles.sectionDivider} />

      {/* Mode 1: Multi-tone */}
      {config.kind === 'multitone' && (
        <div>
          <div className={styles.subHeader}>
            <h3 className={styles.subTitle}>{t('stim.mt.title')}</h3>
            <label className={styles.checkLabel} title={t('stim.mt.coherentHelp')}>
              <input
                type="checkbox"
                checked={config.multitone.coherentSnap}
                onChange={(e) => updateMultitone({ coherentSnap: e.target.checked })}
              />
              <span>{t('stim.mt.coherentLock')}</span>
            </label>
          </div>

          <div className={styles.btnRow}>
            <button type="button" className={styles.btnSmall} onClick={handleSnapPrimes}>
              {t('stim.mt.snapPrimes')}
            </button>
            <button type="button" className={styles.btnSmall} onClick={handleOptimizePhases}>
              {t('stim.mt.schroeder')}
            </button>
            <button type="button" className={styles.btnSmall} onClick={() => handleComb(4)}>
              {t('stim.mt.comb4')}
            </button>
            <button type="button" className={styles.btnSmall} onClick={() => handleComb(8)}>
              {t('stim.mt.comb8')}
            </button>
            <button type="button" className={styles.btnSmall} onClick={addTone}>
              {t('stim.mt.addTone')}
            </button>
          </div>

          <div className={styles.toneHeaderRow} aria-hidden="true">
            <span>{t('stim.mt.colOn')}</span>
            <span>{config.multitone.coherentSnap ? t('stim.mt.colBin') : t('stim.mt.colFreq')}</span>
            <span>{t('stim.mt.colAmp')}</span>
            <span>{t('stim.mt.colPhase')}</span>
            <span />
          </div>

          <div className={styles.toneList}>
            {config.multitone.tones.map((tone, idx) => {
              const exactFreq = resolveToneFreqHz(
                tone,
                config.fs,
                config.nSamples,
                config.multitone.coherentSnap,
              );
              return (
                <div key={tone.id} className={styles.toneRowWrap}>
                  <div className={styles.toneRow}>
                    <input
                      type="checkbox"
                      aria-label={t('stim.mt.toggleTone', { n: idx + 1 })}
                      checked={tone.enabled}
                      onChange={(e) => updateTone(tone.id, { enabled: e.target.checked })}
                    />

                    {config.multitone.coherentSnap ? (
                      <NumberInput
                        ariaLabel={`${t('stim.mt.colBin')} ${idx + 1}`}
                        min={1}
                        max={Math.max(1, Math.floor(config.nSamples / 2) - 1)}
                        step={1}
                        integer
                        className={styles.compactInput}
                        value={Math.max(1, Math.round(tone.cycles))}
                        onChange={(cycles) => updateTone(tone.id, { cycles, freqHz: (cycles * config.fs) / config.nSamples })}
                      />
                    ) : (
                      <SiInput
                        ariaLabel={`${t('stim.mt.colFreq')} ${idx + 1}`}
                        value={tone.freqHz}
                        unit="Hz"
                        min={0}
                        allowZero
                        compact
                        onChange={(freqHz) =>
                          updateTone(tone.id, {
                            freqHz,
                            cycles: Math.max(1, Math.round((freqHz * config.nSamples) / config.fs)),
                          })
                        }
                      />
                    )}

                    <NumberInput
                      ariaLabel={`${t('stim.mt.colAmp')} ${idx + 1}`}
                      min={0}
                      step={0.05}
                      className={styles.compactInput}
                      value={tone.amplitude}
                      onChange={(amplitude) => updateTone(tone.id, { amplitude })}
                    />

                    <NumberInput
                      ariaLabel={`${t('stim.mt.colPhase')} ${idx + 1}`}
                      step={5}
                      className={styles.compactInput}
                      value={Number(tone.phaseDeg.toFixed(1))}
                      onChange={(phaseDeg) => updateTone(tone.id, { phaseDeg })}
                    />

                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={t('stim.mt.removeTone', { n: idx + 1 })}
                      disabled={config.multitone.tones.length <= 1}
                      onClick={() => removeTone(tone.id)}
                    >
                      ×
                    </button>
                  </div>
                  {config.multitone.coherentSnap && (
                    <span className={styles.toneDerived}>
                      {t('stim.mt.derivedFreq', {
                        freq: formatQuantity(exactFreq, 'Hz', 6, 'si', 'none'),
                      })}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mode 2: PRBS */}
      {config.kind === 'prbs' && (
        <div>
          <div className={styles.subHeader}>
            <h3 className={styles.subTitle}>{t('stim.prbs.title')}</h3>
            <label className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={config.prbs.invert}
                onChange={(e) =>
                  onChange({ ...config, prbs: { ...config.prbs, invert: e.target.checked } })
                }
              />
              <span>{t('stim.prbs.invert')}</span>
            </label>
          </div>

          <div className={styles.formGrid2}>
            <label className={styles.field} htmlFor="stim-prbs-order">
              <span className={styles.fieldLabel}>{t('stim.prbs.order')}</span>
              <select
                id="stim-prbs-order"
                className={styles.select}
                value={config.prbs.order}
                onChange={(e) => {
                  const order = Number(e.target.value) as PrbsOrder;
                  onChange({
                    ...config,
                    prbs: { ...config.prbs, order, seed: prbsMask(order) },
                  });
                }}
              >
                {PRBS_ORDERS.map((ord) => (
                  <option key={ord} value={ord}>
                    PRBS-{ord} (2^{ord} − 1)
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="stim-prbs-rate">
              <span className={styles.fieldLabel}>{t('stim.prbs.bitRate')}</span>
              <SiInput
                id="stim-prbs-rate"
                value={config.prbs.bitRateHz}
                unit="Hz"
                allowZero={false}
                onChange={(bitRateHz) =>
                  onChange({ ...config, prbs: { ...config.prbs, bitRateHz } })
                }
              />
            </label>

            <label className={styles.field} htmlFor="stim-prbs-vlow">
              <span className={styles.fieldLabel}>{t('stim.prbs.vLow')}</span>
              <NumberInput
                id="stim-prbs-vlow"
                step={0.1}
                className={styles.input}
                value={config.prbs.vLow}
                onChange={(vLow) => onChange({ ...config, prbs: { ...config.prbs, vLow } })}
              />
            </label>

            <label className={styles.field} htmlFor="stim-prbs-vhigh">
              <span className={styles.fieldLabel}>{t('stim.prbs.vHigh')}</span>
              <NumberInput
                id="stim-prbs-vhigh"
                step={0.1}
                className={styles.input}
                value={config.prbs.vHigh}
                onChange={(vHigh) => onChange({ ...config, prbs: { ...config.prbs, vHigh } })}
              />
            </label>

            <label className={styles.field} htmlFor="stim-prbs-edge">
              <span className={styles.fieldLabel}>{t('stim.prbs.edgeTime')}</span>
              <SiInput
                id="stim-prbs-edge"
                value={config.prbs.edgeTimeSec}
                unit="s"
                min={0}
                allowZero
                onChange={(edgeTimeSec) =>
                  onChange({ ...config, prbs: { ...config.prbs, edgeTimeSec } })
                }
              />
            </label>

            <label className={styles.field} htmlFor="stim-prbs-shape">
              <span className={styles.fieldLabel}>{t('stim.prbs.edgeShape')}</span>
              <select
                id="stim-prbs-shape"
                className={styles.select}
                value={config.prbs.edgeShape}
                onChange={(e) =>
                  onChange({
                    ...config,
                    prbs: { ...config.prbs, edgeShape: e.target.value as PrbsEdgeShape },
                  })
                }
              >
                <option value="linear">{t('stim.prbs.edgeLinear')}</option>
                <option value="cosine">{t('stim.prbs.edgeCosine')}</option>
              </select>
            </label>

            <label className={styles.field} htmlFor="stim-prbs-seed">
              <span className={styles.fieldLabel}>{t('stim.prbs.seed')}</span>
              <input
                id="stim-prbs-seed"
                type="text"
                className={styles.input}
                defaultValue={`0x${(config.prbs.seed >>> 0).toString(16).toUpperCase()}`}
                key={`${config.prbs.order}-${config.prbs.seed}`}
                onBlur={(e) => handlePrbsSeedChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePrbsSeedChange(e.currentTarget.value);
                }}
              />
            </label>
          </div>

          <div className={styles.infoStrip}>
            {t('stim.prbs.polyInfo', {
              poly: prbsSpec.polynomial,
              period: prbsSpec.periodBits.toLocaleString('en-US'),
              spb: stats.samplesPerBit !== null ? stats.samplesPerBit.toFixed(2) : '—',
            })}
          </div>
        </div>
      )}

      {/* Mode 3: Ramp */}
      {config.kind === 'ramp' && (
        <div>
          <div className={styles.subHeader}>
            <h3 className={styles.subTitle}>{t('stim.ramp.title')}</h3>
          </div>

          <div className={styles.formGrid2}>
            <label className={styles.field} htmlFor="stim-ramp-mode">
              <span className={styles.fieldLabel}>{t('stim.ramp.mode')}</span>
              <select
                id="stim-ramp-mode"
                className={styles.select}
                value={config.ramp.mode}
                onChange={(e) =>
                  onChange({
                    ...config,
                    ramp: { ...config.ramp, mode: e.target.value as RampMode },
                  })
                }
              >
                <option value="linear-up">{t('stim.ramp.linearUp')}</option>
                <option value="linear-down">{t('stim.ramp.linearDown')}</option>
                <option value="triangle">{t('stim.ramp.triangle')}</option>
                <option value="sawtooth">{t('stim.ramp.sawtooth')}</option>
                <option value="staircase">{t('stim.ramp.staircase')}</option>
              </select>
            </label>

            <label className={styles.field} htmlFor="stim-ramp-cycles">
              <span className={styles.fieldLabel}>{t('stim.ramp.cycles')}</span>
              <NumberInput
                id="stim-ramp-cycles"
                min={0.5}
                max={1000}
                step={1}
                className={styles.input}
                value={config.ramp.cycles}
                onChange={(cycles) => onChange({ ...config, ramp: { ...config.ramp, cycles } })}
              />
            </label>

            <label className={styles.field} htmlFor="stim-ramp-vstart">
              <span className={styles.fieldLabel}>{t('stim.ramp.vStart')}</span>
              <NumberInput
                id="stim-ramp-vstart"
                step={0.1}
                className={styles.input}
                value={config.ramp.vStart}
                onChange={(vStart) => onChange({ ...config, ramp: { ...config.ramp, vStart } })}
              />
            </label>

            <label className={styles.field} htmlFor="stim-ramp-vend">
              <span className={styles.fieldLabel}>{t('stim.ramp.vEnd')}</span>
              <NumberInput
                id="stim-ramp-vend"
                step={0.1}
                className={styles.input}
                value={config.ramp.vEnd}
                onChange={(vEnd) => onChange({ ...config, ramp: { ...config.ramp, vEnd } })}
              />
            </label>

            {config.ramp.mode === 'triangle' && (
              <label className={styles.field} htmlFor="stim-ramp-sym">
                <span className={styles.fieldLabel}>{t('stim.ramp.symmetry')}</span>
                <NumberInput
                  id="stim-ramp-sym"
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  className={styles.input}
                  value={config.ramp.symmetry}
                  onChange={(symmetry) => onChange({ ...config, ramp: { ...config.ramp, symmetry } })}
                />
              </label>
            )}

            {config.ramp.mode === 'staircase' && (
              <label className={styles.field} htmlFor="stim-ramp-steps">
                <span className={styles.fieldLabel}>{t('stim.ramp.steps')}</span>
                <NumberInput
                  id="stim-ramp-steps"
                  min={2}
                  max={4096}
                  step={1}
                  integer
                  className={styles.input}
                  value={config.ramp.steps}
                  onChange={(steps) => onChange({ ...config, ramp: { ...config.ramp, steps } })}
                />
              </label>
            )}

            <label className={styles.field} htmlFor="stim-ramp-hold-start">
              <span className={styles.fieldLabel}>{t('stim.ramp.holdStart')}</span>
              <NumberInput
                id="stim-ramp-hold-start"
                min={0}
                max={40}
                step={1}
                className={styles.input}
                value={config.ramp.holdStartPct}
                onChange={(holdStartPct) => onChange({ ...config, ramp: { ...config.ramp, holdStartPct } })}
              />
            </label>

            <label className={styles.field} htmlFor="stim-ramp-hold-end">
              <span className={styles.fieldLabel}>{t('stim.ramp.holdEnd')}</span>
              <NumberInput
                id="stim-ramp-hold-end"
                min={0}
                max={40}
                step={1}
                className={styles.input}
                value={config.ramp.holdEndPct}
                onChange={(holdEndPct) => onChange({ ...config, ramp: { ...config.ramp, holdEndPct } })}
              />
            </label>
          </div>
        </div>
      )}
    </section>
  );
}
