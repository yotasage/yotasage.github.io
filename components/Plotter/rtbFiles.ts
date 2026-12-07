/**
 * Rohde & Schwarz RTB2000 header and data pairs on the page (N1r-b), loaded by `fileLoad.ts` with `await import` only
 * when a file with an RTB name is opened or the core refuses one (`code` 'rsRtb'), so neither the pairing nor its
 * words are in the plotter's first load (P5). Importing it registers the words (`plotter.rsRtb.*`,
 * lib/ui/i18nRegister/plotterRtb.ts).
 */

import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/plotterRtb';
import { pairRtbFiles, RTB_SNIFF_BYTES } from '../../lib/waveforms/rsRtb';
import { SIQ_DATA_NAME, SIQ_HEADER_NAME, siqPartner } from '../../lib/waveforms/tekIqNames';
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
  // N1d-2: a Tektronix `.siqh` and the `.siqd` of the same base name (the core checks the header's content).
  const inRtb = new Set(pairs.flatMap((p) => [p.header, p.data]));
  const siqd = new Map<string, number>();
  files.forEach((f, i) => {
    if (!inRtb.has(i) && SIQ_DATA_NAME.test(f.name) && !siqd.has(f.name.toLowerCase())) siqd.set(f.name.toLowerCase(), i);
  });
  files.forEach((f, i) => {
    if (inRtb.has(i) || !SIQ_HEADER_NAME.test(f.name)) return;
    const d = siqd.get(siqPartner(f.name).toLowerCase());
    if (d === undefined) return;
    siqd.delete(siqPartner(f.name).toLowerCase());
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
  if (/^(siq-)?missing-(data|header)$/.test(p.problem ?? '') && p.need) failure.need = p.need;
}
