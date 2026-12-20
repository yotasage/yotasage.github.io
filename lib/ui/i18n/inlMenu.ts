// K13c (BL454, BL431): the INL & DNL analyser's words of the charts' context menu and the legend's keys, shown only by
// the part `chartMenu` (components/Inl/ChartMenu.tsx, LegendKeys.tsx); registered in English by
// lib/ui/i18nRegister/inlMenu.ts. Norwegian in inlMenuNb.ts.
export const en = {
  'inl.menu.label': 'Chart menu',
  'inl.menu.fit': 'Fit: show everything',
  'inl.menu.back': 'Back to the previous view',
  'inl.menu.noBack': 'No earlier view of this chart',
  'inl.menu.props': 'Properties of {name}…',
  'inl.menu.noTrace': 'Properties of a trace: this chart shows none',
  'inl.menu.hide': 'Hide {name}',
  'inl.menu.show': 'Show {name}',
  'inl.menu.note': 'Add a note here',
  'inl.menu.notesFull': 'This chart holds {n} notes, the most it can',
  'inl.menu.noteOff': 'A note goes on a plot area: open the menu over one',
  'inl.menu.export': 'Export the figure…',
  'inl.menu.at': '{x}, {y}',
  'inl.legendKeys.label': 'Legend of {chart}: ↑ ↓ between entries, Space shows or hides, Enter picks the colour, Shift+F10 the chart menu',
  'inl.legendKeys.more': '{label}: opens the Traces tab',
} as const;
