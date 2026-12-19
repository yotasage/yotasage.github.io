// Norwegian (bokmål) for inlSettings.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlSettings';

export const nb: Record<keyof typeof en, string> = {
  'inl.undo.setTo': '{what}: {to}',
  'inl.sum.bar95': '95 %-intervall: k = {k} × u = {u} LSB, omtrent {df} frihetsgrader; enda en runde gjør det smalere.',
  'inl.sum.barU': 'Standardusikkerhet u = {u} LSB; 95 %-intervallet er k = {k} ganger den ({df} frihetsgrader).',
  'inl.sum.offset': 'Offsetfeil (kode {c})',
  'inl.sum.gain': 'Forsterkningsfeil',
  'inl.sum.shows95': 'Stolpene er 95 %-intervaller.',
  'inl.sum.showsU': 'Stolpene er standardusikkerheter.',
  'inl.fs.tag': '· antatt linje',
  'inl.fs.head': 'Antatt ut fra dataene: {bits} bit, fullt utslag {fs}, {zero} ved kode 0. {why}',
  'inl.fs.diffHead': 'P − N antatt ut fra dataene: fullt utslag {fs}, {zero} ved Ps kode 0. {why}',
  'inl.fs.none': 'Ingen ideell linje kan antas ut fra disse nivåene; skriv bit og fullt utslag for å bruke en.',
  'inl.fs.bits.power': '{codes} koder gir {bits} bit;',
  'inl.fs.bits.next': '{codes} koder rundes opp til {bits} bit;',
  'inl.fs.bits.typed': '{bits} bit som skrevet;',
  'inl.fs.lsb.bit0': 'de {n} trinnene som bare endrer bit 0, måler {lsb} (median),',
  'inl.fs.lsb.best': 'LSB fra beste tilpasning er {lsb} (færre enn to trinn endrer bare bit 0),',
  'inl.fs.fs.snapped': '× {m} = {raw}, tatt som {fs} ({pct} %);',
  'inl.fs.fs.rounded': '× {m} = {raw}, avrundet til {fs};',
  'inl.fs.fs.typed': 'fullt utslag {fs} som skrevet;',
  'inl.fs.anchor.zero': 'kode {c} måler {v}, innenfor 1 % av fullt utslag fra 0 V, så den tas som 0 V.',
  'inl.fs.anchor.first': 'ingen ende er nær 0 V, så kode {c} tas ved sin målte {v} (offsetfeilen er 0 per konstruksjon).',
  'inl.fs.anchor.mid': 'ingen ende er nær 0 V, men kode {c}, midt i kodene, måler {v}, innenfor 1 % av fullt utslag fra 0 V, så den tas som 0 V (en bipolar utgang).',
  'inl.fs.div.span': 'LSB er fullt utslag / (2ⁿ − 1), som passer spennet bedre enn 2ⁿ;',
  'inl.fs.anchor.typed': 'utgangen ved kode 0 som skrevet.',
  'inl.fs.pair.mirror': 'Fra de to sidenes linjer (fullt utslag {p} og {n}) med N speilet (Ns kode = {k} − Ps kode).',
  'inl.fs.pair.follow': 'Fra de to sidenes linjer (fullt utslag {p} og {n}) med N som følger (Ns kode = Ps kode + {k}).',
};
