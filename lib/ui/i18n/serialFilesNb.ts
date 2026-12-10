// The Norwegian of serialFiles.ts, loaded only when Norwegian is chosen (S5d4, D236; lib/ui/i18nRegister/serial.ts).
import type { en } from './serialFiles';

export const nb: Record<keyof typeof en, string> = {
  'serialFiles.link.copy': 'Kopier innstillingslenke',
  'serialFiles.link.copyTitle': 'En lenke til denne siden med eksempelet eller portprofilen til porten som vises, loggerne, makroene og filtrene dens, og fargereglene og flisene (aldri linjene som er mottatt eller det du har skrevet)',
  'serialFiles.link.copied': 'Innstillingslenken er kopiert ({n} tegn)',
  'serialFiles.link.shown': 'Innstillingslenke ({n} tegn): kopier den fra adressefeltet',
  'serialFiles.link.tooLong': 'Oppsettet er for langt for en lenke: {n} tegn, høyst {max}. Lagre en øktfil i stedet.',
  'serialFiles.link.name': 'innstillingslenke',
  'serialFiles.link.err.too-long': 'Innstillingslenken er for lang ({n} tegn, høyst {max}); ingenting ble åpnet.',
  'serialFiles.link.err.corrupt': 'Innstillingslenken er skadet; ingenting ble åpnet.',
  'serialFiles.link.err.too-large': 'Innstillingslenken inneholder for mye; ingenting ble åpnet.',
  'serialFiles.link.err.newer': 'Innstillingslenken er laget av en nyere versjon av denne siden; ingenting ble åpnet.',
  'serialFiles.link.err.unsupported': 'Denne nettleseren kan ikke lese komprimerte innstillingslenker; ingenting ble åpnet.',
  'serialFiles.open': 'Åpne en lagret logg…',
  'serialFiles.openTitle': 'Åpne en .txt-, .log-, .csv- eller .jsonl-logg fra disken i en skrivebeskyttet fane, med tidene filen har',
  'serialFiles.opened': 'Åpnet {name}: {lines} med tidene sine',
  'serialFiles.openedNoTimes': 'Åpnet {name}: {lines} (filen har ingen tider)',
  'serialFiles.cut': 'Åpnet {name}: de nyeste {n} linjene beholdes (rullehistorikken rommer {max})',
  'serialFiles.failed': 'Kunne ikke åpne {name}: {message}',
  'serialFiles.empty': '{name} er tom',
  'serialFiles.readOnly': 'Lagret logg · skrivebeskyttet',
  'serialFiles.noSend': 'En lagret logg er skrivebeskyttet: ingenting sendes fra denne fanen. Åpne en port eller et eksempel for å sende.',
  'serialFiles.noSendShort': 'Skrivebeskyttet lagret logg: ingenting sendes',
  'serialFiles.startHint': 'En logg i .txt, .log, .csv eller .jsonl, lest på denne enheten inn i en skrivebeskyttet fane.',
  'serialFiles.wait': 'Leser {name}',
};
