/**
 * L7a: the Inspector's Steps section (design.md "Inspector"): the detection settings with their automatic values
 * (window, threshold k, smallest step, clipping, settling automatic or fixed with the trims), the facts they give (noise
 * scale, edges, visits, dwell), the settling chart (InspectorSettling.tsx, K27a) and the schedule (D21). Settings apply to every log, or (K24c) to
 * the selected log alone (ScopeField.tsx); the facts and the chart are the selected log's.
 */
import { useRef, type ReactNode } from 'react';
import { DEFAULT_STEP_SETTINGS } from '../../lib/inl/types';
import type { StepSettings, StepsResult } from '../../lib/inl/types';
import { useI18n } from '../../lib/ui/i18n';
import { countText, durationText, voltText as volts } from './format';
import { inUnitOf } from '../../lib/inl/unitWords';
import { logUnit } from './resultSources';
import InspectorSettling from './InspectorSettling';
import ScopeField, { nameOf } from './ScopeField';
import { CheckField, ChoiceField, Facts, NumField } from './SettingFields';
import { commitStage, parseNumber, stageOf, withKey } from './stageOps';
import type { InlSession } from './useInlSession';
import type { InlPick } from './warnings';
import s from '../../styles/InlSettings.module.css';

const num = (d: number) => (v: number) => String(Number(v.toPrecision(d)));
const int = (text: string) => (/^\s*\d+\s*$/.test(text) ? Number(text) : null);

