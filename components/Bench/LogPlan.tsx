import React, { useEffect, useMemo, useRef } from 'react';
import { type LogPlan, samePlan } from '../../lib/bench/log/plan';
import { PLAN_VALUES, type PlanValue, planFromValue, planValue, sizeOf, upperBound } from '../../lib/bench/view/logPlan';
import { type BenchSettings, chainOf, inherited, instrumentScope, isSet, planLevels, resolve, setView, TOOL } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import HelpNote from './frame/HelpNote';
import { fmtBytes } from './live';
import { applyPending, StopField, stopWhy } from './StopAfter';

// Step M2 (D70, D71): a log's rate and format as one choice (`plan` of the view settings, through the tool, model
// and instrument levels), the size an hour beside every Start, and the Start that sends the plan.

type Update = (change: (s: BenchSettings) => BenchSettings) => void;

/** A plan in words: "Mean over 10 s, plain CSV"; L1: "A reading every 10 s, HMC format", and ", only when it
 * changes" after a mean or an interval that writes only changes. */
export function planWord(p: LogPlan, t: TFunc): string {
  const r = p.rate;
  if (r.kind === 'every') return t(`bench.plan.v.${planValue(p)}`);
  const base = r.kind === 'mean' ? t('bench.plan.v.mean', { s: String(r.intervalS) }) : t(`bench.plan.v.interval-${p.format}`, { s: String(r.intervalS) });
  return p.changes === true ? t('bench.plan.v.chg', { plan: base }) : base;
}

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
 * nothing until told). A send that fails is sent again with the next change or the next ready. */
export function useCompressSync(client: BenchClient | null, ready: boolean, on: boolean): void {
  const sent = useRef<boolean | null>(null);
  useEffect(() => {
    if (client === null || !ready) {
      sent.current = null;
      return;
    }
    if (sent.current === on) return;
    sent.current = on;
    client.compress(on).catch(() => {
      if (sent.current === on) sent.current = null;
    });
  }, [client, ready, on]);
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

/** The choice of a plan at one level: "As <level>: <plan>" (not at the tool's) and the ten plans (BL553: two of
 * every reading only when it changes). */
export function PlanSelect({ settings, update, scope, chain, levelName, className }: {
  settings: BenchSettings;
  update: Update;
  scope: string;
  chain: readonly string[];
  levelName: (from: string) => string;
  className: string;
}) {
  const { t } = useI18n();
  const top = scope === TOOL;
  const own = top || isSet(settings, 'plan', scope);
  const above = top ? null : inherited(settings, 'plan', chain, scope);
  const value = top ? planValue(settings.tool.plan) : own ? planValue(resolve(settings, 'plan', [scope]).value) : '';
  return (
    <select
      className={className}
      value={value}
      onChange={(e) => {
        const p = planFromValue(e.target.value);
        update((s) => setView(s, scope, 'plan', p));
      }}
    >
      {above !== null && <option value="">{t('bench.view.as', { level: levelName(above.from), value: planWord(above.value, t) })}</option>}
      {PLAN_VALUES.map((v: PlanValue) => <option key={v} value={v}>{planWord(planFromValue(v) as LogPlan, t)}</option>)}
    </select>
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
  return (
    <>
      <div className={tools.block} data-testid="bench-plan" data-plan={planValue(plan)}>
        <div className={styles.own} data-own="plan">
          <label>
            <span>{t('bench.plan.here')}</span>{' '}
            <PlanSelect settings={settings} update={update} scope={scope} chain={chain} levelName={levelName} className={styles.select} />
          </label>
          {isSet(settings, 'plan', scope) && (
            <button type="button" className={styles.btnSmall} data-act="plan-inherit" onClick={() => update((s) => setView(s, scope, 'plan', undefined))}>
              {t('bench.view.inherit', { level: levelName(inherited(settings, 'plan', chain, scope).from) })}
            </button>
          )}
        </div>
        {size > 0 && <p className={tools.note} data-testid="bench-plan-size" data-bytes={Math.round(size)} data-upper={upperBound(plan) ? '' : undefined}>{t(upperBound(plan) ? 'bench.plan.sizeMax' : 'bench.plan.size', { size: fmtBytes(size) })}</p>}
        {upperBound(plan) && <p className={tools.note} data-said="changes">{t('bench.plan.changes')}</p>}
        {next && <p className={tools.next} role="status" data-said="next">{t('bench.plan.next', { plan: planWord(inst.logPlan as LogPlan, t) })}</p>}
        <HelpNote about={t('bench.plan.here')}>{t('bench.plan.note')}</HelpNote>
      </div>
      <StopField inst={inst.key} active={inst.stopAt} logging={inst.logging} client={client} />
    </>
  );
}
