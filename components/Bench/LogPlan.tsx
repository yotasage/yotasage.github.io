import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { anyLive, anyPacked, type CompressPolicy, policyText } from '../../lib/bench/log/compressPolicy';
import { absFor, type DataFormat, type LogPlan, MEAN_INTERVALS, samePlan } from '../../lib/bench/log/plan';
import { planValue, sizeOf, upperBound } from '../../lib/bench/view/logPlan';
import { formatChoice, modeSeconds, modeWord, parseSeconds, parseTolAbs, parseTolRel, PLAN_MODES, type PlanMode, planSummary, SECONDS_BOUNDS, secondsOf, secondsText, type TolKind, tolNumber, tolOf, withChanges, withFormat, withMode, withSeconds, withSupplyTolerance, withTolerance } from '../../lib/bench/view/planMode';
import { unitOf } from '../../lib/bench/view/format';
import { type BenchSettings, chainOf, inherited, instrumentScope, isSet, planLevels, resolve, setView, TOOL } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import pl from '../../styles/BenchPlan.module.css';
import HelpNote from './frame/HelpNote';
import { fmtBytes } from './live';
import { applyPending, StopField, stopWhy } from './StopAfter';

// Step M2 (D70, D71): a log's rate and format (`plan` of the view settings, through the tool, model and instrument
// levels), the size an hour beside every Start, and the Start that sends the plan. Step L2 (the owner's answer of
// 2026-12-17 to BL549): the plan is chosen as a logging mode with the mode's own controls under it (`PlanControl`).
// BL557: "Only when it changes" has an absolute and a relative tolerance under it while it is on (`TolField`): a
// meter's absolute in its reading's unit, a supply's voltage (V) and current (A) apart, and at the tool's level, which
// reaches every model (also one added later), all three with a line on which applies to which.

type Update = (change: (s: BenchSettings) => BenchSettings) => void;

/** A plan in words: "Every reading, HMC format", "One reading every 10 s, plain CSV, only when it changes" (L2);
 * BL557 "…, only when it changes by more than 0.001 V + 0.1 %" (`unit` the absolute tolerance's, where known; `kind`
 * whose, see planMode.ts `tolWords`). */
export const planWord = (p: LogPlan, t: TFunc, unit = '', kind?: TolKind): string => planSummary(p, t, unit, kind ?? (unit ? 'meter' : 'any'));

/** BL557: the unit of an absolute tolerance at the instrument level, as the summary says it: a meter's function's
 * ('' where not known, and for a supply, whose U and I have their own fields). */
export const tolUnitOf = (inst: Pick<InstrumentView, 'meter'>): string => (inst.meter !== null ? unitOf(inst.meter.func) : '');

/** BL557: whose tolerance an instrument shows: a meter's, a supply's, or any while it is not known yet. */
export const tolKindOf = (inst: Pick<InstrumentView, 'meter' | 'supply'>): TolKind => (inst.meter !== null ? 'meter' : inst.supply !== null ? 'supply' : 'any');

/** BL557: the tolerance kind of a model's level (the HMC8042 is a supply; every other model a meter). */
export const tolKindOfModel = (model: string): TolKind => (/^HMC8042$/i.test(model) ? 'supply' : 'meter');

export const planOfInst = (s: BenchSettings, inst: Pick<InstrumentView, 'model' | 'key'>): LogPlan => resolve(s, 'plan', chainOf(inst.model, inst.key)).value;

/** Every instrument's plan, sent with Start all (the defaults too: the page's choice is the one that holds). */
export function plansOf(s: BenchSettings, insts: readonly InstrumentView[]): Record<string, LogPlan> {
  const out: Record<string, LogPlan> = {};
  for (const i of insts) out[i.key] = planOfInst(s, i);
  return out;
}

/** BL530: the plan settings go to the worker whenever they change (and once it is ready), so an instrument that
 * first connects during a "Start all" run joins with the visitor's plan, not the default. A send that fails is sent
 * again with the next change. */
