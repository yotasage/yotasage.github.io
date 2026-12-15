import React, { useEffect, useRef, useState } from 'react';
import type { Units } from '../../lib/bench/view/format';
import { type BenchSettings, isSet, KNOWN_MODELS, LOOKS, modelScope, resolve, setStop, setView, STOP_MINUTES_MAX, TOOL } from '../../lib/bench/view/settings';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import { itemLabel } from './items';
import { LookSelect, lookWord } from './LookPicker';

interface Props {
  settings: BenchSettings;
  update: (change: (s: BenchSettings) => BenchSettings) => void;
  /** Models of the instruments on the page: each gets a line, with the known ones. */
  models: readonly string[];
  onClose: () => void;
}

/**
 * The tool's view settings, as a section of the Instruments card (no dialog: the readings stay in sight and in
 * use): units for the tool and per model, what is pinned per model, and the question before a long log is stopped.
 * One instrument's own settings are on the back of its card. Everything applies at once.
 */
export default function SettingsPanel({ settings, update, models, onClose }: Props) {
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
          <select className={styles.select} value={settings.tool.look} onChange={(e) => { const v = e.target.value; update((s) => setView(s, TOOL, 'look', v === 'screen' || v === 'panel' ? v : 'standard')); }}>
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
    </div>
  );
}
