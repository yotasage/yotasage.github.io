import React from 'react';
import { fmtQuantity, unitOf } from '../../lib/bench/view/format';
import styles from '../../styles/BenchLooks.module.css';
import type { FrontFaceProps } from './InstrumentPanel';
import { itemLabel, itemText } from './items';

/** The meter's functions as its front names them, in the order of the lit row of the Front panel look. */
const FUNCS: readonly (readonly [string, string])[] = [
  ['VOLT', 'DC V'], ['VOLT:AC', 'AC V'], ['CURR', 'DC I'], ['CURR:AC', 'AC I'], ['RES', 'Ω'], ['FRES', 'Ω 4W'],
  ['CONT', 'Cont'], ['DIOD', 'Diode'], ['FREQ', 'Hz'], ['CAP', 'Cap'], ['TEMP', 'Temp'],
];
const FUNC_SHORT = new Map(FUNCS);
/** The tool reaches an instrument through its USB virtual COM port only (Web Serial). */
const INTERFACE = 'USB VCP';

/** `SLOW` as the display writes it: `Slow`. */
function asShown(word: string): string {
  return word === '' ? '' : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

interface Props extends FrontFaceProps {
  /** The Front panel look: the screen set in a flat drawing of the instrument's front. */
  bezel: boolean;
}

/**
 * The Screen and Front panel looks (step U3): the reading laid out as the instrument's own display has it, on a
 * dark surface in both site themes, and for the Front panel look set in a drawing of the front whose lights say
 * only what the state says. Nothing here is a control (the tool reads, it does not set): the lights are drawn
 * `aria-hidden`, and what they say is on the screen as text or in one sentence for a screen reader. The live
 * elements have the names of the Standard look's, so the panel's `paint` fills them with the same texts; `w1` and
 * `w2` (a channel's power) are this face's own.
 */
export default function ScreenFront({ inst, units, reading, ctx, bezel }: Props) {
  const t = ctx.t;
  const meter = inst.meter;
  const supply = inst.supply;
  const link = ctx.read ? 'remote' : inst.status === 'paused' ? 'local' : 'none';
  const linkWord = t(link === 'remote' ? 'bench.look.remote' : link === 'local' ? 'bench.look.local' : 'bench.look.noLink');
  const log = (
    <li data-lit={inst.logging ? '' : undefined} data-tone="read" aria-hidden={inst.logging ? undefined : true}>{t('bench.look.log')}</li>
  );
  const linkItem = <li data-lit="" data-tone={link === 'remote' ? 'good' : link === 'local' ? 'warn' : 'bad'} data-ann="link">{linkWord}</li>;
  const age = <b data-live="age" className={styles.age} />;

  let screen: React.ReactNode = null;
  let top: React.ReactNode = null;
  let keys: React.ReactNode = null;
  let said = '';

  if (meter !== null && reading !== null) {
    const unit = unitOf(meter.func);
    const funcKey = `bench.func.${meter.func.toUpperCase()}`;
    const funcName = t(funcKey);
    const short = FUNC_SHORT.get(meter.func.toUpperCase());
    const full = funcName === funcKey ? meter.func : funcName;
    const range = meter.range !== null ? `${meter.autoRange === true ? `${t('bench.look.auto')} ` : ''}${fmtQuantity(meter.range, unit, units)}` : '–';
    screen = (
      <div className={styles.screen} data-screen="meter" data-link={link} data-testid="bench-screen">
        <ul className={styles.ann}>
          <li data-lit="">{asShown(meter.rate)}</li>
          {meter.trigMode !== '' && <li data-lit="">{t('bench.look.trig', { mode: asShown(meter.trigMode) })}</li>}
          {linkItem}
          {log}
          <li data-lit="" className={styles.annEnd}>{INTERFACE}</li>
        </ul>
        <div className={styles.main}>
          <p className={styles.line}>
            <span>{t('bench.panel.range')}: <b>{range}</b></span>
            <span className={styles.func}>
              {short !== undefined ? <><span aria-hidden="true">{short}</span><span className={styles.sr}>{full}</span></> : full}
            </span>
          </p>
          <p className={styles.reading}>
            <span data-live="value" className={styles.value} style={{ minWidth: `${reading.width}ch` }} />
            <span data-live="unit" className={styles.unit} />
          </p>
          <p className={styles.line}>
            <span>{meter.nullOn === null ? '' : <>{t('bench.panel.null')}: <b>{meter.nullOn ? itemText('nullValue', ctx) : t('bench.panel.off')}</b></>}</span>
            {age}
          </p>
        </div>
      </div>
    );
    if (bezel) {
      top = <span className={styles.led} data-lit={link === 'remote' ? '' : undefined}>{t('bench.look.remote')}</span>;
      keys = FUNCS.map(([f, name]) => <span key={f} className={styles.key} data-lit={f === meter.func.toUpperCase() ? '' : undefined}>{name}</span>);
      said = `${t('bench.panel.function')}: ${full}. ${linkWord}.`;
    }
  } else if (supply !== null) {
    screen = (
      <div className={styles.screen} data-screen="supply" data-link={link} data-testid="bench-screen">
        <ul className={styles.ann}>
          <li data-lit="" data-tone={supply.master ? 'good' : undefined} data-ann="master">{t(supply.master ? 'bench.look.outOn' : 'bench.look.outOff')}</li>
          {linkItem}
          {log}
          <li data-lit="" className={styles.annEnd}>{INTERFACE}</li>
        </ul>
        {supply.channels.map((ch, n) => {
          const on = ch.armed && supply.master;
          return (
            <div key={n} className={styles.ch} data-on={on ? '' : undefined} data-ch={n + 1}>
              <p className={styles.chHead}>
                <span>CH{n + 1}</span>
                {on && (ch.mode === 'CV' || ch.mode === 'CC') && <b className={styles.badge} data-mode={ch.mode}>{ch.mode}</b>}
                {ch.ovp && <b className={styles.badge} data-trip="" title={t('bench.supply.ovp')}>OVP<span className={styles.sr}> {t('bench.supply.ovp')}</span></b>}
                {ch.opp && <b className={styles.badge} data-trip="" title={t('bench.supply.opp')}>OPP<span className={styles.sr}> {t('bench.supply.opp')}</span></b>}
                {ch.fuse && <b className={styles.badge} data-trip="" title={t('bench.supply.fuse')}>FUSE<span className={styles.sr}> {t('bench.supply.fuse')}</span></b>}
              </p>
              <p className={styles.pair}>
                <span data-live={n === 0 ? 'u1' : 'u2'} className={styles.value} />
                <span data-live={n === 0 ? 'i1' : 'i2'} className={styles.value} />
              </p>
              <p className={styles.line}>
                <span>{t('bench.look.set')} <b>{itemText(n === 0 ? 'set1' : 'set2', ctx)}</b></span>
                <b data-live={n === 0 ? 'w1' : 'w2'} className={styles.power} />
              </p>
            </div>
          );
        })}
        <p className={styles.line} data-end="">{age}</p>
      </div>
    );
    if (bezel) {
      top = <span className={styles.led} data-lit={supply.master ? '' : undefined}>{t('bench.look.master')}</span>;
      keys = supply.channels.map((ch, n) => {
        const on = ch.armed && supply.master;
        return (
          <span key={n} className={styles.keyGroup}>
            <span className={styles.keyName}>CH{n + 1}</span>
            <span className={styles.led} data-lit={ch.armed ? '' : undefined} data-live-out={on ? '' : undefined}>{t('bench.look.output')}</span>
            <span className={styles.key} data-lit={on && ch.mode === 'CV' ? '' : undefined}>CV</span>
            <span className={styles.key} data-lit={on && ch.mode === 'CC' ? '' : undefined}>CC</span>
          </span>
        );
      });
      said = `${['master', 'armed1', 'mode1', 'armed2', 'mode2'].map((id) => `${itemLabel(id, t)}: ${itemText(id, ctx)}`).join('. ')}.`;
    }
  }

  if (screen === null) return <div className={styles.screen} data-screen="none" data-link={link} data-testid="bench-screen"><p className={styles.line}>{linkWord}</p></div>;
  if (!bezel) return <>{screen}</>;
  return (
    <div className={styles.bezel} data-testid="bench-bezel">
      <div className={styles.bezelTop} aria-hidden="true" data-drawing="">
        <span className={styles.bezelName}>{inst.model}</span>
        {top}
      </div>
      {screen}
      <div className={styles.keys} aria-hidden="true" data-drawing="">{keys}</div>
      <p className={styles.sr} data-said="">{said}</p>
    </div>
  );
}
