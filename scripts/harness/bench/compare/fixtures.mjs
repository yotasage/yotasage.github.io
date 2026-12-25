// Instrument control, the comparison's selftests: the files they make (HMC8012 logs and events files). Pure helpers.

const p2 = (n) => String(n).padStart(2, '0');
/** ms after midnight → `hh:mm:ss:mmm`, wrapping at midnight as the instruments do. */
export const tod = (ms) => {
  const t = ((Math.round(ms) % 86_400_000) + 86_400_000) % 86_400_000;
  return `${p2(Math.floor(t / 3_600_000))}:${p2(Math.floor(t / 60_000) % 60)}:${p2(Math.floor(t / 1000) % 60)}:${String(t % 1000).padStart(3, '0')}`;
};
export const dateOf = (ms) => (ms >= 86_400_000 ? '2026-12-16' : '2026-12-15');
export const meterHead = (startMs, n) => ['"Rohde&Schwarz HMC8012 -Log-File"', '"Date:"; 2026-12-15', `"Start Time:"; ${tod(startMs).slice(0, 8)}`, '"Stop Time:"; 00:00:00', '', '"Measurement Settings:"', '#ADC Rate;Slow',
  '#AC Filter;------', '#Input Imp.;10M', '', '"Logging Settings:"', '#Mode;Unlimited', '#Logging Interval[s];0.000', '', `"Actual Count:";${n}        ;`, '', '"DCV[V];Flag;Timestamp";'];
// The bench's header has the date of its own first row: the next day when it starts after midnight.
export const benchHead = (firstMs) => ['"Rohde&Schwarz HMC8012 -Log-File"', `"Date:"; ${dateOf(firstMs)}`, `"Start Time:"; ${tod(firstMs).slice(0, 8)}`, '', '"Measurement Settings:"', '#ADC Rate;Slow', '#Function;DCV',
  '#Range[V];40', '#Serial No.;029970603', '', '"Logging Settings:"', '#Logged By;Instrument control, FETC? polled, PC clock', '', '"DCV[V];Flag;Timestamp";'];
/** Nine significant digits as `FETC?` gives them: `-5.77011919E+00`. */
export const fetc = (x) => {
  const [m, e] = x.toExponential(8).split('e');
  return `${m}E${e[0]}${e.slice(1).padStart(2, '0')}`;
};
/** An events file line (lib/bench/log/events.ts) at PC ms `ms`. */
export const evLine = (ms, source, kind, details) => {
  const t = ((Math.round(ms) % 86_400_000) + 86_400_000) % 86_400_000;
  return `${dateOf(ms)}T${tod(t).slice(0, 8)}.${String(t % 1000).padStart(3, '0')}+01:00\t${source}\t${kind}\t${details}`;
};
