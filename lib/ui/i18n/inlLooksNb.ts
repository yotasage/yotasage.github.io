// Norwegian (bokmål) for inlLooks.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlLooks';

export const nb: Record<keyof typeof en, string> = {
  'inl.trace.band': 'Usikkerhetsbånd',
  'inl.trace.bars': 'Feilstolper',
  'inl.trace.half': '±0,5 LSB',
  'inl.trace.one': '±1 LSB',
  'inl.trace.limit': 'Grense',
  'inl.trace.carry': 'Mentetrinn',
  'inl.trace.largest': 'Største endring',
  'inl.trace.visits': 'Andre besøk',
  'inl.looks.traces': 'Spor',
  'inl.looks.tracesTitle': 'Spor: vis, skjul og fargelegg det diagrammet tegner',
  'inl.looks.more': '+ {n} til i Spor',
  'inl.undo.traceWidth': 'linjebredde for {name}',
  'inl.undo.traceDash': 'linjestil for {name}',
  'inl.undo.traceMarker': 'markører for {name}',
  'inl.undo.traceOpacity': 'opasitet for {name}',
  'inl.undo.traceName': 'navn i forklaringen for {name}',
  'inl.undo.traceReset': '{name} med sitt eget utseende',
  // K13b (BL451)
  'inl.undo.traceOrder': 'rekkefølgen til {name}',
};
