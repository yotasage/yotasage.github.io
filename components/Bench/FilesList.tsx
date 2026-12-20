import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fileMatches, type FileFilter, type FileSort, filterOn, NO_FILTER, sortFiles } from '../../lib/bench/view/fileFilter';
import { readsFiles } from '../../lib/bench/view/stick';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, DebugLogView, FileView, FolderView, InstrumentView } from '../../lib/bench/worker/protocol';
import { offerDownload } from '../../lib/serial/logger/download';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import tools from '../../styles/BenchTools.module.css';
import views from '../../styles/BenchViews.module.css';
import CombineFiles from './CombineFiles';
import { keptWords, retentionWords } from './DebugLogSettings';
import FilesBar from './FilesBar';
import FolderBar from './FolderBar';
import Icon from './frame/icons';
import { fmtBytes, fmtCount, type LiveBus, LiveWriter } from './live';
import { instName } from './Nickname';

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
  /** C9 (BL548): the list's sort, kept in the bench's settings. */
  sort: FileSort;
  onSort: (next: FileSort) => void;
  /** G9b: the debug log's view (`Snapshot.debug`): its session's rows say what they keep. */
  debug: DebugLogView | null;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const fileKey = (f: FileView): string => `${f.session}/${f.id}`;
/** G6b/G9b: a debug session's trace file (`debug:<folder>_trace`, lib/bench/worker/debugindex.ts). */
const isTrace = (f: FileView): boolean => f.kind === 'debug' && f.id.endsWith('_trace');

/**
 * The Files view, arranged as Gemini's (C3): the copy to a folder (FolderBar) as a card across the top; under it at
 * the left the log files (this session's and the recovered ones as two groups of one list that scrolls inside its
 * panel), at the right Combine files, the site's tools that read the logs, and the way to a meter's own files.
 * Download only once the journal released the file (D49: `ready`, or `interrupted` for what a dead session left);
 * until then "finishing the file…". Delete asks first, in the row. Each file says where it is in the folder, and a
 * finished one not there yet can be saved to it while the folder is being copied to. The files Combine files is
 * reading cannot be deleted meanwhile.
 *
 * C9 (BL548): FilesBar above the list searches, sorts (the newest first by default) and filters it; each group shows
 * its matching files in the sort's order and the head says "n of m" while anything is filtered out. The filters are
 * kept for the visit (this view stays mounted while another is shown); only the list is filtered: the folder's copy
 * and Combine files keep every file, so a file ticked there stays ticked when the list hides it. A changed filter
 * closes an open "Delete this file?", so no hidden row is left with its question asked.
 *
 * Harness hooks kept: in `#bench-files` each `li`'s first child is the file's name and its second the line under it
 * (whose text starts with the kind's words, the tag being those words), and the list's only `h3` heads the recovered
 * files. C9: each `li` carries its file's `data-started`, `data-size`, `data-model` and `data-serial` for the order checks.
 * BL552: a file kept compressed has `data-gz`, `data-stored` (its bytes in storage), the mark `[data-gz-mark]` and
 * "plain → stored" in its line; `[data-compressing]` while it is compressed; `data-act="download-gz"` gives the .gz.
 */
