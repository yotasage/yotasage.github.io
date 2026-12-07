import { IconTable as Table } from './PlotterIcons';
import PlSelect from './PlSelect';
import { useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconFolderOpen,
  IconPaste,
  IconPlus,
  IconSave,
  IconSearch,
  IconTrash,
  IconUpload,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/plotterInfo';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import { TraceConfig } from '../../lib/plotter/types';
import { PRECISION_SETTINGS, getPrecisionSetting, setPrecisionSetting, type PrecisionSetting } from '../../lib/plotter/data/precision';
import styles from '../../styles/Plotter.module.css';
import type { FileLoader } from './fileLoad';
import { RereadOfferNote } from './LoadPanel';
import { WaitBusy } from './JobBusy';
import { shellLength, type ChannelShell, type DatasetShell } from '../../lib/plotter/data/shell';

interface DataSidebarPanelProps {
  datasets: DatasetShell[];
  traces: TraceConfig[];
  parseError: string | null;
  loader: FileLoader;
  isBusy: boolean;
  onUploadFiles: (files: FileList | File[]) => void;
  onOpenCsvMapper: (rawText: string, filename: string) => void;
  onPasteData: (text: string) => void;
  onToggleSignal: (ds: DatasetShell, ch: ChannelShell) => void;
  onAddAllFromDataset: (ds: DatasetShell) => void;
  onRemoveDataset: (datasetId: string) => void;
  onLoadPreset: (presetId: string) => void;
  onSaveWorkspace: () => void;
  onLoadWorkspaceFile: (file: File) => void;
  onOpenDataTable?: () => void;
  /** O1c: opens the dataset info dialog (the row's info button, or a right-click on the dataset). */
  onShowDatasetInfo?: (datasetId: string) => void;
  /** N2b: Join as family, when two or more open files share their channels (useSweep.ts). */
  join?: { n: number; run: () => void };
}

/** An "i" in a circle (kept here, in the Data tab's own chunk, rather than in the first load's icon set). */
const InfoIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx={12} cy={12} r={10} />
    <line x1={12} y1={16} x2={12} y2={11} />
    <line x1={12} y1={8} x2={12.01} y2={8} />
  </svg>
);

