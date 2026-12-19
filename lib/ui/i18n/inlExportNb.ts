// Norwegian (bokmål) for inlExport.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlExport';

export const nb: Record<keyof typeof en, string> = {
  'inl.exp.menu': 'Eksporter',
  'inl.exp.figure': 'Eksporter graf',
  'inl.exp.figureTitle': 'Åpne denne grafen i Eksport-fanen, med zoom, utseende og notater',
  'inl.exp.openTitle': 'Åpne Eksport-fanen: figurer, data og dokumenter (Ctrl+E)',
  'inl.exp.linkBad': 'Innstillingslenken ble ikke brukt: {why}.',
  'inl.exp.linkWaiting': 'Innstillingene fra lenken brukes på filene du åpner.',
  'inl.exp.linkApplied': 'Innstillingene fra lenken er brukt.',
  'inl.exp.linkLogsMissed': 'Innstillingene fra lenken er brukt; {n} av loggene i den passet ikke med noen åpnet logg (logger kobles på navn), så områdene og besøksendringene deres ble utelatt.',
  'inl.exp.sessionBad': 'Øktfilen {name} ble ikke brukt: {why}.',
  'inl.exp.sessionNeeds': 'Økt {name}: åpne {files} for å bruke den.',
  'inl.exp.sessionApplied': 'Økt {name} er brukt.',
  'inl.exp.undoSession': 'Økt {name}',
  'inl.exp.undoLink': 'Innstillinger fra en lenke',
  'inl.exp.close': 'Lukk meldingen',
  'inl.exp.saved': '{name} er lagret.',
  'inl.exp.failed': 'Eksporten ble ikke ferdig: {why}.',
  'inl.exp.saveSession': 'Lagre øktfil (.inl.json)',
  'inl.exp.saveSessionTitle': 'Innstillinger, endringer for hånd, fil- og loggnavn; aldri dataene',
  'inl.exp.openSession': 'Åpne øktfil …',
  'inl.exp.copyLink': 'Kopier innstillingslenke',
  'inl.exp.copyLinkTitle': 'En lenke med trinninnstillingene, feilstolpene, grensene og testene valgt for hånd (ingen fil- eller loggnavn), brukt på filene som åpnes med den',
  'inl.exp.linkCopied': 'Innstillingslenken er kopiert.',
  'inl.exp.linkShown': 'Innstillingslenke: {link}',
  'inl.exp.copyLinkLogs': 'Kopier innstillingslenke med hver loggs valg',
  'inl.exp.copyLinkLogsTitle': 'Også hver loggs område, utelatte strekk og besøksendringer, for logger med de samme navnene (ikke nevnt i lenken)',
  'inl.exp.linkTooLong': 'Innstillingene er for mange for en lenke (over 4 kB); lagre en øktfil i stedet.',
  'inl.wait.export': 'Skriver {name}',
};
