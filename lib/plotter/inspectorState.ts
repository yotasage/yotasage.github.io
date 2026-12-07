/**
 * The Inspector's sections (U2a, design.md §6): their fixed order, which ones Quick mode shows (D34), the collapsed
 * state kept in the browser (`ys.plotter.inspector.v1`, damaged values ignored) and the "Mixed" rule for several
 * selected items. Framework-free so the unit tests can run it.
 */

export type InspectorSectionId = 'appearance' | 'data' | 'axes' | 'mode' | 'advanced';

export const INSPECTOR_SECTIONS: readonly InspectorSectionId[] = ['appearance', 'data', 'axes', 'mode', 'advanced'];

/** Quick mode (D34) shows only these. */
export const QUICK_SECTIONS: readonly InspectorSectionId[] = ['appearance', 'axes'];

export const INSPECTOR_STATE_KEY = 'ys.plotter.inspector.v1';

export function isInspectorSectionId(v: unknown): v is InspectorSectionId {
  return typeof v === 'string' && (INSPECTOR_SECTIONS as readonly string[]).includes(v);
}

/** The collapsed sections from a stored value: anything but `{ "collapsed": [known ids] }` gives none. */
export function parseInspectorState(raw: string | null): InspectorSectionId[] {
  if (!raw || raw.length > 1000) return [];
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return [];
  const list = (v as { collapsed?: unknown }).collapsed;
  if (!Array.isArray(list)) return [];
  const out: InspectorSectionId[] = [];
  for (const id of list) if (isInspectorSectionId(id) && !out.includes(id)) out.push(id);
  return out;
}

export function serializeInspectorState(collapsed: readonly InspectorSectionId[]): string {
  return JSON.stringify({ collapsed: INSPECTOR_SECTIONS.filter((id) => collapsed.includes(id)) });
}

/** The sections shown, in their fixed order: those with content, and in Quick mode only Appearance and Axes. */
export function shownSections(present: readonly InspectorSectionId[], quick: boolean): InspectorSectionId[] {
  return INSPECTOR_SECTIONS.filter((id) => present.includes(id) && (!quick || QUICK_SECTIONS.includes(id)));
}

/** The one value every item shares, or `undefined` when they differ ("Mixed") or there are none. */
export function sharedValue<T>(values: readonly T[]): T | undefined {
  if (values.length === 0) return undefined;
  const first = values[0];
  for (let i = 1; i < values.length; i++) if (values[i] !== first) return undefined;
  return first;
}

/** The groups of mode settings the Inspector's Mode section shows (U2b, design.md §5). */
export type ModeSettingGroup = 'eye' | 'histogram' | 'xy' | 'spectrogram' | 'miniFft' | 'waterfall' | 'decoders';

/**
 * Mode settings appear only in their mode: eye, histogram and X-Y each in theirs; the mini-FFT, the waterfall offset
 * and the protocol decoders in the time modes, the only ones that draw them (layout.ts leaves the mini-FFT out of
 * histogram, eye and X-Y; scene/displayPlot.ts draws the decoders).
 */
export function modeSettingGroups(mode: string): ModeSettingGroup[] {
  if (mode === 'eye' || mode === 'histogram' || mode === 'xy' || mode === 'spectrogram') return [mode];
  return ['miniFft', 'waterfall', 'decoders'];
}
