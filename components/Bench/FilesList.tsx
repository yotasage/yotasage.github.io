import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, FileView, FolderView, InstrumentView } from '../../lib/bench/worker/protocol';
import { offerDownload } from '../../lib/serial/logger/download';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import tools from '../../styles/BenchTools.module.css';
import views from '../../styles/BenchViews.module.css';
import CombineFiles from './CombineFiles';
import FolderBar from './FolderBar';
import Icon from './frame/icons';
import { fmtBytes, fmtCount, type LiveBus, LiveWriter } from './live';

interface Props {
  files: readonly FileView[];
  /** Something is being logged now: the session's events file is then "being written", else "open". */
  logging: boolean;
  bus: LiveBus;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
  /** K4 (D68): the folder of the live copy (null: none) and the waits, for the copy's own. */
  folder: FolderView | null;
  busy: readonly BusyView[];
  /** The page's instruments: each HMC8012 gets a way from here to its own files (in its inspector). */
  instruments: readonly InstrumentView[];
  onMeterFiles: (key: string) => void;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const fileKey = (f: FileView): string => `${f.session}/${f.id}`;

/**
 * This session's files and those found on load. Download only once the journal released the file (D49: `ready`, or
 * `interrupted` for what a dead session left); until then "finishing the file…". Delete asks first, in the row.
 * K4: the copy to a folder heads the section (FolderBar); each file says where it is in the folder, and a finished
 * one not there yet can be saved to it while the folder is being copied to. M6a: a combined file says so in its line, and
 * "Combine files" (CombineFiles) is a panel of its own beside it; the files it is reading cannot be deleted meanwhile.
 * The Files view: the log files at the left (the folder's line at their head, this session's and the recovered
 * ones as two groups of one list that scrolls inside the panel), Combine files and the way to a meter's own files
 * at the right.
 */
function FilesList({ files, logging, bus, client, run, folder, busy, instruments, onMeterFiles }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [confirm, setConfirm] = useState<string | null>(null);
  // M6a: the files a combined file is being made of: Delete is off on them until it is done.
  const [locked, setLocked] = useState<ReadonlySet<string>>(() => new Set());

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

  const save = (f: FileView) => {
    const k = `s:${fileKey(f)}`;
    setPending((p) => new Set(p).add(k));
    run(() => client.folderSave(f.session, f.id).finally(() =>
      setPending((p) => { const next = new Set(p); next.delete(k); return next; })));
  };
  const copying = folder !== null && folder.state === 'copying';
  // Where a file is in the folder: whole (joined or saved), on its way (parts while written), or waiting for it.
  const where = (f: FileView): React.ReactNode => {
    if (f.saved) return <span className={tools.inFolder} data-in-folder={f.target}> · {t('bench.folder.inFolder', { name: f.target })}</span>;
    if (!f.toFolder) return null;
    return <span data-to-folder=""> · {f.state === 'writing' ? t('bench.folder.toFolder', { bytes: fmtBytes(f.copied) }) : t('bench.folder.waits')}</span>;
  };

  const row = (f: FileView) => {
    const k = fileKey(f);
    const moving = f.state === 'writing' && f.kind === 'data' && f.current;
    const free = f.state === 'ready' || f.state === 'interrupted';
    // An events file is open from the page's start; while nothing logs it is not "being written".
    const idle = f.kind === 'events' && f.state === 'writing' && f.current && !logging;
    return (
      <li key={k} className={styles.file} data-state={f.state} data-kind={f.kind}>
        <span className={styles.fileName}>{f.name}</span>
        <span className={styles.fileMeta}>
          {f.kind === 'events' ? t('bench.files.events') : f.kind === 'combined' ? t('bench.files.combined') : f.kind === 'stick' ? t('bench.files.stick', { model: f.model, serial: f.serial }) : `${f.model} ${f.serial}`}
          {' · '}
          {moving ? <span data-live={k} /> : `${fmtBytes(f.size)} · ${t('bench.files.rows', { n: fmtCount(f.rows) })}`}
          {' · '}
          <span className={styles.fileState}>{t(idle ? 'bench.files.open' : `bench.files.${f.state}`)}</span>
          {idle && <span className={styles.fileNote}> · {t('bench.files.openHelp')}</span>}
          {where(f)}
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
              {copying && free && !f.saved && (
                <button type="button" className={styles.btn} data-act="folder-save" disabled={pending.has(`s:${k}`)} onClick={() => save(f)}>
                  {pending.has(`s:${k}`) ? t('bench.folder.saving') : t('bench.folder.save')}
                </button>
              )}
              <button type="button" className={styles.btnQuiet} data-act="file-delete" disabled={!free || pending.has(k) || locked.has(k)} title={free ? undefined : t('bench.files.notYet')} onClick={() => setConfirm(k)}>{t('bench.files.delete')}</button>
            </>
          )}
        </span>
      </li>
    );
  };

  const current = files.filter((f) => f.current);
  const found = files.filter((f) => !f.current);
  const meters = instruments.filter((i) => i.driver === 'hmc8012');
  return (
    <>
      <div className={frame.toolbar}>
        <h2 className={frame.viewTitle}>{t('bench.files.title')}</h2>
        <p className={frame.viewNote}>{t('bench.files.kept')}</p>
        <span className={frame.toolbarEnd}>
          <span className={styles.hint}>{t('bench.files.openIn')}</span>
          <a className={styles.btnQuiet} href="/inl-dnl/main" target="_blank" rel="noopener">{t('bench.files.inl')}<Icon name="external" size={13} /></a>
          <a className={styles.btnQuiet} href="/plotter/main" target="_blank" rel="noopener">{t('bench.files.plotter')}<Icon name="external" size={13} /></a>
        </span>
      </div>
      <div className={views.files}>
        <section className={`${frame.panel} ${styles.files}`} id="bench-files" tabIndex={-1} ref={root} aria-label={t('bench.files.title')} data-testid="bench-files">
          <FolderBar folder={folder} busy={busy} files={files} client={client} run={run} />
          <div className={views.fileScroll}>
            {files.length === 0 && <p className={views.none}>{t('bench.files.empty')}</p>}
            {current.length > 0 && (
              <>
                <p className={styles.h3}>{t('bench.files.session')}</p>
                <ul className={styles.fileList}>{current.map(row)}</ul>
              </>
            )}
            {found.length > 0 && (
              <>
                <h3 className={styles.h3} title={t('bench.files.recoveredHelp')}>{t('bench.files.recoveredTitle')}</h3>
                <ul className={styles.fileList}>{found.map(row)}</ul>
              </>
            )}
          </div>
        </section>
        <div className={views.side}>
          <CombineFiles files={files} busy={busy} client={client} onLock={setLocked} />
          <section className={frame.panel} aria-label={t('bench.stick.title')}>
            <header className={frame.panelHead}><h3 className={frame.panelTitle}>{t('bench.files.onMeter')}</h3></header>
            <div className={frame.panelBody}>
              <p className={styles.hint}>{t('bench.files.onMeterHelp')}</p>
              {meters.length > 0 && (
                <div className={views.meters}>
                  {meters.map((m) => (
                    <button key={m.key} type="button" className={styles.btn} data-act="meter-files" data-key={m.key} onClick={() => onMeterFiles(m.key)}>
                      <Icon name="panel" size={14} />
                      {m.nickname !== '' ? m.nickname : `${m.model} ${m.serial}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

export default memo(FilesList);
