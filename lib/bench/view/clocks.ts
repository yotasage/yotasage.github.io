// Instrument control, step M6a: what the page says about the instruments' clocks (D74, D75) and which files it
// offers for a combined file (D73). Framework-free (tests in clocks.test.ts): word keys under `bench.` and their
// values, never English, so the page says them in the visitor's language.
//
// - `clockWords`: "6.116 s behind this computer, ± 4 ms" from a measured `ClockView`; `ageWords`: "measured 2 min
//   ago". Only what was measured is said (D61): no clock, no line.
// - `setChoice`: the tick box of "Set clocks from this computer" for one instrument. A meter is ticked by default
//   only when its own log is known to be off; a meter whose own log runs cannot be ticked (the worker would refuse
//   it anyway, after asking again right before); a supply is never ticked by default (D36, D75: its own log is not
//   read, so the tool cannot tell). X9 (D81): an instrument that is not simulated cannot be ticked until
//   `REAL_ACTIONS_ALLOWED` lists `clock-set`.
// - `combineWhy`: why a listed file cannot go into a combined file ('' when it can), by the worker's own rule
//   (worker/combine.ts `combineNameRefusal`) and the file's state.

import { dataKind, isCombinedName, parseDataName } from '../log/names';
import { REAL_ACTIONS_ALLOWED, realRefusal, type ActionName } from '../scpi/policy';
import type { ClockView, FileView, InstrumentView } from '../worker/protocol';

/** A text as a word key and its values. */
export interface Said {
  key: string;
  vars?: Record<string, string>;
}

/** The size of an offset: "38 ms" under a second, else seconds to the ms ("6.116 s"). */
export function offsetSize(s: number): string {
  const ms = Math.abs(s) * 1000;
  return ms < 999.5 ? `${Math.round(ms)} ms` : `${Math.abs(s).toFixed(3)} s`;
}

/** "6.116 s behind this computer, ± 4 ms": ahead, behind, or level when under half a millisecond. */
export function clockWords(c: ClockView): Said {
  const unc = String(Math.max(1, Math.round(c.uncMs)));
  if (Math.abs(c.offsetS) < 0.0005) return { key: 'bench.clock.level', vars: { unc } };
  return { key: c.offsetS > 0 ? 'bench.clock.ahead' : 'bench.clock.behind', vars: { size: offsetSize(c.offsetS), unc } };
}

/** "measured just now", "… 2 min ago", "… 3 h ago", "… 2 days ago", with why when it was not after its connect. */
export function ageWords(c: ClockView, now: number): Said {
  const s = Math.max(0, (now - c.t) / 1000);
  if (s < 45) return { key: 'bench.clock.ageNow' };
  if (s < 3600) return { key: 'bench.clock.ageMin', vars: { n: String(Math.max(1, Math.round(s / 60))) } };
  if (s < 86_400) return { key: 'bench.clock.ageH', vars: { n: String(Math.round(s / 3600)) } };
  return { key: 'bench.clock.ageD', vars: { n: String(Math.round(s / 86_400)) } };
}

/** The instruments whose clock the tool reads (D74): HMC8012 and HMC8042. */
export const hasClock = (i: InstrumentView): boolean => i.driver === 'hmc8012' || i.driver === 'hmc8042';

/** One line of the set dialog: may it be ticked, is it ticked by default, and what is said beside it. */
export interface SetChoice {
  key: string;
  supply: boolean;
  /** It can be ticked. */
  can: boolean;
  /** Ticked when the dialog opens. */
  ticked: boolean;
  /** Said beside it (null: nothing). */
  note: Said | null;
}

/** The tick box of one connected instrument in "Set clocks from this computer" (D75). */
export function setChoice(i: InstrumentView, allowed: readonly ActionName[] = REAL_ACTIONS_ALLOWED): SetChoice {
  const supply = i.driver === 'hmc8042';
  // X9 (D81): not on a real instrument until the owner's first test (the worker refuses it too).
  if (realRefusal('clock-set', i.simulated, allowed) !== null) return { key: i.key, supply, can: false, ticked: false, note: { key: 'bench.untried' } };
  if (supply) return { key: i.key, supply, can: true, ticked: false, note: { key: 'bench.clock.supplyNote' } };
  const own = i.meter !== null ? i.meter.logging : null;
  if (own === true) return { key: i.key, supply, can: false, ticked: false, note: { key: 'bench.clock.ownLog' } };
  if (own === null) return { key: i.key, supply, can: true, ticked: false, note: { key: 'bench.clock.ownLogUnknown' } };
  return { key: i.key, supply, can: true, ticked: true, note: null };
}

/** The instruments the set dialog lists: connected HMC8012s and HMC8042s (the worker refuses any other). */
export const settable = (list: readonly InstrumentView[]): InstrumentView[] => list.filter((i) => hasClock(i) && i.status === 'connected');

/** The files the combine part lists: the instruments' data files (events, combined and stick files are not). */
export const combineListed = (f: FileView): boolean => f.kind === 'data';

/** Why a data file cannot be combined now, as a word key ('' when it can): the worker's own rule by its name, then
 * its state (only a released file is read, D49). */
export function combineWhy(f: FileView): string {
  if (f.kind !== 'data' || isCombinedName(f.name)) return 'bench.comb.no.kind';
  const kind = dataKind(f.name);
  if (kind === null) return 'bench.comb.no.kind';
  if (kind.avgS > 0) return 'bench.comb.no.mean';
  const p = parseDataName(f.name);
  if (p === null || (p.model !== 'HMC8012' && !/^HMC804[123]$/.test(p.model))) return 'bench.comb.no.model';
  if (f.state === 'writing' || f.state === 'closing') return 'bench.comb.no.writing';
  return '';
}
