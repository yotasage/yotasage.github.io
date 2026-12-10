// X2c-1 (notes-X2-research.md §3.3, docs/fft/notes-X2c-1.md): a settings link made with a file waits for that file.
// Its setup and plot are applied at once, but the parts that belong to the data (the signal, Start, fs, N, the marks
// and the strip) wait until the file whose name, rows, size and fingerprint match (`linkMatches` 'same') is opened,
// and are then applied with the open as one entry; they are never applied to another dataset. The pending link is
// kept as its `#s=` text in localStorage (decoded again, with every check, when the page starts), so a reload before
// the file arrives keeps it. `fromLink` and `matches` are lib/fft/state/link.ts's; this module is loaded with it, off the
// first load (components/Fft/useFftSession.ts).

import type { Setup, SignalDef } from '../types';
import { createDefaultSetup } from '../metrics/setupDefaults';
import type { DatasetMeta, FftDoc } from './doc';
import type { DecodedLink, LinkMatch, docFromLink, linkMatches } from './link';
import { FFT_STORAGE_KEYS } from './session';

/** The setup fields that wait with the file (the file's own would be wrong for another record). */
export const LINK_WAITS: readonly (keyof Setup)[] = ['fs', 'n', 'start'];
/** localStorage key of the pending link (its `#s=…` text). */
export const PENDING_LINK_KEY = FFT_STORAGE_KEYS.link;
/** A link is at most 4 KiB (settings.ts `MAX_HASH_BYTES`); anything longer is not ours and is dropped. */
const MAX_PENDING_CHARS = 4100;

/** The setup keys a link chose (those that differ from the defaults): they become the visitor's (D18; v1 and v2). */
export function chosenKeys(setup: Partial<Setup>): (keyof Setup)[] {
  const base = createDefaultSetup() as unknown as Record<string, unknown>;
  const cur = setup as Record<string, unknown>;
  return (Object.keys(cur) as (keyof Setup)[]).filter((k) => JSON.stringify(cur[k]) !== JSON.stringify(base[k]));
}

/** The owned fields after the link: a v3 link's own list (an automatic choice stays automatic), else D18's rule. */
export function linkOwned(base: FftDoc, link: DecodedLink): (keyof Setup)[] {
  return link.owned ? [...link.owned] : [...new Set([...base.owned, ...chosenKeys(link.setup)])];
}

/** The link waits for its file: it names one (an example is opened at once; a link without data applies at once). */
export const linkWaits = (link: Pick<DecodedLink, 'data'>): boolean => !!link.data && 'name' in link.data;

/** The parts applied at once while the file waits: the setup without fs, N and Start, and the plot. */
export function linkNowDoc(base: FftDoc, link: DecodedLink, fromLink: typeof docFromLink): Partial<FftDoc> {
  const setup = { ...link.setup } as Setup;
  const out = setup as unknown as Record<string, unknown>;
  for (const k of LINK_WAITS) out[k] = base.setup[k];
  const owned = linkOwned(base, link).filter((k) => !LINK_WAITS.includes(k) || base.owned.includes(k));
  for (const k of LINK_WAITS) if (base.owned.includes(k) && !owned.includes(k)) owned.push(k);
  return { setup, plot: fromLink(base, link).plot, owned };
}

/** The signal names only columns `meta` has. */
export function signalFits(s: SignalDef, meta: Pick<DatasetMeta, 'columnCount'>): boolean {
  const n = meta.columnCount;
  return s.colA < n && (s.colB === null || s.colB < n) && (s.timeCol === null || s.timeCol < n);
}

/**
 * Every part of the link over `doc` (whose active dataset is `meta`): its fs, N and Start win over the file's with no
 * followed chip, `owned` as `linkOwned`. A signal naming columns `meta` lacks keeps the document's (a file of the same
 * name used "anyway").
 */
export function linkFullDoc(doc: FftDoc, link: DecodedLink, fromLink: typeof docFromLink, meta: Pick<DatasetMeta, 'columnCount'>): Partial<FftDoc> {
  const out: Partial<FftDoc> = { ...fromLink(doc, link), owned: linkOwned(doc, link), followed: {} };
  if (out.signal && !signalFits(out.signal, meta)) delete out.signal;
  return out;
}

export interface LinkHit {
  meta: DatasetMeta;
  match: LinkMatch;
}

/** The first of `metas` the link was made with ('same'), else the first of the same name ('name'), else null. */
export function findLinkMatch(link: Pick<DecodedLink, 'data'>, metas: readonly DatasetMeta[], matches: typeof linkMatches): LinkHit | null {
  let named: LinkHit | null = null;
  for (const meta of metas) {
    const match = matches(link, meta);
    if (match.kind === 'same') return { meta, match };
    if (match.kind === 'name' && !named) named = { meta, match };
  }
  return named;
}

/** The pending link's `#s=` text kept in `storage`, or null (none, blocked, or not a link's shape). */
export function readPendingLink(storage: Pick<Storage, 'getItem'>): string | null {
  try {
    const v = storage.getItem(PENDING_LINK_KEY);
    return typeof v === 'string' && v.length <= MAX_PENDING_CHARS && /^#s=[A-Za-z0-9_-]+$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** Keeps (or, with null, forgets) the pending link's `#s=` text; a blocked storage keeps it for this page only. */
export function writePendingLink(storage: Pick<Storage, 'setItem' | 'removeItem'>, hash: string | null): void {
  try {
    if (hash && hash.length <= MAX_PENDING_CHARS) storage.setItem(PENDING_LINK_KEY, hash);
    else storage.removeItem(PENDING_LINK_KEY);
  } catch {
    /* storage blocked or full: the link waits on this page only */
  }
}
