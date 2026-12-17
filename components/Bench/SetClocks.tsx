import React, { useRef, useState } from 'react';
import { clockWords, type Said, setChoice, settable } from '../../lib/bench/view/clocks';
import type { BenchClient } from '../../lib/bench/worker/client';
import { type BusyView, type ClockResult, type ClockView, errorText, type InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import d from '../../styles/BenchDiag.module.css';
import tools from '../../styles/BenchTools.module.css';
import Busy from './Busy';
import { useModal } from './diagOpen';
import { instName, whyText } from './Nickname';

interface Props {
  instruments: readonly InstrumentView[];
  waits: readonly BusyView[];
  client: BenchClient;
  /** Told when the set starts and ends (the section's buttons are off meanwhile). */
  onRunning: (on: boolean) => void;
  onClose: () => void;
}

type Phase = 'pick' | 'confirm' | 'running' | 'done';

const say = (s: Said, t: TFunc): string => t(s.key, s.vars);

const offsetText = (c: ClockView | null, t: TFunc): string => (c === null ? t('bench.clock.notMeasured') : say(clockWords(c), t));

/**
 * Step M6a (D75): "Set clocks from this computer", a native modal dialog (as the diagnostics view). Each connected
 * HMC8012 and HMC8042 with its measured offset and a tick box (`setChoice`: a meter ticked only when its own log is
 * known off, one whose own log runs cannot be ticked, a supply never ticked by default, with the sentence why).
 * **Set the ticked clocks…** says in place exactly what is sent and to whom; **Set the clocks** sends it
 * (`client.setClocks`, only ticked supplies in `supplies`); then each one's result with its offset before and after,
 * a refusal or failure in words and its error queue. Escape is held while the set runs.
 */
export default function SetClocks({ instruments, waits, client, onRunning, onClose }: Props) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement | null>(null);
  const firstRef = useRef<HTMLElement | null>(null);
  useModal(ref, () => firstRef.current);
  const list = settable(instruments);
  const [own, setOwn] = useState<Readonly<Record<string, boolean>>>({});
  const [phase, setPhase] = useState<Phase>('pick');
  const [results, setResults] = useState<readonly ClockResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<readonly string[]>([]);
  const choices = list.map((i) => ({ inst: i, c: setChoice(i) }));
  const ticked = (key: string): boolean => {
    const x = choices.find((y) => y.inst.key === key);
    if (x === undefined || !x.c.can) return false;
    return own[key] ?? x.c.ticked;
  };
  const picked = choices.filter((x) => ticked(x.inst.key));
  const firstCan = choices.findIndex((x) => x.c.can);
  const names = (keys: readonly string[]): string => keys.map((k) => {
    const i = instruments.find((x) => x.key === k);
    return i !== undefined ? instName(i) : k;
  }).join(', ');

  const go = (): void => {
    const keys = picked.map((x) => x.inst.key);
    const supplies = picked.filter((x) => x.c.supply).map((x) => x.inst.key);
    setSent(keys);
    setPhase('running');
    setError(null);
    onRunning(true);
    client.setClocks(keys, supplies).then(
      (r) => { setResults(r.results); setPhase('done'); },
      (e: unknown) => { setError(whyText(errorText(e), t)); setPhase('pick'); },
    ).finally(() => onRunning(false));
  };

  const result = (r: ClockResult) => {
    const i = instruments.find((x) => x.key === r.key);
    return (
      <li key={r.key} data-key={r.key} data-result={r.result} data-before={r.before !== null ? r.before.offsetS : undefined} data-after={r.after !== null ? r.after.offsetS : undefined}>
        <span className={tools.clockName}>{i !== undefined ? instName(i) : r.key}</span>{' '}
        <b>{t(`bench.clock.r.${r.result}`)}</b>{' '}
        <span className={tools.clockText}>{t('bench.clock.before', { text: offsetText(r.before, t) })}</span>{' '}
        {r.result === 'set' && <span className={tools.clockText}>{t('bench.clock.after', { text: offsetText(r.after, t) })}</span>}{' '}
        {r.reason !== '' && <span className={r.result === 'set' ? tools.note : tools.refused} data-said="why">{whyText(r.reason, t)}</span>}
        {r.errors.length > 0 && ' '}
        {r.errors.length > 0 && <span className={tools.refused}>{t('bench.clock.errors', { list: r.errors.join('; ') })}</span>}
      </li>
    );
  };

  return (
    <dialog
      ref={ref}
      className={`${d.dialog} ${d.small}`}
      data-testid="bench-setclocks"
      data-phase={phase}
      aria-labelledby="bench-setclocks-title"
      aria-describedby="bench-setclocks-sub"
      onCancel={(e) => { if (phase === 'running') e.preventDefault(); }}
      onClose={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget && phase !== 'running') onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className={d.surface}>
        <header className={d.head}>
          <div className={d.headText}>
            <h2 id="bench-setclocks-title" className={d.title}>{t('bench.clock.setTitle')}</h2>
            <p id="bench-setclocks-sub" className={d.sub}>{t('bench.clock.setSub')}</p>
            <p className={d.sub}><strong>{t('bench.clock.setUntried')}</strong></p>
          </div>
        </header>

        {phase !== 'done' && (
          <ul className={tools.setList}>
            {choices.map(({ inst, c }, n) => (
              <li key={inst.key} data-key={inst.key} data-can={c.can ? undefined : 'no'}>
                <label className={tools.tick}>
                  <input
                    type="checkbox"
                    ref={n === firstCan ? (el) => { firstRef.current = el; } : undefined}
                    data-act="clock-tick"
                    checked={ticked(inst.key)}
                    disabled={!c.can || phase !== 'pick'}
                    onChange={(e) => setOwn((o) => ({ ...o, [inst.key]: e.target.checked }))}
                  />
                  <span className={tools.clockName}>{instName(inst)}</span>
                </label>{' '}
                <span className={tools.clockText} data-offset={inst.clock !== null ? inst.clock.offsetS : undefined}>{offsetText(inst.clock, t)}</span>
                {c.note !== null && ' '}
                {c.note !== null && <span className={tools.note} data-note={c.note.key}>{say(c.note, t)}</span>}
              </li>
            ))}
          </ul>
        )}

        {phase === 'pick' && (
          <div className={tools.row}>
            <button type="button" className={bench.btn} data-act="clocks-set-ticked" disabled={picked.length === 0} onClick={() => setPhase('confirm')}>{t('bench.clock.setTicked')}</button>
            <button type="button" className={bench.btnQuiet} data-act="clocks-close" onClick={onClose}>{t('bench.clock.close')}</button>
            {picked.length === 0 && <span className={tools.note}>{t('bench.clock.noneTicked')}</span>}
          </div>
        )}
        {phase === 'confirm' && (
          <div className={tools.confirm} data-testid="bench-setclocks-confirm">
            <p>{t('bench.clock.confirm', { names: names(picked.map((x) => x.inst.key)) })}</p>
            <div className={tools.row}>
              <button type="button" className={bench.btn} data-act="clocks-set-yes" onClick={go}>{t('bench.clock.confirmYes')}</button>
              <button type="button" className={bench.btnQuiet} data-act="clocks-set-no" autoFocus onClick={() => setPhase('pick')}>{t('bench.clock.confirmNo')}</button>
            </div>
          </div>
        )}
        {phase === 'running' && (
          <>
            <p className={tools.note}>{t('bench.clock.confirm', { names: names(sent) })}</p>
            {waits.map((b) => <Busy key={b.id} busy={b} after={150} label="bench.busy.setting" />)}
          </>
        )}
        {phase === 'done' && (
          <>
            <ul className={tools.setList} data-testid="bench-setclocks-results">{results.map(result)}</ul>
            <div className={tools.row}>
              <button type="button" className={bench.btn} data-act="clocks-close" autoFocus onClick={onClose}>{t('bench.clock.close')}</button>
            </div>
          </>
        )}
        {error !== null && <p className={tools.refused} role="alert" data-said="refused">{error}</p>}
      </div>
    </dialog>
  );
}