export default function DataSidebarPanel({
  datasets,
  traces,
  parseError,
  loader,
  isBusy,
  onUploadFiles,
  onOpenCsvMapper,
  onPasteData,
  onToggleSignal,
  onAddAllFromDataset,
  onRemoveDataset,
  onLoadPreset,
  onSaveWorkspace,
  onLoadWorkspaceFile,
  onOpenDataTable,
  onShowDatasetInfo,
  join,
}: DataSidebarPanelProps) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const wsFileRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  // Read once on mount (localStorage); it applies to files opened from then on, not to those already open.
  const [precision, setPrecision] = useState<PrecisionSetting>(() => getPrecisionSetting());

  const isSignalPlotted = (dsId: string, chId: string) =>
    traces.some((tr) => tr.datasetId === dsId && tr.channelId === chId);

  const query = searchQuery.trim().toLowerCase();

  const filteredDatasets = useMemo(() => {
    if (!query) return datasets;
    return datasets
      .map((ds) => ({
        ds,
        channels: ds.channels.filter(
          (ch) =>
            ch.name.toLowerCase().includes(query) ||
            ch.unit.toLowerCase().includes(query) ||
            ds.runLabel.toLowerCase().includes(query)
        ),
      }))
      .filter((entry) => entry.channels.length > 0);
  }, [datasets, query]);

  return (
    <div className={styles.sidebarTabBody} data-testid="plotter-data-panel">
      {/* Compact Dropzone & Import Actions */}
      <div
        className={`${styles.dropzone} ${dragActive ? styles.dropzoneActive : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) onUploadFiles(e.dataTransfer.files);
        }}
      >
        <p className={styles.dropHint}>{t('plotter.data.dropHint')}</p>
        <div className={styles.dropActions}>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
            disabled={isBusy}
            onClick={() => fileRef.current?.click()}
          >
            <IconUpload size={13} />
            {isBusy ? t('plotter.data.opening') : t('plotter.data.browse')}
          </button>
          <button
            type="button"
            className={styles.toolBtn}
            onClick={() => setShowPaste((v) => !v)}
          >
            <IconPaste size={13} />
            {t('plotter.data.paste')}
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".csv,.tsv,.txt,.raw,.log,.vcd,.npy,.npz,.wav,.bxm,.bin,.fxm,.flt,.tiq,.siq,.siqh,.siqd,.r3f,.r3h,.r3a,.wfm,.isf,.trc,.mat,.h5,.hdf5,.tdms,.parquet,.json,.s1p,.s2p,.s3p,.s4p,.s5p,.s6p,.s7p,.s8p,.s9p,.s10p,.s12p,.s16p,.s24p,.s32p,.ts"
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files?.length) onUploadFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {showPaste && (
        <div className={styles.pasteBox} style={{ marginTop: 0 }}>
          <textarea
            className={styles.pasteArea}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={t('plotter.data.pastePlaceholder')}
          />
          <div className={styles.dropActions} style={{ justifyContent: 'flex-start' }}>
            <button
              type="button"
              className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
              onClick={() => {
                if (pasteText.trim()) {
                  onPasteData(pasteText);
                  setPasteText('');
                  setShowPaste(false);
                }
              }}
            >
              {t('plotter.data.pasteApply')}
            </button>
            <button
              type="button"
              className={styles.toolBtn}
              disabled={!pasteText.trim()}
              onClick={() => {
                if (pasteText.trim()) {
                  onOpenCsvMapper(pasteText, 'pasted_table.csv');
                  setPasteText('');
                  setShowPaste(false);
                }
              }}
            >
              {t('plotter.csv.mapCols')}
            </button>
            <button type="button" className={styles.toolBtn} onClick={() => setShowPaste(false)}>
              {t('plotter.data.pasteCancel')}
            </button>
          </div>
        </div>
      )}

      {parseError && <div className={styles.errorBanner}>{parseError}</div>}

      {/* Quick Preset & Session Bar */}
      <div className={styles.sidebarSectionRow}>
        <PlSelect
          ariaLabel={t('plotter.data.quickPreset')}
          testId="quick-preset-select"
          value={"" as string}
          placeholder={t('plotter.data.quickPreset')}
          onChange={(v) => { if (v) onLoadPreset(v); }}
          options={PLOTTER_PRESETS.map((p) => [p.id, t(p.titleKey as Parameters<typeof t>[0])] as const)}
        />
        <button
          type="button"
          className={styles.iconBtn}
          title={t('plotter.ws.saveSession')}
          aria-label={t('plotter.ws.saveSession')}
          onClick={onSaveWorkspace}
        >
          <IconSave size={14} />
        </button>
        <button
          type="button"
          className={styles.iconBtn}
          title={t('plotter.ws.loadSession')}
          aria-label={t('plotter.ws.loadSession')}
          onClick={() => wsFileRef.current?.click()}
        >
          <IconFolderOpen size={14} />
        </button>
        {join && join.n >= 2 && (
          <button type="button" className={styles.toolBtn} data-testid="plotter-sweep-join" title={t('plotter.sweep.joinTip', { n: join.n })} onClick={join.run}>
            {t('plotter.sweep.join')}
          </button>
        )}
        {onOpenDataTable && (
          <button
            type="button"
            className={styles.iconBtn}
            title={t('plotter.studio.dataTable')}
            aria-label={t('plotter.studio.dataTable')}
            data-testid="plotter-open-data-table"
            onClick={onOpenDataTable}
          >
            <Table size={14} />
          </button>
        )}
        <input
          ref={wsFileRef}
          type="file"
          accept=".json,.ysplot.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onLoadWorkspaceFile(f);
            e.target.value = '';
          }}
        />
      </div>

      {/* Sample precision (D9): applies when a file is read */}
      <label className={styles.sidebarSectionRow} title={t('plotter.precision.hint')}>
        <span style={{ fontSize: '0.75rem', color: 'var(--pl-ink-2)', whiteSpace: 'nowrap' }}>{t('plotter.precision.label')}</span>
        <PlSelect
          testId="plotter-precision-select"
          ariaLabel={t('plotter.precision.label')}
          value={precision}
          onChange={(next) => {
            setPrecision(next);
            setPrecisionSetting(next);
            loader.precisionChanged(next);
          }}
          options={PRECISION_SETTINGS.map((p) => [p, t(`plotter.precision.${p}` as Parameters<typeof t>[0])] as const)}
        />
      </label>
      <div style={{ fontSize: '0.7rem', color: 'var(--pl-ink-3)', margin: '-0.2rem 0 0.35rem' }} data-testid="plotter-precision-hint">
        {t('plotter.precision.hint')}
      </div>
      <RereadOfferNote loader={loader} />

      {/* Channel Search Filter */}
      <div className={styles.searchWrap}>
        <IconSearch size={13} style={{ color: 'var(--pl-ink-3)', flexShrink: 0 }} />
        <input
          type="search"
          aria-label={t('plotter.data.searchChannels')}
          data-testid="channel-search-input"
          className={styles.searchInput}
          placeholder={t('plotter.data.searchChannels')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Loaded Runs & Channels */}
      <div className={styles.runList} style={{ maxHeight: 'none', flex: '1 1 auto' }}>
        {/* O3b: the dataset being read (a file, the last session, a workspace file) at the top of the list. */}
        <WaitBusy kind="load restore workspaceOpen" testId="plotter-data-loading" />
        {filteredDatasets.map((entry) => {
          const ds = 'ds' in entry ? entry.ds : entry;
          const channels = 'channels' in entry ? entry.channels : ds.channels;
          return (
            <div
              key={ds.id}
              className={styles.runBlock}
              data-dataset-id={ds.id}
              onContextMenu={
                onShowDatasetInfo
                  ? (e) => {
                      e.preventDefault();
                      onShowDatasetInfo(ds.id);
                    }
                  : undefined
              }
            >
              <div className={styles.runHeader}>
                <div style={{ minWidth: 0 }}>
                  <div className={styles.runName} title={ds.name}>
                    {ds.runLabel}
                  </div>
                  <div className={styles.runMeta}>
                    {shellLength(ds).toLocaleString()} pts &middot; {ds.source.format.toUpperCase()} &middot;{' '}
                    <span data-testid="dataset-precision">{t(ds.precision === 'f32' ? 'plotter.precision.f32short' : 'plotter.precision.f64short')}</span>
                    {ds.maxError > 0 && (
                      <span data-testid="dataset-max-error" title={t('plotter.precision.maxErrorHint')}>
                        {' '}&middot; {t('plotter.precision.maxError', { err: ds.maxError.toPrecision(2), unit: ds.xUnit })}
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.15rem', flexShrink: 0 }}>
                  {ds.warnings.length > 0 && (
                    <span
                      className={styles.warningBadge}
                      title={ds.warnings.join('\n')}
                      aria-label={`Parser warnings: ${ds.warnings.join('; ')}`}
                    >
                      <IconAlertTriangle size={12} />
                      {ds.warnings.length}
                    </span>
                  )}
                  {onShowDatasetInfo && (
                    <button
                      type="button"
                      className={styles.iconBtn}
                      data-testid="dataset-info"
                      title={t('plotter.info.openFor', { name: ds.runLabel })}
                      aria-label={t('plotter.info.openFor', { name: ds.runLabel })}
                      onClick={() => onShowDatasetInfo(ds.id)}
                    >
                      <InfoIcon />
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.iconBtn}
                    title={t('plotter.data.addAll')}
                    aria-label={`${t('plotter.data.addAll')} (${ds.runLabel})`}
                    onClick={() => onAddAllFromDataset(ds)}
                  >
                    <IconPlus size={14} />
                  </button>
                  {datasets.length > 1 && (
                    <button
                      type="button"
                      className={styles.iconBtn}
                      title="Remove run"
                      aria-label={`Remove ${ds.runLabel}`}
                      onClick={() => onRemoveDataset(ds.id)}
                    >
                      <IconTrash size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div className={styles.signalChips}>
                {channels.map((ch) => {
                  const active = isSignalPlotted(ds.id, ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      className={`${styles.signalChip} ${active ? styles.signalChipActive : ''}`}
                      onClick={() => onToggleSignal(ds, ch)}
                      title={`${ch.name}${ch.unit ? ` [${ch.unit}]` : ''}`}
                    >
                      <span>{ch.name}</span>
                      {ch.unit && <span style={{ opacity: 0.65 }}>{ch.unit}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
