// K20b (BL475): the words of the INL & DNL analyser's theory figures (components/Inl/theoryFig/), part 3: Figure
// `drift`, the drift model of topic 3 (lib/inl/theory/driftFig.ts). Keys `inl.th.fig.<id>.<key>` as lib/inl/theory/
// names them; `{name}` takes the figure's numbers (lib/inl/theory/frame.ts `fillWords`). `cap` is the caption after
// "Figure n.", `altA`/`altB` each panel's text alternative. Registered with the theory's words
// (lib/ui/i18nRegister/inlTheory.ts), so they load with the part `theory`. The numbers are the analyser's own drift
// engine on a made-up log (lib/inl/drift.ts); they restate what it computes and cite nothing new.
export const en = {
  // K27b (BL803): the legend's words the figures share in the Export tab.
  'inl.th.fig.lg.measured': 'Measured',
  'inl.th.fig.lg.ideal': 'Ideal',
  'inl.th.fig.lg.levels': 'Levels',
  'inl.th.fig.lg.run': 'Run {r}',
  'inl.th.fig.lg.pooled': 'Pooled mean',
  'inl.th.fig.lg.blocks': 'Block means',
  'inl.th.fig.lg.narrow': 'Pooled, visit noise only',
  'inl.th.fig.lg.wide': 'Pooled, with run-to-run',
  'inl.th.fig.lg.model': 'Drift model',
  'inl.th.fig.drift.cap': 'A made-up {bits}-bit DAC measured in {runs} runs over {hours} hours, up and down in turn, while its offset and gain drift, far more than a real one’s. The drift model fits all {visits} visits at once and picks an offset of degree {dO} and a gain of degree {dG}. A: the offset o(t) with its 95 % band, and each visit less its code’s level L and its gain term. B: the gain g(t) with its band, and the visits of the {outer} lowest and {outer} highest codes less L and the offset, divided by k − k₀; at the top code the gain moves the level by up to {gTop} µV. Both are zero at the middle of the span, {tRef} h (dashed), so the levels L are the transfer at that time. With the drift taken out, the run-to-run spread per code (RMS) falls from {before} µV pooled to {after} µV, close to the visits’ own noise.',
  'inl.th.fig.drift.altA': 'The offset o(t) over {hours} hours: a curve of degree {dO} with a narrow band, rising to a peak and falling again, through zero at {tRef} h, with the visits of {runs} runs scattered closely around it.',
  'inl.th.fig.drift.altB': 'The gain g(t) over the same hours: a straight line of degree {dG} with a band, rising through zero at {tRef} h, with the outer codes’ visits scattered around it.',
  'inl.th.fig.drift.titleA': 'Offset o(t)',
  'inl.th.fig.drift.titleB': 'Gain g(t)',
  'inl.th.fig.drift.time': 'Time (h)',
  'inl.th.fig.drift.oAxis': 'o(t) (µV)',
  'inl.th.fig.drift.gAxis': 'g(t) (µV per code)',
  'inl.th.fig.drift.runUp': 'Run {n} up',
  'inl.th.fig.drift.runDown': 'Run {n} down',
  'inl.th.fig.drift.tRef': 'L taken here',
};

export const nb: Record<keyof typeof en, string> = {
  // K27b (BL803): the legend's words the figures share in the Export tab.
  'inl.th.fig.lg.measured': 'Målt',
  'inl.th.fig.lg.ideal': 'Ideell',
  'inl.th.fig.lg.levels': 'Nivåer',
  'inl.th.fig.lg.run': 'Runde {r}',
  'inl.th.fig.lg.pooled': 'Samlet middel',
  'inl.th.fig.lg.blocks': 'Blokkmidler',
  'inl.th.fig.lg.narrow': 'Samlet, bare besøksstøy',
  'inl.th.fig.lg.wide': 'Samlet, med runde til runde',
  'inl.th.fig.lg.model': 'Driftmodell',
  'inl.th.fig.drift.cap': 'En oppdiktet {bits}-bits DAC målt i {runs} runder over {hours} timer, opp og ned annenhver gang, mens nullpunktet og forsterkningen driver, langt mer enn hos en ekte. Driftmodellen tilpasser alle de {visits} besøkene på én gang og velger et nullpunkt av grad {dO} og en forsterkning av grad {dG}. A: nullpunktet o(t) med båndet for 95 %, og hvert besøk minus kodens nivå L og forsterkningsleddet. B: forsterkningen g(t) med båndet, og besøkene på de {outer} laveste og {outer} høyeste kodene minus L og nullpunktet, delt på k − k₀; ved den øverste koden flytter forsterkningen nivået opptil {gTop} µV. Begge er null midt i tidsrommet, ved {tRef} h (stiplet), så nivåene L er overføringen på det tidspunktet. Når driften er tatt ut, faller spredningen mellom rundene per kode (RMS) fra {before} µV samlet til {after} µV, nær besøkenes egen støy.',
  'inl.th.fig.drift.altA': 'Nullpunktet o(t) over {hours} timer: en kurve av grad {dO} med et smalt bånd, som stiger til en topp og faller igjen, gjennom null ved {tRef} h, med besøkene fra {runs} runder spredt tett rundt den.',
  'inl.th.fig.drift.altB': 'Forsterkningen g(t) over de samme timene: en rett linje av grad {dG} med et bånd, som stiger gjennom null ved {tRef} h, med besøkene på de ytterste kodene spredt rundt den.',
  'inl.th.fig.drift.titleA': 'Nullpunkt o(t)',
  'inl.th.fig.drift.titleB': 'Forsterkning g(t)',
  'inl.th.fig.drift.time': 'Tid (h)',
  'inl.th.fig.drift.oAxis': 'o(t) (µV)',
  'inl.th.fig.drift.gAxis': 'g(t) (µV per kode)',
  'inl.th.fig.drift.runUp': 'Runde {n} opp',
  'inl.th.fig.drift.runDown': 'Runde {n} ned',
  'inl.th.fig.drift.tRef': 'L tas her',
};
