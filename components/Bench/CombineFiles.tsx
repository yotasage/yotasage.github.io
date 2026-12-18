import React, { useId, useState } from 'react';
import { COMBINE_DEFAULT_MS, COMBINE_MAX_FILES, COMBINE_RATES_MS } from '../../lib/bench/log/combine';
import { combineListed, combineWhy } from '../../lib/bench/view/clocks';
import type { BenchClient } from '../../lib/bench/worker/client';
import { type BusyView, type CombineReply, errorText, type FileView } from '../../lib/bench/worker/protocol';
import { offerDownload } from '../../lib/serial/logger/download';
import { useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import frame from '../../styles/BenchFrame.module.css';
import HelpNote from './frame/HelpNote';
import Busy from './Busy';
import { fmtBytes, fmtCount } from './live';
import { whyText } from './Nickname';
import { clockText } from './StopAfter';

interface Props {
  files: readonly FileView[];
  busy: readonly BusyView[];
  client: BenchClient;
  /** The files being combined (their Delete is off meanwhile: a file deleted mid-way would fail the combine). */
  onLock: (keys: ReadonlySet<string>) => void;
}

const fileKey = (f: FileView): string => `${f.session}/${f.id}`;
const NONE: ReadonlySet<string> = new Set();

/**
 * Step M6a (D73): "Combine files", a section of its own right after Files (FilesList renders it). Each data file with a tick box (one that cannot be combined
 * is shown off with the reason, `combineWhy`); this session's finished files of every reading are ticked by default,
 * earlier sessions' are not (a default the visitor changes in place). A rate from `COMBINE_RATES_MS` (1 s by
 * default), **Make a combined file** (`client.combine`), its `combine` wait after 150 ms with rows and time left,
 * then a sentence on what was made (a file without rows said as such) with Download and ".gz" (L2: compressed); the file is also in the list
 * above like any other (Download, the folder, Delete).
 */
export default function CombineFiles({ files, busy, client, onLock }: Props) {
  const { t, locale } = useI18n();
  const id = useId();
  const [own, setOwn] = useState<Readonly<Record<string, boolean>>>({});
  const [rate, setRate] = useState(COMBINE_DEFAULT_MS);
  const [running, setRunning] = useState(false);
  const [made, setMade] = useState<CombineReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [getting, setGetting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const list = files.filter(combineListed);
  if (list.length === 0) {
    return (
      <section className={frame.panel} aria-labelledby={`${id}-title`}>
        <header className={frame.panelHead}><h3 className={frame.panelTitle} id={`${id}-title`}>{t('bench.comb.title')}</h3></header>
        <div className={frame.panelBody}><p className={bench.hint}>{t('bench.comb.none')}</p></div>
      </section>
    );
  }
  const ticked = (f: FileView): boolean => combineWhy(f) === '' && (own[fileKey(f)] ?? f.current);
  const picked = list.filter(ticked);
  const waits = busy.filter((b) => b.what === 'combine');

  const make = (): void => {
    const keys = new Set(picked.map(fileKey));
    setRunning(true);
    setCancelling(false);
    setCancelled(false);
    setError(null);
    setMade(null);
    onLock(keys);
    client.combine(picked.map((f) => ({ session: f.session, id: f.id })), rate).then(
      (r) => setMade(r),
      (e: unknown) => {
        const why = errorText(e);
        if (why === 'Cancelled.') setCancelled(true);
        else setError(t('bench.comb.refused', { why: whyText(why, t) }));
      },
    ).finally(() => { setRunning(false); setCancelling(false); onLock(NONE); });
  };
  // BL538: stops the file being made at its next slice; the worker deletes the half-made file.
  const cancel = (): void => {
    setCancelling(true);
    client.combineCancel().catch((e: unknown) => { setCancelling(false); setError(errorText(e)); });
  };
  // L2 (the owner, 2026-12-17): plain, or compressed as `.gz` as a file of the Files view is (BL552).
  const download = (r: CombineReply, gz = false): void => {
    setGetting(true);
    client.download(r.session, r.id, gz).then(({ blob, name }) => offerDownload(blob, name), (e: unknown) => setError(errorText(e))).finally(() => setGetting(false));
  };
  const at = (ms: number | null): string => (ms === null ? '' : clockText(ms, locale));
  const doneText = (r: CombineReply): string => (r.rows === 0
    ? t('bench.comb.doneEmpty', { name: r.name })
    : t('bench.comb.done', { name: r.name, rows: fmtCount(r.rows), cols: String(r.columns.length), first: at(r.first), last: at(r.last) }));

  return (
    <section className={frame.panel} aria-labelledby={`${id}-title`} data-testid="bench-combine" data-running={running ? '' : undefined}>
      <header className={frame.panelHead}>
        <h3 className={frame.panelTitle} id={`${id}-title`}>{t('bench.comb.title')}</h3>
      </header>
      <div className={frame.panelBody}>
        <HelpNote about={t('bench.comb.title')}>{t('bench.comb.help')}</HelpNote>
      <fieldset className={tools.combFiles} disabled={running}>
        <legend className={tools.label}>{t('bench.comb.files')}</legend>
        <ul className={tools.setList}>
          {list.map((f) => {
            const why = combineWhy(f);
            return (
              <li key={fileKey(f)} data-file={f.name} data-why={why === '' ? undefined : why}>
                <label className={tools.tick}>
                  <input type="checkbox" data-act="comb-pick" checked={ticked(f)} disabled={why !== ''} onChange={(e) => setOwn((o) => ({ ...o, [fileKey(f)]: e.target.checked }))} />
                  <span className={tools.mono}>{f.name}</span>
                </label>
                <span className={tools.note}>
                  {fmtBytes(f.size)} · {t('bench.files.rows', { n: fmtCount(f.rows) })}
                  {!f.current && <> · {t('bench.comb.earlier')}</>}
                  {why !== '' && <> · {t(why)}</>}
                </span>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <div className={tools.row}>
        <label className={tools.label} htmlFor={`${id}-rate`}>{t('bench.comb.rate')}</label>
        <select id={`${id}-rate`} className={bench.select} data-act="comb-rate" value={rate} disabled={running} onChange={(e) => setRate(Number(e.target.value))}>
          {COMBINE_RATES_MS.map((ms) => <option key={ms} value={ms}>{t('bench.comb.rateOpt', { s: String(ms / 1000) })}</option>)}
        </select>
 <button type="button" className={bench.btnPrimary} data-act="comb-make" disabled={running || picked.length === 0 || picked.length > COMBINE_MAX_FILES} onClick={make}>
          {running ? t('bench.comb.making') : t('bench.comb.make')}
        </button>
        {running && (
          <button type="button" className={bench.btnSmall} data-act="comb-cancel" disabled={cancelling} onClick={cancel}>
            {cancelling ? t('bench.comb.cancelling') : t('bench.comb.cancel')}
          </button>
        )}
      </div>
      {picked.length === 0 && <p className={tools.note}>{t('bench.comb.noPick')}</p>}
      {picked.length > COMBINE_MAX_FILES && <p className={tools.refused}>{t('bench.comb.tooMany', { n: String(COMBINE_MAX_FILES) })}</p>}
      {waits.map((b) => <Busy key={b.id} busy={b} after={150} />)}
      {made !== null && (
        <p className={tools.ok} role="status" data-said="made" data-name={made.name} data-rows={made.rows}>
          {doneText(made)}{' '}
          <button type="button" className={bench.btnSmall} data-act="comb-download" disabled={getting} onClick={() => download(made)}>{t('bench.comb.download')}</button>{' '}
          <button type="button" className={bench.btnSmall} data-act="comb-download-gz" disabled={getting} title={t('bench.gz.downloadTitle')} aria-label={t('bench.gz.downloadTitle')} onClick={() => download(made, true)}>{t('bench.gz.download')}</button>
        </p>
      )}
      {cancelled && <p className={tools.note} role="status" data-said="cancelled">{t('bench.comb.cancelled')}</p>}
      {error !== null && <p className={tools.refused} role="alert" data-said="refused">{error}</p>}
      </div>
    </section>
  );
}
