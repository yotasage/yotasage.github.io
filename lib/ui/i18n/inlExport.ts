// L9a: the INL & DNL analyser's exports and sharing (components/Inl/ExportMenu.tsx, FigureButton.tsx, useSessionFile.ts):
// tables, figures, the session file and the settings link, in English.
// V6d (B-JS): Norwegian in inlExportNb.ts, loaded only when Norwegian is chosen (lib/ui/i18nRegister/inl.ts).
// P6c-1 (B-JS): the menu items' words are in inlExportMenu.ts, registered by the part `exportMenu`; these are the ones
// shown before it loads (the menu's name, the chart's export button, the session and link messages, saved and failed).
export const en = {
  'inl.exp.menu': 'Export',
  'inl.exp.figure': 'Export chart',
  'inl.exp.figureTitle': 'This chart as PNG, SVG or PDF, white with print-size text (8 pt and up)',
  'inl.exp.linkBad': 'The settings link was not used: {why}.',
  'inl.exp.linkWaiting': 'Settings from the link will be applied to the files you open.',
  'inl.exp.linkApplied': 'Settings from the link applied.',
  'inl.exp.sessionBad': 'The session file {name} was not used: {why}.',
  'inl.exp.sessionNeeds': 'Session {name}: open {files} to apply it.',
  'inl.exp.sessionApplied': 'Session {name} applied.',
  'inl.exp.undoSession': 'Session {name}',
  'inl.exp.undoLink': 'Settings from a link',
  'inl.exp.failed': 'The export did not finish: {why}.',
  'inl.exp.saved': '{name} saved.',
  'inl.exp.close': 'Close message',
  'inl.wait.export': 'Writing {name}',
};
