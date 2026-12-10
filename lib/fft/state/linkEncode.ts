// U8d-2a: the settings link's encoder, moved from ./link (which keeps the decoder: the page reads a link on start) to
// make room in B-JS for the notes' tools. Loaded when the page is idle and by "Copy settings link"
// (components/Fft/useSavedSetups.ts). The link's format and limits are ./link's.
// X2a: version 3 writes a file's size, fingerprint and read options (`fix`, given by the page, which keeps it with the
// recent file), the owned setup fields, and the headline strip when it is not the default (left out first when the
// link would pass 4 KiB).

import type { Setup } from '../types';
import type { ReadFix } from '../data/open';
import { defaultStrip } from '../strip';
import { createDefaultSetup } from '../metrics/setupDefaults';
import { MAX_HASH_BYTES, toBase64Url } from './settings';
import type { CursorsDoc, FftDoc, FftView, Marker } from './doc';
import { LINK_LIMITS, LINK_VERSION, type EncodedLink, type LinkData } from './link';

function setupDiff(setup: Setup): Partial<Setup> {
  const base = createDefaultSetup() as unknown as Record<string, unknown>;
  const cur = setup as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(cur)) if (JSON.stringify(cur[k]) !== JSON.stringify(base[k])) out[k] = cur[k];
  return out as Partial<Setup>;
}

/** The link of a document and view: `#s=` and base64url JSON, at most 4 KiB. `fix`: how the active file was read. */
export function encodeLink(doc: FftDoc, view?: FftView, fix?: ReadFix): EncodedLink {
  const active = doc.datasets.list.find((m) => m.id === doc.datasets.activeId);
  let data: LinkData | undefined;
  if (active?.source === 'preset' && active.presetId) data = { preset: active.presetId };
  else if (active) {
    data = { name: active.name.slice(0, LINK_LIMITS.name), rows: active.rows };
    if (active.bytes !== undefined) data.bytes = active.bytes;
    if (active.fp) data.fp = active.fp;
    if (fix && Object.keys(fix).length) data.fix = fix;
    // X2c-1: pasted text (its dataset id `paste-…`, components/Fft/useFftOpen.ts) or another tool's send has no file to match.
    if (active.source === 'received') data.src = 'received';
    else if (active.id.startsWith('paste-')) data.src = 'pasted';
  }
  const limits = view?.limits[doc.plot.tab];
  const payload: Record<string, unknown> = {
    v: LINK_VERSION,
    setup: setupDiff(doc.setup),
    signal: doc.signal,
    plot: doc.plot,
    ...(data ? { data } : {}),
    ...(limits ? { view: { tab: doc.plot.tab, x: limits.x, y: limits.y } } : {}),
    owned: doc.owned,
  };
  if (JSON.stringify(doc.strip) !== JSON.stringify(defaultStrip())) payload.strip = doc.strip;
  const placed = doc.cursors.a !== undefined || doc.cursors.b !== undefined;
  if (doc.binGrid && (doc.markers.length || placed)) {
    payload.marks = {
      grid: doc.binGrid,
      ...(doc.markers.length ? { markers: doc.markers.slice(0, LINK_LIMITS.markers) } : {}),
      ...(placed ? { cursors: doc.cursors } : {}),
    };
  }
  const dropped: string[] = [];
  if (doc.markers.length > LINK_LIMITS.markers) dropped.push('markers');
  const enc = () => toBase64Url(JSON.stringify(payload));
  let text = enc();
  while (text.length + 3 > MAX_HASH_BYTES) {
    const marks = payload.marks as { markers?: Marker[]; cursors?: CursorsDoc } | undefined;
    const d = payload.data as { name?: string } | undefined;
    if (payload.strip) {
      delete payload.strip;
      dropped.push('strip');
    } else if (marks?.markers?.length) {
      marks.markers = marks.markers.slice(0, Math.floor(marks.markers.length / 2));
      if (!marks.markers.length) delete marks.markers;
      if (!dropped.includes('markers')) dropped.push('markers');
      if (!marks.markers && !marks.cursors) delete payload.marks;
    } else if (marks?.cursors) {
      delete payload.marks;
      dropped.push('cursors');
    } else if (d?.name && d.name.length > 8) {
      payload.data = { ...d, name: d.name.slice(0, Math.floor(d.name.length / 2)) };
      if (!dropped.includes('name')) dropped.push('name');
    } else if (payload.view) {
      delete payload.view;
      dropped.push('view');
    } else throw new Error('The settings do not fit in a 4 KiB link.');
    text = enc();
  }
  return { hash: `#s=${text}`, dropped };
}
