// X2a: what the shortcut sheet and the site palette need of the key table (./keys.ts) beyond the first load: the rows
// that are only listed (handled elsewhere, never matched), the groups in the sheet's order with their titles, each
// row's group (from its id's prefix) and its words (`fft.keys.<id>`, lib/ui/i18n/fftKeys.ts, registered by
// lib/ui/i18nRegister/fftKeys.ts), and the rows the palette lists. Loaded with the sheet (X2b-2) and the palette's
// builder, never on the first load.

import { keyRows, type KeyId, type KeyRow } from './keys';

const L = false as const;

/** Listed only: the held Space, the paste event, the site's palette, the focused plot's own keys, the mouse and wheel. */
export const LISTED: readonly KeyRow[] = [
  { id: 'file.paste', keys: ['Mod+V'], match: L },
  { id: 'edit.escape', keys: ['Esc'], match: L },
  { id: 'tool.spacePan', keys: ['Space'], match: L },
  { id: 'help.palette', keys: ['Mod+K'], match: L },
  // The focused plot's own keys (usePlotCursors.ts, NotesLayer.tsx) and a note's text field (ux.md §8).
  { id: 'note.edit', keys: ['Enter', 'F2'], match: L },
  { id: 'canvas.step', keys: ['Left', 'Right', 'Shift+Left', 'Shift+Right'], match: L },
  { id: 'canvas.notes', keys: ['Shift+Enter'], match: L },
  // The mouse and the wheel as the plotter's (D41, ux.md §4; lib/fft/plot/view.ts `fftWheelRule`).
  { id: 'mouse.pan', keys: ['Middle-drag'], match: L },
  { id: 'mouse.boxZoom', keys: ['Right-drag'], match: L },
  { id: 'mouse.zoomX', keys: ['Mod+Wheel'], match: L },
  { id: 'mouse.zoomY', keys: ['Mod+Shift+Wheel'], match: L },
  { id: 'mouse.panX', keys: ['Shift+Wheel'], match: L },
  { id: 'mouse.panY', keys: ['Alt+Wheel'], match: L },
  { id: 'mouse.fit', keys: ['Double-click'], match: L },
];

/** Every row: those a key press runs, then the listed ones. */
export function allRows(): KeyRow[] {
  return [...keyRows(), ...LISTED];
}

export type KeyGroup = 'file' | 'edit' | 'tools' | 'view' | 'tabs' | 'cursors' | 'canvas' | 'mouse';

/** The sheet's groups in order, each with its title's word key. */
export const KEY_GROUPS: readonly (readonly [KeyGroup, string])[] = [
  ['tools', 'fft.keys.group.tools'],
  ['view', 'fft.keys.group.view'],
  ['tabs', 'fft.keys.group.tabs'],
  ['cursors', 'fft.keys.group.cursors'],
  ['edit', 'fft.keys.group.edit'],
  ['file', 'fft.keys.group.file'],
  ['canvas', 'fft.keys.group.canvas'],
  ['mouse', 'fft.keys.group.mouse'],
];

const GROUP_OF: Readonly<Record<string, KeyGroup>> = {
  file: 'file',
  help: 'file',
  edit: 'edit',
  tool: 'tools',
  view: 'view',
  tab: 'tabs',
  strip: 'tabs',
  cursor: 'cursors',
  peak: 'cursors',
  marker: 'cursors',
  note: 'canvas',
  canvas: 'canvas',
  mouse: 'mouse',
};

/** The group a row is listed under, from its id's prefix ("view.fit" → view). */
export const keyGroup = (id: KeyId): KeyGroup => GROUP_OF[id.slice(0, id.indexOf('.'))];

/** The word key of a row's name in the sheet and the palette. */
export const keyLabel = (id: KeyId): string => `fft.keys.${id}`;

/** The groups the palette lists (the others need a focused plot or a pointer). */
export const PALETTE_GROUPS: readonly KeyGroup[] = ['tools', 'view', 'tabs', 'cursors', 'edit', 'file'];

/** Rows of those groups the palette leaves out: a held key, the paste event, the palette itself. */
export const NOT_LISTED: ReadonlySet<KeyId> = new Set<KeyId>(['tool.spacePan', 'file.paste', 'help.palette', 'edit.escape']);

/** The rows of a group, in the table's order. */
export function rowsOf(group: KeyGroup): KeyRow[] {
  return allRows().filter((r) => keyGroup(r.id) === group);
}

/** The rows the palette lists, in its groups' order. */
export function paletteRows(): KeyRow[] {
  return PALETTE_GROUPS.flatMap((g) => rowsOf(g).filter((r) => !NOT_LISTED.has(r.id)));
}