export function usePlanSync(client: BenchClient | null, ready: boolean, s: BenchSettings): void {
  const sent = useRef('');
  const levels = useMemo(() => planLevels(s), [s]);
  useEffect(() => {
    if (client === null || !ready) {
      sent.current = '';
      return;
    }
    const text = JSON.stringify(levels);
    if (text === sent.current) return;
    sent.current = text;
    client.plans(levels).catch(() => {
      if (sent.current === text) sent.current = '';
    });
  }, [client, ready, levels]);
}

/** BL552: "Compress finished files" goes to the worker once it is ready and at every change (the worker compresses
 * nothing until told). A send that fails is sent again with the next change or the next ready. BL558: the table per
 * file type (`policy`); `on` and `live` (any type compressed, any while written) go along for the record. */
export function useCompressSync(client: BenchClient | null, ready: boolean, policy: CompressPolicy): void {
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (client === null || !ready) {
      sent.current = null;
      return;
    }
    // L3: the batch period is the worker's 5 minutes, but for the harness's hook (`window.__benchBatchMs`, which only
    // the browser checks set before the page loads).
    const hook = (globalThis as { __benchBatchMs?: unknown }).__benchBatchMs;
    const batchMs = typeof hook === 'number' && hook > 0 ? hook : undefined;
    const key = `${policyText(policy)}/${batchMs ?? ''}`;
    if (sent.current === key) return;
    sent.current = key;
    client.compress(anyPacked(policy), anyLive(policy), batchMs, policy).catch(() => {
      if (sent.current === key) sent.current = null;
    });
  }, [client, ready, policy]);
}

/** The size an hour of a Start all: every instrument that would start, with its plan; 0 when none is known. */
export function sizeAll(s: BenchSettings, insts: readonly InstrumentView[]): number {
  let n = 0;
  for (const i of insts) if (i.loggable && !i.logging) n += sizeOf(i, planOfInst(s, i));
  return n;
}

/** BL553: whether the size of a Start all is only an upper bound (an instrument that would start writes only
 * changes). */
export function sizeAllUpper(s: BenchSettings, insts: readonly InstrumentView[]): boolean {
  for (const i of insts) if (i.loggable && !i.logging && upperBound(planOfInst(s, i))) return true;
  return false;
}

/** "≈ 1.62 MB an hour", beside a Start; nothing while the size is not known. BL553: "at most ≈ …" when a plan
 * writes only changes (`upper`, `data-upper`). */
export function SizeTag({ bytes, all, upper }: { bytes: number; all?: boolean; upper?: boolean }) {
  const { t } = useI18n();
  if (!(bytes > 0)) return null;
  const m = upper ? 'Max' : '';
  return (
    <span className={tools.size} data-testid={all ? 'bench-size-all' : 'bench-size'} data-bytes={Math.round(bytes)} data-upper={upper ? '' : undefined} title={t(all ? 'bench.plan.sizeAllHelp' : 'bench.plan.sizeHelp')}>
      <span data-long="">{t(all ? `bench.plan.sizeAll${m}` : `bench.plan.size${m}`, { size: fmtBytes(bytes) })}</span>
      <span data-short="" aria-hidden="true">{t(`bench.plan.sizeShort${m}`, { size: fmtBytes(bytes) })}</span>
    </span>
  );
}

/** Start one instrument with its plan, then the stop time chosen for it before; its size an hour beside it. */
export function StartButton({ inst, settings, client, run, className, disabled, act, primary, label }: {
  inst: InstrumentView;
  settings: BenchSettings;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
  className: string;
  disabled: boolean;
  act?: string;
  primary?: boolean;
  label: string;
}) {
  const { t } = useI18n();
  const plan = planOfInst(settings, inst);
  const key = inst.key;
  const start = (): void =>
    run(async () => {
      await client.startLog([key], { [key]: plan });
      try {
        await applyPending(client, [key]);
      } catch (e) {
        throw new Error(t('bench.stop.notSet', { why: stopWhy(e, t) }));
      }
    });
  return (
    <>
      <button type="button" className={className} data-act={act} data-primary={primary ? '' : undefined} disabled={disabled} onClick={start}>{label}</button>
      {!disabled && <SizeTag bytes={sizeOf(inst, plan)} upper={upperBound(plan)} />}
    </>
  );
}