export default function StepsSection({ x, logId, sr, stepsKey, timed, pick, intervalMs }: { x: InlSession; logId: string; sr: StepsResult | null; /** K27a: the steps result's key, for a question about it. */ stepsKey: string; timed: boolean; pick: InlPick | null; intervalMs: number }) {
  const { t } = useI18n();
  // K24b (BL297): a ratio to a reference reads V/V.
  const voltText = (v: number, d?: number) => inUnitOf(logUnit(x, logId), volts(v, d));
  // The automatic window and smallest step last seen per log, shown while a typed value replaces them.
  const seen = useRef<Record<string, { w: number; minStep: number }>>({});
  const st = stageOf(x.edit, logId, 'steps');
  const name = nameOf(x, logId);
  const set = <K extends keyof StepSettings>(k: K, v: StepSettings[K] | undefined, what: string, from: string, to: string) =>
    commitStage(x, t, logId, name, 'steps', v === undefined ? t('inl.undo.setAuto', { what }) : t('inl.undo.set', { what, from, to }), withKey(st, k, v));
  const r = sr?.resolved;
  const typedW = typeof st.w === 'number' ? st.w : undefined;
  const typedMin = typeof st.minStep === 'number' ? st.minStep : undefined;
  const last = (seen.current[logId] ??= { w: NaN, minStep: NaN });
  if (r && typedW === undefined) last.w = r.w;
  if (r && typedMin === undefined) last.minStep = r.minStep;
  const settling = st.settling;
  const iv = intervalMs > 0 ? intervalMs : 1000;
  const dom = sr?.classes.find((c) => c.dominant) ?? null;
  const sch = sr?.schedule ?? null;
  const wLabel = t('inl.steps.w');
  const kLabel = t('inl.steps.k');
  const minLabel = t('inl.steps.minStep');
  const clipLabel = t('inl.steps.clip');
  return (
    <div className={s.stack} data-testid="inl-insp-steps">
      <ScopeField x={x} log={logId} stage="steps" />
      {sr && (
        <Facts
          testid="inl-steps-facts"
          rows={[
            [t('inl.steps.noise'), <span key="n" className={s.mono}>{`${voltText(sr.noise.median, 3)} (${voltText(sr.noise.min, 2)} … ${voltText(sr.noise.max, 2)})`}</span>],
            [t('inl.steps.edges'), <span key="e" className={s.mono} data-testid="inl-steps-edges" data-n={sr.edges.length}>{countText(sr.edges.length)}</span>],
            [t('inl.steps.visits'), <span key="v" className={s.mono}>{countText(sr.visits.length)}</span>],
            ...(dom ? ([[t('inl.steps.dwell'), <span key="d" className={s.mono}>{t('inl.steps.dwellIs', { med: dom.medianLen, min: dom.minLen, classes: sr.classes.length })}</span>]] as Array<[string, ReactNode]>) : []),
          ]}
        />
      )}
      <NumField id="w" label={wLabel} hint={t('inl.steps.wHint')} value={typedW} auto={Number.isFinite(last.w) ? String(last.w) : ''} parse={int} valid={(v) => v >= 2 && v <= 32}
        onSet={(v) => set('w', v, wLabel, String(typedW ?? last.w), String(v))} />
      <NumField id="k" label={kLabel} hint={t('inl.steps.kHint')} value={st.k} auto={String(DEFAULT_STEP_SETTINGS.k)} show={num(6)} parse={parseNumber} valid={(v) => v >= 0.5 && v <= 1000}
        onSet={(v) => set('k', v, kLabel, String(st.k ?? DEFAULT_STEP_SETTINGS.k), String(v))} />
      <NumField id="minStep" label={minLabel} hint={t('inl.steps.minStepHint')} value={typedMin} auto={Number.isFinite(last.minStep) ? voltText(last.minStep, 3) : ''} show={(v) => voltText(v, 6)} parse={parseNumber} valid={(v) => v >= 0}
        onSet={(v) => set('minStep', v, minLabel, voltText(typedMin ?? last.minStep, 3), v === undefined ? '' : voltText(v, 3))} />
      <NumField id="clip" label={clipLabel} hint={t('inl.steps.clipHint')} value={st.clipSigma} auto={String(DEFAULT_STEP_SETTINGS.clipSigma)} show={num(6)} parse={parseNumber} valid={(v) => v >= 1 && v <= 1000}
        onSet={(v) => set('clipSigma', v, clipLabel, String(st.clipSigma ?? DEFAULT_STEP_SETTINGS.clipSigma), String(v))} />

      <h3 className={s.sub}>{t('inl.steps.settling')}</h3>
      <ChoiceField
        id="settling"
        label={t('inl.steps.settlingMode')}
        value={settling?.mode === 'fixed' ? 'fixed' : 'auto'}
        def="auto"
        choices={[{ value: 'auto', label: t('inl.steps.settlingAuto') }, { value: 'fixed', label: t('inl.steps.settlingFixed') }]}
        onSet={(m) => {
          const what = t('inl.steps.settling');
          if (m === 'auto') set('settling', undefined, what, '', '');
          else {
            const lead = ((r?.leadTrim ?? 0) * iv) / 1000;
            const trail = ((r?.trailTrim ?? 0) * iv) / 1000;
            set('settling', { mode: 'fixed', leadS: lead, trailS: trail }, what, t('inl.steps.settlingAuto'), t('inl.steps.settlingFixed'));
          }
        }}
      />
      {settling?.mode === 'fixed' ? (
        <>
          <NumField id="leadS" label={t('inl.steps.leadS')} hint={t('inl.steps.leadHint')} value={settling.leadS} auto={sr ? String(((sr.settling.leadTrim * iv) / 1000).toPrecision(3)) : ''} show={num(6)} parse={parseNumber} valid={(v) => v >= 0}
            onSet={(v) => set('settling', { ...settling, leadS: v ?? ((sr?.settling.leadTrim ?? 0) * iv) / 1000 }, t('inl.steps.leadS'), String(settling.leadS), String(v ?? ''))} />
          <NumField id="trailS" label={t('inl.steps.trailS')} hint={t('inl.steps.trailHint')} value={settling.trailS} auto={sr ? String(((sr.settling.trailTrim * iv) / 1000).toPrecision(3)) : ''} show={num(6)} parse={parseNumber} valid={(v) => v >= 0}
            onSet={(v) => set('settling', { ...settling, trailS: v ?? ((sr?.settling.trailTrim ?? 0) * iv) / 1000 }, t('inl.steps.trailS'), String(settling.trailS), String(v ?? ''))} />
        </>
      ) : (
        <NumField id="tol" label={t('inl.steps.tol')} hint={t('inl.steps.tolHint')} value={settling?.mode === 'auto' ? settling.tolLsb : undefined} auto={String((DEFAULT_STEP_SETTINGS.settling as { tolLsb: number }).tolLsb)} show={num(6)} parse={parseNumber} valid={(v) => v > 0 && v <= 1e6}
          onSet={(v) => set('settling', v === undefined ? undefined : { mode: 'auto', tolLsb: v }, t('inl.steps.tol'), String(settling?.mode === 'auto' ? settling.tolLsb : 0.1), String(v ?? ''))} />
      )}
      {sr && r && (
        <>
          <InspectorSettling key={logId} x={x} log={logId} sr={sr} stepsKey={stepsKey} timed={timed} pick={pick} />
        </>
      )}
      {settling?.mode === 'fixed' && <p className={s.note} data-testid="inl-steps-fixed-all">{t('inl.steps.fixedAll')}</p>}

      <h3 className={s.sub}>{t('inl.steps.schedule')}</h3>
      {sch ? (
        <Facts
          testid="inl-steps-schedule"
          rows={[
            [t('inl.steps.period'), <span key="p" className={s.mono}>{durationText(sch.periodMs)}</span>],
            [t('inl.steps.onSchedule'), <span key="o" className={s.mono}>{countText(sch.onSchedule)}</span>],
            [t('inl.steps.offSchedule'), <span key="f" className={s.mono} data-testid="inl-steps-off" data-n={sch.off.length}>{countText(sch.off.length)}</span>],
            [t('inl.steps.missing'), <span key="m" className={s.mono}>{countText(sch.missingMs.length)}{sch.placed ? ` (${t('inl.steps.placed', { n: sch.placed })})` : ''}</span>],
            [t('inl.steps.residual'), <span key="r" className={s.mono}>{`${sch.residualMs.toFixed(1)} ms`}</span>],
          ]}
        />
      ) : (
        <p className={s.note}>{sr ? t('inl.steps.noSchedule') : t('inl.set.waiting')}</p>
      )}
      <CheckField id="place" label={t('inl.steps.place')} hint={t('inl.steps.placeHint')} checked={!!st.placeOnSchedule}
        onSet={(v) => set('placeOnSchedule', v || undefined, t('inl.steps.place'), v ? t('inl.set.off') : t('inl.set.on'), v ? t('inl.set.on') : t('inl.set.off'))} />
    </div>
  );
}
