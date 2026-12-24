/**
 * L11b: the Inspector's Test section for the selected log: what the log holds (DAC staircase, ADC histogram or ADC
 * stepped), automatic from lib/inl/adc/detect.ts with its reason, a typed mode with "Default" back and undo (no forced
 * modes); for a histogram the input signal (ramp or sine), assumed with its reason unless typed. Each change is one
 * undo entry in `InlEditState.adc`. K22: the test's other fields are InspectorAdcMore.tsx's. K32: a file with an input and
 * a code column is offered the stepped test with a button; it never starts by itself (the owner, 2026-12-24).
 */
import type { AdcInput, InlMode } from '../../lib/inl/adc/types';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import { adcEditOf, isAdcMode, INL_MODES, type AdcEdit } from './adcRuns';
import { tidyAdcMore } from '../../lib/inl/adc/more';
import InspectorAdcMore, { columnsOf } from './InspectorAdcMore';
import { adcWords, modeShort } from './adcTiles';
import { logName } from './LogsPanel';
import { ChoiceField } from './SettingFields';
import { Row } from '../Plotter/inspector/Field';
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
  const part = x.logs?.parts.find((p) => p.id === log.parts[0]);
  const unit = st.payload?.columns?.inputUnit ?? part?.unit ?? '';
  const cols = columnsOf(part);
  const set = (next: AdcEdit, what: string, to: string) => {
    const all = { ...(x.edit.adc ?? {}) };
    const more = tidyAdcMore(next.more);
    if (next.mode === null && next.input === null && !more) delete all[log.id];
    else all[log.id] = { mode: next.mode, input: next.input, ...(more ? { more } : {}) };
    x.commit(`${name}: ${t('inl.undo.setTo', { what, to })}`, { ...x.edit, adc: all });
  };
  // K22: Automatic looks at the log's measured column alone (D26), also while a stepped test has looked at two.
  const ownColumn = detected?.columns.find((c) => c.name === part?.channel);
  const autoMode: InlMode | undefined = detected?.mode === 'adc-stepped' && ownColumn ? (ownColumn.kind === 'code' ? 'adc-histogram' : 'dac-staircase') : detected?.mode;
  const modeLabel = (m: InlMode | 'auto') => (m === 'auto' ? t('inl.adc.mode.auto', { mode: modeShort(t, autoMode) }) : t(`inl.adc.mode.${m}`));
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
      {cur.mode !== null && <p className={s.note}>{t('inl.adc.typedNote', { mode: modeShort(t, autoMode) })}</p>}
      {!codeLinked && cols.all.length > 1 && st.mode !== 'adc-stepped' && (
        <div>
          <p className={s.note} data-testid="inl-adc-columnshint">{t('inl.adc.columnsHint', { input: cols.input[0], code: cols.codes[0] })}</p>
          <Row>
            <button type="button" className={s.back} data-testid="inl-adc-use-columns" onClick={() => set({ ...cur, mode: 'adc-stepped', input: null }, t('inl.adc.mode'), modeLabel('adc-stepped'))}>
              {t('inl.adc.useColumns')}
            </button>
          </Row>
        </div>
      )}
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
      {isAdcMode(st.mode) && (
        <InspectorAdcMore key={log.id} st={st} part={part} more={cur.more ?? {}} codeLinked={codeLinked} unit={unit}
          set={(next, what, to) => set({ ...cur, more: { ...cur.more, ...next } }, what, to)} />
      )}
    </div>
  );
}
