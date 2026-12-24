// The classes of the site's form fields, buttons, cards and messages (the ds-field- part of styles/ui-fields.css), by the
// short names the pages use. A plain list instead of a CSS module: a module that many pages import makes the bundler
// give each of them the others' styles (BL755, docs/hygiene/notes-first-load-css.md).
const fieldClasses = {
  card: 'ds-field-card',
  cardHeader: 'ds-field-cardHeader',
  fieldGrid: 'ds-field-fieldGrid',
  field: 'ds-field-field',
  fieldWide: 'ds-field-fieldWide',
  help: 'ds-field-help',
  input: 'ds-field-input',
  select: 'ds-field-select',
  textarea: 'ds-field-textarea',
  notTaken: 'ds-field-notTaken',
  checkbox: 'ds-field-checkbox',
  color: 'ds-field-color',
  button: 'ds-field-button',
  primaryButton: 'ds-field-button ds-field-primaryButton',
  buttonSmall: 'ds-field-button ds-field-buttonSmall',
  buttonRow: 'ds-field-buttonRow',
  infoTable: 'ds-field-infoTable',
  mono: 'ds-field-mono',
  error: 'ds-field-error',
  warning: 'ds-field-warning',
} as const;

export default fieldClasses;
