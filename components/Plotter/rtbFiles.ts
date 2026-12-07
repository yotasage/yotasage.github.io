/**
 * Rohde & Schwarz RTB2000 header and data pairs on the page (N1r-b; N2b: also an LTspice `.raw` with its `.log`), loaded by `fileLoad.ts` with `await import` only
 * when a file with an RTB name is opened or the core refuses one (`code` 'rsRtb'), so neither the pairing nor its
 * words are in the plotter's first load (P5). Importing it registers the words (`plotter.rsRtb.*`,
 * lib/ui/i18nRegister/plotterRtb.ts).
 */

import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/plotterRtb';
import { pairRtbFiles, RTB_SNIFF_BYTES } from '../../lib/waveforms/rsRtb';
import { R3_DATA_NAME, R3_HEADER_NAME, SIQ_DATA_NAME, SIQ_HEADER_NAME, tekPartner } from '../../lib/waveforms/tekIqNames';
import type { LoadFailure } from './fileLoad';

/** One read: a file, or an RTB header with its data file as the load request's `companion`. */
export interface OpenUnit {
  file: File;
  companion?: { name: string; data: File };
}

/**
 * The files in the order given, each RTB header and its data file (paired by `pairRtbFiles` from their names and the
 * first `RTB_SNIFF_BYTES` of each) as one unit at the place of the first of the two. A header or data file without its
 * partner stays a unit of its own: the core refuses it with the name of the file it needs.
 */
export async function pairFiles(files: readonly File[]): Promise<OpenUnit[]> {
  const probes = await Promise.all(
    files.map(async (f) => ({ name: f.name, size: f.size, head: new Uint8Array(await f.slice(0, RTB_SNIFF_BYTES).arrayBuffer()) })),
  );
  const { pairs } = pairRtbFiles(probes);
  // N1d-2, N1d-3: a Tektronix `.siqh` or `.r3h` and the `.siqd` or `.r3a` of the same base name (the core checks the
  // header's content).
  const inRtb = new Set(pairs.flatMap((p) => [p.header, p.data]));
  const tekData = new Map<string, number>();
  files.forEach((f, i) => {
    if (!inRtb.has(i) && (SIQ_DATA_NAME.test(f.name) || R3_DATA_NAME.test(f.name)) && !tekData.has(f.name.toLowerCase())) tekData.set(f.name.toLowerCase(), i);
  });
  files.forEach((f, i) => {
    if (inRtb.has(i) || !(SIQ_HEADER_NAME.test(f.name) || R3_HEADER_NAME.test(f.name))) return;
    const key = tekPartner(f.name).toLowerCase();
    const d = tekData.get(key);
    if (d === undefined) return;
    tekData.delete(key);
    pairs.push({ header: i, data: d });
  });
  // N2b: an LTspice `.raw` and the `.log` of the same base name (a stepped run's parameter values, the `companion`).
  const taken0 = new Set(pairs.flatMap((p) => [p.header, p.data]));
  const logs = new Map<string, number>();
  files.forEach((f, i) => {
    if (!taken0.has(i) && /\.log$/i.test(f.name)) logs.set(f.name.slice(0, -4).toLowerCase(), i);
  });
  files.forEach((f, i) => {
    if (taken0.has(i) || !/\.raw$/i.test(f.name)) return;
    const key = f.name.slice(0, -4).toLowerCase();
    const d = logs.get(key);
    if (d === undefined) return;
    logs.delete(key);
    pairs.push({ header: i, data: d });
  });
  const at = new Map<number, OpenUnit>();
  const taken = new Set<number>();
  for (const { header, data } of pairs) {
    at.set(Math.min(header, data), { file: files[header], companion: { name: files[data].name, data: files[data] } });
    taken.add(Math.max(header, data));
  }
  const units: OpenUnit[] = [];
  files.forEach((file, i) => {
    if (taken.has(i)) return;
    units.push(at.get(i) ?? { file });
  });
  return units;
}

/**
 * A file the core refused with `code` 'rsRtb' (`params.problem`, `file`, `need`, …): the message in the page's language
 * (`plotter.rsRtb.*`), and for a header or data file opened alone the file it needs, which the card offers to pick.
 */
export function rtbFailure(failure: LoadFailure, t: TFunc): void {
  const p = failure.params;
  failure.message = t(`plotter.rsRtb.${p.problem}`, p);
  if (/^(siq-|r3-)?missing-(data|header)$/.test(p.problem ?? '') && p.need) failure.need = p.need;
}
