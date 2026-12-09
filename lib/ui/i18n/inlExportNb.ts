// Norwegian (bokmål) for inlExport.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlExport';

export const nb: Record<keyof typeof en, string> = {
  'inl.exp.menu': 'Eksporter',
  'inl.exp.figure': 'Eksporter graf',
  'inl.exp.figureTitle': 'Denne grafen som PNG, SVG eller PDF, hvitt med tekst i trykkstørrelse (8 pt og mer)',
  'inl.exp.linkBad': 'Innstillingslenken ble ikke brukt: {why}.',
  'inl.exp.linkWaiting': 'Innstillingene fra lenken brukes på filene du åpner.',
  'inl.exp.linkApplied': 'Innstillingene fra lenken er brukt.',
  'inl.exp.sessionBad': 'Øktfilen {name} ble ikke brukt: {why}.',
  'inl.exp.sessionNeeds': 'Økt {name}: åpne {files} for å bruke den.',
  'inl.exp.sessionApplied': 'Økt {name} er brukt.',
  'inl.exp.undoSession': 'Økt {name}',
  'inl.exp.undoLink': 'Innstillinger fra en lenke',
  'inl.exp.failed': 'Eksporten ble ikke ferdig: {why}.',
  'inl.exp.saved': '{name} er lagret.',
  'inl.exp.close': 'Lukk meldingen',
  'inl.wait.export': 'Skriver {name}',
};
