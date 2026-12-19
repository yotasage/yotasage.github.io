// Norwegian (bokmål) for inlCompare.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlCompare';

export const nb: Record<keyof typeof en, string> = {
  'inl.cmp.tab.runs': 'Runder',
  'inl.cmp.tab.drift': 'Drift',
  'inl.cmp.tab.logs': 'Logger',
  'inl.cmp.tab.pair': 'Par',
} as const;
