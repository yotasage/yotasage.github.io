import { useRef, useState } from 'react';
import {
  IconEye as Eye,
  IconEyeOff as EyeOff,
  IconUpload as FileUp,
  IconPlus as Plus,
  IconTrash as Trash2,
  IconPaste as ClipboardPaste,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { WaveformChannel, WaveformDataset } from '../../lib/waveforms/types';
import { LineStyle, MarkerShape, TraceConfig } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface DataAndTracesPanelProps {
  datasets: WaveformDataset[];
  traces: TraceConfig[];
  selectedTraceId: string | null;
  parseError: string | null;
  onSelectTrace: (id: string) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onPasteData: (text: string) => void;
  onToggleSignal: (ds: WaveformDataset, ch: WaveformChannel) => void;
  onAddAllFromDataset: (ds: WaveformDataset) => void;
  onRemoveDataset: (datasetId: string) => void;
  onUpdateTrace: (id: string, patch: Partial<TraceConfig>) => void;
  onRemoveTrace: (id: string) => void;
  onResetPreset: () => void;
}

export default function DataAndTracesPanel({
  datasets,
  traces,
  selectedTraceId,
  parseError,
  onSelectTrace,
  onUploadFiles,
  onPasteData,
  onToggleSignal,
  onAddAllFromDataset,
  onRemoveDataset,
  onUpdateTrace,
  onRemoveTrace,
  onResetPreset,
}: DataAndTracesPanelProps) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const selectedTrace = traces.find((tr) => tr.id === selectedTraceId) ?? traces[0] ?? null;

  const isSignalPlotted = (dsId: string, chId: string) =>
    traces.some((tr) => tr.datasetId === dsId && tr.channelId === chId);

  const selectedIsDigital = (() => {
    if (!selectedTrace) return false;
    const ds = datasets.find((d) => d.id === selectedTrace.datasetId);
    const ch = ds?.channels.find((c) => c.id === selectedTrace.channelId);
    return ch?.kind === 'digital' && (ch.digital?.width ?? 1) > 1;
  })();

  return (
    <aside className={styles.sidebar}>
      {/* File Import Card */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>{t('plotter.data.title')}</h2>
          <button type="button" className={styles.toolBtn} onClick={onResetPreset}>
            {t('plotter.data.clearRuns')}
          </button>
        </div>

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
              onClick={() => fileRef.current?.click()}
            >
              <FileUp size={13} />
              {t('plotter.data.browse')}
            </button>
            <button
              type="button"
              className={styles.toolBtn}
              onClick={() => setShowPaste((v) => !v)}
            >
              <ClipboardPaste size={13} />
              {t('plotter.data.paste')}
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

        {showPaste && (
          <div className={styles.pasteBox}>
            <textarea
              className={styles.pasteArea}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={t('plotter.data.pastePlaceholder')}
            />
            <div className={styles.dropActions}>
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
      </section>

      {/* Loaded Runs & Signals */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>
            {t('plotter.data.runsTitle')} ({datasets.length})
          </h2>
        </div>

        <div className={styles.runList}>
          {datasets.map((ds) => (
            <div key={ds.id} className={styles.runBlock}>
              <div className={styles.runHeader}>
                <div style={{ minWidth: 0 }}>
                  <div className={styles.runName} title={ds.name}>
                    {ds.runLabel}
                  </div>
                  <div className={styles.runMeta}>
                    {ds.x.length.toLocaleString()} pts · {ds.format.toUpperCase()}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.2rem' }}>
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
      </section>

      {/* Plotted Traces & Inspector */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>
            {t('plotter.data.activeTraces')} ({traces.length})
          </h2>
        </div>

        {traces.length === 0 ? (
          <p className={styles.dropHint}>{t('plotter.data.noTraces')}</p>
        ) : (
          <div className={styles.traceList}>
            {traces.map((tr) => (
              <div
                key={tr.id}
                className={`${styles.traceRow} ${selectedTrace?.id === tr.id ? styles.traceRowSelected : ''}`}
                onClick={() => onSelectTrace(tr.id)}
              >
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Toggle visibility"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTrace(tr.id, { visible: !tr.visible });
                  }}
                >
                  {tr.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <span
                  className={styles.traceSwatch}
                  style={{ background: tr.color, opacity: tr.visible ? 1 : 0.35 }}
                />
                <span className={styles.traceLabel} title={tr.label}>
                  {tr.label}
                </span>
                <span className={styles.traceAxisTag}>
                  {tr.yAxis === 'right' ? 'Y2' : 'Y1'}
                </span>
              </div>
            ))}
          </div>
        )}

        {selectedTrace && (
          <div className={styles.inspectorGrid}>
            <div className={`${styles.field} ${styles.fieldFull}`}>
              <label className={styles.fieldLabel}>{t('plotter.data.label')}</label>
              <input
                type="text"
                className={styles.input}
                value={selectedTrace.label}
                onChange={(e) => onUpdateTrace(selectedTrace.id, { label: e.target.value })}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.data.color')}</label>
              <input
                type="color"
                className={styles.input}
                style={{ padding: '0.15rem', height: '30px' }}
                value={selectedTrace.color}
                onChange={(e) => onUpdateTrace(selectedTrace.id, { color: e.target.value })}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>
                {t('plotter.data.width')} ({selectedTrace.lineWidth.toFixed(1)}px)
              </label>
              <input
                type="range"
                min={0.8}
                max={4.5}
                step={0.1}
                value={selectedTrace.lineWidth}
                onChange={(e) => onUpdateTrace(selectedTrace.id, { lineWidth: Number(e.target.value) })}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.data.style')}</label>
              <select
                className={styles.select}
                value={selectedTrace.lineStyle}
                onChange={(e) =>
                  onUpdateTrace(selectedTrace.id, { lineStyle: e.target.value as LineStyle })
                }
              >
                <option value="solid">Solid —</option>
                <option value="dashed">Dashed --</option>
                <option value="dotted">Dotted ···</option>
                <option value="dashdot">Dash-dot -·-</option>
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.data.marker')}</label>
              <select
                className={styles.select}
                value={selectedTrace.marker}
                onChange={(e) =>
                  onUpdateTrace(selectedTrace.id, { marker: e.target.value as MarkerShape })
                }
              >
                <option value="none">None</option>
                <option value="circle">Circle ●</option>
                <option value="square">Square ■</option>
                <option value="triangle">Triangle ▲</option>
                <option value="diamond">Diamond ◆</option>
                <option value="cross">Cross ×</option>
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.data.yAxis')}</label>
              <select
                className={styles.select}
                value={selectedTrace.yAxis}
                onChange={(e) =>
                  onUpdateTrace(selectedTrace.id, { yAxis: e.target.value as 'left' | 'right' })
                }
              >
                <option value="left">{t('plotter.data.yLeft')}</option>
                <option value="right">{t('plotter.data.yRight')}</option>
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.data.subplot')}</label>
              <select
                className={styles.select}
                value={selectedTrace.subplot}
                onChange={(e) => onUpdateTrace(selectedTrace.id, { subplot: Number(e.target.value) })}
              >
                <option value={0}>Lane 1</option>
                <option value={1}>Lane 2</option>
                <option value={2}>Lane 3</option>
                <option value={3}>Lane 4</option>
              </select>
            </div>

            {selectedIsDigital && (
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <label className={styles.fieldLabel}>{t('plotter.data.radix')}</label>
                <select
                  className={styles.select}
                  value={selectedTrace.radix ?? 'hex'}
                  onChange={(e) =>
                    onUpdateTrace(selectedTrace.id, {
                      radix: e.target.value as 'hex' | 'dec' | 'bin',
                    })
                  }
                >
                  <option value="hex">Hex (0xFF)</option>
                  <option value="dec">Decimal (255)</option>
                  <option value="bin">Binary (0b11111111)</option>
                </select>
              </div>
            )}

            <div className={`${styles.field} ${styles.fieldFull}`}>
              <button
                type="button"
                className={styles.toolBtn}
                onClick={() => onRemoveTrace(selectedTrace.id)}
              >
                <Trash2 size={13} />
                {t('plotter.data.removeTrace')}
              </button>
            </div>
          </div>
        )}
      </section>
    </aside>
  );
}
