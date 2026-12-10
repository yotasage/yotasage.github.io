// U1a (D346, D350): what the serial monitor keeps under `serial.layout` besides the plotter's panel sizes and open
// states (lib/plotter/shellLayout.ts, whose reader keeps only its own fields): the title bar's chosen tab (Monitor, Logs
// or Guide) and which left-column sections are folded (Ports, Loggers). Both are layout, not undo entries. A missing or
// bad value is the default (Monitor, nothing folded), so a layout kept before U1a reads as it did. Framework-free (Node
// tests in layoutExtras.test.ts).

/** The title bar's tabs (R17): the Monitor (the terminal and its panels), the saved logs (U3) and the guide (U4). */
export type SerialView = 'monitor' | 'logs' | 'guide';
export const SERIAL_VIEWS: readonly SerialView[] = ['monitor', 'logs', 'guide'];

/** The left column's foldable sections (R21). */
export type FoldPart = 'ports' | 'loggers';

export interface LayoutExtras {
  view: SerialView;
  folded: Readonly<Record<FoldPart, boolean>>;
}

export const DEFAULT_EXTRAS: LayoutExtras = { view: 'monitor', folded: { ports: false, loggers: false } };

function objectOf(raw: string | null | undefined): Record<string, unknown> {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length >= 4096) return {};
  try {
    const o: unknown = JSON.parse(raw);
    return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The tab and the folds of a kept `serial.layout` (the plotter's fields are read by parseLayout). */
export function parseExtras(raw: string | null | undefined): LayoutExtras {
  const o = objectOf(raw);
  const view = SERIAL_VIEWS.includes(o.view as SerialView) ? (o.view as SerialView) : DEFAULT_EXTRAS.view;
  const f = o.folded && typeof o.folded === 'object' && !Array.isArray(o.folded) ? (o.folded as Record<string, unknown>) : {};
  return { view, folded: { ports: f.ports === true, loggers: f.loggers === true } };
}

/** `base` (serializeLayout's JSON of the plotter's fields) with the tab and the folds added. */
export function withExtras(base: string, x: LayoutExtras): string {
  return JSON.stringify({ ...objectOf(base), view: x.view, folded: { ports: x.folded.ports, loggers: x.folded.loggers } });
}
