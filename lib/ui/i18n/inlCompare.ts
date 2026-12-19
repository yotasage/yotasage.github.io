// L8b: the INL & DNL analyser's comparison charts (components/Inl/CompareBox.tsx, ResultCharts.tsx): runs, drift, logs
// and the pair, in English.
// V6d (B-JS): Norwegian in inlCompareNb.ts, loaded only when Norwegian is chosen (lib/ui/i18nRegister/inl.ts).
export const en = {
  'inl.cmp.tab.runs': 'Runs',
  'inl.cmp.tab.drift': 'Drift',
  'inl.cmp.tab.logs': 'Logs',
  'inl.cmp.tab.pair': 'Pair',
  'inl.cmp.diffView': 'Difference to pooled',
  'inl.cmp.diffViewTitle': "Each run's level minus the pooled level, in LSB of the chosen line (so a change of offset or gain between runs shows too)",
  'inl.cmp.side': 'Side by side',
  // V6c: the code selector of the one-code charts (components/Inl/CodeSelector.tsx) and the reason in their titles.
  'inl.codesel.group': 'Code shown',
  'inl.codesel.code': 'Code',
  'inl.codesel.prev': 'Previous code with data (Page Up; Shift: ten codes)',
  'inl.codesel.next': 'Next code with data (Page Down; Shift: ten codes)',
  'inl.codesel.field': 'Code shown: type a code and press Enter',
  'inl.codesel.spread': 'Largest spread',
  'inl.codesel.spreadTitle': 'Back to the code with the largest run-to-run spread',
  'inl.codesel.mid': 'Mid-scale',
  'inl.codesel.first': 'First code',
  'inl.codesel.midTitle': 'Back to the code nearest mid-scale that has data here',
  'inl.codesel.notWhole': 'Type a whole number',
  'inl.codesel.noData': 'Code {c} has no data on this chart',
  'inl.codesel.title': 'Code {c} · {why}',
  'inl.codesel.why.picked': 'picked',
  'inl.codesel.why.spread': 'the largest run-to-run spread',
  'inl.codesel.why.mid': 'mid-scale',
  'inl.codesel.why.first': 'the first code with data',
} as const;
