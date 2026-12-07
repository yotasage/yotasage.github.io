// The plotter's words for Rohde & Schwarz RTB2000 files (N1r-b). Registered by lib/ui/i18nRegister/plotterRtb.ts,
// imported by components/Plotter/rtbFiles.ts, which the page loads only when such a file is opened or refused, so they
// stay out of the plotter's first load (P5).
export const en = {
  'plotter.rsRtb.missing-data': '{file} is the header of a Rohde & Schwarz waveform; open it together with its data file {need}.',
  'plotter.rsRtb.missing-header': '{file} holds bare samples; open it together with its header file {need}.',
  'plotter.rsRtb.header': '{file} is not a Rohde & Schwarz waveform header that can be read: {detail}.',
  'plotter.rsRtb.format': '{file} uses a layout that cannot be read here yet: {detail}.',
  'plotter.rsRtb.size': '{file} has {found} bytes, but its header describes {expected} bytes of samples, so it was not read.',
  'plotter.rsRtb.siq-missing-data': '{file} is the header of a Tektronix IQ recording; open it together with its data file {need}.',
  'plotter.rsRtb.siq-missing-header': '{file} holds the bare IQ samples of a Tektronix recording; open it together with its header file {need}.',
  'plotter.rsRtb.r3-missing-data': '{file} is the header of a Tektronix IF recording; open it together with its data file {need}.',
  'plotter.rsRtb.r3-missing-header': '{file} holds the bare IF samples of a Tektronix recording; open it together with its header file {need}.',
  'plotter.rsRtb.pick': 'Choose {name}…',
  'plotter.rsRtb.drop': 'Or drop {name} here',
  'plotter.rsRtb.dropWrong': '{got} is not the file this needs: drop {name} (a {ext} file).',
};

export const nb: Record<keyof typeof en, string> = {
  'plotter.rsRtb.missing-data': '{file} er hodet til en Rohde & Schwarz-kurve; åpne den sammen med datafilen {need}.',
  'plotter.rsRtb.missing-header': '{file} har bare målepunktene; åpne den sammen med hodefilen {need}.',
  'plotter.rsRtb.header': '{file} er ikke et hode for en Rohde & Schwarz-kurve som kan leses: {detail}.',
  'plotter.rsRtb.format': '{file} har en oppbygning som ikke kan leses her ennå: {detail}.',
  'plotter.rsRtb.size': '{file} har {found} byte, men hodet beskriver {expected} byte med målepunkter, så den ble ikke lest.',
  'plotter.rsRtb.siq-missing-data': '{file} er hodet til et Tektronix IQ-opptak; åpne den sammen med datafilen {need}.',
  'plotter.rsRtb.siq-missing-header': '{file} har bare IQ-målepunktene til et Tektronix-opptak; åpne den sammen med hodefilen {need}.',
  'plotter.rsRtb.r3-missing-data': '{file} er hodet til et Tektronix IF-opptak; åpne den sammen med datafilen {need}.',
  'plotter.rsRtb.r3-missing-header': '{file} har bare IF-målepunktene til et Tektronix-opptak; åpne den sammen med hodefilen {need}.',
  'plotter.rsRtb.pick': 'Velg {name}…',
  'plotter.rsRtb.drop': 'Eller slipp {name} her',
  'plotter.rsRtb.dropWrong': '{got} er ikke filen som trengs: slipp {name} (en {ext}-fil).',
};
