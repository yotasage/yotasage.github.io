/**
 * E2b (D83): the settling chart's input (InspectorSteps.tsx before): the steps stage's settling profile of a log with
 * its resolved trims, at any theme and size, for the Inspector's figure and the Export tab.
 */
import type { SettlingInput } from '../../../../lib/inl/chart/settling';
import type { ChartTheme } from '../../../../lib/inl/chart/theme';
import type { StepsResult } from '../../../../lib/inl/types';
import type { TFunc } from '../../../../lib/ui/i18n';
import type { InlSession } from '../../useInlSession';

export type SettlingBuild = (theme: ChartTheme, width: number, height: number) => SettlingInput;

/** The chart's words: the axes and the two curves. */
export const settlingWords = (t: TFunc): SettlingInput['words'] => ({ x: t('inl.steps.chartX'), y: t('inl.steps.chartY'), lead: t('inl.steps.chartLead'), trail: t('inl.steps.chartTrail') });

/** The steps stage's result of a log of the session, or null before it is analysed. */
export const stepsOf = (x: InlSession, log: string): StepsResult | null => x.result?.logs.find((l) => l.log === log)?.steps.value ?? null;

/** The chart of a steps result with its resolved trims; null without one. */
export function settlingInput(sr: StepsResult | null, t: TFunc): SettlingBuild | null {
  const r = sr?.resolved;
  if (!sr || !r) return null;
  const words = settlingWords(t);
  return (theme, width, height) => ({ width, height, profile: sr.settling, usedLead: r.leadTrim, usedTrail: r.trailTrim, theme, words });
}
