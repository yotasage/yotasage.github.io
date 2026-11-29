import { useRef, useState } from 'react';
import {
  IconChevronDown as ChevronDown,
  IconChevronUp as ChevronUp,
  IconPaste as ClipboardPaste,
  IconPlus as Plus,
  IconTrash as Trash2,
  IconUpload as FileUp,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { WaveformChannel, WaveformDataset } from '../../lib/waveforms/types';
import { TraceConfig } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface TopDataBarProps {
  datasets: WaveformDataset[];
  traces: TraceConfig[];
  parseError: string | null;
  onUploadFiles: (files: FileList | File[]) => void;
  onPasteData: (text: string) => void;
  onToggleSignal: (ds: WaveformDataset, ch: WaveformChannel) => void;
  onAddAllFromDataset: (ds: WaveformDataset) => void;
  onRemoveDataset: (datasetId: string) => void;
  onResetPreset: () => void;
}

export default function TopDataBar({
  datasets,
  traces,
  parseError,
  onUploadFiles,
  onPasteData,
  onToggleSignal,
  onAddAllFromDataset,
  onRemoveDataset,
  onResetPreset,
}: TopDataBarProps) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const isSignalPlotted = (dsId: string, chId: string) =>
    traces.some((tr) => tr.datasetId === dsId && tr.channelId === chId);

  const totalSignals = datasets.reduce((sum, d) => sum + d.channels.length, 0);

  return (
    <section className={`${styles.card} ${styles.topDataBar}`} data-testid="plotter-top-data-bar">
      <div className={styles.topDataHeader}>
        <button
          type="button"
          className={styles.collapseHeaderBtn}
          aria-expanded={!collapsed}
          data-testid="toggle-top-data-bar"
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          <span className={styles.cardTitle}>
            {t('plotter.data.title')} &middot; {t('plotter.data.runsTitle')} ({datasets.length})
          </span>
          <span className={styles.runMeta}>
            {totalSignals} ch &middot; {traces.length} plotted
          </span>
        </button>

        <div className={styles.toolbarGroup}>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
            onClick={() => fileRef.current?.click()}
          >
            <FileUp size={13} />
            {t('plotter.data.browse')}
          </button>
          <button
            type="button"
            className={styles.toolBtn}
            onClick={() => {
              setCollapsed(false);
              setShowPaste((v) => !v);
            }}
          >
            <ClipboardPaste size={13} />
            {t('plotter.data.paste')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={onResetPreset}>
            {t('plotter.data.clearRuns')}
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".csv,.tsv,.txt,.raw,.vcd,.npy,.wav,.json,.s1p,.s2p"
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files?.length) onUploadFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {!collapsed && (
        <div className={styles.topDataBody}>
          <div className={styles.topDataGrid}>
            {/* Data & signals dropzone */}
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
              <div className={styles.fieldLabel} style={{ marginBottom: '0.25rem' }}>
                {t('plotter.data.title')}
              </div>
              <p className={styles.dropHint} style={{ marginBottom: 0 }}>
                {t('plotter.data.dropHint')}
              </p>
            </div>

            {/* Loaded runs horizontally */}
            <div className={styles.horizontalRuns} aria-label={t('plotter.data.runsTitle')}>
              {datasets.map((ds) => (
                <div key={ds.id} className={`${styles.runBlock} ${styles.runBlockHorizontal}`}>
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
                      <button
                        type="button"
                        className={styles.iconBtn}
                        title={t('plotter.data.addAll')}
                        onClick={() => onAddAllFromDataset(ds)}
                      >
                        <Plus size={14} />
                      </button>
                      {datasets.length > 1 && (
                        <button
                          type="button"
                          className={styles.iconBtn}
                          title="Remove run"
                          onClick={() => onRemoveDataset(ds.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className={styles.signalChips}>
                    {ds.channels.map((ch) => {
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
              ))}
            </div>
          </div>

          {showPaste && (
            <div className={styles.pasteBox}>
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
                <button type="button" className={styles.toolBtn} onClick={() => setShowPaste(false)}>
                  {t('plotter.data.pasteCancel')}
                </button>
              </div>
            </div>
          )}

          {parseError && <div className={styles.errorBanner}>{parseError}</div>}
        </div>
      )}
    </section>
  );
}
