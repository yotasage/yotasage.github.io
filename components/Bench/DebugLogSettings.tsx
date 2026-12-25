import React, { useEffect, useId, useRef, useState } from 'react';
import { debugSettings, type DebugSettings, TRACE_MODES, TRIGGERS, type TraceMode } from '../../lib/debuglog';
import { advancedChanged, CAP_FIELDS, capText, type DebugField, EPISODE_FIELDS, fieldText, setTriggerOn, spanOf, thresholdField, triggerOn, WINDOW_FIELDS } from '../../lib/bench/view/debugFields';
import { type BenchSettings, setDebug } from '../../lib/bench/view/settings';
import type { DebugLogView, DebugRateView, DebugRetentionView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import dl from '../../styles/BenchDebugLog.module.css';
import { fmtCount } from './live';

type Update = (change: (s: BenchSettings) => BenchSettings) => void;

/** A length of time in words ("9 d", "41 min"). */
export function spanWords(t: TFunc, ms: number): string {
  const s = spanOf(ms);
  return t(`bench.dlog.span.${s.unit}`, { n: s.n });
}

/** "12 captures (3 dropped)", with what the hourly limit only counted. */
export function capturesWords(t: TFunc, c: DebugRetentionView['captures']): string {
  const n = c.kept + c.open;
  let out = t(n === 1 ? 'bench.dlog.ret.capture' : 'bench.dlog.ret.captures', { n: fmtCount(n) });
  if (c.dropped > 0) out += ` ${t('bench.dlog.ret.dropped', { n: fmtCount(c.dropped) })}`;
  if (c.limited > 0) out += `, ${t('bench.dlog.ret.counted', { n: fmtCount(c.limited) })}`;
  return out;
}

/** "events: whole run" or "events: last 9 d" (from the last line its cap removed to now, or to the stop). */
export function keptWords(t: TFunc, f: DebugRateView, until: number): string {
  const which = f.which === 'events' ? 'events' : 'trace';
  if (f.whole || f.keptFrom === null) return t(`bench.dlog.ret.${which}Whole`);
  return t(`bench.dlog.ret.${which}Last`, { span: spanWords(t, until - f.keptFrom) });
}

/** The retention line of a debug session: "events: whole run · trace: last 9 d · 12 captures (3 dropped)"; the trace
 * and the captures only when the log has them. `until`: now while on, else when it stopped. */
export function retentionWords(t: TFunc, v: DebugLogView, until: number): string {
  const r = v.retention;
  if (r === null) return '';
  const parts: string[] = [];
  const ev = r.files.find((f) => f.which === 'events');
  const tr = r.files.find((f) => f.which === 'trace');
  if (ev !== undefined) parts.push(keptWords(t, ev, until));
  // The trace once it wrote, or while a mode with a rolling trace runs (its first part may not be stored yet).
  const rolling = v.categories.includes('scpi') && (r.settings.trace === 'folded' || r.settings.trace === 'every');
  if (tr !== undefined && (tr.stored > 0 || tr.dropped > 0 || rolling)) parts.push(keptWords(t, tr, until));
  const c = r.captures;
  if (c.kept + c.open + c.dropped + c.limited > 0 || (v.categories.includes('scpi') && r.settings.trace !== 'off')) parts.push(capturesWords(t, c));
  return parts.join(' · ');
}

/**
 * One number of the debug log's settings, typed in the field's unit: it applies when the field is left or Enter is
 * pressed, and only within its range (else it says the range and stays at the value in force). Escape puts the value
 * in force back.
 */
function NumberField({ field, settings, update, label, disabled, hideLabel }: { field: DebugField; settings: DebugSettings; update: Update; label: string; disabled?: boolean; hideLabel?: boolean }) {
  const { t } = useI18n();
  const id = useId();
  const value = field.get(settings);
  const [text, setText] = useState(fieldText(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(fieldText(value));
    setBad(false);
  }, [value]);
  const unit = t(`bench.dlog.unit.${field.unit}`);
  const commit = (): void => {
    const v = Number(text.trim().replace(',', '.'));
    const next = text.trim() === '' ? null : field.set(settings, v);
    if (next === null) {
      setBad(true);
      return;
    }
    setBad(false);
    update((s) => setDebug(s, field.set(s.debug, v) ?? s.debug));
  };
  return (
    <span className={dl.num} data-field={field.id} data-bad={bad ? '' : undefined}>
      <label htmlFor={id} className={hideLabel ? dl.sr : dl.numLabel}>{label}</label>
      <span className={dl.numBox}>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          className={`${styles.minutes} ${dl.numInput}`}
          value={text}
          disabled={disabled}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? `${id}-bad` : undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            else if (e.key === 'Escape') {
              setText(fieldText(value));
              setBad(false);
            }
          }}
        />
        <span className={dl.unit}>{unit}</span>
      </span>
      {bad && <span id={`${id}-bad`} className={dl.bad} role="alert">{t('bench.dlog.bad', { min: fieldText(field.min), max: fieldText(field.max), unit, was: fieldText(value) })}</span>}
    </span>
  );
}

