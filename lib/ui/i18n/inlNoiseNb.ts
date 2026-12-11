// Norwegian (bokmål) for inlNoise.ts, loaded only when Norwegian is chosen (V6d, B-JS: the first load of the INL & DNL
// analyser holds the English only, as the plotter's; lib/ui/i18nRegister/inl.ts).
import type { en } from './inlNoise';

export const nb: Record<keyof typeof en, string> = {
  'inl.cmp.tab.noise': 'Støy',
  'inl.cmp.tab.updown': 'Opp/ned',
  'inl.lim.title': 'En kode består bare når hele 95 %-intervallet (verdi ± k·u) ligger innenfor grensen',
  'inl.lim.tile': 'Grenser ({what} LSB)',
  'inl.lim.pass': 'Består',
  'inl.lim.fail': 'Feiler ved {n}',
  'inl.lim.failAt': 'kode {codes} (INL {i}, DNL {d})',
  'inl.lim.allIn': 'alle {n} kodene innenfor',
} as const;
