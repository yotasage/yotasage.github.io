// Results (U1c-2b): the figures as one narrow list (ResultsList) with the conditions under it (U4b-1, P17: which
// settings produced the figures, in words: lib/fft/resultsWords.ts), the checks in words with their fixes (U4c-1,
// ChecksList); the Harmonics table and the Spurs in the dock's tabs (DockTables). U1c-3b: a metric's "i" opens the
// Theory at its part (the info dialog went; U7: the Theory tab). E1e (P4): the results' files are the Export dialog's
// Data group, opened at Results CSV by the one "Export…" link under the conditions (./export/exportRequest.ts); the
// settings link and the saved setups are in the Setup panel's head (./setup/SetupPanel.tsx, through
// ./useSavedSetups.ts).
import { into } from './portal';
import ResultsList from './ResultsList';
import DockTables from './DockTables';
import ChecksList from './ChecksList';
import type { DockHost } from './dock';
import { openExportAt } from './export/exportRequest';
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult } from '../../lib/fft/types';
import type { SavedUserPreset } from '../../lib/fft/state/settings';
import { conditionsLines, type Words } from '../../lib/fft/resultsWords';
import r from '../../styles/FftPanels.module.css';

export interface ResultsAndChecksProps {
  result: AnalysisResult;
  /**
   * Since E1e the settings link and the saved setups are in the Setup panel's head, which reads them from
   * ./useSavedSetups.ts; FftTool still hands them here, unused, until a step that may change it drops them (BL337).
   */
  savedPresets?: SavedUserPreset[];
  onCopySettingsLink?: () => Promise<{ ok: boolean; dropped: string[] }>;
  onSaveUserPreset?: (name: string) => void;
  onLoadUserPreset?: (preset: SavedUserPreset) => void;
  onDeleteUserPreset?: (id: string) => void;
  /** U1c-2b: the studio shell's dock; its Harmonics table and Spurs tabs show the tables (else they follow Results). */
  dock?: DockHost;
  /** U4c-1 (P2, D37): the f₀ row's coherence line points at the coherence home in Record: opens and flashes it. */
  onShowCoherence?: () => void;
  /** The coherence home's Snap, used by the fix of C1 and C10 (true when it changed N). */
  onSnap: (what: string) => boolean;
  /** U1c-3b: a metric's "i" opens the Theory at its part (U7, D40: the Theory tab; the "i" gets the focus back). */
  onInfo: (metricId: string, opener: HTMLElement) => void;
}

export default function ResultsAndChecks({ result, dock, onShowCoherence, onSnap, onInfo }: ResultsAndChecksProps) {
  const { t } = useI18n();
  const tablesTab = dock ? (dock.shown && (dock.tab === 'harmonics' || dock.tab === 'spurs') ? dock.tab : null) : 'both';

  return (
    <>
      <section className={r.section} aria-label={t('fft.results.title')} data-testid="fft-results">
        <ResultsList result={result} onInfo={onInfo} onShowCoherence={onShowCoherence} />
        <div className={r.conditions} data-testid="fft-conditions">
          <h4 className={r.condHead}>{t('fft.cond.title')}</h4>
          <ul className={r.condList}>
            {conditionsLines(result, t as Words).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          className={r.exportLink}
          aria-haspopup="dialog"
          title={t('fft.results.exportTip')}
          onClick={() => openExportAt('results-csv')}
          data-testid="fft-results-export"
        >
          {t('fft.results.export')}
        </button>
      </section>

      <ChecksList result={result} onSnap={onSnap} />

      {tablesTab && into(dock?.el, <DockTables result={result} show={tablesTab} />)}
    </>
  );
}
