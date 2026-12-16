// U7e (B-JS): the checks' sentences, fixes and what to look at (lib/ui/i18n/fftCheckText.ts), English and Norwegian,
// registered when components/Fft/ChecksList.tsx loads them after the page's first paint, or with the Compare tab's chunk.
import { en } from '../i18n/fftCheckText';
import { nb } from '../i18n/fftCheckTextNb';
import { registerI18n } from '../i18nCore';

registerI18n(en, nb);
