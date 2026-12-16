// M1 (D70, D71): each instrument's log plan (rate and format) as the page sent it with `log { plan }`, kept for the
// worker's life (a reload starts with the defaults; the page keeps the visitor's settings and sends them with each
// start). A log made later (an instrument that connects) starts with its plan; a log that runs takes a new one at
// its next start (instrumentLog.ts `setPlan`). The views get each instrument's plan, the plan of its running log
// and the size an hour of its plan.

import { adcPeriodMs } from '../drivers/hmc8012';
import type { SupplyLog } from '../log/instrumentLog';
import { DEFAULT_PLAN, estimateBytesPerHour, planOf, planRefusal, planText, samePlan, type LogPlan } from '../log/plan';
import type { InstrumentView } from './protocol';
import type { ToolHost } from './tools';

export class LogPlans {
  private readonly wanted = new Map<string, LogPlan>();

  constructor(private readonly host: ToolHost) {}

  /** The plan the next start of `key` uses. */
  get(key: string): LogPlan {
    return this.wanted.get(key) ?? DEFAULT_PLAN;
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
      if (samePlan(next, DEFAULT_PLAN)) this.wanted.delete(key);
      else this.wanted.set(key, next);
      const log = host.insts.get(key)?.log ?? null;
      const now = log === null ? true : log.setPlan(next);
      if (!samePlan(before, next)) host.events().line(t, key, 'plan', `${planText(next)}; applies=${now ? 'now' : 'next start'}`);
    }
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
