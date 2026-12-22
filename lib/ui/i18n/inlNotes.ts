// V5a's annotations (their kinds, the marker's label, their popover and undo labels) of the INL & DNL analyser, in
// English, split from inlLooks.ts in P5b (B-JS): registered by the parts that show them (components/Inl/ChartNotes.tsx
// in the part `notes`, reportInput.ts in the exports) through lib/ui/i18nRegister/inlNotes.ts; Norwegian in
// inlNotesNb.ts, loaded with the analyser's other Norwegian words (lib/ui/i18nRegister/inl.ts).
export const en = {
  'inl.ann.text': 'text',
  'inl.ann.arrow': 'arrow',
  'inl.ann.marker': 'marker',
  'inl.ann.markerLabel': 'code {code}: {value}',
  'inl.ann.atVisit': 'visit at {at}',
  'inl.ann.placeholder': 'Note',
  'inl.ann.editor': 'Text of the {what}',
  'inl.ann.editorHint': 'Enter keeps, Esc cancels',
  'inl.ann.editorHintLines': 'Enter keeps, Shift+Enter starts a line, Esc cancels',
  'inl.ann.richHint': 'Rich text as in the plotter: V_{out} a subscript, x^2 a superscript, \\mu µ (also \\Omega, \\Delta, \\pi, \\pm, \\deg)',
  'inl.ann.kbSel': '{what} {i} of {n} selected: the arrow keys move it (Shift: 10 px), Enter edits, Delete deletes, Esc lets go',
  'inl.ann.kbSelMarker': '{what} {i} of {n} selected: Left and Right step it along its trace (Shift: 10 points), Up and Down move its label, Enter edits, Delete deletes, Esc lets go',
  'inl.ann.pop': 'Selected {what}',
  'inl.ann.colour': 'Colour of the {what}',
  'inl.ann.size': 'Text size',
  'inl.ann.sizeAuto': 'Default size',
  'inl.ann.edit': 'Edit text',
  'inl.ann.delete': 'Delete',
  'inl.ann.orphans': 'Markers not shown, their code, visit or trace is not on this chart: {n}',
  'inl.ann.orphansDelete': 'Delete them',
  'inl.ann.full': 'This chart holds {n} notes, the most it can.',
  'inl.undo.addNote': 'add {what}',
  'inl.undo.moveNote': 'move {what}',
  'inl.undo.editNote': 'edit {what}',
  'inl.undo.deleteNote': 'delete {what}',
};
