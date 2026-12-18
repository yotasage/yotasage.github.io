import React, { useEffect, useRef, useState } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, FileView, FolderView } from '../../lib/bench/worker/protocol';
import { canPickFolder } from '../../lib/serial/logger/download';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import Busy from './Busy';
import HelpNote from './frame/HelpNote';
import Icon from './frame/icons';
import { folderPermission, loadFolder, pickFolder, saveFolder } from './folder';
import { fmtBytes } from './live';

interface Props {
  /** The worker's view of the folder (null: none is set there). */
  folder: FolderView | null;
  busy: readonly BusyView[];
  files: readonly FileView[];
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
}

/** What the page says beside the worker's state: a kept folder waiting for a click, a stop to undo, a refusal. */
type Said = { k: 'stopped'; name: string } | { k: 'notGranted'; name: string } | { k: 'pickFailed'; why: string } | { k: 'gesture' } | { k: 'notKept' } | null;

/** Short waits show nothing (every wait from 150 ms is shown). */
const SHOW_AFTER_MS = 150;

const ago = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`;
};

/**
 * The live copy to a folder (D68, step K4), at the top of the files section. Off by default; where the browser
 * cannot write to a folder (Firefox, phones) one line says so and nothing else is shown. A folder kept from an
 * earlier visit is posted to the worker on load only while its permission holds; otherwise "Reconnect folder" asks
 * on a click. Stop copying can be undone, and the copy's waits show in bytes with time left.
 */
export default function FolderBar({ folder, busy, files, client, run }: Props) {
  const { t } = useI18n();
  const [supported, setSupported] = useState<boolean | null>(null);
  // The folder the page holds: picked now, or kept from an earlier visit (`asking` until its permission is given).
  const handle = useRef<FileSystemDirectoryHandle | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const ok = canPickFolder();
    setSupported(ok);
    if (!ok) return undefined;
    let dead = false;
    void (async () => {
      const h = await loadFolder();
      if (h === null || dead) return;
      handle.current = h;
      if ((await folderPermission(h)) === 'granted') {
        if (!dead) run(() => client.folder(h));
      } else if (!dead) setAsking(h.name);
    })();
    return () => { dead = true; };
  }, [client, run]);

  // "Last copied … ago" moves on by itself.
  useEffect(() => {
    if (folder === null) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [folder]);

  if (supported === null) return null;
  if (!supported) return <p className={styles.hint} data-testid="bench-folder" data-folder="unsupported">{t('bench.folder.unsupported')}</p>;

  const use = (h: FileSystemDirectoryHandle): void => {
    handle.current = h;
    setAsking(null);
    setSaid(null);
    run(async () => {
      await client.folder(h);
      if (!(await saveFolder(h))) setSaid({ k: 'notKept' });
    });
  };
  const pick = (): void => {
    void pickFolder().then((r) => {
      if ('handle' in r) use(r.handle);
      else if (r.why === 'gesture') setSaid({ k: 'gesture' });
      else if (r.why === 'error') setSaid({ k: 'pickFailed', why: r.message });
    });
  };
  const reconnect = (): void => {
    const h = handle.current;
    if (h === null) { pick(); return; }
    void folderPermission(h, true).then((p) => {
      if (p === 'granted') use(h);
      else setSaid({ k: 'notGranted', name: h.name });
    });
  };
  const stop = (): void => {
    const name = folder !== null ? folder.name : asking ?? (handle.current !== null ? handle.current.name : '');
    setAsking(null);
    setSaid({ k: 'stopped', name });
    run(async () => {
      if (folder !== null) await client.folder(null);
      await saveFolder(null);
    });
  };
  const undo = (): void => {
    const h = handle.current;
    if (h === null) return;
    void folderPermission(h).then((p) => (p === 'granted' ? use(h) : (setSaid(null), setAsking(h.name))));
  };

  const state = folder !== null ? folder.state : asking !== null ? 'ask' : 'none';
  const copies = busy.filter((b) => b.what === 'copy');
  // BL527: a wait's file is its session and id (a recovered file may share an id with one of this session).
  const nameOf = (b: BusyView): string | undefined => {
    if (b.key === null) return undefined;
    if (b.session !== undefined) return files.find((x) => x.id === b.key && x.session === b.session)?.name;
    const same = files.filter((x) => x.id === b.key);
    return same.length === 1 ? same[0].name : undefined;
  };
  const btn = (act: string, label: string, on: () => void, primary = false) => (
    <button type="button" className={primary ? styles.btnPrimary : styles.btn} data-act={act} onClick={on}>{act === 'folder-pick' && <Icon name="folder" size={14} />}{label}</button>
  );

  return (
    <div className={tools.folder} data-testid="bench-folder" data-folder={state}>
      {state === 'none' && (
        <>
          <div className={tools.row}>{btn('folder-pick', t('bench.folder.pick'), pick)}<span className={tools.note}>{t('bench.folder.offShort')}</span></div>
          <HelpNote about={t('bench.folder.pick')}>{t('bench.folder.off')}</HelpNote>
        </>
      )}
      {state === 'ask' && (
        <div className={tools.folderWarn} role="status">
          <p className={tools.folderText}>{t('bench.folder.ask', { name: asking ?? '' })}</p>
          <div className={tools.row}>{btn('folder-reconnect', t('bench.folder.reconnect'), reconnect, true)}{btn('folder-stop', t('bench.folder.stop'), stop)}</div>
        </div>
      )}
      {folder !== null && folder.state !== 'copying' && (
        <div className={tools.folderAlert} role="alert" data-testid="bench-folder-reconnect">
          <p className={tools.folderText}>{folder.state === 'refused' ? t('bench.folder.refused', { name: folder.name }) : t('bench.folder.failed', { name: folder.name, why: folder.error ?? '' })}</p>
          <div className={tools.row}>
            {btn('folder-reconnect', t('bench.folder.reconnect'), reconnect, true)}
            {folder.state === 'failed' && btn('folder-change', t('bench.folder.change'), pick)}
            {btn('folder-stop', t('bench.folder.stop'), stop)}
          </div>
        </div>
      )}
      {folder !== null && folder.state === 'copying' && (
        <>
          <p className={tools.folderText}>
            <span data-folder-name="">{t('bench.folder.copying', { name: folder.name })}</span>{' '}
            <span className={tools.note} data-folder-last="">{folder.last !== null ? t('bench.folder.last', { ago: ago(now - folder.last) }) : t('bench.folder.nothing')}</span>{' '}
            {folder.files > 0 && folder.behind > 0 && (
              <span className={tools.note} data-folder-behind="">{t(folder.files === 1 ? 'bench.folder.behind1' : 'bench.folder.behind', { n: folder.files, bytes: fmtBytes(folder.behind) })}</span>
            )}
          </p>
          <div className={tools.row}>{btn('folder-change', t('bench.folder.change'), pick)}{btn('folder-stop', t('bench.folder.stop'), stop)}</div>
          <HelpNote about={t('bench.folder.pick')}>{t('bench.folder.before')}</HelpNote>
        </>
      )}
      {said !== null && (
        <p className={said.k === 'stopped' ? tools.note : tools.refused} role="status" data-folder-said={said.k}>
          {said.k === 'stopped' && <>{t('bench.folder.stopped', { name: said.name })}{' '}{handle.current !== null && <button type="button" className={styles.linkBtn} data-act="folder-undo" onClick={undo}>{t('bench.folder.undo')}</button>}</>}
          {said.k === 'notGranted' && t('bench.folder.notGranted', { name: said.name })}
          {said.k === 'pickFailed' && t('bench.folder.pickFailed', { why: said.why })}
          {said.k === 'gesture' && t('bench.folder.gesture')}
          {said.k === 'notKept' && t('bench.folder.notKept')}
        </p>
      )}
      {copies.map((b) => <Busy key={b.id} busy={b} bytes about={nameOf(b)} after={SHOW_AFTER_MS} />)}
    </div>
  );
}
