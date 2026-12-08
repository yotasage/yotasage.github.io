// U3c: the Norwegian words of fftMarkers.ts (loaded only when Norwegian is chosen).
import type { en } from './fftMarkers';

export const nb: Record<keyof typeof en, string> = {
  'fft.marker.title': 'Markører',
  'fft.marker.auto': 'Automatiske markører',
  'fft.marker.pinned': 'Festede markører',
  'fft.marker.name': 'Navn',
  'fft.marker.f': 'Frekvens',
  'fft.marker.level': 'Nivå',
  'fft.marker.dbc': 'dBc til f₀',
  'fft.marker.spur': 'Største spuriøse',
  'fft.marker.rename': 'Navn på markør {name}',
  'fft.marker.remove': 'Fjern markør {name}',
  'fft.marker.empty': 'Ingen festede markører ennå: hold pekeren over spekteret og trykk M, eller klikk frekvensmerket til pekeren, for å feste en ved den binen.',
  'fft.marker.keys': 'M fester en markør ved pekeren (Alt: binen under den) eller ved den aktive markørlinjen · et klikk på en markør velger den · Delete fjerner den valgte markøren · et navn lagres når du trykker Enter eller forlater feltet.',
  'fft.marker.selected': 'valgt',
  'fft.marker.hidden': 'Utenfor spekteret, skjult',
  'fft.marker.dropped': 'Markør {name} er utenfor det nye området og er skjult',
  'fft.marker.droppedMany': '{count} markører er utenfor det nye området og er skjult',
  'fft.marker.full': 'Høyst 64 markører kan festes.',
  'fft.marker.badgeTip': 'Klikk for å feste en markør her (M)',
  'fft.chips.label': 'Målinger',
  'fft.chips.open': 'Åpne {name} i Resultater',
  'fft.chips.openCursors': 'Åpne {name} i fanen Markørlinjer',
  'fft.chips.band': 'Bånd',
  'fft.chips.bandSnr': 'SNR i båndet',
} as const;
