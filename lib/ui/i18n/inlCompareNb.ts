// Norwegian (bokmål) for inlCompare.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlCompare';

export const nb: Record<keyof typeof en, string> = {
  'inl.cmp.tab.runs': 'Runder',
  'inl.cmp.tab.drift': 'Drift',
  'inl.cmp.tab.logs': 'Logger',
  'inl.cmp.tab.pair': 'Par',
  'inl.cmp.diffView': 'Avvik fra samlet',
  'inl.cmp.diffViewTitle': 'Nivået i hver runde minus det samlede nivået, i LSB for den valgte linjen (så en endring i offset eller forsterkning mellom rundene vises også)',
  'inl.cmp.side': 'Side om side',
  'inl.codesel.group': 'Kode som vises',
  'inl.codesel.code': 'Kode',
  'inl.codesel.prev': 'Forrige kode med data (Page Up; Shift: ti koder)',
  'inl.codesel.next': 'Neste kode med data (Page Down; Shift: ti koder)',
  'inl.codesel.field': 'Kode som vises: skriv en kode og trykk Enter',
  'inl.codesel.spread': 'Størst spredning',
  'inl.codesel.spreadTitle': 'Tilbake til koden med størst spredning mellom rundene',
  'inl.codesel.mid': 'Midtkode',
  'inl.codesel.first': 'Første kode',
  'inl.codesel.midTitle': 'Tilbake til koden nærmest midten av området som har data her',
  'inl.codesel.notWhole': 'Skriv et heltall',
  'inl.codesel.noData': 'Kode {c} har ingen data i dette diagrammet',
  'inl.codesel.title': 'Kode {c} · {why}',
  'inl.codesel.why.picked': 'valgt',
  'inl.codesel.why.spread': 'størst spredning mellom rundene',
  'inl.codesel.why.mid': 'midt i området',
  'inl.codesel.why.first': 'første kode med data',
} as const;
