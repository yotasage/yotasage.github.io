// Norwegian (bokmål) for inlAdc.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlAdc';

export const nb: Record<keyof typeof en, string> = {
  'inl.adc.title': 'ADC-test',
  'inl.adc.tab.hist': 'Kodehistogram',
  'inl.adc.tab.trans': 'Overgangsnivåer',
  'inl.adc.source': '{name} · ADC',
  'inl.wait.adc': 'Beregner ADC-testen av {name}',
  'inl.wait.adcLook': 'Ser etter en ADC-test i {name}',
};
