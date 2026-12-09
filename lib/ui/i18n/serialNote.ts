// The serial monitor's status note at the top of the page (S5d2): what works, what is checked and how, and what is not
// done yet, in the site's own words, English and Norwegian together. Update it when a step changes what it says.
export const en = {
  'serialNote.aria': 'About this tool',
  'serialNote.lead': 'New.',
  'serialNote.now':
    'Reads and logs serial ports through Web Serial (Edge, Chrome, Firefox 151+), with seven simulated devices to try it without one.',
  'serialNote.more': 'What is checked',
  'serialNote.less': 'Less',
  'serialNote.checked':
    'Checked by automated tests in Edge: a stand-in serial port plays the simulated devices through the whole page, and every saved log is compared byte for byte with the lines that came in. Long runs and real boards are tried next, so before a log that matters, a short test run is a good idea.',
  'serialNote.limits':
    'Not yet: the phone layout, settings in a link, the size of the logs kept in this browser, a hex view and live plots of the values.',
};

export const nb: Record<keyof typeof en, string> = {
  'serialNote.aria': 'Om verktøyet',
  'serialNote.lead': 'Nytt.',
  'serialNote.now':
    'Leser og logger serieporter med Web Serial (Edge, Chrome, Firefox 151+), med sju simulerte enheter så du kan prøve uten en enhet.',
  'serialNote.more': 'Hva som er kontrollert',
  'serialNote.less': 'Mindre',
  'serialNote.checked':
    'Kontrollert med automatiske tester i Edge: en etterlignet serieport spiller de simulerte enhetene gjennom hele siden, og hver lagret logg sammenlignes byte for byte med linjene som kom inn. Lange kjøringer og ekte kort prøves etter hvert, så før en logg som betyr noe, er en kort prøvekjøring lurt.',
  'serialNote.limits':
    'Ikke ennå: oppsett for mobil, innstillinger i en lenke, størrelsen på loggfilene i denne nettleseren, heksvisning og fortløpende plott av verdiene.',
};
