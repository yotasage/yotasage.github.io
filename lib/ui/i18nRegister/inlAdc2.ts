// K22 (B-JS): the INL & DNL analyser's ADC words shown only by its parts loaded on first use (lib/ui/i18n/inlAdc2.ts),
// registered in English by each module that shows them (adcTiles.ts, AdcBox.tsx, AdcCodes.tsx, InspectorAdc.tsx,
// adcReport.ts, export/inputs/adc.ts); their Norwegian loads with the analyser's other Norwegian words (inl.ts).
import { registerI18n } from '../i18nCore';
import { en as inlAdc2 } from '../i18n/inlAdc2';

registerI18n(inlAdc2, {});
