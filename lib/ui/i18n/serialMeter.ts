// The serial monitor's words for the tiles' meter view (W4, R41), in English. Registered by the part itself
// (components/Serial/TileMeter.tsx, loaded when the meter view first shows or on idle) through
// lib/ui/i18nRegister/serialMeter.ts, so the page's first load does not carry them; the Norwegian is serialMeterNb.ts,
// loaded only when Norwegian is chosen (D236). The strip's ▣ and the undo words are in serialValues.ts (first load).
export const en = {
  'serialMeter.region': 'The values as meters',
  'serialMeter.title': 'Meter view',
  'serialMeter.ports': '{n} ports',
  'serialMeter.back': 'Back to terminal',
  'serialMeter.backTitle': 'Back to the terminal and the values strip (Escape)',
  'serialMeter.off': 'Back to the terminal',
};
