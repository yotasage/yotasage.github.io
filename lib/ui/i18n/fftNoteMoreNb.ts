// The Norwegian of fftNoteMore.ts, loaded with it in the popover's chunk (R1a).
import type { en } from './fftNoteMore';

export const nb: Record<keyof typeof en, string> = {
  'fft.note.checked':
    'Tallene kontrolleres mot numpy, scipy og MATLAB på genererte testsignaler og ekte opptak. Hver eksport og den énsidige rapporten kontrolleres for at de viser de samme tallene som siden. Selve siden testes i nettleseren på engelsk og norsk, på mobil og med bare tastaturet.',
  'fft.note.limits':
    'Kommer senere: flere analyser (desimering, I/Q-data, flere måter å midle på, en ADC målt over flere filer, fasestøy) og det samme studiooppsettet som INL- og DNL-analysen. Med bildeteksten på i den minste figurstørrelsen kan én harmonisk bli stående uten etikett.',
};