/** How long a cap holds, or why that is not known yet. */
function holdsWords(t: TFunc, f: DebugRateView | undefined, on: boolean): string {
  if (!on || f === undefined) return t('bench.dlog.cap.offNote');
  if (f.holdsMs !== null) return t('bench.dlog.cap.holds', { span: spanWords(t, f.holdsMs) });
  return f.perHour === null ? t('bench.dlog.cap.soon') : t('bench.dlog.cap.still');
}

/**
 * G9b: the debug log's settings in its card (docs/debug-log/plan.md G9): the SCPI trace's mode, the three caps with
 * how long each holds at the current rate (and the free-space guard's lower cap when it acted), and Advanced (closed
 * by default): every trigger's tick and threshold, the capture windows, the episodes and their timings, with Reset to
 * defaults. Kept with the bench's settings; the hook sends a change to the worker at once while the log is on.
 */
export default function DebugLogSettings({ settings, update, view }: { settings: DebugSettings; update: Update; view: DebugLogView | null }) {
  const { t } = useI18n();
  const on = view !== null && view.on;
  const r = view !== null ? view.retention : null;
  const defaults = debugSettings();
  const changedAdv = advancedChanged(settings, defaults);
  const isDefault = !changedAdv && settings.trace === defaults.trace && JSON.stringify(settings.caps) === JSON.stringify(defaults.caps);
  const setMode = (m: TraceMode): void => update((s) => setDebug(s, { ...s.debug, trace: m }));
  const modes = useRef<HTMLFieldSetElement | null>(null);
  // Reset to defaults goes away with what it reset: the focus moves to the mode chosen, not to the page.
  const reset = (): void => {
    update((s) => setDebug(s, debugSettings()));
    requestAnimationFrame(() => modes.current?.querySelector<HTMLInputElement>('input:checked')?.focus());
  };
  return (
    <div className={dl.opts} data-testid="bench-debug-settings">
      <fieldset className={dl.group} data-group="mode" ref={modes}>
        <legend>{t('bench.dlog.mode')}</legend>
        <p className={dl.note}>{t('bench.dlog.mode.note')}</p>
        {TRACE_MODES.map((m) => (
          <label key={m} className={dl.choice} data-mode={m}>
            <input type="radio" name="bench-dlog-mode" value={m} checked={settings.trace === m} onChange={() => setMode(m)} />
            <span className={dl.catText}><b>{t(`bench.dlog.mode.${m}`)}</b> <span className={dl.help}>{t(`bench.dlog.mode.${m}Help`)}</span></span>
          </label>
        ))}
      </fieldset>

      <fieldset className={dl.group} data-group="caps">
        <legend>{t('bench.dlog.caps')}</legend>
        <p className={dl.note}>{t('bench.dlog.caps.note')}</p>
        {CAP_FIELDS.map((f) => {
          const which = f.id.slice(5) as DebugRateView['which'];
          const rate = r !== null ? r.files.find((x) => x.which === which) : undefined;
          const held = rate !== undefined && on && rate.capBytes < rate.wantedCap;
          return (
            <div key={f.id} className={dl.capRow} data-cap={which}>
              <NumberField field={f} settings={settings} update={update} label={t(`bench.dlog.cap.${which}`)} />
              <span className={dl.capSaid} data-holds={rate !== undefined && rate.holdsMs !== null && on ? rate.holdsMs : undefined}>
                {holdsWords(t, rate, on)}
                {on && rate !== undefined && <> {t('bench.dlog.cap.used', { stored: capText(rate.stored), cap: capText(rate.capBytes) })}</>}
                {held && <> <span data-held="">{t('bench.dlog.cap.held', { cap: capText(rate.capBytes) })}</span></>}
              </span>
            </div>
          );
        })}
      </fieldset>

      <details className={dl.adv} data-testid="bench-debug-advanced">
        <summary>{t('bench.dlog.adv')}{changedAdv && <span className={dl.tag} data-changed="">{t('bench.dlog.adv.changed')}</span>}</summary>
        <fieldset className={dl.group} data-group="triggers">
          <legend>{t('bench.dlog.trig')}</legend>
          <p className={dl.note}>{t('bench.dlog.trig.note')}</p>
          {TRIGGERS.map((d) => {
            const th = thresholdField(d.id);
            const ticked = triggerOn(settings, d.id);
            return (
              <div key={d.id} className={dl.trig} data-trigger={d.id}>
                <label className={dl.trigTick}>
                  <input type="checkbox" checked={ticked} onChange={(e) => { const v = e.target.checked; update((s) => setDebug(s, setTriggerOn(s.debug, d.id, v))); }} />
                  <span className={dl.catText}>{t(`bench.dlog.trig.${d.id}`)}</span>
                </label>
                {th !== null && <NumberField field={th} settings={settings} update={update} label={t(`bench.dlog.trig.${d.id}`)} disabled={!ticked} hideLabel />}
              </div>
            );
          })}
        </fieldset>
        <fieldset className={dl.group} data-group="windows">
          <legend>{t('bench.dlog.win')}</legend>
          {WINDOW_FIELDS.map((f) => (
            <NumberField key={f.id} field={f} settings={settings} update={update} label={t(`bench.dlog.win.${f.id.slice(8)}`)} />
          ))}
          {settings.episodes.on && <p className={dl.note}>{t('bench.dlog.win.maxUnused')}</p>}
        </fieldset>
        <fieldset className={dl.group} data-group="episodes">
          <legend>{t('bench.dlog.ep')}</legend>
          <label className={dl.choice} data-field="episodes.on">
            <input type="checkbox" checked={settings.episodes.on} onChange={(e) => { const v = e.target.checked; update((s) => setDebug(s, { ...s.debug, episodes: { ...s.debug.episodes, on: v } })); }} />
            <span className={dl.catText}>{t('bench.dlog.ep.on')}</span>
          </label>
          {EPISODE_FIELDS.map((f) => (
            <NumberField key={f.id} field={f} settings={settings} update={update} label={t(`bench.dlog.ep.${f.id.slice(9)}`)} disabled={!settings.episodes.on} />
          ))}
        </fieldset>
      </details>

      <div className={dl.optFoot}>
        <p className={dl.note}>{t('bench.dlog.applies')}</p>
        {!isDefault && (
          <button type="button" className={styles.btnSmall} data-act="dlog-reset" title={t('bench.dlog.resetHelp')} onClick={reset}>{t('bench.dlog.reset')}</button>
        )}
      </div>
    </div>
  );
}
