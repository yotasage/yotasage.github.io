// The Norwegian of serialMeter.ts (W4): loaded only when Norwegian is chosen (D236), by the registration of the meter
// view's part (components/Serial/TileMeter.tsx, lib/ui/i18nRegister/serialMeter.ts).
import type { en } from './serialMeter';

export const nb: Record<keyof typeof en, string> = {
  'serialMeter.region': 'Verdiene som målere',
  'serialMeter.title': 'Målervisning',
  'serialMeter.ports': '{n} porter',
  'serialMeter.back': 'Tilbake til terminalen',
  'serialMeter.backTitle': 'Tilbake til terminalen og verdistripen (Escape)',
  'serialMeter.off': 'Tilbake til terminalen',
};
