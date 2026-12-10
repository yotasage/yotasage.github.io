// X1b-1a: the Norwegian words of fftStart.ts (loaded only when Norwegian is chosen).
import type { en } from './fftStart';

export const nb: Record<keyof typeof en, string> = {
  'fft.start.title': 'Åpne data for analyse',
  'fft.start.continue': 'Fortsett der du slapp',
  'fft.start.continueNote': 'Tilbake til {name}, slik det var (Esc)',
  'fft.start.drop': 'Slipp filer her eller hvor som helst på siden',
  'fft.start.dropping': 'Slipp for å åpne',
  'fft.start.open': 'Åpne filer…',
  'fft.start.paste': 'Lim inn data',
  'fft.start.pasteHint': 'Lim inn data leser tall kopiert fra et regneark eller en tekstfil; der nettleseren ikke tillater det, åpnes en tekstboks i Data og oppsett. Hvor som helst på siden åpner Ctrl+O filer og Ctrl+V limer inn.',
  'fft.start.examples': 'Eksempler',
  'fft.start.examplesLead': 'Syntetiske signaler med kjente svar: ett klikk åpner og analyserer ett.',
  'fft.start.formats': 'Leser {list}, og finner formatet ut fra innholdet.',
  'fft.start.privacy': 'Filene blir på denne enheten: de leses i denne nettleseren og lastes aldri opp. Nylige filer lagres i denne nettleseren (høyst 12 filer og 256 MiB) til du fjerner dem.',
  'fft.start.recent': 'Nylige filer',
  'fft.start.recentNone': 'Filer du åpner, vises her, så du kan åpne dem igjen uten å velge dem.',
  'fft.start.recentNoStorage': 'Denne nettleseren lagrer ingenting for denne siden, så filer du åpner, blir ikke tatt vare på som nylige filer.',
  'fft.start.openRecent': 'Åpne {name} igjen',
  'fft.start.remove': 'Fjern {name} fra nylige filer',
  'fft.start.clear': 'Fjern alle',
  'fft.start.clearTitle': 'Fjern alle nylige filer og kopien som er lagret i denne nettleseren',
  'fft.start.rows': '{rows} rader',
  'fft.start.rowsCh': '{rows} rader · {channels} kanaler',
  'fft.start.recentGone': '{name} er ikke lenger lagret i denne nettleseren, så den er tatt av listen: åpne filen igjen for å analysere den.',
  'fft.start.recentBad': 'Kopien av {name} som er lagret i denne nettleseren, kunne ikke leses, så den er tatt av listen: åpne filen igjen for å analysere den.',
};
