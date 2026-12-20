// Norwegian (bokmål) for inlUnits2.ts, loaded only when Norwegian is chosen (K15, lib/ui/i18nRegister/inl.ts).
import type { en } from './inlUnits2';

export const nb: Record<keyof typeof en, string> = {
  'inl.lim.inlOne': 'INL-grense ±',
  'inl.lim.dnlOne': 'DNL-grense ±',
  'inl.lim.unitOf': 'Enhet for {what}',
  'inl.lim.more': 'Per kodeområde, kurve, kontroll',
  'inl.lim.moreHint': 'Grenser slik et datablad gir dem: per kodeområde eller som en kurve over kodene, og om en kode består på verdien alene.',
  'inl.lim.form': '{what}-grense',
  'inl.lim.form.one': 'Ett tall',
  'inl.lim.form.ranges': 'Per kodeområde',
  'inl.lim.form.curve': 'Kurve',
  'inl.lim.rows': '{what}-rader',
  'inl.lim.rowsHint.ranges': 'Ett område per linje, «fra–til grense» i enheten over, f.eks. «64–4031 1». Koder utenfor alle områdene får det ene tallet over, eller kontrolleres ikke uten det.',
  'inl.lim.rowsHint.curve': 'Ett punkt per linje, «kode grense» i enheten over; rett mellom punktene. Utenfor dem det ene tallet over, eller ingen kontroll uten det.',
  'inl.lim.read': '{n} rader lest, kodene {a}–{b}.',
  'inl.lim.readNone': 'Ingen rader lest ennå.',
  'inl.lim.bad': 'Linje {lines} ble ikke lest.',
  'inl.lim.cut': 'Bare de første {n} radene beholdes.',
  'inl.lim.undoRows': '{what}-rader satt',
  'inl.lim.check': 'En kode består når',
  'inl.lim.check.interval': 'hele 95 %-intervallet er innenfor',
  'inl.lim.check.value': 'verdien alene er innenfor',
  'inl.lim.checkHint': '95 %-intervallet (verdi ± k·u) er den strengeste testen: en kode består bare når målingen viser den innenfor. Grensen i et datablad kontrolleres som regel på verdien alene.',
};