function FilesList({ files, logging, bus, client, run, folder, busy, instruments, onMeterFiles, sort, onSort, debug: dv }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [confirm, setConfirm] = useState<string | null>(null);
  // M6a: the files a combined file is being made of: Delete is off on them until it is done.
  const [locked, setLocked] = useState<ReadonlySet<string>>(() => new Set());
  const [filter, setFilterState] = useState<FileFilter>(NO_FILTER);
  const setFilter = useCallback((next: FileFilter) => { setFilterState(next); setConfirm(null); }, []);
  const nicks = useMemo(() => new Map(instruments.map((i) => [i.key, i.nickname])), [instruments]);
  const nickOf = useCallback((key: string) => nicks.get(key) ?? '', [nicks]);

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

  const forget = (k: string) => setPending((p) => { const next = new Set(p); next.delete(k); return next; });
  // BL552: the plain file (decompressed in the worker when it is kept compressed), or with `gz` the .gz.
  const download = (f: FileView, gz = false) => {
    const k = fileKey(f);
    setPending((p) => new Set(p).add(k));
    run(() => client.download(f.session, f.id, gz).then(({ blob, name }) => offerDownload(blob, name)).finally(() => forget(k)));
  };
  const save = (f: FileView) => {
    const k = `s:${fileKey(f)}`;
    setPending((p) => new Set(p).add(k));
    run(() => client.folderSave(f.session, f.id).finally(() => forget(k)));
  };
  const copying = folder !== null && folder.state === 'copying';
  // Where a file is in the folder: whole (joined or saved), on its way (parts while written), or waiting for it.
  const where = (f: FileView): React.ReactNode => {
    if (f.saved) return <span className={tools.inFolder} data-in-folder={f.target}> · {t('bench.folder.inFolder', { name: f.target })}</span>;
    if (!f.toFolder) return null;
    return <span data-to-folder=""> · {f.state === 'writing' ? t('bench.folder.toFolder', { bytes: fmtBytes(f.copied) }) : t('bench.folder.waits')}</span>;
  };
  // The kind as a tag that is also the first words of the line (a data file: its model, then its serial).
  const kind = (f: FileView): React.ReactNode => {
    if (f.kind === 'data') return <><span className={views.kind} data-kind="data">{f.model}</span> {f.serial}</>;
    const words = f.kind === 'events' ? t('bench.files.events') : f.kind === 'combined' ? t('bench.files.combined') : f.kind === 'debug' ? t(isTrace(f) ? 'bench.files.debugTrace' : 'bench.files.debugEvents') : t('bench.files.stick', { model: f.model, serial: f.serial });
    return <span className={views.kind} data-kind={f.kind}>{words}</span>;
  };

  const row = (f: FileView) => {
    const k = fileKey(f);
    const moving = f.state === 'writing' && f.kind === 'data' && f.current;
    const free = f.state === 'ready' || f.state === 'interrupted';
    // An events file is open from the page's start; while nothing logs it is not "being written".
    const idle = f.kind === 'events' && f.state === 'writing' && f.current && !logging;
    // G3: the debug log's file is refused by the worker while it is written; it says why. G10: copied to the folder
    // only as its folder cell says (closed parts and captures), never saved there whole from here.
    const debug = f.kind === 'debug';
    const trace = isTrace(f);
    const why = free ? undefined : debug ? t('bench.files.debugWriting') : t('bench.files.notYet');
    // G9b: the rows of the debug log's present (or last) session say what they keep: the events row the whole line
    // ("events: whole run · trace: last 9 d · 12 captures (3 dropped)"), the trace row its own part.
    const mine = debug && dv !== null && dv.retention !== null && dv.file !== null && dv.file.session === f.session;
    const until = f.ended > 0 ? f.ended : Date.now();
    let kept: string | null = null;
    if (mine) {
      const tr = trace ? dv.retention!.files.find((x) => x.which === 'trace') : undefined;
      kept = trace ? (tr !== undefined ? keptWords(t, tr, until) : null) : retentionWords(t, dv, until);
    }
    return (
      <li key={k} className={`${styles.file} ${views.file}`} data-state={f.state} data-kind={f.kind} data-started={f.started} data-size={f.size} data-stored={f.stored} data-gz={f.gz ? '' : undefined} data-model={f.model} data-serial={f.serial}>
        <span className={styles.fileName}>{f.name}</span>
        <span className={`${styles.fileMeta} ${views.fileMeta}`}>
          {kind(f)}
          {' · '}
          {moving ? (
            f.gz ? (
              // L3: compressed while it is written: the live plain size and rows, then what it takes now.
              <><span className={views.kind} data-gz-mark="" title={t('bench.gz.markTitle', { plain: fmtBytes(f.size), stored: fmtBytes(f.stored) })}>{t('bench.gz.mark')}</span>{' '}<span data-live={k} /> · <span data-stored-now="">{t('bench.gz.storedNow', { stored: fmtBytes(f.stored) })}</span></>
            ) : <span data-live={k} />
          ) : f.gz ? (
            <>
              <span className={views.kind} data-gz-mark="" title={t('bench.gz.markTitle', { plain: fmtBytes(f.size), stored: fmtBytes(f.stored) })}>{t('bench.gz.mark')}</span>{' '}
              {t('bench.gz.sizes', { plain: fmtBytes(f.size), stored: fmtBytes(f.stored) })} · {t('bench.files.rows', { n: fmtCount(f.rows) })}
            </>
          ) : `${fmtBytes(f.size)} · ${t('bench.files.rows', { n: fmtCount(f.rows) })}`}
          {' · '}
          <span className={styles.fileState}>{t(idle ? 'bench.files.open' : debug && f.state === 'writing' ? 'bench.files.debugOn' : `bench.files.${f.state}`)}</span>
          {idle && <span className={styles.fileNote}> · {t('bench.files.openHelp')}</span>}
          {debug && !free && <span className={styles.fileNote} data-why="debug-writing"> · {t('bench.files.debugWriting')}</span>}
          {kept !== null && kept !== '' && <span className={styles.fileNote} data-dlog-kept=""> · {kept}</span>}
          {where(f)}
          {f.compressing && <span className={styles.fileNote} data-compressing=""> · {t('bench.gz.compressing')}</span>}
          {f.error !== null && <span className={styles.trip}> {f.error}</span>}
        </span>
        <span className={`${styles.fileActions} ${views.fileActions}`} onKeyDown={(e) => { if (e.key === 'Escape' && confirm === k) setConfirm(null); }}>
          {confirm === k ? (
            <>
              <span className={views.ask}>{t('bench.files.confirm')}</span>
              <button type="button" className={styles.btnDanger} onClick={() => { setConfirm(null); run(() => client.remove(f.session, f.id)); }}>{t('bench.files.yes')}</button>
              <button type="button" className={styles.btn} autoFocus onClick={() => setConfirm(null)}>{t('bench.files.no')}</button>
            </>
          ) : (
            <>
              <button type="button" className={styles.btn} data-act="download" disabled={!free || pending.has(k)} title={why ?? (trace ? t('bench.files.debugTraceTitle') : debug ? t('bench.files.debugEventsTitle') : undefined)} onClick={() => download(f, trace)}>
                {pending.has(k) ? t('bench.files.preparing') : t('bench.files.download')}
              </button>
              {trace ? (
                // G9b: the trace downloads compressed (it may be gigabytes as text); plain stays offered.
                <button type="button" className={styles.btnQuiet} data-act="download-plain" disabled={!free || pending.has(k)} title={why ?? t('bench.files.plainTitle')} onClick={() => download(f, false)}>{t('bench.files.plain')}</button>
              ) : (
                <button type="button" className={styles.btnQuiet} data-act="download-gz" disabled={!free || pending.has(k)} title={why ?? t('bench.gz.downloadTitle')} aria-label={t('bench.gz.downloadTitle')} onClick={() => download(f, true)}>{t('bench.gz.download')}</button>
              )}
              {copying && free && !f.saved && !debug && (
                <button type="button" className={styles.btn} data-act="folder-save" disabled={pending.has(`s:${k}`)} onClick={() => save(f)}>
                  {pending.has(`s:${k}`) ? t('bench.folder.saving') : t('bench.folder.save')}
                </button>
              )}
              <button type="button" className={styles.btnQuiet} data-act="file-delete" disabled={!free || pending.has(k) || locked.has(k)} title={why} onClick={() => setConfirm(k)}>{t('bench.files.delete')}</button>
            </>
          )}
        </span>
      </li>
    );
  };

  // C9: the files the search and filters keep, in the sort's order. The search also finds the nickname and the kind's words.
  const now = Date.now();
  const kindWords = (f: FileView): string => (f.kind === 'data' ? '' : f.kind === 'stick' ? t('bench.files.stick', { model: f.model, serial: f.serial }) : f.kind === 'debug' ? t(isTrace(f) ? 'bench.files.debugTrace' : 'bench.files.debugEvents') : t(`bench.files.${f.kind}`));
  const shown = sortFiles(filterOn(filter) ? files.filter((f) => fileMatches(f, filter, now, `${nickOf(`${f.model}:${f.serial}`)} ${kindWords(f)} ${t(`bench.ff.kind.${f.kind}`)}`)) : files, sort);
  const filtered = shown.length < files.length;
  const current = shown.filter((f) => f.current);
  const found = shown.filter((f) => !f.current);
  const meters = instruments.filter(readsFiles);
  return (
    <>
      <div className={frame.toolbar}>
        <h2 className={frame.viewTitle}>{t('bench.files.title')}</h2>
        <p className={frame.viewNote}>{t('bench.files.kept')}</p>
      </div>
      <div className={views.files}>
        <section className={`${frame.panel} ${views.folder}`} aria-label={t('bench.folder.pick')}>
          <FolderBar folder={folder} busy={busy} files={files} client={client} run={run} />
        </section>
        <div className={`${frame.panel} ${views.list}`}>
          <header className={frame.panelHead}>
            <h3 className={`${frame.panelTitle} ${views.title}`}><Icon name="files" size={16} />{t('bench.files.list')}</h3>
            <span className={views.count} data-testid="bench-files-count" aria-label={filtered ? t('bench.ff.countLabel', { n: fmtCount(shown.length), total: fmtCount(files.length) }) : undefined}>
              {filtered ? t('bench.ff.count', { n: fmtCount(shown.length), total: fmtCount(files.length) }) : fmtCount(files.length)}
            </span>
          </header>
          {files.length > 0 && <FilesBar files={files} filter={filter} onFilter={setFilter} sort={sort} onSort={onSort} nickOf={nickOf} />}
          <section className={`${styles.files} ${views.fileScroll}`} id="bench-files" tabIndex={-1} ref={root} aria-label={t('bench.files.title')} data-testid="bench-files">
            {files.length === 0 && <p className={views.none}>{t('bench.files.empty')}</p>}
            {files.length > 0 && shown.length === 0 && (
              <p className={views.none} data-testid="bench-files-none">
                {t('bench.ff.none')}{' '}
                <button type="button" className={styles.btnSmall} onClick={() => setFilter(NO_FILTER)}>{t('bench.ff.clear')}</button>
              </p>
            )}
            {current.length > 0 && (
              <>
                <p className={views.group}>{t('bench.files.session')}<span className={views.count}>{fmtCount(current.length)}</span></p>
                <ul className={styles.fileList}>{current.map(row)}</ul>
              </>
            )}
            {found.length > 0 && (
              <>
                <div className={views.groupHead}>
                  <h3 className={views.group}>{t('bench.files.recoveredTitle')}<span className={views.count}>{fmtCount(found.length)}</span></h3>
                  <p className={views.groupNote}>{t('bench.files.recoveredHelp')}</p>
                </div>
                <ul className={styles.fileList}>{found.map(row)}</ul>
              </>
            )}
          </section>
        </div>
        <div className={views.side}>
          <CombineFiles files={files} busy={busy} client={client} onLock={setLocked} />
          <section className={frame.panel} aria-label={t('bench.files.analyse')}>
            <header className={frame.panelHead}><h3 className={frame.panelTitle}>{t('bench.files.analyse')}</h3></header>
            <div className={frame.panelBody}>
              <p className={styles.hint}>{t('bench.files.analyseHelp')}</p>
              <div className={views.links}>
                <a className={views.link} href="/inl-dnl/main" target="_blank" rel="noopener"><span>{t('bench.files.inl')}</span><Icon name="external" size={14} /></a>
                <a className={views.link} href="/plotter/main" target="_blank" rel="noopener"><span>{t('bench.files.plotter')}</span><Icon name="external" size={14} /></a>
              </div>
            </div>
          </section>
          <section className={frame.panel} aria-label={t('bench.stick.title')}>
            <header className={frame.panelHead}><h3 className={`${frame.panelTitle} ${views.title}`}><Icon name="usb" size={15} />{t('bench.files.onMeter')}</h3></header>
            <div className={frame.panelBody}>
              <p className={styles.hint}>{t('bench.files.onMeterHelp')}</p>
              {meters.length > 0 && (
                <ul className={views.meters}>
                  {meters.map((m) => (
                    <li key={m.key} className={views.meter} data-status={m.status}>
                      <span className={views.mark} aria-hidden="true" />
                      <span className={views.meterName}>
                        <b>{m.nickname !== '' ? m.nickname : m.model}</b>
                        <span>{m.nickname !== '' ? `${m.model} ${m.serial}` : m.serial}</span>
                      </span>
                      <button type="button" className={styles.btnSmall} data-act="meter-files" data-key={m.key} aria-label={t('bench.files.browseOf', { name: instName(m) })} onClick={() => onMeterFiles(m.key)}>
                        <Icon name="panel" size={14} />
                        {t('bench.files.browse')}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

export default memo(FilesList);
