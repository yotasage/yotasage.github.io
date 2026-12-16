import React, { useEffect, useState } from 'react';
import { ageWords, clockWords, hasClock, type Said } from '../../lib/bench/view/clocks';
import type { BenchClient } from '../../lib/bench/worker/client';
import { type BusyView, type ClockView, errorText, type InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import Busy from './Busy';
import { instName, whyText } from './Nickname';
import SetClocks from './SetClocks';

const say = (s: Said, t: TFunc): string => t(s.key, s.vars);

/** The time now, moved on every 15 s, so "measured 2 min ago" keeps up. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** "6.116 s behind this computer, ± 4 ms · measured 2 min ago", or that it was not measured (D61, D74). */
export function ClockText({ clock, now }: { clock: ClockView | null; now: number }) {
  const { t } = useI18n();
  if (clock === null) return <span className={tools.clockText} data-clock="none">{t('bench.clock.none')}</span>;
  return (
    <span className={tools.clockText} data-clock={clock.why} data-offset={clock.offsetS} data-unc={clock.uncMs} data-t={clock.t}>
      {say(clockWords(clock), t)} <span className={tools.clockAge}>· {say(ageWords(clock, now), t)}</span>
    </span>
  );
}

/** A refused or failed measurement of one instrument, in the page's words. */
const failText = (reason: string, t: TFunc): string => t('bench.clock.failed', { why: whyText(reason, t) });

/** Step M6a: the clock line on a card's back and in the bench view's details, with its own Check clock. */
export function ClockLine({ inst, client }: { inst: InstrumentView; client: BenchClient }) {
  const { t } = useI18n();
  const now = useNow();
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  if (!hasClock(inst)) return null;
  const check = (): void => {
    setAsking(true);
    setSaid(null);
    client.measureClocks([inst.key]).then(
      (r) => {
        const x = r.results[0];
        if (x !== undefined && x.result !== 'measured') setSaid(failText(x.reason, t));
      },
      (e: unknown) => setSaid(whyText(errorText(e), t)),
    ).finally(() => setAsking(false));
  };
  return (
    <div className={tools.block} data-testid="bench-clock">
      <p className={tools.label}>{t('bench.clock.line')}</p>
      <div className={tools.row}>
        <ClockText clock={inst.clock} now={now} />{' '}
        <button type="button" className={bench.btnSmall} data-act="clock-check" disabled={asking || inst.status !== 'connected'} aria-label={t('bench.clock.checkOneAria', { name: instName(inst) })} onClick={check}>
          {t('bench.clock.checkOne')}
        </button>
      </div>
      {said !== null && <p className={tools.refused} role="alert" data-said="failed">{said}</p>}
    </div>
  );
}

interface Props {
  instruments: readonly InstrumentView[];
  busy: readonly BusyView[];
  client: BenchClient;
}

/**
 * Step M6a (D74, D75): the Clocks section. Each HMC8012's and HMC8042's offset against this computer as last
 * measured (only what was measured), **Check clocks** (every connected one, queries only), **Set clocks from this
 * computer…** (the dialog in SetClocks.tsx), and the `clocks` wait after 150 ms: the one after every connect shows
 * here rather than at the top of the page.
 */
export default function ClocksSection({ instruments, busy, client }: Props) {
  const { t } = useI18n();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [setting, setSetting] = useState(false);
  const [failed, setFailed] = useState<Readonly<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const list = instruments.filter(hasClock);
  if (list.length === 0) return null;
  const waits = busy.filter((b) => b.what === 'clocks');
  const connected = list.some((i) => i.status === 'connected');
  const check = (): void => {
    setChecking(true);
    setError(null);
    client.measureClocks().then(
      (r) => {
        const out: Record<string, string> = {};
        for (const x of r.results) if (x.result === 'refused' || x.result === 'failed') out[x.key] = x.reason;
        setFailed(out);
      },
      (e: unknown) => setError(whyText(errorText(e), t)),
    ).finally(() => setChecking(false));
  };
  return (
    <section className={bench.files} aria-labelledby="bench-clocks-title" data-testid="bench-clocks">
      <h2 className={bench.h2} id="bench-clocks-title">{t('bench.clock.title')}</h2>
      <p className={bench.hint}>{t('bench.clock.intro')}</p>
      <ul className={tools.clockList}>
        {list.map((i) => (
          <li key={i.key} data-key={i.key} data-status={i.status}>
            <span className={tools.clockName}>{instName(i)}</span>{' '}
            <ClockText clock={i.clock} now={now} />
            {failed[i.key] !== undefined && <> </>}
            {failed[i.key] !== undefined && <span className={tools.refused} data-said="failed">{failText(failed[i.key], t)}</span>}
          </li>
        ))}
      </ul>
      <div className={tools.row}>
        <button type="button" className={bench.btn} data-act="clocks-check" disabled={!connected || checking || setting} title={t('bench.clock.checkHelp')} onClick={check}>
          {t('bench.clock.check')}
        </button>
        <button type="button" className={bench.btn} data-act="clocks-set" disabled={!connected || setting} onClick={() => setOpen(true)}>
          {t('bench.clock.setOpen')}
        </button>
      </div>
      {waits.map((b) => <Busy key={b.id} busy={b} after={150} label={setting ? 'bench.busy.setting' : undefined} />)}
      {error !== null && <p className={tools.refused} role="alert">{error}</p>}
      {open && <SetClocks instruments={instruments} waits={waits} client={client} onRunning={setSetting} onClose={() => setOpen(false)} />}
    </section>
  );
}
