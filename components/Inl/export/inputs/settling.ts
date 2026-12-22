/**
 * E2b (D83): the settling chart's input (InspectorSteps.tsx before): the steps stage's settling profile of a log with
 * its resolved trims, at any theme and size, for the Inspector's figure and the Export tab. K27c (BL591): the Export
 * tab's figure is of every visit, a band of visit lengths or one step (lib/inl/export/settlingOf.ts); one step's
 * profile comes from the core, asked once by `settlingLoad`, which the preview, the thumbnails and the files await.
 */
import type { SettlingInput } from '../../../../lib/inl/chart/settling';
import type { ChartTheme } from '../../../../lib/inl/chart/theme';
import type { ExportFigure } from '../../../../lib/inl/exportTab/doc';
import { settlingOf, settlingShown, type SettlingOptions } from '../../../../lib/inl/export/settlingOf';
import type { AppliedTime } from '../../../../lib/inl/timeCorrection';
import type { SettlingProfile, StepsResult } from '../../../../lib/inl/types';
import type { TFunc } from '../../../../lib/ui/i18n';
import type { InlSession } from '../../useInlSession';

export type SettlingBuild = (theme: ChartTheme, width: number, height: number) => SettlingInput;

/** The chart's words: the axes and the two curves. */
export const settlingWords = (t: TFunc): SettlingInput['words'] => ({ x: t('inl.steps.chartX'), y: t('inl.steps.chartY'), lead: t('inl.steps.chartLead'), trail: t('inl.steps.chartTrail') });

/** The steps stage's result of a log of the session, or null before it is analysed. */
export const stepsOf = (x: InlSession, log: string): StepsResult | null => x.result?.logs.find((l) => l.log === log)?.steps.value ?? null;

/** The typed correction of a log's times, if any (a figure keeps a visit's time as stamped). */
export const timeOf = (x: InlSession, log: string): AppliedTime | null => x.logs?.logs.find((l) => l.id === log)?.time ?? null;

/** One step's profile by result and visit; null: the visit is too short to have one. */
const steps = new WeakMap<StepsResult, Map<number, SettlingProfile | null>>();
/** What `settlingLoad` got for a visit; undefined before it answered. */
export const stepProfile = (sr: StepsResult, visit: number): SettlingProfile | null | undefined => steps.get(sr)?.get(visit);

/** Asks the core for the step a settling figure is of (nothing for any other figure, or when it is there already). */
export async function settlingLoad(x: InlSession, fig: Pick<ExportFigure, 'kind' | 'source' | 'options'>): Promise<void> {
  if (fig.kind !== 'settling') return;
  const la = x.result?.logs.find((l) => l.log === fig.source.id);
  const sr = la?.steps.value;
  if (!la || !sr?.resolved) return;
  const of = settlingOf(sr, fig.options, timeOf(x, la.log));
  if (of.k !== 'step' || stepProfile(sr, of.visit) !== undefined) return;
  const core = await x.core();
  if (!core) return;
  try {
    const got = (await core.settling(la.log, la.steps.key, of.visit).result).profile;
    (steps.get(sr) ?? steps.set(sr, new Map()).get(sr)!).set(of.visit, got);
  } catch {
    // The log has been analysed again since: its new result draws the figure again, and asks again.
  }
}

/** The chart of a steps result with its trims, of what `o` says (absent: every visit); null without one. */
export function settlingInput(sr: StepsResult | null, t: TFunc, o: SettlingOptions = {}, time: AppliedTime | null = null): SettlingBuild | null {
  if (!sr?.resolved) return null;
  const of = settlingOf(sr, o, time);
  const q = settlingShown(sr, of, of.k === 'step' ? stepProfile(sr, of.visit) ?? null : null);
  if (!q) return null;
  const words = settlingWords(t);
  return (theme, width, height) => ({ width, height, profile: q.profile, usedLead: q.lead, usedTrail: q.trail, theme, words });
}
