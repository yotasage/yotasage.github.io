import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Units } from '../../lib/bench/view/format';
import { type BenchSettings, clearOverride, clearOverrides, isSet, KNOWN_MODELS, type Look, LOOKS, modelScope, type Override, overrides, resolve, setCompress, setCompressLive, setConnectOnLoad, setReconnect, setStop, setView, STOP_MINUTES_MAX, TOOL, dropFromOrders } from '../../lib/bench/view/settings';
import { useI18n } from '../../lib/ui/i18n';
import { SITE_REPOSITORY } from '../../lib/ui/pageHeadMeta';
import styles from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import views from '../../styles/BenchViews.module.css';
import { NoteText } from './BenchNote';
import Confirm from './Confirm';
import DebugLogCard from './DebugLogCard';
import type { DebugLogControl } from './debugLog';
import HelpNote from './frame/HelpNote';
import HiddenList from './HiddenList';
import Icon from './frame/icons';
import { itemLabel } from './items';
import { useCardsMode } from './cardsMode';
import { LookSelect, lookWord } from './LookPicker';
import { TrendLengthPicker, trendShort } from './TrendLength';
import { PlanControl, planWord } from './LogPlan';
import type { LogPlan } from '../../lib/bench/log/plan';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { HiddenView } from '../../lib/bench/worker/protocol';

interface Props {
  settings: BenchSettings;
  update: (change: (s: BenchSettings) => BenchSettings) => void;
  /** Models of the instruments on the page: each gets a line, with the known ones. */
  models: readonly string[];
  /** Keys of the instruments that are connected now: the others of "Instruments that differ" say they are not
   * (without it no line says so). */
  connected?: readonly string[];
  /** Opens Copy debug (the worker is there), else null. */
  onDebug: (() => void) | null;
  /** C6b: the instruments Remove hid, for the "Hidden instruments" card. */
  hidden: readonly HiddenView[];
  client: BenchClient | null;
  /** G3: the opt-in debug log's card (null until the worker is there), and the way to its file in Files. */
  debugLog: DebugLogControl | null;
  onFiles: () => void;
}

/**
 * The Settings view: the tool's view settings as cards of one topic each. Display (units and the card look, for the
 * tool and per model), Logging (how logs are written, the question before a long log is stopped), Connection
 * (Connect on load), what is pinned per model, the instruments that have a setting of their own, and About this
 * tool (the honest note in full, Copy debug). One instrument's own settings are made in its inspector; here they
 * are listed (also for instruments that are away) and taken back. Everything applies at once and is kept in this
 * browser.
 */
