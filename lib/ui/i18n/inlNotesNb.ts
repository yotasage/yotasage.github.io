// Norwegian (bokmål) for inlNotes.ts, loaded only when Norwegian is chosen (lib/ui/i18nRegister/inl.ts).
import type { en } from './inlNotes';

export const nb: Record<keyof typeof en, string> = {
  'inl.ann.text': 'tekst',
  'inl.ann.arrow': 'pil',
  'inl.ann.marker': 'markør',
  'inl.ann.markerLabel': 'kode {code}: {value}',
  'inl.ann.placeholder': 'Notat',
  'inl.ann.editor': 'Teksten til {what}',
  'inl.ann.editorHint': 'Enter beholder, Esc avbryter',
  'inl.ann.editorHintLines': 'Enter beholder, Shift+Enter gir ny linje, Esc avbryter',
  'inl.ann.richHint': 'Rik tekst som i plotteren: V_{out} senket skrift, x^2 hevet skrift, \\mu µ (også \\Omega, \\Delta, \\pi, \\pm, \\deg)',
  'inl.ann.kbSel': '{what} {i} av {n} valgt: piltastene flytter den (Shift: 10 px), Enter redigerer, Delete sletter, Esc slipper',
  'inl.ann.kbSelMarker': '{what} {i} av {n} valgt: venstre og høyre går til neste kode (Shift: 10 koder), opp og ned flytter etiketten, Enter redigerer, Delete sletter, Esc slipper',
  'inl.ann.pop': 'Valgt {what}',
  'inl.ann.colour': 'Fargen til {what}',
  'inl.ann.size': 'Tekststørrelse',
  'inl.ann.sizeAuto': 'Standard størrelse',
  'inl.ann.edit': 'Rediger tekst',
  'inl.ann.delete': 'Slett',
  'inl.ann.orphans': 'Markører som ikke vises, koden eller sporet er borte: {n}',
  'inl.ann.orphansDelete': 'Slett dem',
  'inl.ann.full': 'Dette diagrammet har {n} notater, så mange det kan ha.',
  'inl.undo.addNote': 'legg til {what}',
  'inl.undo.moveNote': 'flytt {what}',
  'inl.undo.editNote': 'rediger {what}',
  'inl.undo.deleteNote': 'slett {what}',
};
