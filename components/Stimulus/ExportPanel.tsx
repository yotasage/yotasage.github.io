// Export panel for SPICE PWL, CSV, NumPy .npy, and uncompressed WAV — supporting
// both single-stream ("as is") export and parallel per-bit DAC stream splitting.
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { extractBitStreams } from '../../lib/stimulus/bitstream';
import {
  estimateBitSplitNpyBytes,
  estimateNpyBytes,
  estimateWavBytes,
  exportBitSplitCsv,
  exportBitSplitNpy,
  exportBitSplitSpicePwl,
  exportCsv,
  exportNpy,
  exportSingleBitCsv,
  exportSingleBitNpy,
  exportSingleBitSpicePwl,
  exportSpicePwl,
  exportWav,
  formatByteSize,
  resolveWavSampleRate,
} from '../../lib/stimulus/export';
import { resolveToneFreqHz } from '../../lib/stimulus/generate';
import type {
  BitStreamOptions,
  CsvExportOptions,
  ExportFormatId,
  GeneratedStimulus,
  NpyExportOptions,
  SpiceExportOptions,
  StimulusConfig,
  StreamExportMode,
  WavExportOptions,
} from '../../lib/stimulus/types';
import { useI18n } from '../../lib/ui/i18n';
import PillTabs, { type PillTabItem } from '../UI/PillTabs';
import BitStreamControls from './BitStreamControls';
import styles from '../../styles/Stimulus.module.css';

