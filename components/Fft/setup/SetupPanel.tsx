// U1c-2a: Data & Setup as one narrow column of collapsible sections (docs/fft/design.md §3): Datasets, Signal, Record,
// Estimator, Window, Band, Conventions (the order and its reasons in lib/fft/setupView.ts), with the notes that belong
// to the whole setup above them (a loaded saved setup, E38; a resampled time grid) and the /simsetup/main link under
// them. Each section reads and changes the store itself (P48, P50); the props are what only the page has: the
// samples, the analysis, the readers' messages and the actions that need them.
import Link from 'next/link';
import { useI18n } from '../../../lib/ui/i18n';
import type { AnalysisResult, ParsedDataset } from '../../../lib/fft/types';
import type { BuiltinPresetId } from '../../../lib/fft/data/presets';
import { buildSimSetupHref } from '../../../lib/fft/state/settings';
import { DB_DECIMALS, fmtDb, fmtSi } from '../../../lib/fft/format';
import { selectSetup } from '../../../lib/fft/state/store';
import { useFft } from '../fftStore';
import DatasetsSection, { type ReadProblemView } from './DatasetsSection';
import SignalSection from './SignalSection';
import RecordSection from './RecordSection';
import EstimatorSection from './EstimatorSection';
import WindowSection from './WindowSection';
import BandSection from './BandSection';
import ConventionsSection from './ConventionsSection';
import s from '../../../styles/FftSetup.module.css';

export type { ReadProblemView };

export interface SetupPanelProps {
  datasets: ParsedDataset[];
  /** The analysed dataset's samples (its columns name the Signal section's choices). */
  dataset: ParsedDataset | undefined;
  result: AnalysisResult | null;
  parseError: string | null;
  readProblems: ReadProblemView[];
  onSelectDataset: (id: string) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onPasteText: (text: string) => void;
  onLoadPreset: (id: BuiltinPresetId) => void;
  onSnapIntegerCycles: () => void;
  onOpenCoherent: () => void;
  /** E38: the note on a loaded saved setup, with its way to dismiss it. */
  presetNote: string | null;
  onDismissPresetNote: () => void;
}

export default function SetupPanel(props: SetupPanelProps) {
  const { t } = useI18n();
  const setup = useFft(selectSetup);
  const { result } = props;
  const grid = result?.timeGrid.kind;
  const resample = (grid === 'nonuniform' || grid === 'gaps') && result?.resample ? result.resample : null;
  const simHref = buildSimSetupHref(setup.fs, result?.tone.refinedFreqHz ?? setup.f0Hint, setup.n);

  return (
    <div className={s.column} data-testid="fft-setup">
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
        readProblems={props.readProblems}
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
      <Link href={simHref} className={s.link}>
        {t('fft.setup.checkSimsetup')}
      </Link>
    </div>
  );
}
