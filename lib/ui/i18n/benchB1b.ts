// Instrument control: the words of B1b's engine (step K1) that reach the page through the worker's state: the
// waits of the console and of "Stop the stream", and the console's kind of diagnostic entry. English and Bokmål in
// one file; the page's own words for the console, nicknames and Stop the stream come with step K3.

export const en = {
  'bench.busy.console': 'Asking',
  'bench.busy.stream-stop': 'Stopping the stream',
  'bench.diag.k.console': 'Console',
};

export const nb: Record<keyof typeof en, string> = {
  'bench.busy.console': 'Spør',
  'bench.busy.stream-stop': 'Stopper strømmen',
  'bench.diag.k.console': 'Konsoll',
};