export default function SettingsPanel({ settings, update, models, connected, onDebug, hidden, client, debugLog, onFiles }: Props) {
  const { t } = useI18n();
  const all = [...KNOWN_MODELS];
  for (const m of models) if (!all.includes(m)) all.push(m);
  const word = (u: Units): string => t(u === 'si' ? 'bench.view.units.siShort' : 'bench.view.units.baseShort');
  // The minutes as typed (an empty field while it is edited must not become 0).
  const [minutes, setMinutes] = useState(String(settings.stopMinutes));
  useEffect(() => setMinutes((m) => (Number(m) === settings.stopMinutes && m !== '' ? m : String(settings.stopMinutes))), [settings.stopMinutes]);

  const own = useMemo(() => overrides(settings), [settings]);
  // C7c: the trends' length is offered with the card experiments only (without them no card shows a trend).
  const trends = useCardsMode() !== 'none';
  // A cleared line takes its button with it: the focus goes to the line that took its place, else to the title.
  const differ = useRef<HTMLElement | null>(null);
  const differTitle = useRef<HTMLHeadingElement | null>(null);
  const refocus = useRef(-1);
  useEffect(() => {
    const at = refocus.current;
    if (at < 0) return;
    refocus.current = -1;
    const buttons = differ.current !== null ? differ.current.querySelectorAll<HTMLButtonElement>('button[data-act="differ-clear"]') : null;
    const next = buttons !== null && buttons.length > 0 ? buttons[at < buttons.length ? at : buttons.length - 1] : differTitle.current;
    if (next !== null) next.focus();
  }, [own]);
  const said = (o: Override): string =>
    o.name === 'units'
      ? word(o.value as Units)
      : o.name === 'look'
        ? lookWord(o.value as Look, t)
        : o.name === 'plan'
          ? planWord(o.value as LogPlan, t)
          : o.name === 'trend'
          ? trendShort(o.value as number, t)
          : (o.value as readonly string[]).length > 0
          ? (o.value as readonly string[]).map((id) => itemLabel(id, t)).join(', ')
          : t('bench.view.pinsNone');

  return (
    <div className={views.clocks} id="bench-settings" role="group" aria-labelledby="bench-settings-title" data-testid="bench-settings">
      <div className={frame.toolbar}>
        <h2 className={frame.viewTitle} id="bench-settings-title">{t('bench.tab.settings')}</h2>
        <p className={frame.viewNote}>{t('bench.set.kept')}</p>
      </div>
      <div className={frame.scroll}>
        <div className={styles.settings}>
          <section className={styles.setCard} aria-labelledby="bench-set-display">
            <h3 className={styles.setTitle} id="bench-set-display"><Icon name="eye" />{t('bench.set.display')}</h3>
            <div className={styles.settingsRows} style={{ position: 'relative' }}>
              <p className={styles.h3}>{t('bench.set.units')}</p>
              <HelpNote about={t('bench.set.units')}>{t('bench.view.unitsNote')}</HelpNote>
              <label className={styles.setRow} data-set="units-tool">
                <span>{t('bench.view.unitsTool')}</span>
                <select className={styles.select} value={settings.tool.units} onChange={(e) => { const v = e.target.value; update((s) => setView(s, TOOL, 'units', v === 'base' ? 'base' : 'si')); }}>
                  <option value="si">{t('bench.view.units.si')}</option>
                  <option value="base">{t('bench.view.units.base')}</option>
                </select>
              </label>
              {all.map((model) => {
                const scope = modelScope(model);
                const set = isSet(settings, 'units', scope);
                return (
                  <label key={model} className={styles.setRow} data-set={`units-${model}`}>
                    <span>{t('bench.view.unitsModel', { model })}</span>
                    <select
                      className={styles.select}
                      value={set ? resolve(settings, 'units', [scope]).value : ''}
                      onChange={(e) => { const v = e.target.value; update((s) => setView(s, scope, 'units', v === 'si' || v === 'base' ? v : undefined)); }}
                    >
                      <option value="">{t('bench.view.as', { level: t('bench.view.level.tool'), value: word(settings.tool.units) })}</option>
                      <option value="si">{t('bench.view.units.si')}</option>
                      <option value="base">{t('bench.view.units.base')}</option>
                    </select>
                  </label>
                );
              })}
            </div>
            <div className={styles.settingsRows} style={{ position: 'relative' }}>
              <p className={styles.h3}>{t('bench.set.look')}</p>
              <HelpNote about={t('bench.set.look')}>{t('bench.look.note')}</HelpNote>
              <label className={styles.setRow} data-set="look-tool">
                <span>{t('bench.look.tool')}</span>
                <select className={styles.select} value={settings.tool.look} onChange={(e) => { const v = e.target.value; update((s) => setView(s, TOOL, 'look', v === 'screen' ? v : 'standard')); }}>
                  {LOOKS.map((look) => <option key={look} value={look}>{lookWord(look, t)}</option>)}
                </select>
              </label>
              {all.map((model) => (
                <label key={model} className={styles.setRow} data-set={`look-${model}`}>
                  <span>{t('bench.look.model', { model })}</span>
                  <LookSelect settings={settings} update={update} scope={modelScope(model)} chain={[modelScope(model)]} className={styles.select} levelName={() => t('bench.view.level.tool')} t={t} />
                </label>
              ))}
            </div>
            {trends && (
              <div className={styles.settingsRows} style={{ position: 'relative' }}>
                <p className={styles.h3}>{t('bench.trend.len')}</p>
                <HelpNote about={t('bench.trend.len')}>{t('bench.trend.lenNote')}</HelpNote>
                <label className={styles.setRow} data-set="trend-tool">
                  <span>{t('bench.trend.lenTool')}</span>
                  <TrendLengthPicker value={settings.tool.trend} onChange={(m) => update((s) => setView(s, TOOL, 'trend', m))} t={t} act="trend-tool-pick" />
                </label>
              </div>
            )}
          </section>

          <section className={styles.setCard} aria-labelledby="bench-set-logging">
            <h3 className={styles.setTitle} id="bench-set-logging"><Icon name="files" />{t('bench.log.title')}</h3>
            <div className={styles.settingsRows} style={{ position: 'relative' }}>
              <p className={styles.h3}>{t('bench.set.plan')}</p>
              <HelpNote about={t('bench.set.plan')}>{t('bench.plan.note')}</HelpNote>
              <div className={styles.setRow} data-set="plan-tool">
                <span id="bench-plan-tool">{t('bench.plan.tool')}</span>
                <PlanControl settings={settings} update={update} scope={TOOL} chain={[]} levelName={() => t('bench.view.level.tool')} labelId="bench-plan-tool" />
              </div>
              {all.map((model) => (
                <div key={model} className={styles.setRow} data-set={`plan-${model}`}>
                  <span id={`bench-plan-m-${model}`}>{t('bench.plan.model', { model })}</span>
                  <PlanControl settings={settings} update={update} scope={modelScope(model)} chain={[modelScope(model)]} levelName={() => t('bench.view.level.tool')} labelId={`bench-plan-m-${model}`} tolUnit={/^HMC8042$/i.test(model) ? t('bench.plan.tol.supply') : undefined} />
                </div>
              ))}
            </div>
            <div className={styles.settingsRows} style={{ position: 'relative' }}>
              <p className={styles.h3}>{t('bench.set.stop')}</p>
              <HelpNote about={t('bench.set.stop')}>{t('bench.view.stopNote')}</HelpNote>
              <div className={styles.setRow} data-set="stop">
                <label className={styles.check}>
                  <input type="checkbox" checked={settings.stopAsk} onChange={(e) => { const on = e.target.checked; update((s) => setStop(s, on, s.stopMinutes)); }} />
                  <span>{t('bench.view.stopAsk')}</span>
                </label>
                <label className={styles.check}>
                  <input
                    type="number"
                    className={styles.minutes}
                    min={0}
                    max={STOP_MINUTES_MAX}
                    step={1}
                    inputMode="numeric"
                    aria-label={t('bench.view.stopMinutes')}
                    disabled={!settings.stopAsk}
                    value={minutes}
                    onChange={(e) => {
                      const text = e.target.value;
                      setMinutes(text);
                      const n = Number(text);
                      if (text !== '' && Number.isFinite(n)) update((s) => setStop(s, s.stopAsk, n));
                    }}
                  />
                  <span aria-hidden="true">{t('bench.view.stopMinutes')}</span>
                </label>
              </div>
            </div>
            <div className={styles.settingsRows} style={{ position: 'relative' }}>
              <HelpNote about={t('bench.gz.check')}>{t('bench.gz.note')}</HelpNote>
              <div className={styles.setRow} data-set="compress" id="bench-set-compress">
                <label className={styles.check}>
                  <input type="checkbox" checked={settings.compressFinished} onChange={(e) => { const on = e.target.checked; update((s) => setCompress(s, on)); }} />
                  <span>{t('bench.gz.check')}</span>
                </label>
              </div>
              <p className={styles.hint} data-testid="bench-compress-line">{t(settings.compressFinished ? 'bench.gz.lineOn' : 'bench.gz.lineOff')}</p>
              <div className={styles.setRow} data-set="compress-live" id="bench-set-compress-live">
                <label className={styles.check}>
                  <input type="checkbox" checked={settings.compressLive} onChange={(e) => { const on = e.target.checked; update((s) => setCompressLive(s, on)); }} />
                  <span>{t('bench.gz.liveCheck')}</span>
                </label>
              </div>
              <p className={styles.hint} data-testid="bench-compress-live-line">{t(settings.compressLive ? 'bench.gz.liveOn' : 'bench.gz.liveOff')}</p>
            </div>
          </section>

          <section className={styles.setCard} aria-labelledby="bench-set-connection">
            <h3 className={styles.setTitle} id="bench-set-connection"><Icon name="link" />{t('bench.set.connection')}</h3>
            <div className={styles.settingsRows} style={{ position: 'relative' }}>
              <HelpNote about={t('bench.col.check')}>{t('bench.col.note')}</HelpNote>
              <div className={styles.setRow} data-set="connect-on-load" id="bench-set-connect-on-load">
                <label className={styles.check}>
                  <input type="checkbox" checked={settings.connectOnLoad} onChange={(e) => { const on = e.target.checked; update((s) => setConnectOnLoad(s, on)); }} />
                  <span>{t('bench.col.check')}</span>
                </label>
              </div>
            </div>
            <div className={styles.settingsRows} style={{ position: 'relative' }}>
              <HelpNote about={t('bench.rec.check')}>{t('bench.rec.note')}</HelpNote>
              <div className={styles.setRow} data-set="reconnect" id="bench-set-reconnect">
                <label className={styles.check}>
                  <input type="checkbox" checked={settings.reconnect} onChange={(e) => { const on = e.target.checked; update((s) => setReconnect(s, on)); }} />
                  <span>{t('bench.rec.check')}</span>
                </label>
              </div>
            </div>
            <h3 className={styles.setTitle} id="bench-set-pins" style={{ marginTop: 8 }}><Icon name="pin" />{t('bench.set.pins')}</h3>
            <div className={styles.settingsRows} style={{ position: 'relative' }}>
              <HelpNote about={t('bench.set.pins')}>{t('bench.view.pinHint')}</HelpNote>
              {all.map((model) => {
                const scope = modelScope(model);
                const pins = resolve(settings, 'pins', [scope]).value;
                return (
                  <div key={model} className={styles.setRow} data-set={`pins-${model}`}>
                    <span>{t('bench.view.pinsModel', { model })}</span>
                    <b>{pins.length > 0 ? pins.map((id) => itemLabel(id, t)).join(', ') : t('bench.view.pinsNone')}</b>
                    {isSet(settings, 'pins', scope) && (
                      <button type="button" className={styles.btnSmall} onClick={() => update((s) => setView(s, scope, 'pins', undefined))}>{t('bench.view.pinsClear')}</button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className={`${styles.setCard} ${styles.differ}`} data-wide="" ref={differ} aria-labelledby="bench-differ-title" data-set="differ" data-count={own.length}>
            <div className={styles.differHead}>
              <h3 className={styles.differTitle} id="bench-differ-title" tabIndex={-1} ref={differTitle}><Icon name="instruments" />{t('bench.differ.title')}</h3>
              {own.length > 0 && (
                <Confirm
                  label={t('bench.differ.reset')}
                  className={styles.btnSmall}
                  act="differ-reset"
                  guard={() => String(own.length)}
                  question={() => (own.length === 1 ? t('bench.differ.askOne') : t('bench.differ.ask', { n: own.length }))}
                  yes={t('bench.differ.yes', { n: own.length })}
                  no={t('bench.differ.no')}
                  onYes={() => { refocus.current = 0; update(clearOverrides); }}
                />
              )}
            </div>
            {own.length === 0 ? (
              <p className={styles.backNote} data-differ="none">{t('bench.differ.none')}</p>
            ) : (
              <>
                <ul className={styles.differList}>
                  {own.map((o, i) => {
                    const level = o.above === TOOL ? t('bench.view.level.tool') : o.above.slice(2);
                    const what = t('bench.view.inherit', { level });
                    const name = t(`bench.differ.${o.name}`);
                    const away = connected !== undefined && !connected.includes(o.key);
                    return (
                      <li key={`${o.key} ${o.name}`} data-differ={o.name} data-key={o.key} data-away={away ? '' : undefined}>
                        <span className={styles.differWho}>
                          <b>{o.model}</b> {o.serial}
                          {away && <span className={styles.dim}> ({t('bench.differ.away')})</span>}
                        </span>
                        <span className={styles.differWhat}>{name}: <b>{said(o)}</b></span>
                        <button
                          type="button"
                          className={styles.btnSmall}
                          data-act="differ-clear"
                          aria-label={t('bench.differ.clear', { what, name, instrument: `${o.model} ${o.serial}` })}
                          onClick={() => { refocus.current = i; update((s) => clearOverride(s, o.key, o.name)); }}
                        >
                          {what}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className={styles.backNote}>{t('bench.differ.note')}</p>
              </>
            )}
          </section>

          <HiddenList hidden={hidden} client={client} onForgotten={(key) => update((s) => dropFromOrders(s, key))} />

          {debugLog !== null && <DebugLogCard ctl={debugLog} onFiles={onFiles} />}

          <section className={styles.setCard} data-wide="" aria-labelledby="bench-set-about">
            <h3 className={styles.setTitle} id="bench-set-about"><Icon name="info" />{t('bench.note.aria')}</h3>
            <div className={views.about}><NoteText /></div>
            <div className={styles.actions}>
              <button type="button" className={styles.btn} data-act="debug" disabled={onDebug === null} title={t('bench.debug.openHelp')} onClick={() => onDebug !== null && onDebug()}><Icon name="copy" size={14} />{t('bench.debug.open')}</button>
              <a className={styles.btnQuiet} href={`${SITE_REPOSITORY}/blob/main/docs/bench/howto.md`} target="_blank" rel="noopener">{t('bench.set.guide')}<Icon name="external" size={13} /></a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
