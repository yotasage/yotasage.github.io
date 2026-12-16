// U1a (D346, D350): what the serial monitor keeps under `serial.layout` besides the plotter's panel sizes and open
// states (lib/plotter/shellLayout.ts, whose reader keeps only its own fields): the title bar's chosen tab (Monitor,
// Captures since V3b, Logs or Guide) and which left-column sections are folded (Ports, Captures since V2b, Loggers); U1b (R16, D383): the right sidebar's chosen tab.
// All are layout, not undo entries. A missing or bad value is the default (Monitor, nothing folded, Port), so a layout
// kept before reads as it did. Framework-free (Node tests in layoutExtras.test.ts).

/** The title bar's tabs (R17): the Monitor (the terminal and its panels), the captures with the builder wide (V3b, R31),
 * the saved logs (U3) and the guide (U4). */
export type SerialView = 'monitor' | 'captures' | 'logs' | 'guide';
export const SERIAL_VIEWS: readonly SerialView[] = ['monitor', 'captures', 'logs', 'guide'];

/** The right sidebar's tabs (R16, D380), in their order; each is shown only while it has something to show. V3a
 * (D584): Capture, the capture builder, after Tile. */
export type RightTab = 'port' | 'logger' | 'tile' | 'capture' | 'colours' | 'macro';
export const RIGHT_TABS: readonly RightTab[] = ['port', 'logger', 'tile', 'capture', 'colours', 'macro'];

/**
 * The tab the right sidebar shows (D382): the chosen one while it has something to show, else the next one after it
 * that has, else the nearest one before it; null when none has. `have` lists the tabs with something to show.
 */
export function shownTab(chosen: RightTab, have: readonly RightTab[]): RightTab | null {
  if (have.includes(chosen)) return chosen;
  const at = RIGHT_TABS.indexOf(chosen);
  for (let i = at + 1; i < RIGHT_TABS.length; i++) if (have.includes(RIGHT_TABS[i])) return RIGHT_TABS[i];
  for (let i = at - 1; i >= 0; i--) if (have.includes(RIGHT_TABS[i])) return RIGHT_TABS[i];
  return null;
}

/** The left column's foldable sections (R21; V2b, D570: Captures between Ports and Loggers). */
export type FoldPart = 'ports' | 'captures' | 'loggers';

export interface LayoutExtras {
  view: SerialView;
  folded: Readonly<Record<FoldPart, boolean>>;
  rightTab: RightTab;
}

export const DEFAULT_EXTRAS: LayoutExtras = { view: 'monitor', folded: { ports: false, captures: false, loggers: false }, rightTab: 'port' };

function objectOf(raw: string | null | undefined): Record<string, unknown> {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length >= 4096) return {};
  try {
    const o: unknown = JSON.parse(raw);
    return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The tabs and the folds of a kept `serial.layout` (the plotter's fields are read by parseLayout). */
export function parseExtras(raw: string | null | undefined): LayoutExtras {
  const o = objectOf(raw);
  const view = SERIAL_VIEWS.includes(o.view as SerialView) ? (o.view as SerialView) : DEFAULT_EXTRAS.view;
  const f = o.folded && typeof o.folded === 'object' && !Array.isArray(o.folded) ? (o.folded as Record<string, unknown>) : {};
  const rightTab = RIGHT_TABS.includes(o.rightTab as RightTab) ? (o.rightTab as RightTab) : DEFAULT_EXTRAS.rightTab;
  return { view, folded: { ports: f.ports === true, captures: f.captures === true, loggers: f.loggers === true }, rightTab };
}

/** `base` (serializeLayout's JSON of the plotter's fields) with the tabs and the folds added. */
export function withExtras(base: string, x: LayoutExtras): string {
  return JSON.stringify({ ...objectOf(base), view: x.view, folded: { ports: x.folded.ports, captures: x.folded.captures, loggers: x.folded.loggers }, rightTab: x.rightTab });
}
