import { useEffect, useMemo, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { IconX } from './PlotterIcons';
import { useHostMetas } from './useHostMetas';
import type { PlotHostLink } from './usePlotHost';
import type { DatasetShell } from '../../lib/plotter/data/shell';
import { rateLine, type AxisTiming } from '../../lib/plotter/rate';
import { formatEng, type TraceConfig } from '../../lib/plotter/types';
import { formatClockTime } from '../../lib/plotter/clock';
import type { DatasetMeta } from '../../lib/plotter/worker/protocol';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/plotterInfo';
import styles from '../../styles/Plotter.module.css';
import info from '../../styles/PlotterInfo.module.css';
import '../../lib/ui/i18nRegister/plotterFit';

type Key = Parameters<TFunc>[0];

interface Props {
  /** The dataset shown; null closes the dialog. */
  dataset: DatasetShell | null;
  traces: TraceConfig[];
  plotHost: PlotHostLink;
  onClose: () => void;
  /** O4a: the figure's X axis shows clock time, so the first and last sample are given as clock times. */
  clock?: boolean;
}

interface Row {
  id: string;
  label: string;
  value: string;
  note?: string;
}

/** "3 190 bytes (3.12 KiB)". */
function sizeText(n: number, t: TFunc): string {
  const plain = t('plotter.info.bytes', { n: n.toLocaleString() });
  if (n < 1024) return plain;
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let v = n / 1024;
  let k = 0;
  while (v >= 1024 && k < units.length - 1) {
    v /= 1024;
    k++;
  }
  return `${plain} (${v.toPrecision(3)} ${units[k]})`;
}

/** The facts of the dialog, in order (also the copied text). */
function infoRows(ds: DatasetShell, meta: DatasetMeta | undefined, timing: AxisTiming | null, t: TFunc, clock: boolean): Row[] {
  const s = ds.source;
  const xu = ds.xUnit;
  const rows: Row[] = [{ id: 'name', label: t('plotter.info.name'), value: ds.runLabel === ds.name ? ds.name : `${ds.runLabel} (${ds.name})` }];
  rows.push({ id: 'file', label: t('plotter.info.file'), value: s.filename ?? t('plotter.info.made') });
  if (s.bytes !== undefined) rows.push({ id: 'size', label: t('plotter.info.size'), value: sizeText(s.bytes, t) });
  rows.push({ id: 'format', label: t('plotter.info.format'), value: s.format.toUpperCase() });
  rows.push({ id: 'reader', label: t('plotter.info.reader'), value: s.reader || t('plotter.info.unknown') });
  rows.push({ id: 'rows', label: t('plotter.info.rows'), value: ds.time.n.toLocaleString() });
  rows.push({
    id: 'channels',
    label: t('plotter.info.channels'),
    value: ds.channels.map((c) => `${c.name}${c.unit ? ` [${c.unit}]` : ''}${c.kind === 'digital' ? ' (digital)' : ''}`).join(', '),
  });
  rows.push({ id: 'x', label: t('plotter.info.xAxis'), value: xu ? `${ds.xName} [${xu}]` : ds.xName });
  const first = ds.time.kind === 'uniform' ? ds.time.t0 : meta?.time.first;
  const last = ds.time.kind === 'uniform' ? ds.time.t0 + (ds.time.n - 1) * ds.time.dt : meta?.time.last;
  if (first !== undefined && Number.isFinite(first)) rows.push({ id: 'start', label: t('plotter.info.start'), value: clock && ds.timeOrigin !== undefined ? formatClockTime(first, ds.timeOrigin) : formatEng(first, xu) });
  if (last !== undefined && Number.isFinite(last)) rows.push({ id: 'end', label: t('plotter.info.end'), value: clock && ds.timeOrigin !== undefined ? formatClockTime(last, ds.timeOrigin) : formatEng(last, xu) });
  const line = rateLine(timing, xu, formatEng);
  if (line) rows.push({ id: 'rate', label: t('plotter.info.rate'), value: t(line.key as Key, line.params) });
  else if (ds.time.n > 1 && first !== undefined && last !== undefined && Number.isFinite(last - first) && last !== first) {
    const step = (last - first) / (ds.time.n - 1);
    rows.push({ id: 'rate', label: t('plotter.info.rate'), value: t('plotter.info.avgOnly', { rate: formatEng(1 / Math.abs(step), xu ? `S/${xu}` : ''), step: formatEng(step, xu) }) });
  }
  const uniform = ds.time.kind === 'uniform';
  rows.push({ id: 'spacing', label: t('plotter.info.spacing'), value: t(uniform ? 'plotter.info.uniform' : 'plotter.info.uneven') });
  rows.push({
    id: 'precision',
    label: t('plotter.info.precision'),
    value: `${t(ds.precision === 'f32' ? 'plotter.precision.f32short' : 'plotter.precision.f64short')} (${ds.precisionSetting})`,
  });
  if (ds.timeOrigin !== undefined) rows.push({ id: 'origin', label: t('plotter.info.timeOrigin'), value: new Date(ds.timeOrigin * 1000).toISOString() });
  const ins = s.instrument;
  if (ins) {
    const head = [ins.vendor, ins.family ? t('plotter.info.series', { family: ins.family }) : '', ins.model ?? ''].filter(Boolean).join(' ');
    const parts = [head, ins.serial ? t('plotter.info.serial', { serial: ins.serial }) : '', ins.firmware ? t('plotter.info.firmware', { firmware: ins.firmware }) : ''];
    rows.push({ id: 'instrument', label: t('plotter.info.instrument'), value: parts.filter(Boolean).join(', ') });
  }
  if (s.byteOrder) rows.push({ id: 'byteOrder', label: t('plotter.info.byteOrder'), value: t(s.byteOrder === 'big' ? 'plotter.info.big' : 'plotter.info.little') });
  if (s.dataFormat) rows.push({ id: 'dataFormat', label: t('plotter.info.dataFormat'), value: s.dataFormat });
  return rows;
}

/**
 * The dataset info dialog (O1c, the owner's request 3 of 2026-12-07): everything known about a dataset and its file,
 * with the file's own header fields as the reader kept them (`PlotSource`), opened from the Data tab's row (its info
 * button or a right-click). The sampling of a sampled axis is the core's `timing` analysis on one of the dataset's
 * analog traces (O1a's helpers); a uniform axis needs none.
 */
export default function DatasetInfoModal({ dataset, traces, plotHost, onClose, clock = false }: Props) {
  const { t } = useI18n();
  const open = dataset !== null;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(open, dialogRef);
  const metas = useHostMetas(plotHost);
  const meta = dataset ? metas.get(dataset.id) : undefined;
  const [copied, setCopied] = useState<'' | 'ok' | 'failed'>('');
  const [asked, setAsked] = useState<{ id: string; v: AxisTiming | null } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => setCopied(''), [dataset?.id]);

  // A sampled axis: its spacing from the core, through an analog trace of the dataset (none: the average from meta).
  const traceId = dataset && dataset.time.kind !== 'uniform' ? (traces.find((tr) => tr.datasetId === dataset.id && dataset.channels.some((c) => c.id === tr.channelId && c.kind === 'analog'))?.id ?? null) : null;
  useEffect(() => {
    if (!dataset || !traceId) return;
    const job = plotHost.analyse({ kind: 'timing', traceId, range: null }, dataset.id);
    let live = true;
    job.result.then((v) => live && setAsked({ id: traceId, v: v as AxisTiming | null }), () => live && setAsked({ id: traceId, v: null }));
    return () => {
      live = false;
      job.cancel();
    };
  }, [plotHost, dataset, traceId]);

  const timing = useMemo((): AxisTiming | null => {
    if (!dataset) return null;
    const tm = dataset.time;
    if (tm.kind === 'uniform') return { n: tm.n, uniform: true, step: tm.dt, minStep: tm.dt, maxStep: tm.dt };
    return asked && asked.id === traceId ? asked.v : null;
  }, [dataset, asked, traceId]);
  const rows = useMemo(() => (dataset ? infoRows(dataset, meta, timing, t, clock) : []), [dataset, meta, timing, t, clock]);

  if (!dataset) return null;
  const fields = dataset.source.fields ?? [];
  const uneven = timing && !timing.uniform && rows.some((r) => r.id === 'rate');

  const copy = async () => {
    const lines = rows.map((r) => `${r.label}: ${r.value}`);
    if (fields.length > 0) {
      lines.push('', `${t('plotter.info.fields')}:`);
      for (const f of fields) lines.push(`  ${f.key} = ${f.value}${f.unit ? ` ${f.unit}` : ''}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n') + '\n');
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="plotter-info-title"
        data-testid="plotter-info-modal"
        ref={dialogRef}
        tabIndex={-1}
        className={styles.modalDialog}
      >
        <div className={styles.modalHeader}>
          <div style={{ minWidth: 0 }}>
            <h2 className={styles.modalTitle} id="plotter-info-title">{t('plotter.info.title')}</h2>
            <p className={styles.modalSubtitle}>{t('plotter.info.subtitle', { name: dataset.runLabel })}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label={t('plotter.sheet.close')} onClick={onClose}>
            <IconX size={16} />
          </button>
        </div>
        <div className={info.body} tabIndex={0} role="region" aria-label={t('plotter.info.title')}>
          <dl className={info.facts}>
            {rows.map((r) => (
              <div key={r.id} style={{ display: 'contents' }} data-info={r.id}>
                <dt>{r.label}</dt>
                <dd>
                  {r.value}
                  {r.id === 'rate' && uneven && <span className={info.note}> {t('plotter.fitY.uneven')}</span>}
                </dd>
              </div>
            ))}
          </dl>
          <section>
            <h3 className={info.heading}>{t('plotter.info.fields')}</h3>
            {fields.length === 0 ? (
              <p className={info.note} data-testid="plotter-info-nofields">{t('plotter.info.noFields')}</p>
            ) : (
              <table className={info.table} data-testid="plotter-info-fields">
                <thead>
                  <tr>
                    <th scope="col">{t('plotter.info.key')}</th>
                    <th scope="col">{t('plotter.info.value')}</th>
                    <th scope="col">{t('plotter.info.unit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {fields.map((f, i) => (
                    <tr key={i}>
                      <td>{f.key}</td>
                      <td>{f.value}</td>
                      <td>{f.unit ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
        <div className={info.actions}>
          <span className={info.status} role="status" data-testid="plotter-info-copied">
            {copied === 'ok' ? t('plotter.info.copied') : copied === 'failed' ? t('plotter.info.copyFailed') : ''}
          </span>
          <button type="button" className={styles.toolBtn} data-testid="plotter-info-copy" onClick={() => void copy()}>
            {t('plotter.info.copy')}
          </button>
        </div>
      </div>
    </div>
  );
}