/** L2: an interval's seconds as typed; a text that is not 0.5–3600 s in steps of 0.5 is shown as refused and not
 * applied (the plan keeps its seconds, and says so). */
function SecondsField({ value, onSeconds, label, id }: { value: number; onSeconds: (s: number) => void; label: string; id: string }) {
  const { t } = useI18n();
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? secondsText(value, t('bench.plan.decimal'));
  const bad = text !== null && parseSeconds(text) === null;
  return (
    <>
      <label className={pl.field}>
        <span>{label}</span>
        <input
          type="text"
          inputMode="decimal"
          className={`${styles.minutes} ${pl.secs}`}
          data-field="seconds"
          value={shown}
          aria-invalid={bad ? true : undefined}
          aria-describedby={bad ? `${id}-bad` : undefined}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            const s = parseSeconds(v);
            if (s !== null) onSeconds(s);
          }}
          onBlur={() => { if (!bad) setText(null); }}
        />
        <span aria-hidden="true">s</span>
      </label>
      {bad && <p className={tools.refused} id={`${id}-bad`} role="alert" data-said="seconds-bad">{t('bench.plan.secsBad', { s: secondsText(value, t('bench.plan.decimal')) })}</p>}
    </>
  );
}

/** BL557: one part of the change tolerance as typed (absolute in the reading's unit, a supply's in V or A, relative
 * in %); a text that is no number in bounds is shown as refused and not applied (the plan keeps its tolerance, and
 * says so). */
function TolField({ value, part, onValue, label, unit, id, said }: { value: number; part: 'abs' | 'absV' | 'absA' | 'rel'; onValue: (n: number) => void; label: string; unit: string; id: string; said: string }) {
  const { t } = useI18n();
  const [text, setText] = useState<string | null>(null);
  const d = t('bench.plan.decimal');
  const parse = part === 'rel' ? parseTolRel : parseTolAbs;
  const shown = text ?? tolNumber(value, d);
  const bad = text !== null && parse(text) === null;
  return (
    <>
      <label className={pl.field}>
        <span>{label}</span>
        <input
          type="text"
          inputMode="decimal"
          className={`${styles.minutes} ${pl.secs}`}
          data-field={`tol-${part}`}
          value={shown}
          aria-invalid={bad ? true : undefined}
          aria-describedby={bad ? `${id}-${part}-bad` : said}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            const n = parse(v);
            if (n !== null) onValue(n);
          }}
          onBlur={() => { if (!bad) setText(null); }}
        />
        <span className={pl.unit}>{unit}</span>
      </label>
      {bad && <p className={tools.refused} id={`${id}-${part}-bad`} role="alert" data-said={`tol-${part}-bad`}>{t(part === 'rel' ? 'bench.plan.tol.badRel' : 'bench.plan.tol.badAbs', { v: tolNumber(value, d) })}</p>}
    </>
  );
}

/**
 * L2: the plan at one level (the tool's, a model's or an instrument's) as a logging mode: the mode (every reading,
 * one reading every x s, the mean over x s; "As <level>: <plan>" first below the tool's), and under it, while the
 * level has its own plan, what the mode does in a line, its seconds, the format (a mean's shown fixed with why) and
 * "Only when it changes" with what it means. Each change is made on the plan as the settings hold it at that moment,
 * so changes in quick succession build on one another. `data-plan` says the level's own plan (`planValue`; empty
 * while it is the one above).
 */
