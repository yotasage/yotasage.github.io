import React from 'react';
import {
  BROWSER_MODES, type BrowserMode, canFolder, canLive, COMPRESS_KINDS, type CompressKind, DEFAULT_POLICY, folderModes, type FolderMode,
  isDefaultPolicy, setMode,
} from '../../lib/bench/log/compressPolicy';
import { type BenchSettings, setCompression } from '../../lib/bench/view/settings';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import cz from '../../styles/BenchCompress.module.css';

/**
 * BL558: Settings, Logging: how each type of file is compressed (lib/bench/log/compressPolicy.ts), one row per type
 * as the Files view's kind filter names them, a column for the browser's storage and one for the folder copy; at
 * phone width each type is a block of its own with the column's name beside each choice. "While written" is offered
 * only to the types that grow while written (greyed with its reason for the others), and a debug log has no folder
 * copy. Reset to defaults gives back what the tool did before (every type compressed when finished, plain in the folder)
 * and leaves the focus on the words that then stand in its place.
 *
 * Hooks for the browser checks: `[data-testid="bench-compress"]`, rows `[data-kind]`, `select[data-col="browser"]`,
 * `select[data-col="folder"]`, `[data-act="compress-reset"]`, `[data-testid="bench-compress-line"]`.
 */
export default function CompressTable({ settings, update }: { settings: BenchSettings; update: (change: (s: BenchSettings) => BenchSettings) => void }) {
  const { t } = useI18n();
  const p = settings.compression;
  const browserWord = (m: BrowserMode, k: CompressKind): string => (m === 'live' && !canLive(k) ? t('bench.gz.b.liveNo') : t(`bench.gz.b.${m}`));
  // Reset to defaults takes its own button away (the table is then the defaults): the focus goes to the words that
  // stand in its place, which say what the table now is, rather than falling to the page.
  const said = React.useRef<HTMLSpanElement>(null);
  const [wasReset, setWasReset] = React.useState(false);
  React.useEffect(() => {
    if (wasReset && said.current !== null) {
      said.current.focus();
      setWasReset(false);
    }
  }, [wasReset]);
  return (
    <div className={cz.wrap} data-testid="bench-compress" data-default={isDefaultPolicy(p) ? 'true' : 'false'}>
      <div className={cz.head}>
        <span className={cz.title} id="bench-compress-title">{t('bench.gz.table')}</span>
        {isDefaultPolicy(p) ? (
          <span className={styles.hint} data-said="default" ref={said} tabIndex={-1}>{t('bench.gz.isDefault')}</span>
        ) : (
          <button
            type="button"
            className={`${styles.linkBtn} ${cz.reset}`}
            data-act="compress-reset"
            onClick={() => {
              update((s) => setCompression(s, DEFAULT_POLICY));
              setWasReset(true);
            }}
          >
            {t('bench.gz.reset')}
          </button>
        )}
      </div>
      <div className={cz.table} role="group" aria-labelledby="bench-compress-title">
        <div className={cz.colHead} aria-hidden="true">
          <span>{t('bench.gz.col.kind')}</span>
          <span>{t('bench.gz.col.browser')}</span>
          <span>{t('bench.gz.col.folder')}</span>
        </div>
        {COMPRESS_KINDS.map((k) => {
          const name = t(`bench.ff.kind.${k}`);
          return (
            <div className={cz.row} key={k} data-kind={k}>
              <span className={cz.kind}>{name}</span>
              <label className={cz.cell}>
                <span className={cz.cellLabel}>
                  <span className={styles.srOnly}>{name}: </span>
                  {t('bench.gz.col.browser')}
                </span>
                <select
                  className={styles.select}
                  data-col="browser"
                  value={p[k].browser}
                  onChange={(e) => {
                    const m = BROWSER_MODES.find((x) => x === e.target.value);
                    if (m !== undefined) update((s) => setCompression(s, setMode(s.compression, k, 'browser', m)));
                  }}
                >
                  {BROWSER_MODES.map((m) => (
                    <option key={m} value={m} disabled={m === 'live' && !canLive(k)}>{browserWord(m, k)}</option>
                  ))}
                </select>
              </label>
              {canFolder(k) ? (
                <label className={cz.cell}>
                  <span className={cz.cellLabel}>
                    <span className={styles.srOnly}>{name}: </span>
                    {t('bench.gz.col.folder')}
                  </span>
                  <select
                    className={styles.select}
                    data-col="folder"
                    value={p[k].folder}
                    onChange={(e) => {
                      const m = folderModes(k).find((x) => x === e.target.value);
                      if (m !== undefined) update((s) => setCompression(s, setMode(s.compression, k, 'folder', m as FolderMode)));
                    }}
                  >
                    {folderModes(k).map((m) => (
                      <option key={m} value={m}>{t(`bench.gz.f.${m}`)}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className={cz.cell} data-col="folder" title={t('bench.gz.f.noneWhy')}>
                  <span className={cz.cellLabel}>{t('bench.gz.col.folder')}</span>
                  <span className={cz.none}>{t('bench.gz.f.none')}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className={styles.hint} data-testid="bench-compress-line">{t('bench.gz.line')} {t('bench.gz.f.noneWhy')}</p>
    </div>
  );
}
