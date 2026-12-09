// U8d-2a: the moved callouts of a session file checked off the first load (moved here from ./doc to make room in B-JS
// for the notes' tools). session.ts `checkSession` keeps the raw `doc.labels` as `rawLabels`, as it keeps `rawNotes`;
// ./notesCheck `withNotes` checks both (the async restore loads it only when a session has either). ./labelEdits (the
// scene chunk) reads the id and offset checks from here too.

import { LABELS_MAX, LABEL_TABS, LEGEND_OFFSET_MAX, isId, isRecord, type FftLabels, type LabelOffset, type LabelTab } from './doc';

/** A figure marker id a moved callout may be kept under. */
export function isLabelId(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  if (v.startsWith('pin-')) return isId(v.slice(4));
  return /^(?:f[012]|H\d{1,3}|IM\d{1,3}|spur)$/.test(v);
}

/** A stored callout offset: two finite numbers, each at most LEGEND_OFFSET_MAX from the pin. */
export const isLabelOffset = (v: unknown): v is LabelOffset =>
  Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= LEGEND_OFFSET_MAX);

/**
 * U8c (D42): moved callouts read back (a session file): known tabs, figure marker ids (isLabelId), finite offsets within
 * LEGEND_OFFSET_MAX, at most LABELS_MAX a tab. Every dropped entry is named `labels.<tab>.<id>` (the first 16 a tab,
 * then `labels.<tab>.…`); undefined when nothing is kept.
 */
export function sanitizeLabels(raw: unknown, problems: string[] = []): FftLabels | undefined {
  if (raw === undefined) return undefined;
  const out: FftLabels = {};
  if (!isRecord(raw)) problems.push('labels');
  else
    for (const tab of Object.keys(raw)) {
      const rec = raw[tab];
      if (!(LABEL_TABS as readonly string[]).includes(tab) || !isRecord(rec)) {
        problems.push(`labels.${tab.slice(0, 16)}`);
        continue;
      }
      const kept: Record<string, LabelOffset> = {};
      let n = 0;
      let bad = 0;
      for (const id of Object.keys(rec)) {
        const v = rec[id];
        if (n < LABELS_MAX && isLabelId(id) && isLabelOffset(v)) {
          kept[id] = [v[0], v[1]];
          n++;
        } else if (bad++ < 16) problems.push(`labels.${tab}.${id.slice(0, 16)}`);
        else if (bad === 17) problems.push(`labels.${tab}.…`);
      }
      if (n) out[tab as LabelTab] = kept;
    }
  return Object.keys(out).length ? out : undefined;
}
