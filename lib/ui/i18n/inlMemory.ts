// L10: what the INL & DNL analyser keeps between visits (components/Inl/RecentLogs.tsx, useInlMemory.ts): the recent
// logs with "Continue where you left off", the kept settings' messages and the restore wait, in English.
// V6d (B-JS): Norwegian in inlMemoryNb.ts, loaded only when Norwegian is chosen (lib/ui/i18nRegister/inl.ts).
export const en = {
  'inl.mem.continueTitle': 'Continue where you left off',
  'inl.mem.continue': 'Continue',
  'inl.mem.open': 'Open',
  'inl.mem.openName': 'Open {name} again with its settings and edits',
  'inl.mem.restoring': 'Restoring…',
  'inl.mem.forget': 'Forget',
  'inl.mem.forgetName': 'Forget {name}',
  'inl.mem.clearAll': 'Clear all',
  'inl.mem.meta': '{files} files · {size} · {date}',
  'inl.mem.noSession': 'no changes saved yet',
  'inl.mem.usage': 'Kept in this browser only: {used} of {cap}; the oldest are dropped first.',
  'inl.mem.quota': "This browser's storage is full, so the latest change could not be kept. Forget some recent logs, or clear saved data in Settings.",
  'inl.mem.hashBad': 'The kept copy of {files} does not match the hash it was saved with, so its settings and edits were not applied.',
  'inl.mem.sessionBad': 'The kept settings and edits could not be read ({why}); the files are open without them.',
  'inl.mem.undoContinue': 'Continue where you left off',
  'inl.mem.continued': 'Continued with {files}: settings and edits as you left them.',
  'inl.mem.gone': 'Those files are no longer kept in this browser.',
  'inl.mem.tooLarge': 'These files are larger than the {cap} MB kept for recent logs, so they will not be offered next time.',
  'inl.wait.restore': 'Restoring {name}',
};
