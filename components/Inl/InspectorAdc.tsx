/**
 * L11b: the Inspector's Test section for the selected log: what the log holds (DAC staircase, ADC histogram or ADC
 * stepped), automatic from lib/inl/adc/detect.ts with its reason, a typed mode with "Default" back and undo (no forced
 * modes); for a histogram the input signal (ramp or sine), assumed with its reason unless typed. Each change is one
 * undo entry in `InlEditState.adc`.
 */
import type { AdcInput, InlMode } from '../../lib/inl/adc/types';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import { adcEditOf, INL_MODES, type AdcEdit } from './adcRuns';
import { adcWords, modeShort } from './adcView';
import { logName } from './LogsPanel';
import { ChoiceField } from './SettingFields';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlSettings.module.css';

export default function TestSection({ x, log }: { x: InlSession; log: LogInfo | null }) {
  const { t } = useI18n();
  if (!log) return null;
  const st = x.adc.logs[log.id];
  if (!st) return <p className={s.note} data-testid="inl-adc-reason">{t('inl.adc.working')}</p>;
  const cur = adcEditOf(x.edit, log.id);
  const detected = st.payload?.detected ?? null;
  const name = logName(x.edit, log);
  const set = (next: AdcEdit, what: string, to: string) => {
    const all = { ...(x.edit.adc ?? {}) };
    if (next.mode === null && next.input === null) delete all[log.id];
    else all[log.id] = next;
    x.commit(`${name}: ${t('inl.undo.setTo', { what, to })}`, { ...x.edit, adc: all });
  };
  const modeLabel = (m: InlMode | 'auto') => (m === 'auto' ? t('inl.adc.mode.auto', { mode: modeShort(t, detected?.mode) }) : t(`inl.adc.mode.${m}`));
  const h = st.payload?.result?.histogram ?? null;
  const inputLabel = (v: AdcInput | 'auto') => (v === 'auto' ? t('inl.adc.input.auto', { input: h ? `${t(`inl.adc.input.${h.inputReason.key === 'input-sine' ? 'sine' : 'ramp'}`)} (${t('inl.adc.assumed')})` : '–' }) : t(`inl.adc.input.${v}`));
  const codeLinked = !!x.edit.links?.[log.id]?.codeLog;
  return (
    <div className={s.stack} data-testid="inl-adc-test">
      <ChoiceField<InlMode | 'auto'>
        id="adc-mode"
        label={t('inl.adc.mode')}
        hint={t('inl.adc.modeHint')}
        value={cur.mode ?? 'auto'}
        def="auto"
        choices={(['auto', ...INL_MODES] as const).map((m) => ({ value: m, label: modeLabel(m) }))}
        onSet={(v) => set({ ...cur, mode: v === 'auto' ? null : v, input: v === 'auto' || v === 'adc-histogram' ? cur.input : null }, t('inl.adc.mode'), modeLabel(v))}
      />
      {detected && (
        <p className={s.note} data-testid="inl-adc-reason" data-mode={detected.mode} data-key={detected.reason.key}>
          {t('inl.adc.detected', { mode: modeShort(t, detected.mode) })} {adcWords(t, 'reason', detected.reason)}
        </p>
      )}
      {cur.mode !== null && <p className={s.note}>{t('inl.adc.typedNote')}</p>}
      {codeLinked && st.mode === 'dac-staircase' && <p className={s.note} data-testid="inl-adc-codehint">{t('inl.adc.codeLogHint')}</p>}
      {st.error === 'need-code' && <p className={s.warn} data-testid="inl-adc-needcode">{t('inl.adc.needCode')}</p>}
      {st.mode === 'adc-histogram' && (
        <>
          <ChoiceField<AdcInput | 'auto'>
            id="adc-input"
            label={t('inl.adc.input')}
            hint={t('inl.adc.inputHint')}
            value={cur.input ?? 'auto'}
            def="auto"
            choices={(['auto', 'ramp', 'sine'] as const).map((v) => ({ value: v, label: inputLabel(v) }))}
            onSet={(v) => set({ ...cur, input: v === 'auto' ? null : v }, t('inl.adc.input'), inputLabel(v))}
          />
          {h && h.inputFrom === 'assumed' && (
            <p className={s.note} data-testid="inl-adc-input-reason" data-input={h.input} data-from={h.inputFrom}>
              {adcWords(t, 'inputReason', h.inputReason)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
