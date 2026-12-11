// L8c: the INL & DNL analyser's Noise and Up/down tabs and the typed limits (components/Inl/compareMore.ts,
// CompareBox.tsx, ResultTiles.tsx, DockCodes.tsx, InspectorStages.tsx), in English.
// V6d (B-JS): Norwegian in inlNoiseNb.ts, loaded only when Norwegian is chosen (lib/ui/i18nRegister/inl.ts).
export const en = {
  'inl.cmp.tab.noise': 'Noise',
  'inl.cmp.tab.updown': 'Up/down',
  'inl.lim.title': 'A code passes only when its whole 95 % interval (value ± k·u) lies inside the typed limit',
  'inl.lim.tile': 'Limits ({what} LSB)',
  'inl.lim.pass': 'Pass',
  'inl.lim.fail': 'Fail at {n}',
  'inl.lim.failAt': 'code {codes} (INL {i}, DNL {d})',
  'inl.lim.allIn': 'all {n} codes inside',
} as const;
