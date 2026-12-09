// U6a-1: the Norwegian words of fftTheory.ts (loaded only when Norwegian is chosen).
import type { en } from './fftTheory';

export const nb: Record<keyof typeof en, string> = {
  'fft.theory.subtitle': 'Eksakte definisjoner, vindusavveininger, koherent sampling og feilgrenser for resampling brukt i denne analysatoren.',
  'fft.theory.s1Title': '1. Felles ensidig effektspektrum',
  'fft.theory.s1Body': 'Alle nøkkeltall i verktøyet beregnes fra ett felles Parseval-eksakt effektspektrum P[k] i IEEE-754 dobbel presisjon:',
  'fft.theory.s2Title': '2. Nøkkeltall (IEEE Std 1241 / 1057)',
  'fft.theory.s2Body': 'Alle måltall viser aktiv konvensjon direkte i tabellen og i hver eksport slik at tallene er entydige på tvers av verktøy og rapporter.',
  'fft.theory.s3Title': '3. Vindusfunksjoner og lekkasje',
  'fft.theory.s3Body': 'Ved koherent sampling (heltall sykluser i opptaket) gir rektangulært vindu eksakt bøttejustering med ENBW = 1 bøtte. Ellers demper et vindu med lave sidelober som 4-ledds Blackman-Harris lekkasje under −92 dB mot en bredere hovedlobe.',
  'fft.theory.s3Tab': 'Vindu-fanen i analysatoren tegner vinduet som brukes, frekvensresponsen med tonens DFT-bøtter på (med en koherent tone havner hver bøtte utenfor hovedloben i et nullpunkt) og disse tallene ved opptakets lengde.',
  'fft.theory.s4Title': '4. Ikke-uniforme SPICE-tidsnett og resampling',
  'fft.theory.s4Body': 'Transientsimulatorer bruker variable tidssteg. Analysatoren klassifiserer tidskolonnen automatisk og resampler til et uniformt tidsnett med lineær eller kubisk spline-interpolasjon og viser estimert feilgrense i dB under signalet.',
  'fft.theory.refsTitle': 'Referanser',
};
