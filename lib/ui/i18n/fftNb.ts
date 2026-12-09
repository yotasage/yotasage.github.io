// Norwegian (bokmål) for fft.ts, apart so the FFT tool loads it only when Norwegian is chosen (P2).
import type { en } from './fft';

export const nb: Record<keyof typeof en, string> = {
  // FFT / Spectrum Analyzer namespace
  'fft.pageTitle': 'FFT- og spektrumanalysator · yotasage',
  'fft.metaDescription':
    'Lokal FFT- og spektrumanalysator i nettleseren for CSV, NumPy .npy, WAV og SPICE .raw — med SNDR, ENOB, SFDR, THD, SNR, Welch PSD, diagnostikk og eksport til PNG/SVG/PDF/TikZ/Matplotlib.',
  'fft.title': 'FFT- og spektrumanalysator',
  'fft.subtitle':
    'Analyser bølgeformer lokalt i nettleseren med konvensjonsmerkede ADC-/RF-nøkkeltall, koherenssjekker og publikasjonsklare Matplotlib-plott.',

  // U7 (D40): the title bar's tabs.
  'fft.ws.analyzer': 'Analysator',
  'fft.ws.theory': 'Teori',
  'fft.lazy.loading': 'Laster…',

  'fft.received': 'Fra plotteren: {trace}, {range} ({from} til {to}), {what}',
  'fft.received.view': 'X-området som vises',
  'fft.received.all': 'hele kurven',
  'fft.received.ab': 'mellom markørene A og B',
  'fft.received.typed': 'valgt X-område',
  'fft.received.none': 'alle {samples} punkter ved {rate}',
  'fft.received.decimated': '{samples} punkter ved {rate}, desimert ×{factor} med antialiasfilter fra {n}',
  'fft.received.resampled': '{samples} punkter ved {rate}, omsamplet til et jevnt rutenett fra {n} ujevnt fordelte punkter',
  'fft.received.resampledDecimated': '{samples} punkter ved {rate}, omsamplet til et jevnt rutenett fra {n} ujevnt fordelte punkter og så desimert ×{factor} med antialiasfilter',
  'fft.received.filled': '{n} manglende punkter holdt på siste verdi',
  'fft.received.bad': 'Dataene fra plotteren hadde tall som ikke er endelige, og ble ikke åpnet.',
  'fft.worker.lost': 'Analysen stoppet uventet. Filer bare den hadde, er borte: åpne dem igjen for å analysere dem.',
  'fft.received.columns': 'Kolonner: {names}.',
  'fft.received.pair': 'Differensielt par: {p} − {n}, vist som Diff med fellesmodusmonitoren.',
  'fft.received.mapped': '{n} av kurvene hadde en annen tidsakse og ble lagt på tidsaksen til {first} over området de deler, med lineær interpolasjon.',
  'fft.received.mappedFiltered': '{n} av kurvene hadde en annen tidsakse og ble lagt på tidsaksen til {first} over området de deler, med lineær interpolasjon etter et antialias-lavpassfilter der samplingsraten deres var høyere.',
  'fft.received.dropped': '{n} eldre datasett fra plotteren ble fjernet for å holde seg innenfor minnebudsjettet.',

  'fft.kpi.coherentOpen': 'Åpne Koherens i Opptak',

  'fft.kpi.coherent': 'Koherent',
  'fft.kpi.nonCoherent': 'Ikke-koherent',
  'fft.kpi.windowUsed': 'Vindu',
};
