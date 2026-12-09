// Results (U1c-2b): the figures as one narrow list (ResultsList) with the conditions under it (U4b-1, P17: which
// settings produced the figures, in words: lib/fft/resultsWords.ts), the checks in words with their fixes (U4c-1,
// ChecksList), the results exports, the settings link and saved presets; the Harmonics table and the Spurs in the dock's
// tabs (DockTables). U1c-3b: a metric's "i" opens the Theory at its part (the info dialog went; U7: the Theory tab).
import { useState } from 'react';
import { into } from './portal';
import ResultsList from './ResultsList';
import DockTables from './DockTables';
import ChecksList from './ChecksList';
import type { DockHost } from './dock';
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult } from '../../lib/fft/types';
import type * as ResultsExport from '../../lib/fft/export/results';
import type { SavedUserPreset } from '../../lib/fft/state/settings';
import { conditionsLines, type Words } from '../../lib/fft/resultsWords';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

export interface ResultsAndChecksProps {
  result: AnalysisResult;
  savedPresets: SavedUserPreset[];
  /** U1b: the link copied, and what did not fit in it (`dropped`, said on the button). */
  onCopySettingsLink: () => Promise<{ ok: boolean; dropped: string[] }>;
  onSaveUserPreset: (name: string) => void;
  onLoadUserPreset: (preset: SavedUserPreset) => void;
  onDeleteUserPreset: (id: string) => void;
  /** U1c-2b: the studio shell's dock; its Harmonics table and Spurs tabs show the tables (else they follow Results). */
  dock?: DockHost;
  /** U4c-1 (P2, D37): the f₀ row's coherence line points at the coherence home in Record: opens and flashes it. */
  onShowCoherence?: () => void;
  /** The coherence home's Snap, used by the fix of C1 and C10 (true when it changed N). */
  onSnap: (what: string) => boolean;
  /** U1c-3b: a metric's "i" opens the Theory at its part (U7, D40: the Theory tab; the "i" gets the focus back). */
  onInfo: (metricId: string, opener: HTMLElement) => void;
}

/** The results' writers load at the first save (P2); TS2835 as in ./lazy.tsx. */
// @ts-expect-error TS2835: TypeScript wants an extension Turbopack does not resolve (CLAUDE.md).
const loadResults = () => import('../../lib/fft/export/results') as Promise<typeof ResultsExport>;

function downloadText(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}


export default function ResultsAndChecks({
  result,
  savedPresets,
  onCopySettingsLink,
  onSaveUserPreset,
  onLoadUserPreset,
  onDeleteUserPreset,
  dock,
  onShowCoherence,
  onSnap,
  onInfo,
}: ResultsAndChecksProps) {
  const { t } = useI18n();
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [presetName, setPresetName] = useState('');

  const safeSlug = result.datasetName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';

  const handleCopyLink = async () => {
    const { ok, dropped } = await onCopySettingsLink();
    if (ok) {
      setCopiedLink(
        dropped.length > 0
          ? t('fft.results.linkCopiedWithout', { parts: dropped.map((d) => t(`fft.link.part.${d}`)).join(', ') })
          : t('fft.results.linkCopied'),
      );
      window.setTimeout(() => setCopiedLink(null), dropped.length > 0 ? 4000 : 2000);
    }
  };
  const save = (what: 'csv' | 'json' | 'tex' | 'md') =>
    void loadResults().then((x) => {
      if (what === 'csv') downloadText(x.exportResultsCsv(result), `${safeSlug}_results.csv`, 'text/csv;charset=utf-8');
      else if (what === 'json') downloadText(x.exportResultsJson(result), `${safeSlug}_results.json`, 'application/json;charset=utf-8');
      else if (what === 'tex') downloadText(x.exportResultsLatex(result), `${safeSlug}_results.tex`, 'text/x-tex;charset=utf-8');
      else downloadText(x.exportResultsMarkdown(result), `${safeSlug}_results.md`, 'text/markdown;charset=utf-8');
    });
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
      </section>

      <ChecksList result={result} onSnap={onSnap} />

      <section className={r.section} aria-label={t('fft.results.exportLabel')}>
        <div className={r.actions}>
          <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={handleCopyLink}>
            {copiedLink ?? t('fft.results.copyLink')}
          </button>
        </div>
        <div className={r.actions}>
          <span className={styles.exportLabel}>{t('fft.results.exportLabel')}</span>
          <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => save('csv')}>CSV</button>
          <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => save('json')}>JSON</button>
          <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => save('tex')}>LaTeX</button>
          <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => save('md')}>Markdown</button>
        </div>
        <div className={r.actions}>
          <input
            type="text"
            className={`${styles.input} ${styles.inputSmall}`}
            placeholder={t('fft.results.setupName')}
            aria-label={t('fft.results.setupNameLabel')}
            data-testid="fft-setup-name"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
          />
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSmall}`}
            onClick={() => {
              onSaveUserPreset(presetName || t('fft.results.setupOf', { name: result.datasetName }));
              setPresetName('');
            }}
          >
            {t('fft.results.savePreset')}
          </button>
        </div>
        {savedPresets.length > 0 && (
          <>
            <div className={styles.label}>{t('fft.results.savedPresets')}</div>
            <div className={r.actions}>
              {savedPresets.map((p) => (
                <span key={p.id} className={styles.exportRow}>
                  <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => onLoadUserPreset(p)}>
                    {p.name}
                  </button>
                  <button type="button" className={`${styles.btn} ${styles.btnSmall}`} aria-label={t('fft.results.deleteSetup', { name: p.name })} title={t('fft.results.deleteSetup', { name: p.name })} onClick={() => onDeleteUserPreset(p.id)}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          </>
        )}
      </section>

      {tablesTab && into(dock?.el, <DockTables result={result} show={tablesTab} />)}
    </>
  );
}