export interface ExportPanelProps {
  config: StimulusConfig;
  generated: GeneratedStimulus;
  spiceOptions: SpiceExportOptions;
  csvOptions: CsvExportOptions;
  npyOptions: NpyExportOptions;
  wavOptions: WavExportOptions;
  bitOptions: BitStreamOptions;
  onSpiceChange: (next: SpiceExportOptions) => void;
  onCsvChange: (next: CsvExportOptions) => void;
  onNpyChange: (next: NpyExportOptions) => void;
  onWavChange: (next: WavExportOptions) => void;
  onBitOptionsChange: (next: BitStreamOptions) => void;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ExportPanel({
  config,
  generated,
  spiceOptions,
  csvOptions,
  npyOptions,
  wavOptions,
  bitOptions,
  onSpiceChange,
  onCsvChange,
  onNpyChange,
  onWavChange,
  onBitOptionsChange,
}: ExportPanelProps) {
  const { t } = useI18n();
  const [format, setFormat] = useState<ExportFormatId>('spice');
  const [copied, setCopied] = useState(false);

  const isBitSplit = format !== 'wav' && bitOptions.mode === 'bit-split';
  const isNpyInt = npyOptions.dtype === 'i4' || npyOptions.dtype === 'i2' || npyOptions.dtype === 'u1';

  const formatTabs: readonly PillTabItem<ExportFormatId>[] = [
    { id: 'spice', label: t('stim.exp.tabSpice') },
    { id: 'csv', label: t('stim.exp.tabCsv') },
    { id: 'npy', label: t('stim.exp.tabNpy') },
    { id: 'wav', label: t('stim.exp.tabWav') },
  ];

  const extractedPreview = useMemo(
    () => extractBitStreams(generated.values, bitOptions),
    [generated.values, bitOptions],
  );

  const streamModeTabs: readonly PillTabItem<StreamExportMode>[] = [
    { id: 'single', label: t('stim.exp.streamSingle') },
    { id: 'bit-split', label: t('stim.exp.streamBitSplit', { bits: extractedPreview.bitWidth }) },
  ];

  const baseName = `stimulus_${config.kind}_${generated.stats.nSamples}pts`;

  const spicePreview = useMemo(
    () => exportSpicePwl(generated, spiceOptions, 14),
    [generated, spiceOptions],
  );

  const spiceBitPreview = useMemo(
    () => (isBitSplit && format === 'spice' ? exportBitSplitSpicePwl(generated, spiceOptions, bitOptions, 4) : null),
    [isBitSplit, format, generated, spiceOptions, bitOptions],
  );

  const csvPreview = useMemo(
    () => exportCsv(generated, config, csvOptions, 14),
    [generated, config, csvOptions],
  );

  const csvBitPreview = useMemo(
    () => (isBitSplit && format === 'csv' ? exportBitSplitCsv(generated, config, csvOptions, bitOptions, 12) : null),
    [isBitSplit, format, generated, config, csvOptions, bitOptions],
  );

  const npySize = isBitSplit
    ? estimateBitSplitNpyBytes(generated.stats.nSamples, extractedPreview.bitWidth, npyOptions, bitOptions)
    : estimateNpyBytes(generated.stats.nSamples, npyOptions);

  const wavRateInfo = resolveWavSampleRate(generated.stats.fs, wavOptions.overrideSampleRateHz);
  const wavSize = estimateWavBytes(generated.stats.nSamples, wavOptions.bitDepth);

  const wavClipEstimate = useMemo(() => {
    if (format !== 'wav' || wavOptions.scaling !== 'fullscale') return 0;
    const peak = wavOptions.fullScalePeakV > 0 ? wavOptions.fullScalePeakV : 1;
    let clipped = 0;
    for (let i = 0; i < generated.values.length; i++) {
      if (Math.abs(generated.values[i]) > peak) clipped++;
    }
    return clipped;
  }, [format, wavOptions.scaling, wavOptions.fullScalePeakV, generated.values]);

  const usageSnippet = useMemo(() => {
    if (format === 'spice') {
      if (isBitSplit) {
        const names = extractedPreview.channels.map((c) => c.name).join(', ');
        return `.include "${baseName}_${extractedPreview.bitWidth}bit.cir"\n* Drives parallel DAC nodes: ${names} (Vlow=${bitOptions.vLow}V, Vhigh=${bitOptions.vHigh}V)`;
      }
      const src = (spiceOptions.sourceName.trim() || 'Vstim').replace(/\s+/g, '_');
      const pos = (spiceOptions.posNode.trim() || 'in').replace(/\s+/g, '_');
      const neg = (spiceOptions.negNode.trim() || '0').replace(/\s+/g, '_');
      return `${src} ${pos} ${neg} PWL file="${baseName}.pwl"`;
    }
    if (format === 'npy') {
      if (isBitSplit) {
        const cols = extractedPreview.channels.map((c) => c.name).join(', ');
        return `import numpy as np\nbits = np.load("${baseName}_${extractedPreview.bitWidth}bit.npy")  # shape (${generated.stats.nSamples}, ${extractedPreview.bitWidth})\n# Columns: [${cols}]`;
      }
      if (!isNpyInt && npyOptions.layout === '2d') {
        return `import numpy as np\ndata = np.load("${baseName}.npy")  # shape (${generated.stats.nSamples}, 2)\ntime_s, values_v = data[:, 0], data[:, 1]`;
      }
      const varName = generated.stats.isInteger ? 'codes' : 'values_v';
      return `import numpy as np\n${varName} = np.load("${baseName}.npy")  # shape (${generated.stats.nSamples},)\nfs = ${generated.stats.fs}`;
    }
    if (format === 'wav') {
      return `from scipy.io import wavfile\nfs, samples = wavfile.read("${baseName}.wav")  # ${wavOptions.bitDepth}-bit, ${wavRateInfo.sampleRate} Hz`;
    }
    const delim = csvOptions.delimiter === '\t' ? '\\t' : csvOptions.delimiter;
    return `import numpy as np\ndata = np.loadtxt("${baseName}.csv", delimiter="${delim}", comments="#", skiprows=${csvOptions.includeHeader ? 1 : 0})`;
  }, [
    format,
    isBitSplit,
    isNpyInt,
    spiceOptions,
    npyOptions,
    wavOptions,
    wavRateInfo.sampleRate,
    csvOptions,
    bitOptions.vLow,
    bitOptions.vHigh,
    extractedPreview.bitWidth,
    extractedPreview.channels,
    baseName,
    generated.stats,
  ]);

  function handleDownload() {
    if (format === 'spice') {
      if (isBitSplit) {
        const full = exportBitSplitSpicePwl(generated, spiceOptions, bitOptions);
        triggerBlobDownload(
          new Blob([full.text], { type: 'text/plain;charset=utf-8' }),
          `${baseName}_${full.extracted.bitWidth}bit.cir`,
        );
        return;
      }
      const full = exportSpicePwl(generated, spiceOptions);
      const ext = spiceOptions.style === 'file' ? 'pwl' : 'cir';
      triggerBlobDownload(new Blob([full.text], { type: 'text/plain;charset=utf-8' }), `${baseName}.${ext}`);
      return;
    }
    if (format === 'csv') {
      const ext = csvOptions.delimiter === '\t' ? 'tsv' : 'csv';
      if (isBitSplit) {
        const full = exportBitSplitCsv(generated, config, csvOptions, bitOptions);
        triggerBlobDownload(
          new Blob([full.text], { type: 'text/csv;charset=utf-8' }),
          `${baseName}_${full.extracted.bitWidth}bit.${ext}`,
        );
        return;
      }
      const text = exportCsv(generated, config, csvOptions);
      triggerBlobDownload(new Blob([text], { type: 'text/csv;charset=utf-8' }), `${baseName}.${ext}`);
      return;
    }
    if (format === 'npy') {
      if (isBitSplit) {
        const full = exportBitSplitNpy(generated, npyOptions, bitOptions);
        triggerBlobDownload(
          new Blob([full.bytes.slice().buffer], { type: 'application/octet-stream' }),
          `${baseName}_${full.extracted.bitWidth}bit.npy`,
        );
        return;
      }
      const bytes = exportNpy(generated, npyOptions);
      triggerBlobDownload(
        new Blob([bytes.slice().buffer], { type: 'application/octet-stream' }),
        `${baseName}.npy`,
      );
      return;
    }
    const wav = exportWav(generated, wavOptions);
    triggerBlobDownload(new Blob([wav.bytes.slice().buffer], { type: 'audio/wav' }), `${baseName}.wav`);
  }

  function handleDownloadSingleBit(bitIndex: number) {
    if (format === 'spice') {
      const single = exportSingleBitSpicePwl(generated, bitIndex, spiceOptions, bitOptions);
      const ext = spiceOptions.style === 'file' ? 'pwl' : 'cir';
      triggerBlobDownload(
        new Blob([single.text], { type: 'text/plain;charset=utf-8' }),
        `${baseName}_${single.name}.${ext}`,
      );
      return;
    }
    if (format === 'csv') {
      const single = exportSingleBitCsv(generated, config, bitIndex, csvOptions, bitOptions);
      const ext = csvOptions.delimiter === '\t' ? 'tsv' : 'csv';
      triggerBlobDownload(
        new Blob([single.text], { type: 'text/csv;charset=utf-8' }),
        `${baseName}_${single.name}.${ext}`,
      );
      return;
    }
    if (format === 'npy') {
      const single = exportSingleBitNpy(generated, bitIndex, npyOptions, bitOptions);
      triggerBlobDownload(
        new Blob([single.bytes.slice().buffer], { type: 'application/octet-stream' }),
        `${baseName}_${single.name}.npy`,
      );
    }
  }

  async function handleCopy() {
    let textToCopy = usageSnippet;
    if (format === 'spice') {
      textToCopy = isBitSplit
        ? exportBitSplitSpicePwl(generated, spiceOptions, bitOptions).text
        : exportSpicePwl(generated, spiceOptions).text;
    } else if (format === 'csv') {
      textToCopy = isBitSplit
        ? exportBitSplitCsv(generated, config, csvOptions, bitOptions).text
        : exportCsv(generated, config, csvOptions);
    }
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  // Primary tone parameters for cross-tool links to /simsetup/main and /fft/main
  const activeTone = config.multitone.tones.find((x) => x.enabled) ?? config.multitone.tones[0];
  const primaryF0 =
    config.kind === 'multitone' && activeTone
      ? resolveToneFreqHz(activeTone, config.fs, config.nSamples, config.multitone.coherentSnap)
      : config.kind === 'prbs'
        ? config.prbs.bitRateHz / 2
        : config.fs / Math.max(1, config.nSamples);

  const fftLink = `/fft/main?${new URLSearchParams({
    fs: String(config.fs),
    f0: String(primaryF0),
    n: String(config.nSamples),
  }).toString()}`;

  const downloadExt =
    format === 'spice'
      ? isBitSplit
        ? '.cir'
        : spiceOptions.style === 'file'
          ? '.pwl'
          : '.cir'
      : format === 'csv'
        ? csvOptions.delimiter === '\t'
          ? '.tsv'
          : '.csv'
        : format === 'npy'
          ? '.npy'
          : '.wav';

  const singleBitExt =
    format === 'spice'
      ? spiceOptions.style === 'file'
        ? '.pwl'
        : '.cir'
      : format === 'csv'
        ? csvOptions.delimiter === '\t'
          ? '.tsv'
          : '.csv'
        : '.npy';

  const npyDtypeLabel =
    isBitSplit
      ? bitOptions.outputUnits === 'volts'
        ? npyOptions.dtype === 'f4'
          ? '<f4'
          : '<f8'
        : '|u1'
      : npyOptions.dtype === 'u1'
        ? '|u1'
        : `<${npyOptions.dtype}`;

  const npyShapeLabel = isBitSplit
    ? `(${generated.stats.nSamples}, ${extractedPreview.bitWidth})`
    : !isNpyInt && npyOptions.layout === '2d'
      ? `(${generated.stats.nSamples}, 2)`
      : `(${generated.stats.nSamples},)`;

  const summaryText =
    format === 'spice'
      ? isBitSplit && spiceBitPreview
        ? t('stim.exp.bitSummary', {
            bits: spiceBitPreview.extracted.bitWidth,
            points: spiceBitPreview.totalPoints.toLocaleString('en-US'),
            size: formatByteSize(spiceBitPreview.totalPoints * 28),
          })
        : t('stim.exp.fileSummary', {
            points: spicePreview.pointCount.toLocaleString('en-US'),
            size: formatByteSize(spicePreview.pointCount * 28),
          })
      : format === 'csv'
        ? isBitSplit
          ? t('stim.exp.bitSummary', {
              bits: extractedPreview.bitWidth,
              points: generated.stats.nSamples.toLocaleString('en-US'),
              size: formatByteSize(
                generated.stats.nSamples *
                  ((csvOptions.includeTime ? 14 : 0) +
                    (bitOptions.includeCodeColumn ? 6 : 0) +
                    extractedPreview.bitWidth * (bitOptions.outputUnits === 'volts' ? 6 : 2)),
              ),
            })
          : t('stim.exp.fileSummary', {
              points: generated.stats.nSamples.toLocaleString('en-US'),
              size: formatByteSize(generated.stats.nSamples * (csvOptions.includeTime ? 26 : 14)),
            })
        : format === 'npy'
          ? t('stim.exp.npySummary', {
              shape: npyShapeLabel,
              dtype: npyDtypeLabel,
              size: formatByteSize(npySize),
            })
          : t('stim.exp.wavSummary', {
              bits: wavOptions.bitDepth,
              rate: wavRateInfo.sampleRate.toLocaleString('en-US'),
              size: formatByteSize(wavSize),
            });

  const previewText =
    format === 'spice'
      ? isBitSplit && spiceBitPreview
        ? spiceBitPreview.text
        : spicePreview.text
      : format === 'csv'
        ? isBitSplit && csvBitPreview
          ? csvBitPreview.text
          : csvPreview
        : usageSnippet;

  return (
    <section className={styles.card} aria-labelledby="stim-exp-title">
      <div className={styles.cardHeader}>
        <h2 id="stim-exp-title" className={styles.cardTitle}>
          {t('stim.exp.title')}
        </h2>
        <PillTabs<ExportFormatId>
          items={formatTabs}
          value={format}
          onChange={setFormat}
          ariaLabel={t('stim.exp.formatAria')}
          size="sm"
          idPrefix="stim-export-fmt"
        />
      </div>

      {/* Stream layout selector: Single stream ("as is") vs Split into parallel per-bit streams */}
      {format !== 'wav' && (
        <div className={styles.streamModeRow}>
          <PillTabs<StreamExportMode>
            items={streamModeTabs}
            value={bitOptions.mode}
            onChange={(mode) => onBitOptionsChange({ ...bitOptions, mode })}
            ariaLabel={t('stim.exp.streamModeAria')}
            size="sm"
            idPrefix="stim-stream-mode"
          />
          {generated.stats.isInteger && (
            <span className={[styles.statusBadge, styles.statusGood].join(' ')}>
              {t('stim.imp.intBadge', {
                bits: extractedPreview.bitWidth,
                min: Math.round(generated.stats.min),
                max: Math.round(generated.stats.max),
              })}
            </span>
          )}
        </div>
      )}

      {isBitSplit && (
        <BitStreamControls
          format={format}
          stats={generated.stats}
          bitOptions={bitOptions}
          extracted={extractedPreview}
          onChange={onBitOptionsChange}
        />
      )}

      {/* SPICE PWL options */}
      {format === 'spice' && (
        <div className={styles.exportGrid}>
          <label className={styles.field} htmlFor="exp-spice-style">
            <span className={styles.fieldLabel}>{t('stim.exp.spiceStyle')}</span>
            <select
              id="exp-spice-style"
              className={styles.select}
              value={spiceOptions.style}
              onChange={(e) =>
                onSpiceChange({
                  ...spiceOptions,
                  style: e.target.value as SpiceExportOptions['style'],
                })
              }
            >
              <option value="file">{t('stim.exp.spiceFile')}</option>
              <option value="inline">{t('stim.exp.spiceInline')}</option>
              <option value="repeat">{t('stim.exp.spiceRepeat')}</option>
            </select>
          </label>

          <label className={styles.field} htmlFor="exp-spice-notation">
            <span className={styles.fieldLabel}>{t('stim.exp.spiceNotation')}</span>
            <select
              id="exp-spice-notation"
              className={styles.select}
              value={spiceOptions.notation}
              onChange={(e) =>
                onSpiceChange({
                  ...spiceOptions,
                  notation: e.target.value as SpiceExportOptions['notation'],
                })
              }
            >
              <option value="sci">{t('stim.exp.spiceSci')}</option>
              <option value="spice">{t('stim.exp.spiceEng')}</option>
            </select>
          </label>

          <label className={styles.field} htmlFor="exp-spice-prec">
            <span className={styles.fieldLabel}>{t('stim.exp.spicePrecision')}</span>
            <input
              id="exp-spice-prec"
              type="number"
              min={4}
              max={14}
              className={styles.input}
              value={spiceOptions.precision}
              onChange={(e) => {
                const v = Math.round(Number(e.target.value));
                if (Number.isFinite(v) && v >= 4 && v <= 14) {
                  onSpiceChange({ ...spiceOptions, precision: v });
                }
              }}
            />
          </label>

          {!isBitSplit && spiceOptions.style !== 'file' && (
            <>
              <label className={styles.field} htmlFor="exp-spice-src">
                <span className={styles.fieldLabel}>{t('stim.exp.spiceSource')}</span>
                <input
                  id="exp-spice-src"
                  type="text"
                  className={styles.input}
                  value={spiceOptions.sourceName}
                  onChange={(e) => onSpiceChange({ ...spiceOptions, sourceName: e.target.value })}
                />
              </label>

              <label className={styles.field} htmlFor="exp-spice-pos">
                <span className={styles.fieldLabel}>{t('stim.exp.spicePos')}</span>
                <input
                  id="exp-spice-pos"
                  type="text"
                  className={styles.input}
                  value={spiceOptions.posNode}
                  onChange={(e) => onSpiceChange({ ...spiceOptions, posNode: e.target.value })}
                />
              </label>

              <label className={styles.field} htmlFor="exp-spice-neg">
                <span className={styles.fieldLabel}>{t('stim.exp.spiceNeg')}</span>
                <input
                  id="exp-spice-neg"
                  type="text"
                  className={styles.input}
                  value={spiceOptions.negNode}
                  onChange={(e) => onSpiceChange({ ...spiceOptions, negNode: e.target.value })}
                />
              </label>
            </>
          )}

          {isBitSplit && (
            <label className={styles.field} htmlFor="exp-spice-neg">
              <span className={styles.fieldLabel}>{t('stim.exp.spiceNeg')}</span>
              <input
                id="exp-spice-neg"
                type="text"
                className={styles.input}
                value={spiceOptions.negNode}
                onChange={(e) => onSpiceChange({ ...spiceOptions, negNode: e.target.value })}
              />
            </label>
          )}

          {!isBitSplit && generated.pwlCorners && (
            <label className={styles.checkLabel} style={{ gridColumn: '1 / -1' }}>
              <input
                type="checkbox"
                checked={spiceOptions.compactCorners}
                onChange={(e) => onSpiceChange({ ...spiceOptions, compactCorners: e.target.checked })}
              />
              <span>{t('stim.exp.spiceCompact', { n: generated.pwlCorners.time.length })}</span>
            </label>
          )}
        </div>
      )}

      {/* CSV options */}
      {format === 'csv' && (
        <div className={styles.exportGrid}>
          <label className={styles.field} htmlFor="exp-csv-cols">
            <span className={styles.fieldLabel}>{t('stim.exp.csvCols')}</span>
            <select
              id="exp-csv-cols"
              className={styles.select}
              value={csvOptions.includeTime ? 'both' : 'val'}
              onChange={(e) =>
                onCsvChange({ ...csvOptions, includeTime: e.target.value === 'both' })
              }
            >
              <option value="both">
                {generated.stats.isInteger ? t('stim.exp.csvTimeCode') : t('stim.exp.csvTimeVal')}
              </option>
              <option value="val">
                {generated.stats.isInteger ? t('stim.exp.csvCodeOnly') : t('stim.exp.csvValOnly')}
              </option>
            </select>
          </label>

          <label className={styles.field} htmlFor="exp-csv-delim">
            <span className={styles.fieldLabel}>{t('stim.exp.csvDelim')}</span>
            <select
              id="exp-csv-delim"
              className={styles.select}
              value={csvOptions.delimiter}
              onChange={(e) =>
                onCsvChange({
                  ...csvOptions,
                  delimiter: e.target.value as CsvExportOptions['delimiter'],
                })
              }
            >
              <option value=",">{t('stim.exp.csvComma')}</option>
              <option value=";">{t('stim.exp.csvSemi')}</option>
              <option value={'\t'}>{t('stim.exp.csvTab')}</option>
            </select>
          </label>

          <label className={styles.field} htmlFor="exp-csv-prec">
            <span className={styles.fieldLabel}>{t('stim.exp.spicePrecision')}</span>
            <input
              id="exp-csv-prec"
              type="number"
              min={4}
              max={15}
              className={styles.input}
              value={csvOptions.precision}
              onChange={(e) => {
                const v = Math.round(Number(e.target.value));
                if (Number.isFinite(v) && v >= 4 && v <= 15) {
                  onCsvChange({ ...csvOptions, precision: v });
                }
              }}
            />
          </label>

          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={csvOptions.includeHeader}
              onChange={(e) => onCsvChange({ ...csvOptions, includeHeader: e.target.checked })}
            />
            <span>{t('stim.exp.csvHeader')}</span>
          </label>

          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={csvOptions.includeMetadata}
              onChange={(e) => onCsvChange({ ...csvOptions, includeMetadata: e.target.checked })}
            />
            <span>{t('stim.exp.csvMeta')}</span>
          </label>
        </div>
      )}

      {/* NumPy .npy options */}
      {format === 'npy' && !isBitSplit && (
        <div className={styles.formGrid2} style={{ marginTop: 12 }}>
          <label className={styles.field} htmlFor="exp-npy-dtype">
            <span className={styles.fieldLabel}>{t('stim.exp.npyDtype')}</span>
            <select
              id="exp-npy-dtype"
              className={styles.select}
              value={npyOptions.dtype}
              onChange={(e) =>
                onNpyChange({ ...npyOptions, dtype: e.target.value as NpyExportOptions['dtype'] })
              }
            >
              <option value="f8">{t('stim.exp.npyF8')}</option>
              <option value="f4">{t('stim.exp.npyF4')}</option>
              <option value="i4">{t('stim.exp.npyI4')}</option>
              <option value="i2">{t('stim.exp.npyI2')}</option>
              <option value="u1">{t('stim.exp.npyU1')}</option>
            </select>
          </label>

          <label className={styles.field} htmlFor="exp-npy-layout">
            <span className={styles.fieldLabel}>{t('stim.exp.npyLayout')}</span>
            <select
              id="exp-npy-layout"
              className={styles.select}
              value={isNpyInt ? '1d' : npyOptions.layout}
              disabled={isNpyInt}
              onChange={(e) =>
                onNpyChange({ ...npyOptions, layout: e.target.value as NpyExportOptions['layout'] })
              }
            >
              <option value="1d">{t('stim.exp.npy1d')}</option>
              <option value="2d">{t('stim.exp.npy2d')}</option>
            </select>
          </label>
        </div>
      )}

      {format === 'npy' && isBitSplit && bitOptions.outputUnits === 'volts' && (
        <div className={styles.formGrid2} style={{ marginTop: 10 }}>
          <label className={styles.field} htmlFor="exp-npy-volt-dtype">
            <span className={styles.fieldLabel}>{t('stim.exp.npyDtype')}</span>
            <select
              id="exp-npy-volt-dtype"
              className={styles.select}
              value={npyOptions.dtype === 'f4' ? 'f4' : 'f8'}
              onChange={(e) =>
                onNpyChange({ ...npyOptions, dtype: e.target.value as NpyExportOptions['dtype'] })
              }
            >
              <option value="f8">{t('stim.exp.npyF8')}</option>
              <option value="f4">{t('stim.exp.npyF4')}</option>
            </select>
          </label>
        </div>
      )}

      {/* WAV options */}
      {format === 'wav' && (
        <div className={styles.exportGrid}>
          <label className={styles.field} htmlFor="exp-wav-bits">
            <span className={styles.fieldLabel}>{t('stim.exp.wavBits')}</span>
            <select
              id="exp-wav-bits"
              className={styles.select}
              value={wavOptions.bitDepth}
              onChange={(e) =>
                onWavChange({
                  ...wavOptions,
                  bitDepth: Number(e.target.value) as WavExportOptions['bitDepth'],
                })
              }
            >
              <option value={16}>{t('stim.exp.wav16')}</option>
              <option value={24}>{t('stim.exp.wav24')}</option>
              <option value={32}>{t('stim.exp.wav32')}</option>
            </select>
          </label>

          <label className={styles.field} htmlFor="exp-wav-scale">
            <span className={styles.fieldLabel}>{t('stim.exp.wavScale')}</span>
            <select
              id="exp-wav-scale"
              className={styles.select}
              value={wavOptions.scaling}
              onChange={(e) =>
                onWavChange({
                  ...wavOptions,
                  scaling: e.target.value as WavExportOptions['scaling'],
                })
              }
            >
              <option value="peak">{t('stim.exp.wavPeak')}</option>
              <option value="fullscale">{t('stim.exp.wavFs')}</option>
            </select>
          </label>

          {wavOptions.scaling === 'fullscale' && (
            <label className={styles.field} htmlFor="exp-wav-fspeak">
              <span className={styles.fieldLabel}>{t('stim.exp.wavFullScale')}</span>
              <input
                id="exp-wav-fspeak"
                type="number"
                min={0.001}
                step={0.1}
                className={styles.input}
                value={wavOptions.fullScalePeakV}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v > 0) {
                    onWavChange({ ...wavOptions, fullScalePeakV: v });
                  }
                }}
              />
            </label>
          )}

          <label className={styles.field} htmlFor="exp-wav-rate">
            <span className={styles.fieldLabel}>{t('stim.exp.wavRateOverride')}</span>
            <input
              id="exp-wav-rate"
              type="number"
              min={1}
              step={1}
              placeholder={t('stim.exp.wavRateAuto', { fs: wavRateInfo.sampleRate })}
              className={styles.input}
              value={wavOptions.overrideSampleRateHz ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (raw === '') {
                  onWavChange({ ...wavOptions, overrideSampleRateHz: null });
                } else {
                  const v = Math.round(Number(raw));
                  if (Number.isFinite(v) && v >= 1) {
                    onWavChange({ ...wavOptions, overrideSampleRateHz: v });
                  }
                }
              }}
            />
          </label>
        </div>
      )}

      {wavClipEstimate > 0 && (
        <div className={styles.warnBanner}>{t('stim.exp.wavClipWarn', { n: wavClipEstimate })}</div>
      )}

      {/* Action bar */}
      <div className={styles.exportActions}>
        <div className={styles.btnRow}>
          <button type="button" className={styles.btnPrimary} onClick={handleDownload}>
            {isBitSplit
              ? t('stim.exp.bitDownloadAll', {
                  bits: extractedPreview.bitWidth,
                  ext: downloadExt,
                })
              : t('stim.exp.download', { ext: downloadExt })}
          </button>
          <button type="button" className={styles.btnSecondary} onClick={handleCopy}>
            {copied
              ? t('stim.exp.copied')
              : format === 'spice' || format === 'csv'
                ? t('stim.exp.copy')
                : t('stim.exp.copySnippet')}
          </button>
        </div>
        <span className={styles.exportMeta}>{summaryText}</span>
      </div>

      {/* Individual per-bit stream download chips */}
      {isBitSplit && (
        <div className={styles.perBitRow}>
          <span className={styles.fieldLabel}>{t('stim.exp.bitDownloadEach')}</span>
          <div className={styles.perBitGrid}>
            {extractedPreview.channels.map((ch) => (
              <button
                key={ch.bitIndex}
                type="button"
                className={styles.chipBtn}
                onClick={() => handleDownloadSingleBit(ch.bitIndex)}
                title={`${ch.name}${singleBitExt} (${ch.transitions} transitions)`}
              >
                {ch.name}
                {singleBitExt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Preview / Usage snippet */}
      <div className={styles.previewWrap}>
        <span className={styles.fieldLabel}>
          {format === 'spice' || format === 'csv'
            ? t('stim.exp.previewLabel')
            : t('stim.exp.usageLabel')}
        </span>
        <pre className={styles.previewCode}>{previewText}</pre>
      </div>

      {format === 'spice' && (isBitSplit || spiceOptions.style === 'file') && (
        <div className={styles.previewWrap}>
          <span className={styles.fieldLabel}>{t('stim.exp.usageLabel')}</span>
          <pre className={styles.previewCode}>{usageSnippet}</pre>
        </div>
      )}

      <div className={styles.crossLinks}>
        <Link href="/simsetup/main" className={styles.btnSecondary}>
          {t('stim.exp.openSimsetup')}
        </Link>
        <Link href={fftLink} className={styles.btnSecondary}>
          {t('stim.exp.openFft')}
        </Link>
      </div>
    </section>
  );
}
