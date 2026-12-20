// Norwegian (bokmål) for inlView.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlView';

export const nb: Record<keyof typeof en, string> = {
  'inl.view.hint': 'Ctrl+hjul for å zoome, Shift+hjul for å panorere',
  'inl.view.tools': 'Pekerverktøy',
  'inl.view.hintDrag': 'Dra zoomer · høyre-dra overalt · dobbeltklikk tilpasser · B går tilbake',
  'inl.view.select': 'Velg (V): et klikk velger en kode, et drag zoomer',
  'inl.view.pan': 'Panorer (H): dra for å flytte visningen',
  'inl.view.zoom': 'Zoomeboks (Z): dra en boks for å zoome til den, Alt+dra for å zoome ut',
  'inl.view.fit': 'Tilpass (R eller dobbeltklikk): vis alt',
  'inl.view.back': 'Forrige visning (B)',
  'inl.view.fwd': 'Neste visning (Shift+B)',
  'inl.view.notes': 'Notater: tekst, pil eller markør (T, A, M)',
  'inl.view.text': 'Tekst (T): klikk for å plassere et notat',
  'inl.view.arrow': 'Pil (A): dra fra halen til spissen',
  'inl.view.marker': 'Markør (M): klikk nær et spor for å feste en markør til nærmeste kode',
  'inl.view.noMarker': 'Markør (M): markører festes til koder (INL, DNL, Overføring, Runder, Opp/ned, Logger, Par og ADC-grafene); denne grafen har ingen kodeakse',
  'inl.view.noNotes': 'Notater er ikke tilgjengelige i dette diagrammet ennå',
  'inl.view.noFigure': 'Eksporter graf: ingenting å eksportere før denne grafen har et resultat',
  'inl.view.toolbar': 'Diagramverktøy',
  'inl.view.viewGroup': 'Visning',
  'inl.view.toolsGroup': 'Verktøy',
  'inl.view.chartGroup': 'Spor og eksport',
  'inl.view.endGroup': 'Angre, hjelp og paneler',
  'inl.view.noTraces': 'Spor: ingen graf med spor vises ennå',
};
