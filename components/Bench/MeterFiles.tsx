import React, { useState, useSyncExternalStore } from 'react';
import { offerDownload } from '../../lib/serial/logger/download';
import { realRefusal } from '../../lib/bench/scpi/policy';
import { fileWords, isSupply, MeterFilesMemory, NO_FILES, readsFiles, stickWait, type Said, type Where } from '../../lib/bench/view/stick';
import type { BenchClient } from '../../lib/bench/worker/client';
import { type BusyView, errorText, type InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import Busy from './Busy';
import HelpNote from './frame/HelpNote';
import { fmtBytes, fmtCount } from './live';
import { instName, whyText } from './Nickname';

/** Each meter's last list, the read it started and what was said, for the visit (a card turned over or the details
 * opened again find them; a read that ends while the front shows is said when the back is shown again). */
const MEMORY = new MeterFilesMemory();
const subscribe = (l: () => void): (() => void) => MEMORY.subscribe(l);

const say = (s: Said, t: TFunc): string => t(s.key, s.vars);

const clockOf = (t: number): string => {
  const d = new Date(t);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

interface Props {
  inst: InstrumentView;
  client: BenchClient;
  /** The page's waits: given where this section draws its meter's wait itself (a card's back, whose head then
   * leaves it out); the bench view's details leave it out, as the front beside them draws it. */
  busy?: readonly BusyView[];
}

/**
 * Step M6b (D76, D77): "Files on the meter" on a meter's card back and in the bench view's details. **List** its
 * USB stick (or internal memory on a second button): each file's rows as the meter said and the size and read time
 * estimated from them; **Read to this computer** saves a file byte for byte under the meter's own name as a stick
 * file (in Files, with Download and the folder), with its wait in bytes, rate and time left after 150 ms, and
 * **Cancel**, which keeps nothing but waits for the meter to finish sending (a line sent into the reply would cut
 * it short). Every refusal of the worker is said in words; nothing was sent then. A supply's files are not read
 * (D77): its section says how to read them, with no buttons. Built and checked on simulated meters only.
 */
export default function MeterFiles({ inst, client, busy }: Props) {
  const { t } = useI18n();
  const key = inst.key;
  const s = useSyncExternalStore(subscribe, () => MEMORY.get(key), () => NO_FILES);
  const [getting, setGetting] = useState(false);
  if (isSupply(inst)) {
    return (
      <div className={tools.block} data-testid="bench-meterfiles" data-kind="supply">
        <p className={tools.label}>{t('bench.stick.titleSupply')}</p>
        <p className={tools.note} data-said="supply">{t('bench.stick.supply')}</p>
      </div>
    );
  }
  if (!readsFiles(inst)) return null;

  const linked = inst.status === 'connected';
  // X9 (D81): not on a real meter until the owner's first test (the worker refuses it too): off, with the sentence.
  const noList = realRefusal('stick-list', inst.simulated) !== null;
  const noRead = realRefusal('stick-read', inst.simulated) !== null;
  const wait = busy !== undefined ? stickWait(busy, key) : undefined;
  const working = inst.files === true || s.listing !== null || s.reading !== null;
  const reading = s.reading !== null || (inst.files === true && s.listing === null);

  const list = (where: Where): void => {
    MEMORY.set(key, { listing: where, outcome: null });
    client.stickList(key, where).then(
      (r) => MEMORY.set(key, { listing: null, where: r.where, files: r.files ?? [], t: r.t ?? Date.now() }),
      (e: unknown) => MEMORY.set(key, { listing: null, outcome: { kind: 'refused', reason: errorText(e) } }),
    );
  };
  const read = (where: Where, name: string): void => {
    MEMORY.set(key, { reading: { where, name }, cancelled: false, outcome: null });
    client.stickRead(key, where, name).then(
      (r) => MEMORY.set(key, { reading: null, outcome: r.read !== undefined ? { kind: 'read', read: r.read } : null }),
      (e: unknown) => MEMORY.set(key, { reading: null, outcome: { kind: 'refused', reason: errorText(e) } }),
    );
  };
  const cancel = (): void => {
    MEMORY.set(key, { cancelled: true });
    client.stickCancel(key).catch((e: unknown) => MEMORY.set(key, { outcome: { kind: 'refused', reason: errorText(e) } }));
  };
  const download = (session: string, id: string): void => {
    setGetting(true);
    client.download(session, id).then(({ blob, name }) => offerDownload(blob, name), (e: unknown) => MEMORY.set(key, { outcome: { kind: 'refused', reason: errorText(e) } })).finally(() => setGetting(false));
  };

  const o = s.outcome;
  return (
    <div className={tools.block} data-testid="bench-meterfiles" data-kind="meter" data-working={working ? '' : undefined}>
      <p className={tools.label}>{t('bench.stick.title')}</p>
      <HelpNote about={t('bench.stick.title')}>{t('bench.stick.intro')}</HelpNote>
      <div className={tools.row}>
        <button type="button" className={bench.btnSmall} data-act="stick-list" data-where="EXT" disabled={!linked || working || noList} aria-label={t('bench.stick.listExtAria', { name: instName(inst) })} onClick={() => list('EXT')}>
          {t('bench.stick.listExt')}
        </button>
        <button type="button" className={bench.btnSmall} data-act="stick-list" data-where="INT" disabled={!linked || working || noList} title={t('bench.stick.listIntHelp')} onClick={() => list('INT')}>
          {t('bench.stick.listInt')}
        </button>
      </div>
      {!linked && <p className={tools.note} data-said="unlinked">{t('bench.stick.unlinked')}</p>}
      {(noList || noRead) && <p className={tools.note} data-said="untried">{t('bench.untried')}</p>}
      {s.files !== null && s.where !== null && (
        <>
          <p className={tools.note} data-said="listed" data-where={s.where} data-n={s.files.length}>
            {t(s.where === 'EXT' ? 'bench.stick.listedExt' : 'bench.stick.listedInt', { n: s.files.length, time: clockOf(s.t ?? 0) })}
          </p>
          {s.files.length > 0 && (
            <ul className={tools.stickList}>
              {s.files.map((f) => (
                <li key={f.name} data-file={f.name} data-rows={f.rows ?? undefined} data-bytes={f.bytes ?? undefined}>
                  <span className={tools.stickName}>{f.name}</span>
                  <span className={tools.stickMeta}>{fileWords(f, fmtBytes, fmtCount).map((w) => say(w, t)).join(' · ')}</span>
                  <button type="button" className={bench.btnSmall} data-act="stick-read" data-file={f.name} disabled={!linked || working || noRead} aria-label={t('bench.stick.readAria', { name: f.name })} onClick={() => read(s.where as Where, f.name)}>
                    {t('bench.stick.read')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {wait !== undefined && <Busy busy={wait} />}
      {reading && (
        <div className={tools.row} data-said="reading">
          <span className={tools.note}>{s.reading !== null ? t('bench.stick.readingName', { name: s.reading.name }) : t('bench.stick.readingSome')}</span>
          <button type="button" className={bench.btnSmall} data-act="stick-cancel" disabled={s.cancelled} onClick={cancel}>
            {t('bench.stick.cancel')}
          </button>
        </div>
      )}
      {reading && s.cancelled && <p className={tools.note} data-said="cancelling">{t('bench.stick.cancelling')}</p>}
      {working && <p className={tools.note} data-said="held">{t('bench.stick.held')}</p>}
      {o !== null && o.kind === 'refused' && <p className={tools.refused} role="alert" data-said="refused">{whyText(o.reason, t)}</p>}
      {o !== null && o.kind === 'read' && o.read.result === 'saved' && o.read.file !== null && (
        <div className={tools.row} data-said="saved" data-name={o.read.file.name} data-bytes={o.read.bytes}>
          <p className={tools.saved}>
            {t('bench.stick.saved', { name: o.read.name, as: o.read.file.name, size: fmtBytes(o.read.bytes), lines: fmtCount(o.read.rows), rate: fmtBytes(o.read.rate) })}
          </p>
          <button type="button" className={bench.btnSmall} data-act="stick-download" disabled={getting} onClick={() => { const f = o.read.file; if (f !== null) download(f.session, f.id); }}>
            {t('bench.files.download')}
          </button>
        </div>
      )}
      {o !== null && o.kind === 'read' && o.read.result === 'cancelled' && <p className={tools.note} data-said="cancelled">{t('bench.stick.cancelled', { name: o.read.name })}</p>}
      {o !== null && o.kind === 'read' && o.read.result === 'failed' && (
        <p className={tools.refused} role="alert" data-said="failed">{t('bench.stick.failed', { name: o.read.name, why: whyText(o.read.reason, t) })}</p>
      )}
    </div>
  );
}
