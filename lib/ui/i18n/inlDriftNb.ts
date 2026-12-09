// Norwegian (bokmål) for inlDrift.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlDrift';

export const nb: Record<keyof typeof en, string> = {
  'inl.insp.drift': 'Driftmodell',
  'inl.insp.links': 'Koblede logger',
  'inl.drift.tab.model': 'Driftmodell',
  'inl.drift.tab.aux': 'Hjelpelogg',
  'inl.drift.pooledLabel': 'samlet (før driftkorrigering)',
  'inl.drift.correctedLabel': 'etter driftkorrigering',
  'inl.drift.after': 'Etter driftkorrigering',
  'inl.drift.afterTitle': 'Tegner INL for de driftkorrigerte nivåene svakt under den samlede',
  'inl.drift.shownNote': 'driftkorrigert (offsetgrad {o}, forsterkningsgrad {g})',
  'inl.drift.chip': 'driftkorrigert',
  'inl.aux.value': 'hjelpeverdi',
  'inl.warn.codeLog': '{log}: kodeloggen er i konflikt (nivåer med flere koder: {n}, koder på to nivåer: {d}, besøk der koden endres: {v}){codes}',
};
