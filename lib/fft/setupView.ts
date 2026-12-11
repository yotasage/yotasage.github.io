// FFT U1c-2a: the Data & Setup column's sections (docs/fft/design.md §3) and which of them the visitor collapsed,
// kept in the browser as a view setting (`ys.fft.setup.v1`, not an undo entry). A damaged or foreign stored value gives
// every section open. Framework-free so the unit tests can run it.

/**
 * The sections in their order. Datasets and Signal come from the data; Record (fs, N, start) before Estimator and
 * Window because N and fs decide what the estimator and window can do; Band (the analysis band and two-tone) and the
 * Conventions (how the headline numbers are counted) last, as they change the numbers but not the spectrum.
 */
export const SETUP_SECTIONS = ['datasets', 'signal', 'record', 'estimator', 'window', 'band', 'conventions'] as const;

export type SetupSectionId = (typeof SETUP_SECTIONS)[number];

export const SETUP_VIEW_KEY = 'ys.fft.setup.v1';

export function isSetupSectionId(v: unknown): v is SetupSectionId {
  return typeof v === 'string' && (SETUP_SECTIONS as readonly string[]).includes(v);
}

/** The collapsed sections from a stored value: anything but `{ "collapsed": [known ids] }` gives none. */
export function parseSetupView(raw: string | null): SetupSectionId[] {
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
  const out: SetupSectionId[] = [];
  for (const id of list) if (isSetupSectionId(id) && !out.includes(id)) out.push(id);
  return out;
}

/** The stored form, the sections in their fixed order. */
export function serializeSetupView(collapsed: readonly SetupSectionId[]): string {
  return JSON.stringify({ collapsed: SETUP_SECTIONS.filter((id) => collapsed.includes(id)) });
}

/** The collapsed list after `id` is toggled. */
export function toggleSetupSection(collapsed: readonly SetupSectionId[], id: SetupSectionId): SetupSectionId[] {
  return collapsed.includes(id) ? collapsed.filter((x) => x !== id) : SETUP_SECTIONS.filter((x) => x === id || collapsed.includes(x));
}
