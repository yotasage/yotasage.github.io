// Norwegian (bokmål) for inlMenu.ts, loaded only when Norwegian is chosen (K13c, lib/ui/i18nRegister/inl.ts).
import type { en } from './inlMenu';

export const nb: Record<keyof typeof en, string> = {
  'inl.menu.label': 'Diagrammeny',
  'inl.menu.fit': 'Tilpass: vis alt',
  'inl.menu.back': 'Tilbake til forrige visning',
  'inl.menu.noBack': 'Ingen tidligere visning av dette diagrammet',
  'inl.menu.props': 'Egenskaper for {name}…',
  'inl.menu.noTrace': 'Egenskaper for et spor: dette diagrammet viser ingen',
  'inl.menu.hide': 'Skjul {name}',
  'inl.menu.show': 'Vis {name}',
  'inl.menu.note': 'Legg til et notat her',
  'inl.menu.notesFull': 'Dette diagrammet har {n} notater, så mange det kan ha',
  'inl.menu.noteOff': 'Et notat plasseres i et plottområde: åpne menyen over ett',
  'inl.menu.export': 'Eksporter figuren…',
  'inl.menu.at': '{x}; {y}',
  'inl.legendKeys.label': 'Forklaringen til {chart}: ↑ ↓ mellom radene, mellomrom viser eller skjuler, Enter velger fargen, Shift+F10 diagrammenyen',
  'inl.legendKeys.more': '{label}: åpner fanen Spor',
};
