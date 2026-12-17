import React from 'react';
import { disconnectBeside, linkButton } from '../../lib/bench/view/linkSlot';
import type { BenchSettings } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import styles from '../../styles/BenchDeck.module.css';
import ActionSlot from './ActionSlot';
import Confirm from './Confirm';
import { StartButton } from './LogPlan';

/**
 * A front's actions, at the right end of its line (moved out of FrontPanel in C7f): Forget (an absent real
 * instrument), Start or Stop, BL550's slots (Pause or Resume, Disconnect or Connect: each pair takes turns in one
 * place), Details. C7f: a lost or not-answering instrument has Connect in the link's slot (`connect`, from
 * `useConnect`) and Disconnect in Pause's, as on its card.
 */
export default function FrontActions({ inst, client, run, settings, guard, connect, onDetails, detailsOpen }: {
  inst: InstrumentView;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
  settings: BenchSettings;
  guard: () => string | null;
  connect: { waits: boolean; press: () => void };
  onDetails: (key: string) => void;
  detailsOpen: boolean | null;
}) {
  const { t } = useI18n();
  const key = inst.key;
  const canLog = !inst.logging && inst.loggable;
  const guardMine = (): string | null => (inst.logging ? guard() : null);
  const link = linkButton(inst.status);
  const beside = disconnectBeside(inst.status);
  const disconnect = <Confirm label={t('bench.panel.disconnect')} className={bench.btnSmall} act="disconnect" disabled={inst.files} guard={guardMine} question={(time) => t('bench.guard.ends', { time })} yes={t('bench.guard.yes')} no={t('bench.guard.no')} onYes={() => run(() => client.disconnect(key))} />;
  return (
    <span className={styles.slimEnd}>
      {(inst.status === 'absent' || inst.status === 'disconnected') && !inst.simulated && <button type="button" className={bench.btnSmall} onClick={() => run(() => client.forget(key))}>{t('bench.panel.forget')}</button>}
      {inst.logging ? (
        <Confirm label={t('bench.log.stop')} className={bench.btnSmall} act="stop" guard={guardMine} question={(time) => t('bench.guard.stopOne', { time })} yes={t('bench.guard.yesStop')} no={t('bench.guard.no')} onYes={() => run(() => client.stopLog([key]))} />
      ) : (
        <StartButton inst={inst} settings={settings} client={client} run={run} className={bench.btnSmall} act="start" primary disabled={!canLog} label={t('bench.log.start')} />
      )}
      {/* BL550 (C7e): Pause and Resume, and Disconnect and Connect, each take turns in one place; lost or not answering
          (C7f), Disconnect stands in Pause's place and Connect in its own, so the row keeps its boxes (also wrapped). */}
      {(inst.status === 'connected' || inst.status === 'paused' || beside) && (
        <ActionSlot slot="read" ghosts={[{ className: bench.btnSmall, label: t('bench.panel.give') }, { className: bench.btnSmall, label: t('bench.panel.take') }, { className: bench.btnSmall, label: t('bench.panel.disconnect') }]}>
          {beside ? disconnect : inst.status === 'connected' ? <button type="button" className={bench.btnSmall} data-act="give" disabled={inst.files} title={t('bench.panel.giveHelp')} onClick={() => run(() => client.panel(key, true))}>{t('bench.panel.give')}</button>
            : <button type="button" className={bench.btnSmall} data-act="take" data-primary="" onClick={() => run(() => client.panel(key, false))}>{t('bench.panel.take')}</button>}
        </ActionSlot>
      )}
      {link !== null && (
        <ActionSlot slot="link" ghosts={[{ className: bench.btnSmall, label: t('bench.panel.disconnect') }, { className: bench.btnSmall, label: t('bench.panel.connect') }]}>
          {link === 'disconnect' ? disconnect
            : <button type="button" className={bench.btnSmall} data-act="connect" data-primary="" disabled={connect.waits} aria-busy={connect.waits || undefined} title={beside ? t('bench.link.connectHelp') : undefined} onClick={connect.press}>{t('bench.panel.connect')}</button>}
        </ActionSlot>
      )}
      {detailsOpen === null && <button type="button" className={bench.btnSmall} data-act="front-details" title={t('bench.deck.toDetailsHelp')} onClick={() => onDetails(key)}>{t('bench.deck.toDetails')}</button>}
    </span>
  );
}
