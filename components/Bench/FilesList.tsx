import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { FileView } from '../../lib/bench/worker/protocol';
import { offerDownload } from '../../lib/serial/logger/download';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import { fmtBytes, fmtCount, type LiveBus, LiveWriter } from './live';

interface Props {
  files: readonly FileView[];
  /** Something is being logged now: the session's events file is then "being written", else "open". */
  logging: boolean;
  bus: LiveBus;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const fileKey = (f: FileView): string => `${f.session}/${f.id}`;

/**
 * This session's files and those found on load. Download only once the journal released the file (D49: `ready`, or
 * `interrupted` for what a dead session left); until then "finishing the file…". Delete asks first, in the row.
 */
function FilesList({ files, logging, bus, client, run }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [confirm, setConfirm] = useState<string | null>(null);

  // The sizes of the files being written move with the live numbers of their instruments.
  paint.current = () => {
    const w = writer.current as LiveWriter;
    for (const f of files) {
      if (f.state !== 'writing' || f.kind !== 'data' || !f.current) continue;
      const l = bus.live.get(`${f.model}:${f.serial}`);
      w.set(fileKey(f), l !== undefined && l.fileBytes >= f.size ? `${fmtBytes(l.fileBytes)} · ${t('bench.files.rows', { n: fmtCount(l.fileRows) })}` : `${fmtBytes(f.size)} · ${t('bench.files.rows', { n: fmtCount(f.rows) })}`);
    }
  };
  useIsoLayoutEffect(() => {
    (writer.current as LiveWriter).collect(root.current);
    paint.current();
  });
  useEffect(() => bus.listen(() => paint.current()), [bus]);

  const download = (f: FileView) => {
    const k = fileKey(f);
    setPending((p) => new Set(p).add(k));
    run(() =>
      client.download(f.session, f.id).then(({ blob, name }) => offerDownload(blob, name)).finally(() =>
        setPending((p) => { const next = new Set(p); next.delete(k); return next; })),
    );
  };

  const row = (f: FileView) => {
    const k = fileKey(f);
    const moving = f.state === 'writing' && f.kind === 'data' && f.current;
    const free = f.state === 'ready' || f.state === 'interrupted';
    // An events file is open from the page's start; while nothing logs it is not "being written".
    const idle = f.kind === 'events' && f.state === 'writing' && f.current && !logging;
    return (
      <li key={k} className={styles.file} data-state={f.state}>
        <span className={styles.fileName}>{f.name}</span>
        <span className={styles.fileMeta}>
          {f.kind === 'events' ? t('bench.files.events') : `${f.model} ${f.serial}`}
          {' · '}
          {moving ? <span data-live={k} /> : `${fmtBytes(f.size)} · ${t('bench.files.rows', { n: fmtCount(f.rows) })}`}
          {' · '}
          <span className={styles.fileState}>{t(idle ? 'bench.files.open' : `bench.files.${f.state}`)}</span>
          {idle && <span className={styles.fileNote}> · {t('bench.files.openHelp')}</span>}
          {f.error !== null && <span className={styles.trip}> {f.error}</span>}
        </span>
        <span className={styles.fileActions} onKeyDown={(e) => { if (e.key === 'Escape' && confirm === k) setConfirm(null); }}>
          {confirm === k ? (
            <>
              <span>{t('bench.files.confirm')}</span>
              <button type="button" className={styles.btnDanger} onClick={() => { setConfirm(null); run(() => client.remove(f.session, f.id)); }}>{t('bench.files.yes')}</button>
              <button type="button" className={styles.btn} autoFocus onClick={() => setConfirm(null)}>{t('bench.files.no')}</button>
            </>
          ) : (
            <>
              <button type="button" className={styles.btn} disabled={!free || pending.has(k)} title={free ? undefined : t('bench.files.notYet')} onClick={() => download(f)}>
                {pending.has(k) ? t('bench.files.preparing') : t('bench.files.download')}
              </button>
              <button type="button" className={styles.btnQuiet} disabled={!free || pending.has(k)} title={free ? undefined : t('bench.files.notYet')} onClick={() => setConfirm(k)}>{t('bench.files.delete')}</button>
            </>
          )}
        </span>
      </li>
    );
  };

  const current = files.filter((f) => f.current);
  const found = files.filter((f) => !f.current);
  return (
    <section className={styles.files} id="bench-files" tabIndex={-1} ref={root} aria-label={t('bench.files.title')} data-testid="bench-files">
      <h2 className={styles.h2}>{t('bench.files.title')}</h2>
      <p className={styles.hint}>
        {t('bench.files.hint')} <a href="/inl-dnl/main" target="_blank" rel="noopener">{t('bench.files.inl')}</a> {t('bench.files.hintAnd')}{' '}
        <a href="/plotter/main" target="_blank" rel="noopener">{t('bench.files.plotter')}</a>.
      </p>
      {files.length === 0 && <p className={styles.hint}>{t('bench.files.empty')}</p>}
      {current.length > 0 && <ul className={styles.fileList}>{current.map(row)}</ul>}
      {found.length > 0 && (
        <>
          <h3 className={styles.h3}>{t('bench.files.recoveredTitle')}</h3>
          <p className={styles.hint}>{t('bench.files.recoveredHelp')}</p>
          <ul className={styles.fileList}>{found.map(row)}</ul>
        </>
      )}
    </section>
  );
}

export default memo(FilesList);
