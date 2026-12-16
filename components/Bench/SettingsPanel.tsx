import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Units } from '../../lib/bench/view/format';
import { type BenchSettings, clearOverride, clearOverrides, isSet, KNOWN_MODELS, type Look, LOOKS, modelScope, type Override, overrides, resolve, setConnectOnLoad, setStop, setView, STOP_MINUTES_MAX, TOOL } from '../../lib/bench/view/settings';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import Confirm from './Confirm';
import { itemLabel } from './items';
import { LookSelect, lookWord } from './LookPicker';
import { PlanSelect, planWord } from './LogPlan';
import type { LogPlan } from '../../lib/bench/log/plan';

interface Props {
  settings: BenchSettings;
  update: (change: (s: BenchSettings) => BenchSettings) => void;
  /** Models of the instruments on the page: each gets a line, with the known ones. */
  models: readonly string[];
  /** Keys of the instruments that are connected now: the others of "Instruments that differ" say they are not
   * (without it no line says so). */
  connected?: readonly string[];
  onClose: () => void;
}

/**
 * The tool's view settings, as a section of the Instruments card (no dialog: the readings stay in sight and in
 * use): units and the look for the tool and per model, what is pinned per model, the instruments that have a
 * setting of their own, and the question before a long log is stopped. One instrument's own settings are made on
 * the back of its card; here they are listed (also for instruments that are away) and taken back. Everything
 * applies at once.
 */
export default function SettingsPanel({ settings, update, models, connected, onClose }: Props) {
  const { t } = useI18n();
  const all = [...KNOWN_MODELS];
  for (const m of models) if (!all.includes(m)) all.push(m);
  const word = (u: Units): string => t(u === 'si' ? 'bench.view.units.siShort' : 'bench.view.units.baseShort');
  const title = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    if (title.current !== null) title.current.focus();
  }, []);
  // The minutes as typed (an empty field while it is edited must not become 0).
  const [minutes, setMinutes] = useState(String(settings.stopMinutes));
  useEffect(() => setMinutes((m) => (Number(m) === settings.stopMinutes && m !== '' ? m : String(settings.stopMinutes))), [settings.stopMinutes]);

  const own = useMemo(() => overrides(settings), [settings]);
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
          : (o.value as readonly string[]).length > 0
          ? (o.value as readonly string[]).map((id) => itemLabel(id, t)).join(', ')
          : t('bench.view.pinsNone');

  return (
    <div className={styles.settings} id="bench-settings" role="group" aria-labelledby="bench-settings-title" data-testid="bench-settings" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className={styles.settingsHead}>
        <h3 className={styles.h3} id="bench-settings-title" tabIndex={-1} ref={title}>{t('bench.view.settingsTitle')}</h3>
        <button type="button" className={styles.btnSmall} data-act="settings-close" onClick={onClose}>{t('bench.view.close')}</button>
      </div>

      <div className={styles.settingsRows}>
        <label className={styles.setRow} data-set="units-tool">
          <span>{t('bench.view.unitsTool')}</span>
          <select className={styles.select} value={settings.tool.units} onChange={(e) => { const v = e.target.value; update((s) => setView(s, TOOL, 'units', v === 'base' ? 'base' : 'si')); }}>
            <option value="si">{t('bench.view.units.si')}</option>
            <option value="base">{t('bench.view.units.base')}</option>
          </select>
        </label>
        {all.map((model) => {
          const scope = modelScope(model);
          const own = isSet(settings, 'units', scope);
          return (
            <label key={model} className={styles.setRow} data-set={`units-${model}`}>
              <span>{t('bench.view.unitsModel', { model })}</span>
              <select
                className={styles.select}
                value={own ? resolve(settings, 'units', [scope]).value : ''}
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
      <p className={styles.backNote}>{t('bench.view.unitsNote')}</p>

      <div className={styles.settingsRows}>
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
      <p className={styles.backNote}>{t('bench.look.note')}</p>

      <div className={styles.settingsRows}>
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
      <p className={styles.backNote}>{t('bench.view.pinHint')}</p>

      <div className={styles.settingsRows}>
        <label className={styles.setRow} data-set="plan-tool">
          <span>{t('bench.plan.tool')}</span>
          <PlanSelect settings={settings} update={update} scope={TOOL} chain={[]} levelName={() => t('bench.view.level.tool')} className={styles.select} />
        </label>
        {all.map((model) => (
          <label key={model} className={styles.setRow} data-set={`plan-${model}`}>
            <span>{t('bench.plan.model', { model })}</span>
            <PlanSelect settings={settings} update={update} scope={modelScope(model)} chain={[modelScope(model)]} levelName={() => t('bench.view.level.tool')} className={styles.select} />
          </label>
        ))}
      </div>
      <p className={styles.backNote}>{t('bench.plan.note')}</p>

      <section className={styles.differ} ref={differ} aria-labelledby="bench-differ-title" data-set="differ" data-count={own.length}>
        <div className={styles.differHead}>
          <h4 className={styles.differTitle} id="bench-differ-title" tabIndex={-1} ref={differTitle}>{t('bench.differ.title')}</h4>
          {own.length > 0 && (
            // Escape on the question keeps the settings (Confirm) and must not close the panel as well.
            <span onKeyDown={(e) => { if (e.key === 'Escape' && (e.target as HTMLElement).dataset.act !== 'differ-reset') e.stopPropagation(); }}>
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
            </span>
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
      <p className={styles.backNote}>{t('bench.view.stopNote')}</p>

      <div className={styles.setRow} data-set="connect-on-load" id="bench-set-connect-on-load">
        <label className={styles.check}>
          <input type="checkbox" checked={settings.connectOnLoad} onChange={(e) => { const on = e.target.checked; update((s) => setConnectOnLoad(s, on)); }} />
          <span>{t('bench.col.check')}</span>
        </label>
      </div>
      <p className={styles.backNote}>{t('bench.col.note')}</p>
    </div>
  );
}
