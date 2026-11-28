// Main orchestrator for the Stimulus Generator (/stimulus/main).
import { useEffect, useMemo, useState } from 'react';
import { clampSamples, generateStimulus } from '../../lib/stimulus/generate';
import {
  createDefaultConfig,
  DEFAULT_BIT_OPTIONS,
  DEFAULT_CSV_OPTIONS,
  DEFAULT_NPY_OPTIONS,
  DEFAULT_SPICE_OPTIONS,
  DEFAULT_WAV_OPTIONS,
} from '../../lib/stimulus/presets';
import type {
  BitStreamOptions,
  CsvExportOptions,
  NpyExportOptions,
  SpiceExportOptions,
  StimulusConfig,
  WavExportOptions,
} from '../../lib/stimulus/types';
import { useI18n } from '../../lib/ui/i18n';
import KatexSpan from '../KatexSpan';
import TeachingCallout from '../UI/TeachingCallout';
import ExamplesWorkspace from './ExamplesWorkspace';
import ExportPanel from './ExportPanel';
import ImpairmentControls from './ImpairmentControls';
import SignalControls from './SignalControls';
import TheoryWorkspace from './TheoryWorkspace';
import WaveformCanvas from './WaveformCanvas';
import styles from '../../styles/Stimulus.module.css';

export type StimulusWorkspaceId = 'workbench' | 'examples' | 'theory';

export interface StimulusToolProps {
  workspace: StimulusWorkspaceId;
  onWorkspaceChange: (ws: StimulusWorkspaceId) => void;
  wideView: boolean;
}

