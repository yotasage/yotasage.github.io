// U6a-2: the Norwegian words of fftTheoryMetrics.ts (loaded only when Norwegian is chosen).
import type { en } from './fftTheoryMetrics';

export const nb: Record<keyof typeof en, string> = {
  'fft.theory.d.M-FUND': 'Grunntonens frekvens (sinustilpasning med fire parametre etter IEEE 1057, eller heltallsbinen til en koherent tone) og effekten summert over de binene vinduets eksakte respons trenger.',
  'fft.theory.d.M-CYCLES': 'Antall perioder av grunntonen i opptaket på N sampler, og om M og N er relativt primiske (koherens). Med to toner gis hver tones perioder (M₁, M₂) og koherens.',
  'fft.theory.d.M-SNDR': 'Forholdet mellom signal og støy pluss forvrengning over alle bins i det aktive båndet, utenom DC og grunntonen. P_NAD tar de harmoniskes bins slik de er målt, med støyen i dem, og fyller bare inn støyen under DC, grunntonen og en harmonisk som er utelatt, så ingen støy telles to ganger. Med to toner er signalet begge tonene og forvrengningen alle IM-produkter av orden 2–n.',
  'fft.theory.d.M-ENOB': 'Effektivt antall bit utledet fra SNDR, eventuelt korrigert for et inngangssignal under fullt utslag. Med to toner er A_pk amplituden til en sinus med begge tonenes effekt.',
  'fft.theory.d.M-SNR': 'Signal-støy-forholdet utenom DC, grunntonen og (som standard) de harmoniske binene H2–Hn. Med to toner er signalet begge tonene, og IM-produktene m·f₁ + n·f₂ av orden 2–n tar de harmoniskes plass.',
  'fft.theory.d.M-THDN': 'Total harmonisk forvrengning pluss støy, relativt til grunntonen: P_NAD fra SINAD over tonens effekt. Med to toner er den relativ til begge tonenes effekt, og IM-produktene av orden 2–n regnes som forvrengning.',
  'fft.theory.d.M-THD': 'Total harmonisk forvrengning summert over de foldede harmoniske H2 til Hn innenfor det aktive båndet.',
  'fft.theory.d.M-HD2': 'Nivåene til 2. og 3. harmoniske relativt til grunntonen (med folding om Nyquist).',
  'fft.theory.d.M-SFDR': 'Spuriousfritt dynamisk område fra grunntonen til den største spuren (harmonisk eller ikke-harmonisk).',
  'fft.theory.d.M-SFDR-NH': 'Dynamisk område til den sterkeste ikke-harmoniske spuren utenfor DC, signalet og H2–Hn.',
  'fft.theory.d.M-NF': 'Lineært gjennomsnitt av effekten i støybinene, regnet om til dB (unngår skjevheten på ~2,5 dB fra et logaritmisk snitt av kji-kvadratfordelte verdier).',
  'fft.theory.d.M-NINT': 'Total integrert RMS-støy over det aktive frekvensbåndet, delt på inngangsforsterkningen G.',
  'fft.theory.d.M-JIT': 'Øvre grense for RMS-apertur- eller klokkejitter, om all målt støy kom fra jitter.',
  'fft.theory.d.M-STAT': 'Opptakets middelverdi (DC-forskyvning), topp-til-topp-sving, AC-RMS og andelen klippede sampler.',
  'fft.theory.d.M-IMD': 'De verste intermodulasjonsproduktene av 3. og 2. orden, relativt til den svakeste grunntonen.',
  'fft.theory.d.M-IP3': 'Tredjeordens skjæringspunkt på utgangen og inngangen, beregnet fra toneeffekten og det verste IM3-produktet.',
  'fft.theory.d.M-FUND2': 'Den øvre av de to tonene: frekvensen, nivået og toppamplituden, målt som for den nedre tonen.',
  'fft.theory.d.M-ILV': 'Den sterkeste speilspuren fra flettingen av M kanaler, fra forskyvning eller fra avvik i forsterkning eller tid.',
  'fft.theory.d.M-FOMW': 'Energi per konverteringssteg (Waldens godhetstall). Lavere er bedre.',
  'fft.theory.d.M-FOMS': 'Schreiers godhetstall, som kombinerer SNDR, signalbåndbredde og effektforbruk. Høyere er bedre.',
};
