// V1c: the INL & DNL analyser's Results rail (components/Inl/ResultsRail.tsx, rows by railRows.ts). English and
// Norwegian together.
export const en = {
  'inl.rail.missing': 'Missing codes',
  'inl.rail.none': 'none',
  'inl.rail.gaps': '{n} gap(s) of unknown width',
  'inl.rail.more': 'More figures',
  'inl.rail.hints': 'What stands out',
  'inl.rail.hintsAll': 'All ({n})',
  'inl.rail.hintsFewer': 'Fewer',
  'inl.rail.warns': '{n} warnings',
  'inl.rail.warn1': '1 warning',
  'inl.rail.warnsTitle': 'Show the warnings in the Notes tab of the dock',
  'inl.rail.foldInl': 'max |INL| {v}',
  'inl.rail.foldDnl': 'max |DNL| {v} LSB',
  'inl.rail.foldTitle': 'Show {name} on the chart and here',
  'inl.rail.goTitle': 'Show it on its chart',
  'inl.rail.info': 'i',
  'inl.rail.adcName': '{name} (ADC)',
} as const;

export const nb: Record<keyof typeof en, string> = {
  'inl.rail.missing': 'Manglende koder',
  'inl.rail.none': 'ingen',
  'inl.rail.gaps': '{n} hull med ukjent bredde',
  'inl.rail.more': 'Flere tall',
  'inl.rail.hints': 'Det som skiller seg ut',
  'inl.rail.hintsAll': 'Alle ({n})',
  'inl.rail.hintsFewer': 'Færre',
  'inl.rail.warns': '{n} advarsler',
  'inl.rail.warn1': '1 advarsel',
  'inl.rail.warnsTitle': 'Vis advarslene under Notater nederst',
  'inl.rail.foldInl': 'maks |INL| {v}',
  'inl.rail.foldDnl': 'maks |DNL| {v} LSB',
  'inl.rail.foldTitle': 'Vis {name} i diagrammet og her',
  'inl.rail.goTitle': 'Vis i diagrammet',
  'inl.rail.info': 'i',
  'inl.rail.adcName': '{name} (ADC)',
} as const;
