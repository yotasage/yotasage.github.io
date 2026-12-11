// V5a's annotations (their kinds, the marker's label, their popover and undo labels) of the INL & DNL analyser, in
// English, split from inlLooks.ts in P5b (B-JS): registered by the parts that show them (components/Inl/ChartNotes.tsx
// in the part `notes`, reportInput.ts in the exports) through lib/ui/i18nRegister/inlNotes.ts; Norwegian in
// inlNotesNb.ts, loaded with the analyser's other Norwegian words (lib/ui/i18nRegister/inl.ts).
export const en = {
  'inl.ann.text': 'text',
  'inl.ann.arrow': 'arrow',
  'inl.ann.marker': 'marker',
  'inl.ann.markerLabel': 'code {code}: {value}',
  'inl.ann.placeholder': 'Note',
  'inl.ann.editor': 'Text of the {what}',
  'inl.ann.editorHint': 'Enter keeps, Esc cancels',
  'inl.ann.pop': 'Selected {what}',
  'inl.ann.colour': 'Colour of the {what}',
  'inl.ann.size': 'Text size',
  'inl.ann.sizeAuto': 'Default size',
  'inl.ann.edit': 'Edit text',
  'inl.ann.delete': 'Delete',
  'inl.ann.orphans': 'Markers not shown, their code or trace is gone: {n}',
  'inl.ann.orphansDelete': 'Delete them',
  'inl.ann.full': 'This chart holds {n} notes, the most it can.',
  'inl.undo.addNote': 'add {what}',
  'inl.undo.moveNote': 'move {what}',
  'inl.undo.editNote': 'edit {what}',
  'inl.undo.deleteNote': 'delete {what}',
};
