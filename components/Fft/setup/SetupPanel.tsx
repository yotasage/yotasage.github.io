// U1c-2a: Data & Setup as one narrow column of collapsible sections (docs/fft/design.md §3): Datasets, Signal, Record,
// Estimator, Window, Band, Conventions (the order and its reasons in lib/fft/setupView.ts), with the notes that belong
// to the whole setup above them (a loaded saved setup, E38; a resampled time grid); the /simsetup/main link is in the
// Record section's coherence home since U4c-1 (P2). Each section reads and changes the store itself (P48, P50); the props are what only the page has: the
// samples, the analysis, the readers' messages and the actions that need them.
// E1e (P4): the head above them carries Copy settings link, Save setup and the saved setups (they were in the Results
// card, far from the Setup they save), from ../useSavedSetups.ts `useSetupActions`; on a phone it is the first row of
// the Setup sheet, under its handle.
import { useState } from 'react';
import { useI18n } from '../../../lib/ui/i18n';
import type { AnalysisResult, ParsedDataset } from '../../../lib/fft/types';
import type { BuiltinPresetId } from '../../../lib/fft/data/presets';
import { DB_DECIMALS, fmtDb, fmtSi } from '../../../lib/fft/format';
import DatasetsSection from './DatasetsSection';
import SignalSection from './SignalSection';
import RecordSection from './RecordSection';
import EstimatorSection from './EstimatorSection';
import WindowSection from './WindowSection';
import BandSection from './BandSection';
import ConventionsSection from './ConventionsSection';
import { useSetupActions } from '../useSavedSetups';
import s from '../../../styles/FftSetup.module.css';

export interface SetupPanelProps {
  datasets: ParsedDataset[];
  /** The analysed dataset's samples (its columns name the Signal section's choices). */
  dataset: ParsedDataset | undefined;
  result: AnalysisResult | null;
  parseError: string | null;
  onSelectDataset: (id: string) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onPasteText: (text: string) => void;
  onLoadPreset: (id: BuiltinPresetId) => void;
  /** True when it changed N. */
  onSnapIntegerCycles: () => boolean;
  onOpenCoherent: () => void;
  /** E38: the note on a loaded saved setup, with its way to dismiss it. */
  presetNote: string | null;
  onDismissPresetNote: () => void;
}

/** E1e: the head's settings link, the name and Save of a setup, and the saved setups (load, ×). */
function SetupHead({ name: dataName }: { name: string }) {
  const { t } = useI18n();
  const a = useSetupActions();
  const [copied, setCopied] = useState<string | null>(null);
  const [presetName, setPresetName] = useState('');
  if (!a) return null;
  const copyLink = async () => {
    const { ok, dropped } = await a.onCopySettingsLink();
    if (!ok) return;
    setCopied(
      dropped.length > 0
        ? t('fft.results.linkCopiedWithout', { parts: dropped.map((d) => t(`fft.link.part.${d}`)).join(', ') })
        : t('fft.results.linkCopied'),
    );
    window.setTimeout(() => setCopied(null), dropped.length > 0 ? 4000 : 2000);
  };
  return (
    <div className={s.setupHead} role="group" aria-label={t('fft.results.setupHead')} data-testid="fft-setup-head">
      <div className={s.headRow}>
        <button type="button" className={s.btn} onClick={copyLink} data-testid="fft-copy-link">
          {copied ?? t('fft.results.copyLink')}
        </button>
      </div>
      <div className={s.headRow}>
        <input
          type="text"
          className={`${s.input} ${s.headName}`}
          placeholder={t('fft.results.setupName')}
          aria-label={t('fft.results.setupNameLabel')}
          data-testid="fft-setup-name"
          value={presetName}
          onChange={(e) => setPresetName(e.target.value)}
        />
        <button
          type="button"
          className={s.btn}
          data-testid="fft-save-setup"
          onClick={() => {
            a.onSaveUserPreset(presetName || t('fft.results.setupOf', { name: dataName }));
            setPresetName('');
          }}
        >
          {t('fft.results.savePreset')}
        </button>
      </div>
      {a.savedPresets.length > 0 && (
        <div className={s.headRow} role="group" aria-label={t('fft.results.savedPresets')} data-testid="fft-saved-setups">
          <span className={s.headLabel}>{t('fft.results.savedPresets')}</span>
          {a.savedPresets.map((p) => (
            <span key={p.id} className={s.headSaved}>
              <button type="button" className={s.btn} onClick={() => a.onLoadUserPreset(p)}>
                {p.name}
              </button>
              <button type="button" className={s.btn} aria-label={t('fft.results.deleteSetup', { name: p.name })} title={t('fft.results.deleteSetup', { name: p.name })} onClick={() => a.onDeleteUserPreset(p.id)}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SetupPanel(props: SetupPanelProps) {
  const { t } = useI18n();
  const { result } = props;
  const grid = result?.timeGrid.kind;
  const resample = (grid === 'nonuniform' || grid === 'gaps') && result?.resample ? result.resample : null;

  return (
    <div className={s.column} data-testid="fft-setup">
      {result && <SetupHead name={result.datasetName} />}
      <div className={s.notices}>
        {props.presetNote && (
          <div className={s.notice} role="status" data-testid="fft-preset-note">
            {props.presetNote}{' '}
            <button type="button" className={s.btn} onClick={props.onDismissPresetNote}>
              {t('fft.preset.dismiss')}
            </button>
          </div>
        )}
        {resample && (
          <div className={s.notice}>
            {t('fft.setup.resampled', {
              grid: t(grid === 'gaps' ? 'fft.setup.gridGaps' : 'fft.setup.gridVariable'),
              method: resample.method,
              fs: fmtSi(resample.targetFs, 'Hz', 4),
              db: fmtDb(resample.errorBoundDbBelowSig, DB_DECIMALS.note, ''),
            })}
          </div>
        )}
      </div>
      <DatasetsSection
        datasets={props.datasets}
        parseError={props.parseError}
        onSelectDataset={props.onSelectDataset}
        onUploadFiles={props.onUploadFiles}
        onPasteText={props.onPasteText}
        onLoadPreset={props.onLoadPreset}
      />
      <SignalSection dataset={props.dataset} />
      <RecordSection result={result} onSnapIntegerCycles={props.onSnapIntegerCycles} onOpenCoherent={props.onOpenCoherent} />
      <EstimatorSection />
      <WindowSection result={result} />
      <BandSection />
      <ConventionsSection />
    </div>
  );
}
