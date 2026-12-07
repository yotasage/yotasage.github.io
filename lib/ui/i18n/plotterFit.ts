// The plotter's words for Fit Y and a trace's sampling rate (O1a), English and Norwegian together. Registered by
// lib/ui/i18nRegister/plotterFit.ts, which useFitY.ts asks for right after the first render and the Stats tab and the
// dataset info dialog import (P5c); the Fit Y caret's own label (plotter.fitY.menu) is in plotterToolbar.ts.
export const en = {
  'plotter.fitY.inView': 'Over the X range in view',
  'plotter.fitY.wholeX': 'Over the whole X axis',
  'plotter.fitY.sel': 'Fit Y to the selected trace',
  'plotter.fitY.all': 'Fit Y to all traces',
  'plotter.fitY.selFull': 'Fit Y to the selected trace over the whole X axis',
  'plotter.fitY.allFull': 'Fit Y to all traces over the whole X axis',
  'plotter.fitY.menuSel': 'Selected trace',
  'plotter.fitY.menuAll': 'All traces',
  'plotter.fitY.noMode': 'Fit Y works on plots of values over X, not on this plot type',
  'plotter.fitY.noTrace': 'No trace to fit: open a file or show a trace',
  'plotter.fitY.digital': 'The selected trace is digital: its lane has fixed levels',
  'plotter.fitY.hidden': 'The selected trace is hidden: show it to fit its Y',
  'plotter.fitY.nothing': 'No samples to fit in this X range',
  'plotter.fitY.rateUniform': 'Sample rate {rate} (step {step})',
  'plotter.fitY.rateAverage': 'Average rate {rate} (step {min} to {max})',
  'plotter.fitY.uneven': 'The samples are not evenly spaced.',
  'plotter.fitY.rateNone': 'Too few samples for a rate',
};

export const nb: Record<keyof typeof en, string> = {
  'plotter.fitY.inView': 'Over X-området som vises',
  'plotter.fitY.wholeX': 'Over hele X-aksen',
  'plotter.fitY.sel': 'Tilpass Y til valgt kurve',
  'plotter.fitY.all': 'Tilpass Y til alle kurver',
  'plotter.fitY.selFull': 'Tilpass Y til valgt kurve over hele X-aksen',
  'plotter.fitY.allFull': 'Tilpass Y til alle kurver over hele X-aksen',
  'plotter.fitY.menuSel': 'Valgt kurve',
  'plotter.fitY.menuAll': 'Alle kurver',
  'plotter.fitY.noMode': 'Tilpass Y virker på plott av verdier over X, ikke på denne plottypen',
  'plotter.fitY.noTrace': 'Ingen kurve å tilpasse: åpne en fil eller vis en kurve',
  'plotter.fitY.digital': 'Den valgte kurven er digital: feltet har faste nivåer',
  'plotter.fitY.hidden': 'Den valgte kurven er skjult: vis den for å tilpasse Y',
  'plotter.fitY.nothing': 'Ingen sampler å tilpasse i dette X-området',
  'plotter.fitY.rateUniform': 'Samplingsrate {rate} (steg {step})',
  'plotter.fitY.rateAverage': 'Gjennomsnittlig rate {rate} (steg {min} til {max})',
  'plotter.fitY.uneven': 'Samplene ligger ikke med jevn avstand.',
  'plotter.fitY.rateNone': 'For få sampler for en rate',
};
