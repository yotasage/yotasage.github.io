// EN/NB strings of the page at the old address /python/main on yotasage.github.io, which says that the Python
// Playground has moved to python.yotasage.com and takes the visitor there (components/Python/PythonMoved.tsx,
// docs/python/move.md M5 and M6).
// 'python.title' and 'python.ogAlt' are the playground's too: they are here so the old address loads this table alone.
export const en = {
  'python.ogAlt':
    'Python Playground running CPython 3.14 locally in the browser with Monaco Editor, xterm.js console and REPL, and network access off by default',
  'python.title': 'Python Playground',
  'python.moved.pageTitle': 'The Python Playground has moved',
  'python.moved.metaDescription': 'The Python Playground now lives at python.yotasage.com.',
  'python.moved.eyebrow': 'New address',
  'python.moved.title': 'The Python Playground has moved',
  'python.moved.lead':
    'It now has an address of its own, python.yotasage.com, so the code you run there is kept apart from the other tools on this site.',
  'python.moved.empty':
    'Files and settings start empty at the new address: it is a separate place for your browser, so it cannot see what was saved here.',
  'python.moved.going': 'Taking you there…',
  'python.moved.link': 'Open the Python Playground',
  'python.moved.manual': 'If you are not taken there in a moment, use the button.',
};

export const nb: Record<keyof typeof en, string> = {
  'python.ogAlt':
    'Python-lekeplass som kjører CPython 3.14 lokalt i nettleseren med Monaco Editor, xterm.js-konsoll og REPL, og nettverkstilgang avslått som standard',
  'python.title': 'Python-lekeplass',
  'python.moved.pageTitle': 'Python-lekeplassen har flyttet',
  'python.moved.metaDescription': 'Python-lekeplassen ligger nå på python.yotasage.com.',
  'python.moved.eyebrow': 'Ny adresse',
  'python.moved.title': 'Python-lekeplassen har flyttet',
  'python.moved.lead':
    'Den har fått sin egen adresse, python.yotasage.com, slik at koden du kjører der holdes adskilt fra de andre verktøyene på dette nettstedet.',
  'python.moved.empty':
    'Filer og innstillinger starter tomme på den nye adressen: for nettleseren er det et eget sted, så den ser ikke det som ble lagret her.',
  'python.moved.going': 'Sender deg dit …',
  'python.moved.link': 'Åpne Python-lekeplassen',
  'python.moved.manual': 'Hvis du ikke kommer dit om et øyeblikk, bruk knappen.',
};
