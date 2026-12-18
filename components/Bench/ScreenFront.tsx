import React from 'react';
import { fmtQuantity, meterUnit } from '../../lib/bench/view/format';
import { sensorMarks, sensorNull } from '../../lib/bench/view/sensorView';
import styles from '../../styles/BenchLooks.module.css';
import type { FrontFaceProps } from './InstrumentPanel';
import { itemText } from './items';

/** The meter's functions as its front names them. */
const FUNC_SHORT: ReadonlyMap<string, string> = new Map([
  ['VOLT', 'DC V'], ['VOLT:AC', 'AC V'], ['CURR', 'DC I'], ['CURR:AC', 'AC I'], ['RES', 'Ω'], ['FRES', 'Ω 4W'],
  ['CONT', 'Cont'], ['DIOD', 'Diode'], ['FREQ', 'Hz'], ['CAP', 'Cap'], ['TEMP', 'Temp'], ['SENS', 'SENSOR'],
]);
/** The tool reaches an instrument through its USB virtual COM port only (Web Serial). */
const INTERFACE = 'USB VCP';

/** `SLOW` as the display writes it: `Slow`. */
function asShown(word: string): string {
  return word === '' ? '' : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

type Props = FrontFaceProps;

/** How wide a reading's line is, in its own font size (em): the number's box (`width` characters of 0.6 em), the gap
 * and the unit, which is set smaller. A card sizes the reading from it, as large as its width holds. A reading
 * without a known range changes its unit's prefix with its value, so one more character is kept for it. */
export function readingEm(reading: { width: number; unit: string }, ranged: boolean): number {
  return 0.6 * reading.width + 0.25 + 0.4 * (reading.unit.length + (ranged ? 0 : 1));
}

/**
 * The Screen look of a card (step U3), and the display of the bench view's fronts (FrontPanel.tsx): the reading
 * laid out as the instrument's own display has it, on a dark surface in both site themes. Nothing here is a
 * control. The live elements have the names of the Standard look's, so the panel's `paint` fills them with the
 * same texts; `w1` and `w2` (a channel's power) and `wt` (the supply's total) are this face's own. Every word comes
 * from `ctx.t`. The status line says the link (Reading, Paused, No link) and never Local or Remote (D61), Log for a
 * meter's own log (D58; a supply's is not read and says so), Hold while a meter reports HOLD (none does yet, D60); a
 * supply's CV or CC only as its register reports it (D61).
 */
export default function ScreenFront({ inst, units, reading, ctx }: Props) {
  const t = ctx.t;
  const meter = inst.meter;
  const supply = inst.supply;
  // D61: the link, never the instrument's remote state (the tool cannot read it): `read`: reading; `paused`: the
  // tool's reading is paused; `none`: no link ("No link", kept as the owner wants it).
  const link = ctx.read ? 'read' : inst.status === 'paused' ? 'paused' : 'none';
  const linkWord = t(link === 'none' ? 'bench.look.noLink' : link === 'paused' ? 'bench.look.paused' : 'bench.look.reading');
  // D58: Log is the instrument's own logging (a meter's DATA:LOG:STAT?, re-read every 2 s); a supply's is not read.
  const ownLog = meter !== null && meter.logging === true;
  // D61: a supply's own log is not read: its sign says so (not dark as if off), with why on hover and read out with
  // it (not a tab stop of its own: a front has one, check-deck d2).
  const log = supply !== null ? (
    <li data-ann="log" data-unread="" title={t('bench.look.logUnread')}>{t('bench.look.log')}?<span className={styles.sr}> {t('bench.look.logUnread')}</span></li>
  ) : (
    <li data-lit={ownLog ? '' : undefined} data-tone="read" data-ann="log" aria-hidden={ownLog ? undefined : true} title={meter !== null && meter.logging !== null ? t(ownLog ? 'bench.look.ownLog' : 'bench.look.noOwnLog') : undefined}>{t('bench.look.log')}</li>
  );
  const linkItem = <li data-lit="" data-tone={link === 'read' ? 'good' : link === 'paused' ? 'warn' : 'bad'} data-ann="link">{linkWord}</li>;
  // HOLD as the meter reports it (MeterState.held: no query is known yet, so never, D60); only while it is read.
  const held = meter !== null && meter.held && ctx.read;
  const age = <b data-live="age" className={styles.age} />;

  if (meter !== null && reading !== null) {
    const unit = meterUnit(meter);
    // BL566b (D-S6): on SENSOR the line under the reading has the PT type and the connection where DC V has its null.
    const marks = sensorMarks(meter);
    const funcKey = `bench.func.${meter.func.toUpperCase()}`;
    const funcName = t(funcKey);
    const short = FUNC_SHORT.get(meter.func.toUpperCase());
    const full = funcName === funcKey ? meter.func : funcName;
    const range = meter.range !== null ? `${meter.autoRange === true ? `${t('bench.look.auto')} ` : ''}${fmtQuantity(meter.range, unit, units)}` : '–';
    return (
      <div className={styles.screen} data-screen="meter" data-link={link} data-held={held ? '' : undefined} data-testid="bench-screen">
        <ul className={styles.ann}>
          <li data-lit="">{asShown(meter.rate)}</li>
          {meter.trigMode !== '' && <li data-lit="">{t('bench.look.trig', { mode: asShown(meter.trigMode) })}</li>}
          {linkItem}
          {log}
          <li data-lit={held ? '' : undefined} data-tone="warn" data-ann="hold" aria-hidden={held ? undefined : true}>{t('bench.look.hold')}</li>
          <li data-lit="" className={styles.annEnd}>{INTERFACE}</li>
        </ul>
        <div className={styles.main}>
          <p className={styles.line}>
            {/* BL566: a temperature has no range; the meter's own screen leaves the place empty. */}
            {meter.func === 'SENS' ? <span /> : <span>{t('bench.panel.range')}: <b>{range}</b></span>}
            <span className={styles.func}>
              {short !== undefined ? <><span aria-hidden="true">{short}</span><span className={styles.sr}>{full}</span></> : full}
            </span>
          </p>
          <p className={styles.reading} style={{ '--rc': readingEm(reading, meter.range !== null && meter.func !== 'FREQ') } as React.CSSProperties}>
            {held && <span className={styles.heldTag} data-held-tag="" aria-hidden="true">{t('bench.look.hold')}</span>}
            <span data-live="value" className={styles.value} style={{ minWidth: `${reading.width}ch` }} />
            <span data-live="unit" className={styles.unit} />
          </p>
          {marks !== null ? (
            <p className={styles.line} data-sensor="">
              <span className={styles.marks} title={t('bench.sensor.setup')}>
                <span className={styles.sr}>{t('bench.sensor.setup')}: </span>
                <b className={styles.mark} data-mark="pt">{marks[0]}</b>
                <b className={styles.mark} data-mark="wires">{marks[1]}</b>
              </span>
              <SensorNullAge meter={meter} units={units} t={t} age={age} />
            </p>
          ) : (
            <p className={styles.line}>
              <span>{meter.nullOn === null ? '' : <>{t('bench.panel.null')}: <b>{meter.nullOn ? itemText('nullValue', ctx) : t('bench.panel.off')}</b></>}</span>
              {age}
            </p>
          )}
        </div>
      </div>
    );
  }
  if (supply !== null) {
    return (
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
                {on && (ch.mode === 'CV' || ch.mode === 'CC') && (
                  <b className={styles.badge} data-mode={ch.mode}>{ch.mode}</b>
                )}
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
        <p className={styles.line} data-end="">
          <span className={styles.total} data-ann="total">{t('bench.look.total')} <b data-live="wt" /></span>
          {age}
        </p>
      </div>
    );
  }
  return <div className={styles.screen} data-screen="none" data-link={link} data-testid="bench-screen"><p className={styles.line}>{linkWord}</p></div>;
}

/** BL566b (D-S6): the right of a SENSOR meter's line: its null only while it is on, then the age. */
function SensorNullAge({ meter, units, t, age }: { meter: NonNullable<Props['inst']['meter']>; units: Props['units']; t: Props['ctx']['t']; age: React.ReactNode }) {
  const n = sensorNull(meter, units);
  return (
    <span className={styles.lineEnd}>
      {n !== null && <span data-mark="null">{t('bench.panel.null')}: <b>{n}</b></span>}
      {age}
    </span>
  );
}
