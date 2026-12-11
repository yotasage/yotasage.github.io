// Norwegian (bokmål) for inlMemory.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlMemory';

export const nb: Record<keyof typeof en, string> = {
  'inl.mem.continueTitle': 'Fortsett der du slapp',
  'inl.mem.continue': 'Fortsett',
  'inl.mem.open': 'Åpne',
  'inl.mem.openName': 'Åpne {name} igjen med innstillinger og endringer',
  'inl.mem.restoring': 'Henter fram …',
  'inl.mem.forget': 'Glem',
  'inl.mem.forgetName': 'Glem {name}',
  'inl.mem.clearAll': 'Tøm alt',
  'inl.mem.meta': '{files} filer · {size} · {date}',
  'inl.mem.noSession': 'ingen endringer lagret ennå',
  'inl.mem.usage': 'Lagret bare i denne nettleseren: {used} av {cap}; de eldste fjernes først.',
  'inl.mem.quota': 'Lagringsplassen i nettleseren er full, så den siste endringen kunne ikke lagres. Glem noen nylige logger, eller tøm lagrede data under Innstillinger.',
  'inl.mem.hashBad': 'Den lagrede kopien av {files} stemmer ikke med hashen den ble lagret med, så innstillinger og endringer ble ikke brukt.',
  'inl.mem.sessionBad': 'De lagrede innstillingene og endringene kunne ikke leses ({why}); filene er åpnet uten dem.',
  'inl.mem.undoContinue': 'Fortsett der du slapp',
  'inl.mem.continued': 'Fortsatte med {files}: innstillinger og endringer som du forlot dem.',
  'inl.mem.gone': 'De filene er ikke lenger lagret i denne nettleseren.',
  'inl.mem.tooLarge': 'Disse filene er større enn de {cap} MB som holdes av til nylige logger, så de blir ikke foreslått neste gang.',
  'inl.wait.restore': 'Henter fram {name}',
};
