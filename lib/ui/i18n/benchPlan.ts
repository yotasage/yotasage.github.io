// Instrument control: the words of step L2 (the owner's answer of 2026-12-17 to BL549), a log plan as a logging
// mode: the modes with their seconds, the format, "only when it changes", a line on what each mode does and the
// card's note that its value updates only every x s while it logs. The older plan words stay in benchB2.ts.
// English and Bokmål in one file, registered in lib/ui/i18nRegister/bench.ts.

export const en = {
  'bench.plan.m.every': 'Every reading',
  'bench.plan.m.interval': 'One reading every {s} s',
  'bench.plan.m.mean': 'Mean over {s} s',
  'bench.plan.decimal': '.',
  'bench.plan.sum': '{mode}, {format}',
  'bench.plan.f.hmc': 'HMC format',
  'bench.plan.f.csv': 'plain CSV',
  'bench.plan.secs.interval': 'Seconds between readings',
  'bench.plan.secs.mean': 'Seconds in each mean',
  'bench.plan.secsBad': 'From 0.5 to 3600 s in steps of 0.5 s; still {s} s.',
  'bench.plan.format': 'Format',
  'bench.plan.fmt.hmc': 'HMC format',
  'bench.plan.fmt.csv': 'Plain CSV',
  'bench.plan.fmtMean': 'plain CSV only, since a mean has columns for min, max and count, which the HMC format has no room for.',
  'bench.plan.chg': 'Only when it changes',
  'bench.plan.hint.every': 'Each reading the instrument makes. The INL & DNL analyser needs this, in the HMC format.',
  'bench.plan.hint.interval': 'Asks the instrument once every {s} s: less traffic and smaller files. While it logs, its card’s value updates as often.',
  'bench.plan.hint.mean': 'One row for every {s} s of this computer’s clock, with the mean, min, max and count of the readings in it.',
  'bench.plan.paced': 'Updates every {s} s while it logs',
};

export const nb: Record<keyof typeof en, string> = {
  'bench.plan.m.every': 'Hver måling',
  'bench.plan.m.interval': 'Én måling hvert {s} s',
  'bench.plan.m.mean': 'Snitt over {s} s',
  'bench.plan.decimal': ',',
  'bench.plan.sum': '{mode}, {format}',
  'bench.plan.f.hmc': 'HMC-format',
  'bench.plan.f.csv': 'vanlig CSV',
  'bench.plan.secs.interval': 'Sekunder mellom målingene',
  'bench.plan.secs.mean': 'Sekunder i hvert snitt',
  'bench.plan.secsBad': 'Fra 0,5 til 3600 s i steg på 0,5 s; fortsatt {s} s.',
  'bench.plan.format': 'Format',
  'bench.plan.fmt.hmc': 'HMC-format',
  'bench.plan.fmt.csv': 'Vanlig CSV',
  'bench.plan.fmtMean': 'bare vanlig CSV, siden et snitt har kolonner for min, maks og antall, som HMC-formatet ikke har plass til.',
  'bench.plan.chg': 'Bare når den endrer seg',
  'bench.plan.hint.every': 'Hver måling instrumentet gjør. INL- og DNL-analysatoren trenger dette, i HMC-formatet.',
  'bench.plan.hint.interval': 'Spør instrumentet én gang hvert {s} s: mindre trafikk og mindre filer. Mens det logger, oppdateres verdien på kortet like ofte.',
  'bench.plan.hint.mean': 'Én rad for hvert {s} s av denne datamaskinens klokke, med snitt, min, maks og antall av målingene i det.',
  'bench.plan.paced': 'Oppdateres hvert {s} s mens det logger',
};