export function PlanControl({ settings, update, scope, chain, levelName, labelId, tolUnit, tolKind = 'any' }: {
  settings: BenchSettings;
  /** BL557: the unit said beside a meter's absolute tolerance ("V", "Ω"); "in the reading's unit" when absent. */
  tolUnit?: string;
  /** BL557: whose tolerance fields to show: a meter's absolute, a supply's voltage and current, or (the tool's level,
   * the default) all three with a line on which applies to which. */
  tolKind?: TolKind;
  update: Update;
  scope: string;
  chain: readonly string[];
  levelName: (from: string) => string;
  /** The id of the visible words that name the control. */
  labelId: string;
}) {
  const { t } = useI18n();
  const id = useId();
  const top = scope === TOOL;
  const own = top || isSet(settings, 'plan', scope);
  const above = top ? null : inherited(settings, 'plan', chain, scope);
  const at = (s: BenchSettings): LogPlan => resolve(s, 'plan', top ? [] : chain.slice(Math.max(0, chain.indexOf(scope)))).value;
  const plan = at(settings);
  const change = (f: (p: LogPlan) => LogPlan): void => update((s) => setView(s, scope, 'plan', f(at(s))));
  const mode = plan.rate.kind;
  const said = tolKind === 'any' ? `${id}-tolwhich ${id}-tol` : `${id}-tol`;
  const secs = secondsOf(plan);
  const sText = secs === null ? '' : secondsText(secs, t('bench.plan.decimal'));
  return (
    <div className={pl.plan} role="group" aria-labelledby={labelId} data-plan={own ? planValue(plan) : ''}>
      <select
        className={`${styles.select} ${pl.mode}`}
        data-field="mode"
        aria-labelledby={labelId}
        aria-describedby={own ? `${id}-hint` : undefined}
        value={own ? mode : ''}
        onChange={(e) => {
          const v = e.target.value;
          if (v === '') update((s) => setView(s, scope, 'plan', undefined));
          else change((p) => withMode(p, v as PlanMode));
        }}
      >
        {above !== null && <option value="">{t('bench.view.as', { level: levelName(above.from), value: planSummary(above.value, t, tolUnit ?? '', tolKind) })}</option>}
        {PLAN_MODES.map((m) => <option key={m} value={m}>{modeWord(m, modeSeconds(plan, m), t)}</option>)}
      </select>
      {own && (
        <div className={pl.under}>
          <p className={tools.note} id={`${id}-hint`} data-said="mode">{t(`bench.plan.hint.${mode}`, { s: sText })}</p>
          {mode === 'interval' && secs !== null && (
            <SecondsField key={scope} value={secs} id={id} label={t('bench.plan.secs.interval')} onSeconds={(s) => change((p) => withSeconds(p, s))} />
          )}
          {mode === 'mean' && secs !== null && (
            <label className={pl.field}>
              <span>{t('bench.plan.secs.mean')}</span>
              <select className={styles.select} data-field="seconds" value={String(secs)} onChange={(e) => { const s = Number(e.target.value); change((p) => withSeconds(p, s)); }}>
                {MEAN_INTERVALS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <span aria-hidden="true">s</span>
            </label>
          )}
          {formatChoice(plan) ? (
            <fieldset className={pl.fmt}>
              <legend>{t('bench.plan.format')}</legend>
              {(['hmc', 'csv'] as const).map((f: DataFormat) => (
                <label key={f} className={pl.radio}>
                  <input type="radio" name={`${id}-fmt`} data-field="format" value={f} checked={plan.format === f} onChange={() => change((p) => withFormat(p, f))} />
                  <span>{t(`bench.plan.fmt.${f}`)}</span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p className={tools.note} data-said="format-fixed"><b className={pl.fixed}>{t('bench.plan.format')}:</b> {t('bench.plan.fmtMean')}</p>
          )}
          <label className={pl.radio}>
            <input type="checkbox" data-field="changes" checked={plan.changes === true} aria-describedby={`${id}-chg`} onChange={(e) => { const on = e.target.checked; change((p) => withChanges(p, on)); }} />
            <span>{t('bench.plan.chg')}</span>
          </label>
          <p className={tools.note} id={`${id}-chg`} data-said="changes">{t('bench.plan.changes')}</p>
          {plan.changes === true && (
            <>
              <fieldset className={pl.fmt} data-field="tolerance">
                <legend>{t('bench.plan.tol')}</legend>
                {tolKind !== 'supply' && (
                  <TolField key={`${scope}-abs`} part="abs" value={tolOf(plan).abs} id={id} said={said} label={t(tolKind === 'any' ? 'bench.plan.tol.meter' : 'bench.plan.tol.abs')} unit={tolUnit || t('bench.plan.tol.unit')} onValue={(n) => change((p) => withTolerance(p, { abs: n }))} />
                )}
                {tolKind !== 'meter' && (
                  <>
                    <TolField key={`${scope}-absV`} part="absV" value={absFor(tolOf(plan), 'V')} id={id} said={said} label={t(tolKind === 'any' ? 'bench.plan.tol.supplyV' : 'bench.plan.tol.v')} unit="V" onValue={(n) => change((p) => withSupplyTolerance(p, 'V', n))} />
                    <TolField key={`${scope}-absA`} part="absA" value={absFor(tolOf(plan), 'A')} id={id} said={said} label={t(tolKind === 'any' ? 'bench.plan.tol.supplyA' : 'bench.plan.tol.a')} unit="A" onValue={(n) => change((p) => withSupplyTolerance(p, 'A', n))} />
                  </>
                )}
                <TolField key={`${scope}-rel`} part="rel" value={tolOf(plan).relPct} id={id} said={said} label={t('bench.plan.tol.rel')} unit="%" onValue={(n) => change((p) => withTolerance(p, { relPct: n }))} />
              </fieldset>
              {tolKind === 'any' && <p className={tools.note} id={`${id}-tolwhich`} data-said="tolerance-which">{t('bench.plan.tol.which')}</p>}
              <p className={tools.note} id={`${id}-tol`} data-said="tolerance">{t('bench.plan.tol.help')}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * One instrument's log on its card's back and in the bench view's details: its plan (with the way back to the one
 * above), the size an hour, "applies at the next start" while a log with another plan runs, and its own stop time.
 */
export function PlanField({ inst, settings, update, client }: { inst: InstrumentView; settings: BenchSettings; update: Update; client: BenchClient }) {
  const { t } = useI18n();
  const chain = useMemo(() => chainOf(inst.model, inst.key), [inst.model, inst.key]);
  const scope = instrumentScope(inst.key);
  const levelName = (from: string): string => (from === TOOL ? t('bench.view.level.tool') : from.slice(2));
  const plan = resolve(settings, 'plan', chain).value;
  const next = inst.logging && inst.logPlan !== null && !samePlan(plan, inst.logPlan);
  const size = sizeOf(inst, plan);
  const labelId = `${useId()}-plan`;
  return (
    <>
      <div className={tools.block} data-testid="bench-plan" data-plan={planValue(plan)}>
        <div className={styles.own} data-own="plan">
          <span className={tools.label} id={`${labelId}`}>{t('bench.plan.here')}</span>
          {isSet(settings, 'plan', scope) && (
            <button type="button" className={styles.btnSmall} data-act="plan-inherit" onClick={() => update((s) => setView(s, scope, 'plan', undefined))}>
              {t('bench.view.inherit', { level: levelName(inherited(settings, 'plan', chain, scope).from) })}
            </button>
          )}
        </div>
        <PlanControl settings={settings} update={update} scope={scope} chain={chain} levelName={levelName} labelId={labelId} tolUnit={tolUnitOf(inst) || undefined} tolKind={tolKindOf(inst)} />
        {size > 0 && <p className={tools.note} data-testid="bench-plan-size" data-bytes={Math.round(size)} data-upper={upperBound(plan) ? '' : undefined}>{t(upperBound(plan) ? 'bench.plan.sizeMax' : 'bench.plan.size', { size: fmtBytes(size) })}</p>}
        {next && <p className={tools.next} role="status" data-said="next">{t('bench.plan.next', { plan: planWord(inst.logPlan as LogPlan, t, tolUnitOf(inst), tolKindOf(inst)) })}</p>}
        <HelpNote about={t('bench.plan.here')}>{t('bench.plan.note')}</HelpNote>
      </div>
      <StopField inst={inst.key} active={inst.stopAt} logging={inst.logging} client={client} />
    </>
  );
}
