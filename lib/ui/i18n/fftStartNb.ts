// X1b-1a: the Norwegian words of fftStart.ts (loaded only when Norwegian is chosen).
import type { en } from './fftStart';

export const nb: Record<keyof typeof en, string> = {
  'fft.start.title': 'Åpne data for analyse',
  'fft.start.continue': 'Fortsett der du slapp',
  'fft.start.continueNote': 'Tilbake til {name}, slik det var (Esc)',
  'fft.start.drop': 'Slipp filer her',
  'fft.start.dropping': 'Slipp for å åpne',
  'fft.start.open': 'Åpne filer…',
  'fft.start.paste': 'Lim inn data',
  'fft.start.pasteHint': 'Lim inn data åpner en tekstboks i Data og oppsett for tall kopiert fra et regneark eller en tekstfil.',
  'fft.start.examples': 'Eksempler',
  'fft.start.examplesLead': 'Syntetiske signaler med kjente svar: ett klikk åpner og analyserer ett.',
  'fft.start.formats': 'Leser {list}, og finner formatet ut fra innholdet.',
  'fft.start.privacy': 'Filene blir på denne enheten: de leses i denne nettleseren og lastes aldri opp.',
};