export default function StimulusTool({
  workspace,
  onWorkspaceChange,
  wideView,
}: StimulusToolProps) {
  const { t } = useI18n();
  const [config, setConfig] = useState<StimulusConfig>(() => createDefaultConfig());
  const [spiceOptions, setSpiceOptions] = useState<SpiceExportOptions>(DEFAULT_SPICE_OPTIONS);
  const [csvOptions, setCsvOptions] = useState<CsvExportOptions>(DEFAULT_CSV_OPTIONS);
  const [npyOptions, setNpyOptions] = useState<NpyExportOptions>(DEFAULT_NPY_OPTIONS);
  const [wavOptions, setWavOptions] = useState<WavExportOptions>(DEFAULT_WAV_OPTIONS);
  const [bitOptions, setBitOptions] = useState<BitStreamOptions>(DEFAULT_BIT_OPTIONS);

  // Hydrate coherent-sampling bridge query parameters (?fs=&f0=&ncyc=&n=&tstart=) on mount
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) return;
    const params = new URLSearchParams(window.location.search);
    const fsRaw = Number(params.get('fs'));
    const f0Raw = Number(params.get('f0'));
    const ncycRaw = Number(params.get('ncyc'));
    const nRaw = Number(params.get('n'));
    const tstartRaw = Number(params.get('tstart'));

    const hasFs = Number.isFinite(fsRaw) && fsRaw > 0;
    const hasN = Number.isFinite(nRaw) && nRaw >= 16;
    const hasNcyc = Number.isFinite(ncycRaw) && ncycRaw >= 1;
    const hasF0 = Number.isFinite(f0Raw) && f0Raw > 0;
    const hasTstart = Number.isFinite(tstartRaw) && tstartRaw >= 0;

    if (!hasFs && !hasN && !hasNcyc && !hasF0 && !hasTstart) return;

    setConfig((prev) => {
      const fs = hasFs ? fsRaw : prev.fs;
      const nSamples = hasN ? clampSamples(nRaw) : prev.nSamples;
      const tStart = hasTstart ? tstartRaw : prev.tStart;
      const cycles = hasNcyc
        ? Math.max(1, Math.round(ncycRaw))
        : hasF0
          ? Math.max(1, Math.round((f0Raw * nSamples) / fs))
          : prev.multitone.tones[0]?.cycles ?? 83;
      const freqHz = hasF0 ? f0Raw : (cycles * fs) / nSamples;

      return {
        ...prev,
        kind: 'multitone',
        fs,
        nSamples,
        tStart,
        multitone: {
          coherentSnap: hasNcyc || !hasF0,
          tones: [
            {
              id: 'tone-1',
              enabled: true,
              cycles,
              freqHz,
              amplitude: 1.0,
              phaseDeg: 0,
            },
          ],
        },
      };
    });
  }, []);

  const generated = useMemo(() => generateStimulus(config), [config]);
  const { stats } = generated;

  function handleSelectPreset(presetConfig: StimulusConfig) {
    setConfig(presetConfig);
    if (presetConfig.impairments.integerStepsEnabled) {
      setBitOptions((prev) => ({
        ...prev,
        encoding:
          presetConfig.impairments.normalizeMin < 0 ? 'twos-complement' : 'unsigned',
      }));
    }
    onWorkspaceChange('workbench');
  }

  function handleSelectDacRange(min: number) {
    setBitOptions((prev) => ({
      ...prev,
      encoding: min < 0 ? 'twos-complement' : 'unsigned',
    }));
  }

  return (
    <main className={[styles.main, wideView ? styles.mainWide : ''].filter(Boolean).join(' ')}>
      {/* WORKSPACE 1: WORKBENCH */}
      <div
        role="tabpanel"
        hidden={workspace !== 'workbench'}
        className={styles.workspacePanel}
      >
        <div className={styles.workbench}>
          <div className={styles.leftCol}>
            <SignalControls config={config} stats={stats} onChange={setConfig} />
            <ImpairmentControls
              impairments={config.impairments}
              stats={stats}
              onChange={(impairments) => setConfig({ ...config, impairments })}
              onSelectDacRange={(min) => handleSelectDacRange(min)}
            />
            <TeachingCallout
              title={t('stim.teaching.title')}
              formula={<KatexSpan text={'\\frac{f_0}{F_s} = \\frac{N_{\\text{cyc}}}{N}'} />}
              theoryLabel={t('stim.exp.openSimsetup')}
              theoryHref="/simsetup/main"
            >
              <p>{t('stim.teaching.body')}</p>
            </TeachingCallout>
          </div>

          <div className={styles.rightCol}>
            {/* KPI strip */}
            <div className={styles.kpiStrip} aria-label="Stimulus metrics">
              <div className={styles.kpiCard}>
                <span className={styles.kpiLabel}>
                  {stats.isInteger ? t('stim.kpi.spanCodes') : t('stim.kpi.vpp')}
                </span>
                <span className={styles.kpiValue}>
                  {stats.isInteger
                    ? `${Math.round(stats.min)} … ${Math.round(stats.max)}`
                    : `${stats.vpp.toFixed(4)} V`}
                </span>
                <span className={styles.kpiSub}>
                  {stats.isInteger
                    ? t('stim.kpi.intCodes', { bits: stats.requiredBits })
                    : `${stats.min.toFixed(2)} … ${stats.max.toFixed(2)} V`}
                </span>
              </div>

              <div className={styles.kpiCard}>
                <span className={styles.kpiLabel}>{t('stim.kpi.rms')}</span>
                <span className={styles.kpiValue}>
                  {stats.isInteger ? stats.rms.toFixed(2) : `${stats.rms.toFixed(4)} V`}
                </span>
                <span className={styles.kpiSub}>
                  DC {(Math.abs(stats.mean) < 5e-4 ? 0 : stats.mean).toFixed(stats.isInteger ? 2 : 3)}
                  {stats.isInteger ? '' : ' V'}
                </span>
              </div>

              <div className={styles.kpiCard}>
                <span className={styles.kpiLabel}>{t('stim.kpi.crest')}</span>
                <span className={styles.kpiValue}>{stats.crestFactorDb.toFixed(2)} dB</span>
                <span className={styles.kpiSub}>{stats.crestFactorRatio.toFixed(2)}×</span>
              </div>

              <div className={styles.kpiCard}>
                <span className={styles.kpiLabel}>{t('stim.kpi.snr')}</span>
                <span className={styles.kpiValue}>
                  {stats.measuredSnrDb !== null
                    ? `${stats.measuredSnrDb.toFixed(1)} dB`
                    : t('stim.kpi.snrIdeal')}
                </span>
                <span className={styles.kpiSub}>
                  {stats.clippedCount > 0 ? (
                    <span className={[styles.statusBadge, styles.statusWarn].join(' ')}>
                      {t('stim.kpi.clipped', { n: stats.clippedCount })}
                    </span>
                  ) : stats.jitterSnrTheoryDb !== null ? (
                    t('stim.kpi.jitterTheory', { db: stats.jitterSnrTheoryDb.toFixed(1) })
                  ) : stats.coherentStatus !== 'na' ? (
                    <span
                      className={[
                        styles.statusBadge,
                        stats.coherentStatus === 'coherent' ? styles.statusGood : styles.statusWarn,
                      ].join(' ')}
                    >
                      {stats.coherentStatus === 'coherent'
                        ? t('stim.kpi.coherent')
                        : t('stim.kpi.nonCoherent')}
                    </span>
                  ) : (
                    `N = ${stats.nSamples}`
                  )}
                </span>
              </div>
            </div>

            <WaveformCanvas generated={generated} />

            <ExportPanel
              config={config}
              generated={generated}
              spiceOptions={spiceOptions}
              csvOptions={csvOptions}
              npyOptions={npyOptions}
              wavOptions={wavOptions}
              bitOptions={bitOptions}
              onSpiceChange={setSpiceOptions}
              onCsvChange={setCsvOptions}
              onNpyChange={setNpyOptions}
              onWavChange={setWavOptions}
              onBitOptionsChange={setBitOptions}
            />
          </div>
        </div>
      </div>

      {/* WORKSPACE 2: EXAMPLES */}
      <div
        role="tabpanel"
        hidden={workspace !== 'examples'}
        className={styles.workspacePanel}
      >
        <ExamplesWorkspace onSelectPreset={handleSelectPreset} />
      </div>

      {/* WORKSPACE 3: THEORY & FORMATS */}
      <div
        role="tabpanel"
        hidden={workspace !== 'theory'}
        className={styles.workspacePanel}
      >
        <TheoryWorkspace />
      </div>
    </main>
  );
}
