import React, { useEffect, useState } from 'react';
import { ageWords, clockWords, hasClock, offsetSize, type Said } from '../../lib/bench/view/clocks';
import type { BenchClient } from '../../lib/bench/worker/client';
import { type BusyView, type ClockView, errorText, type InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import tools from '../../styles/BenchTools.module.css';
import views from '../../styles/BenchViews.module.css';
import Busy from './Busy';
import Icon from './frame/icons';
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

/** The scale's half width for these offsets, s: the first round figure that holds the largest of them. */
const SCALES = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 1800, 3600, 7200, 21600, 86400];
function axisScale(list: readonly InstrumentView[]): number {
  let most = 0;
  for (const i of list) if (i.clock !== null) most = Math.max(most, Math.abs(i.clock.offsetS));
  for (const s of SCALES) if (s >= most * 1.04) return s;
  return most * 1.1;
}
const scaleWord = (s: number): string => (s < 1 ? `${Math.round(s * 1000)} ms` : s < 120 ? `${s} s` : s < 7200 ? `${s / 60} min` : `${s / 3600} h`);

/** The offset in large figures: "+15.716 s" ahead, "−6.116 s" behind, "±0 ms" on this computer's time. */
function bigOffset(s: number): string {
  const sign = s > 0.0005 ? '+' : s < -0.0005 ? '−' : '±';
  return `${sign}${offsetSize(s)}`;
}

/** The state an instrument is in, as the rail's roster says it. */
const stateWord = (i: InstrumentView, t: TFunc): string => (i.status === 'connected' ? t(i.logging ? 'bench.log.on' : 'bench.log.off') : t(`bench.status.${i.status}`));

/**
 * Step C4 (Opus's arrangement): one instrument's clock. Who it is with its state; the offset in large figures with
 * ahead or behind in words, its uncertainty and when it was measured (`ClockText`); its mark on the scale round this
 * computer's time; and its own Check clock, whose refusal or failure is said in the row.
 */
function ClockRow({ inst, scale, now, failed, client }: { inst: InstrumentView; scale: number; now: number; failed: string | undefined; client: BenchClient }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const c = inst.clock;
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
  const at = c === null ? null : Math.max(-1, Math.min(1, c.offsetS / scale)) * 50;
  const side = c === null ? undefined : c.offsetS > 0.0005 ? 'ahead' : c.offsetS < -0.0005 ? 'behind' : 'level';
  const refusal = said ?? (failed !== undefined ? failText(failed, t) : null);
  const size = scaleWord(scale);
  return (
    <li className={views.clockRow} data-key={inst.key} data-status={inst.status} data-logging={inst.logging ? '' : undefined} aria-busy={asking || undefined}>
      <div className={views.clockWho}>
        <span className={views.clockName}>
          <b>{inst.nickname !== '' ? inst.nickname : inst.model}</b>
          <span>{inst.nickname !== '' ? `${inst.model} ${inst.serial}` : inst.serial}</span>
        </span>
        <span className={views.clockState}><i className={views.mark} aria-hidden="true" />{stateWord(inst, t)}</span>
      </div>
      <div className={views.clockOffset} data-side={side}>
        <b className={views.clockBig} aria-hidden="true">{c === null ? '–' : bigOffset(c.offsetS)}</b>
        <ClockText clock={c} now={now} />
      </div>
      <div className={views.scale} aria-hidden="true">
        <span className={views.scaleTrack} />
        {at !== null && <i className={views.scaleBar} style={{ left: `${50 + Math.min(0, at)}%`, width: `${Math.abs(at)}%` }} />}
        <span className={views.scaleZero} />
        {at !== null && <i className={views.scaleMark} data-side={side} style={{ left: `${50 + at}%` }} />}
        <span className={views.scaleEnd} data-end="lo">{t('bench.clock.axisBehind', { size })}</span>
        <span className={views.scaleEnd} data-end="mid">{t('bench.clock.here')}</span>
        <span className={views.scaleEnd} data-end="hi">{t('bench.clock.axisAhead', { size })}</span>
      </div>
      <button type="button" className={bench.btnSmall} data-act="clock-check" disabled={asking || inst.status !== 'connected'} aria-label={t('bench.clock.checkOneAria', { name: instName(inst) })} onClick={check}>
        <Icon name="clock" size={13} />
        {t('bench.clock.checkOne')}
      </button>
      {refusal !== null && <p className={tools.refused} role="alert" data-said="failed">{refusal}</p>}
    </li>
  );
}

/**
 * Step M6a (D74, D75), arranged as Opus's in step C4: the Clocks view. Each HMC8012's and HMC8042's offset against
 * this computer as last measured (only what was measured), a row each: in large figures, in words and as a mark on a
 * scale with this computer's clock in its middle (behind to the left, ahead to the right; one scale for all rows, so
 * they compare at a glance), with a row's own Check clock; **Check clocks** (every connected one, queries only) and
 * **Set clocks from this computer…** (the dialog in SetClocks.tsx) in the view's bar; the `clocks` wait after 150 ms
 * right under the bar (the one after every connect shows here); what the offsets mean in a card under the rows.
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
  const waits = busy.filter((b) => b.what === 'clocks');
  const connected = list.some((i) => i.status === 'connected');
  const scale = axisScale(list);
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
    <div className={views.clocks} role="region" aria-labelledby="bench-clocks-title" data-testid="bench-clocks">
      <div className={`${frame.toolbar} ${views.clockBar}`}>
        <h2 className={frame.viewTitle} id="bench-clocks-title">{t('bench.clock.title')}</h2>
        <p className={frame.viewNote}>{t('bench.clock.short')}</p>
        <span className={`${frame.toolbarEnd} ${views.clockActions}`}>
          <button type="button" className={bench.btn} data-act="clocks-check" disabled={!connected || checking || setting} title={t('bench.clock.checkHelp')} onClick={check}>
            <Icon name="clock" size={14} />
            {t('bench.clock.check')}
          </button>
          <button type="button" className={bench.btn} data-act="clocks-set" disabled={!connected || setting} onClick={() => setOpen(true)}>
            {t('bench.clock.setOpen')}
          </button>
        </span>
      </div>
      {waits.map((b) => <Busy key={b.id} busy={b} after={150} label={setting ? 'bench.busy.setting' : undefined} />)}
      {error !== null && <p className={tools.refused} role="alert">{error}</p>}
      <div className={frame.scroll}>
        <div className={views.clockPage}>
          {list.length === 0 ? (
            <p className={views.none}>{t('bench.clock.empty')}</p>
          ) : (
            <ul className={views.clockList}>
              {list.map((i) => <ClockRow key={i.key} inst={i} scale={scale} now={now} failed={failed[i.key]} client={client} />)}
            </ul>
          )}
          <section className={frame.panel} aria-labelledby="bench-clocks-about">
            <header className={frame.panelHead}><h3 className={`${frame.panelTitle} ${views.title}`} id="bench-clocks-about"><Icon name="info" size={15} />{t('bench.clock.aboutTitle')}</h3></header>
            <div className={frame.panelBody}>
              <p className={views.clockAbout}>{t('bench.clock.intro')}</p>
            </div>
          </section>
        </div>
      </div>
      {open && <SetClocks instruments={instruments} waits={waits} client={client} onRunning={setSetting} onClose={() => setOpen(false)} />}
    </div>
  );
}
