// The plotter's words for the Bode gain and phase margins (N6), English and Norwegian together. Registered with the
// plotter's other words in lib/ui/i18nRegister/plotter.ts, as plotterFit.ts.
export const en = {
  'plotter.bode.title': 'Bode margins',
  'plotter.bode.toggle': 'Margins',
  'plotter.bode.toggleTip': 'Shows the gain and phase margins of {gain} and {phase}: readouts, chips and a cursor at each crossover.',
  'plotter.bode.gm': 'Gain margin',
  'plotter.bode.pm': 'Phase margin',
  'plotter.bode.gmShort': 'GM',
  'plotter.bode.pmShort': 'PM',
  'plotter.bode.at': '{value} at {f}',
  'plotter.bode.none': 'no crossing (infinite)',
  'plotter.bode.noneShort': '∞',
  'plotter.bode.others': 'Other crossings: {list}',
  'plotter.bode.more': '{n} more',
  'plotter.bode.busy': 'Finding the crossings…',
  'plotter.bode.pair': '{gain} with {phase}',
  'plotter.bode.chipTip': 'Gain and phase margins of {gain} and {phase} over the whole sweep',
};

export const nb: Record<keyof typeof en, string> = {
  'plotter.bode.title': 'Bode-marginer',
  'plotter.bode.toggle': 'Marginer',
  'plotter.bode.toggleTip': 'Viser forsterknings- og fasemarginen til {gain} og {phase}: avlesninger, brikker og en markør ved hver kryssing.',
  'plotter.bode.gm': 'Forsterkningsmargin',
  'plotter.bode.pm': 'Fasemargin',
  'plotter.bode.gmShort': 'GM',
  'plotter.bode.pmShort': 'PM',
  'plotter.bode.at': '{value} ved {f}',
  'plotter.bode.none': 'ingen kryssing (uendelig)',
  'plotter.bode.noneShort': '∞',
  'plotter.bode.others': 'Andre kryssinger: {list}',
  'plotter.bode.more': '{n} til',
  'plotter.bode.busy': 'Finner kryssingene…',
  'plotter.bode.pair': '{gain} med {phase}',
  'plotter.bode.chipTip': 'Forsterknings- og fasemargin for {gain} og {phase} over hele sveipet',
};
