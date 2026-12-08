// Results (U1c-2b): the figures as one narrow list (ResultsList) with the conditions line under it, the diagnostics
// C1-C12, the results exports, the settings link and saved presets; the Harmonics table and the Spurs in the dock's
// tabs (DockTables); a metric's KaTeX info dialog.
import { useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { KatexSpan } from './lazy';
import { into } from './portal';
import ResultsList from './ResultsList';
import DockTables from './DockTables';
import type { DockHost } from './dock';
import { useI18n } from '../../lib/ui/i18n';
import type { TranslationKey } from '../../lib/ui/translations';
import type { AnalysisResult, MetricValue } from '../../lib/fft/types';
import type * as ResultsExport from '../../lib/fft/export/results';
import type { SavedUserPreset } from '../../lib/fft/state/settings';
import { formatSi } from '../../lib/fft/metrics/analyze';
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
  /** Opens the "Coherent setup…" panel from the coherence line under Fundamental f₀ (BL227). */
  onOpenCoherent?: () => void;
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
  onOpenCoherent,
}: ResultsAndChecksProps) {
  const { t } = useI18n();
  const [infoMetric, setInfoMetric] = useState<MetricValue | null>(null);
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
        <ResultsList result={result} onInfo={setInfoMetric} onOpenCoherent={onOpenCoherent} />
        <p className={r.conditions} data-testid="fft-conditions">
          {result.datasetName} · N = {result.setup.n.toLocaleString()} · fs = {formatSi(result.setup.fs, 'Hz', 4)} · {result.resolvedWindow} (ENBW{' '}
          {result.windowMetrics.enbwBins.toFixed(3)} bins)
        </p>
      </section>

      <section className={r.section} aria-label={t('fft.checks.title')} data-testid="fft-checks">
        <h3 className={r.secHead}>
          {t('fft.checks.title')}
          <span className={r.secMeta}>{result.checks.length === 0 ? 'OK' : `${result.checks.length} item(s)`}</span>
        </h3>
        {result.checks.length === 0 ? (
          <div className={`${styles.checkItem} ${styles.checkInfo}`}>
            <span className={`${styles.checkCode} ${styles.statusGood}`}>OK</span>
            <span>{t('fft.checks.allClear')}</span>
          </div>
        ) : (
          <div className={styles.checkList}>
            {result.checks.map((chk, idx) => {
              const key = `fft.checks.${chk.id}` as TranslationKey;
              const cls = chk.level === 'error' ? styles.checkError : chk.level === 'warn' ? styles.checkWarn : styles.checkInfo;
              const codeCls = chk.level === 'error' ? styles.statusBad : chk.level === 'warn' ? styles.statusWarn : '';
              return (
                <div key={`${chk.id}-${idx}`} className={`${styles.checkItem} ${cls}`}>
                  <span className={`${styles.checkCode} ${codeCls}`}>{chk.id}</span>
                  <span>{t(key, chk.params)}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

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
            className={styles.input}
            style={{ padding: '3px 7px', fontSize: '0.74rem' }}
            placeholder="Setup name…"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
          />
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSmall}`}
            onClick={() => {
              onSaveUserPreset(presetName || `${result.datasetName} setup`);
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
                  <button type="button" className={`${styles.btn} ${styles.btnSmall}`} aria-label={`Delete ${p.name}`} onClick={() => onDeleteUserPreset(p.id)}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          </>
        )}
      </section>

      {tablesTab && into(dock?.el, <DockTables result={result} show={tablesTab} />)}

      {infoMetric && <MetricInfoDialog metric={infoMetric} onClose={() => setInfoMetric(null)} />}
    </>
  );
}

/** A metric's description, formula, convention and source (P39: takes the focus, keeps it inside, closes on Escape
 *  or the backdrop, and gives the focus back to its "i" button through useDialogFocus). */
function MetricInfoDialog({ metric, onClose }: { metric: MetricValue; onClose: () => void }) {
  const { t } = useI18n();
  const { ref, onKeyDown } = useDialogFocus<HTMLDivElement>(onClose);
  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div
        ref={ref}
        className={styles.modalCard}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fft-metric-info-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.cardHeader}>
          <h3 id="fft-metric-info-title" className={styles.cardTitle}>{metric.label}</h3>
          <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={onClose}>
            {t('fft.results.infoClose')}
          </button>
        </div>
        <p className={styles.cardSub} style={{ fontSize: '0.84rem', color: 'var(--ds-ink)' }}>
          {metric.description}
        </p>
        <div className={styles.formulaBox}>
          <KatexSpan text={metric.formulaTex} displayMode />
        </div>
        <div className={styles.convCell}>
          <strong>{t('fft.results.convention')}:</strong> {metric.convention}
        </div>
        {metric.referenceKey && (
          <div className={styles.convCell} style={{ marginTop: 4 }}>
            <strong>{t('fft.results.reference')}:</strong> {metric.referenceKey}
          </div>
        )}
      </div>
    </div>
  );
}
