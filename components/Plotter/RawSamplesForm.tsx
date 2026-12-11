/**
 * "Read as raw samples" on the import error card (N1b-1, D29): for a file no reader claims, or one whose format is
 * recognised but not read yet, a small form (sample type, byte order, bytes to skip, interleaved channels, sample
 * interval, scale) whose first values come from the detection (`params.rawType`, `rawOrder`), with the number of
 * samples per channel those settings give. Never chosen silently: only Read sends them (`FileLoader.readRaw`), and the
 * data core checks them again. Importing it registers the words (`plotter.formats.*`, lib/ui/i18nRegister/plotterFormats.ts).
 */

import { useState } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/plotterFormats';
import type { ByteOrder, RawSampleOptions, RawSampleType } from '../../lib/waveforms/stream';
import styles from '../../styles/PlotterLoad.module.css';
import type { FileLoader, LoadFailure } from './fileLoad';

/** Bytes per sample (as RAW_SAMPLE_BYTES of lib/waveforms/stream/raw.ts, kept here so the readers stay out of the page). */
const TYPES: readonly [RawSampleType, number][] = [
  ['int8', 1],
  ['uint8', 1],
  ['int16', 2],
  ['uint16', 2],
  ['int32', 4],
  ['uint32', 4],
  ['float32', 4],
  ['float64', 8],
];
const BYTES = new Map(TYPES);

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

export function RawSamplesForm({ loader, f, t }: { loader: Pick<FileLoader, 'readRaw'>; f: Pick<LoadFailure, 'file' | 'params'>; t: TFunc }) {
  const guess = f.params.rawType as RawSampleType;
  const [type, setType] = useState<RawSampleType>(BYTES.has(guess) ? guess : 'int16');
  const [order, setOrder] = useState<ByteOrder>(f.params.rawOrder === 'be' ? 'be' : 'le');
  const [offset, setOffset] = useState('0');
  const [channels, setChannels] = useState('1');
  const [interval, setDt] = useState('1');
  const [scale, setScale] = useState('1');
  const size = f.file.size;
  const o = num(offset);
  const c = num(channels);
  const dt = num(interval);
  const k = num(scale);
  const valid = Number.isSafeInteger(o) && o >= 0 && o < size && Number.isSafeInteger(c) && c >= 1 && c <= 4096 && Number.isFinite(dt) && dt > 0 && Number.isFinite(k);
  const frames = valid ? Math.floor((size - o) / ((BYTES.get(type) ?? 1) * c)) : 0;
  const read = () => {
    if (!valid || frames < 1) return;
    const raw: RawSampleOptions = { sampleType: type, byteOrder: order, offset: o, channels: c, interval: dt, scale: k };
    void loader.readRaw(raw);
  };
  const field = (id: string, label: string, value: string, set: (v: string) => void, mode: 'numeric' | 'decimal') => (
    <label className={styles.rawField}>
      <span>{label}</span>
      <input className={styles.rawInput} data-testid={`plotter-raw-${id}`} inputMode={mode} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );
  return (
    <form className={styles.raw} data-testid="plotter-raw-form" onSubmit={(e) => (e.preventDefault(), read())} aria-label={t('plotter.formats.rawTitle')}>
      <div className={styles.rawTitle}>{t('plotter.formats.rawTitle')}</div>
      <div className={styles.hint}>{t('plotter.formats.rawHint')}</div>
      <div className={styles.rawGrid}>
        <label className={styles.rawField}>
          <span>{t('plotter.formats.type')}</span>
          <select className={styles.rawInput} data-testid="plotter-raw-type" value={type} onChange={(e) => setType(e.target.value as RawSampleType)}>
            {TYPES.map(([v]) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.rawField}>
          <span>{t('plotter.formats.order')}</span>
          <select className={styles.rawInput} data-testid="plotter-raw-order" value={order} onChange={(e) => setOrder(e.target.value as ByteOrder)}>
            <option value="le">{t('plotter.formats.le')}</option>
            <option value="be">{t('plotter.formats.be')}</option>
          </select>
        </label>
        {field('offset', t('plotter.formats.offset'), offset, setOffset, 'numeric')}
        {field('channels', t('plotter.formats.channels'), channels, setChannels, 'numeric')}
        {field('interval', t('plotter.formats.interval'), interval, setDt, 'decimal')}
        {field('scale', t('plotter.formats.scale'), scale, setScale, 'decimal')}
      </div>
      <div className={styles.row}>
        <span className={styles.meta} data-testid="plotter-raw-frames" aria-live="polite">
          {frames > 0 ? t('plotter.formats.frames', { frames: frames.toLocaleString() }) : t('plotter.formats.noFrames')}
        </span>
        <button type="submit" className={`${styles.btn} ${styles.primary}`} data-testid="plotter-raw-read" disabled={frames < 1}>
          {t('plotter.formats.read')}
        </button>
      </div>
    </form>
  );
}
