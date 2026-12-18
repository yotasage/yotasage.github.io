// M1 (D70, D71): each instrument's log plan (rate and format) as the page sent it with `log { plan }`, kept for the
// worker's life (a reload starts with the defaults; the page keeps the visitor's settings and sends them with each
// start). A log made later (an instrument that connects) starts with its plan; a log that runs takes a new one at
// its next start (instrumentLog.ts `setPlan`). The views get each instrument's plan, the plan of its running log
// and the size an hour of its plan. BL530: `plans` gives the page's plan settings as levels (tool, model, instrument),
// sent whenever they change, so an instrument that first connects during a "Start all" run joins with the visitor's
// plan; a plan given with `log { plan }` holds until the next `plans`. L1: an instrument whose running log reads
// "every x s" is read once every x s (`pace`): its driver asks for one reading an interval, and its card's live value
// comes as often; when its log stops it is read as fast as before.

import { adcPeriodMs } from '../drivers/hmc8012';
import type { SupplyLog } from '../log/instrumentLog';
import { DEFAULT_PLAN, estimateBytesPerHour, planOf, planRefusal, planText, samePlan, type LogPlan } from '../log/plan';
import type { InstrumentView, PlanLevels } from './protocol';
import type { ToolHost } from './tools';

export class LogPlans {
  private readonly wanted = new Map<string, LogPlan>();
  /** BL530: the page's levels; null until it sends them (the default plan holds then). */
  private levels: PlanLevels | null = null;

  constructor(private readonly host: ToolHost) {}

  /** The plan the next start of `key` uses: the one `log { plan }` gave, else the levels' (instrument, model,
   * tool), else the default. */
  get(key: string): LogPlan {
    const own = this.wanted.get(key);
    if (own !== undefined) return own;
    const lv = this.levels;
    if (lv === null) return DEFAULT_PLAN;
    const byKey = lv.keys[key];
    if (byKey !== undefined) return byKey;
    const model = this.host.insts.get(key)?.identity.model ?? this.host.remembered.get(key)?.model;
    const byModel = model === undefined ? undefined : lv.models[model];
    return byModel ?? lv.tool;
  }

  /** What a new log of `key` is made with. */
  options(key: string): { plan: LogPlan } {
    return { plan: this.get(key) };
  }

  /** `log { plan }`: every entry is checked before any is taken, so a refused plan changes nothing. */
  set(plan: unknown): void {
    if (plan === undefined) return;
    if (plan === null || typeof plan !== 'object' || Array.isArray(plan)) throw new Error('A log plan is given per instrument key.');
    const host = this.host;
    const list = Object.entries(plan as Record<string, unknown>);
    for (const [key, p] of list) {
      if (!host.insts.has(key) && !host.remembered.has(key)) throw new Error(`No instrument ${key}.`);
      const why = planRefusal(p);
      if (why !== '') throw new Error(`${key}: ${why}`);
    }
    const t = host.clock.now();
    for (const [key, p] of list) {
      const next = planOf(p as LogPlan);
      const before = this.get(key);
      this.wanted.set(key, next);
      this.apply(t, key, before, next);
    }
  }

  /** BL530, `plans`: the page's plan levels, checked whole first; they replace the plans `log { plan }` gave (the
   * page sends them from the same settings, so the newer settings hold). Keys and models need not be known: an
   * instrument that connects later is matched when its log is made. */
  setLevels(levels: unknown): void {
    if (levels === null || typeof levels !== 'object') throw new Error('Plan levels are an object.');
    const lv = levels as Record<string, unknown>;
    const toolWhy = planRefusal(lv.tool);
    if (toolWhy !== '') throw new Error(`tool: ${toolWhy}`);
    const keys = checked(lv.keys, 'keys');
    const models = checked(lv.models, 'models');
    const host = this.host;
    const before = new Map<string, LogPlan>();
    for (const key of host.insts.keys()) before.set(key, this.get(key));
    this.wanted.clear();
    this.levels = { tool: planOf(lv.tool as LogPlan), keys, models };
    const t = host.clock.now();
    for (const [key, was] of before) this.apply(t, key, was, this.get(key));
  }

  /** A changed plan reaches the instrument's log (at once while it does not write yet) and the events file. */
  private apply(t: number, key: string, before: LogPlan, next: LogPlan): void {
    const inst = this.host.insts.get(key);
    const log = inst?.log ?? null;
    const now = log === null ? true : log.setPlan(next);
    // BL557: a supply's tolerance in V and A (a meter's, or one not known yet, in the reading's unit).
    if (!samePlan(before, next)) this.host.events().line(t, key, 'plan', `${planText(next, inst?.identity.driver === 'hmc8042')}; applies=${now ? 'now' : 'next start'}`);
    this.pace(key);
  }

  /** L1: the driver of `key` asks for one reading every x s while its log runs with an interval plan (the plan in
   * effect: one that applies at the next start does not change it), else reads as fast as it does. Called when
   * logging starts or stops, a driver is made and a plan applies; idempotent. */
  pace(key: string): void {
    const i = this.host.insts.get(key);
    if (i === undefined) return;
    const log = i.log;
    const ms = i.logging && log !== null && log.rate.kind === 'interval' ? log.rate.intervalS * 1000 : 0;
    if (i.meterDrv !== null) i.meterDrv.setEvery(ms);
    if (i.supplyDrv !== null) i.supplyDrv.setEvery(ms);
  }

  /** Fills in the plan fields of the views and the size an hour of each one's plan. */
  views(list: InstrumentView[]): void {
    const insts = this.host.insts;
    for (const v of list) {
      const plan = this.get(v.key);
      v.plan = plan;
      const i = insts.get(v.key);
      if (i === undefined) continue;
      const log = i.log;
      v.logPlan = i.logging && log !== null ? log.plan : null;
      if (i.identity.driver === 'hmc8012') {
        if (i.meter === null) continue;
        const sample = i.n > 0 && i.value === i.value ? i.text : undefined;
        v.estimateBytesPerHour = estimateBytesPerHour(v.model, plan.rate, plan.format, 1000 / adcPeriodMs(i.meter.rate), sample);
      } else if (i.identity.driver === 'hmc8042') {
        const ch = i.channels;
        const sample = ch !== null && i.anyLive === true && ch.some((x) => x !== null) ? ch : undefined;
        const intervalS = log === null ? 1 : (log as SupplyLog).intervalS;
        v.estimateBytesPerHour = estimateBytesPerHour(v.model, plan.rate, plan.format, 1 / intervalS, sample);
      }
    }
  }
}

/** A map of plans by name, every entry checked; a copy of each. */
function checked(v: unknown, what: string): Record<string, LogPlan> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error(`Plan levels: ${what} are given by name.`);
  const out: Record<string, LogPlan> = Object.create(null) as Record<string, LogPlan>;
  for (const [key, p] of Object.entries(v as Record<string, unknown>)) {
    const why = planRefusal(p);
    if (why !== '') throw new Error(`${key}: ${why}`);
    out[key] = planOf(p as LogPlan);
  }
  return out;
}
