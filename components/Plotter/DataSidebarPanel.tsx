import { Table } from './StudioIcons';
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
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import { TraceConfig } from '../../lib/plotter/types';
import { WaveformChannel, WaveformDataset } from '../../lib/waveforms/types';
import styles from '../../styles/Plotter.module.css';

interface DataSidebarPanelProps {
  datasets: WaveformDataset[];
  traces: TraceConfig[];
  parseError: string | null;
  isBusy: boolean;
  onUploadFiles: (files: FileList | File[]) => void;
  onOpenCsvMapper: (rawText: string, filename: string) => void;
  onPasteData: (text: string) => void;
  onToggleSignal: (ds: WaveformDataset, ch: WaveformChannel) => void;
  onAddAllFromDataset: (ds: WaveformDataset) => void;
  onRemoveDataset: (datasetId: string) => void;
  onLoadPreset: (presetId: string) => void;
  onSaveWorkspace: () => void;
  onLoadWorkspaceFile: (file: File) => void;
  onOpenDataTable?: () => void;
}

export default function DataSidebarPanel({
  datasets,
  traces,
  parseError,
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
}: DataSidebarPanelProps) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const wsFileRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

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
            {isBusy ? t('plotter.export.working') : t('plotter.data.browse')}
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
          accept=".csv,.tsv,.txt,.raw,.vcd,.npy,.npz,.wav,.json,.s1p,.s2p,.s3p,.s4p,.s5p,.s6p,.s7p,.s8p"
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
        <select
          aria-label={t('plotter.data.quickPreset')}
          data-testid="quick-preset-select"
          className={styles.select}
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              onLoadPreset(e.target.value);
              e.target.value = '';
            }
          }}
        >
          <option value="" disabled>
            {t('plotter.data.quickPreset')}
          </option>
          {PLOTTER_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {t(p.titleKey as Parameters<typeof t>[0])}
            </option>
          ))}
        </select>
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

      {/* Channel Search Filter */}
      <div className={styles.searchWrap}>
        <IconSearch size={13} style={{ color: 'var(--ds-ink-3)', flexShrink: 0 }} />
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
        {filteredDatasets.map((entry) => {
          const ds = 'ds' in entry ? entry.ds : entry;
          const channels = 'channels' in entry ? entry.channels : ds.channels;
          return (
            <div key={ds.id} className={styles.runBlock}>
              <div className={styles.runHeader}>
                <div style={{ minWidth: 0 }}>
                  <div className={styles.runName} title={ds.name}>
                    {ds.runLabel}
                  </div>
                  <div className={styles.runMeta}>
                    {ds.x.length.toLocaleString()} pts &middot; {ds.format.toUpperCase()}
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
