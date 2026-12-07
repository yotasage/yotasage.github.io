/**
 * The plotter's key table (U3a, X3a: ux.md §3's map, D28): every keyboard action with its key(s), its label (an i18n
 * key) and the group the shortcut sheet lists it under. Tooltips (`keyHint`), the shortcut sheet (ShortcutsModal.tsx),
 * the site palette's Plotter group (usePlotterCommands.ts) and the one key handler (usePlotKeys.ts, through
 * `keyAction`) all read this one table, so they cannot drift. A key does the same thing wherever the pointer is: keys
 * that place something at the pointer use Shift and fall back to the centre of the plot when the pointer is outside it.
 *
 * Key names: a letter in upper case ("Z"), a printed character as typed ("?", "+"), or a named key ("Delete", "Esc",
 * "Left", "Space"), after the modifiers in the order Ctrl, Shift, Alt ("Ctrl+Shift+C"). Shift is part of a printed
 * character other than a letter ("?" is not "Shift+?"), except where the table writes it ("Shift+[").
 */

import type { InteractionTool } from './types';

export type KeyGroup = 'tools' | 'view' | 'cursors' | 'edit' | 'file' | 'marker' | 'canvas' | 'mouse';

export type KeyActionId =
  | 'tool.cursors' | 'tool.zoom' | 'tool.pan' | 'tool.marker' | 'tool.textbox' | 'tool.arrow' | 'tool.span' | 'tool.spacePan'
  | 'cursor.vAtPointer' | 'cursor.hAtPointer' | 'marker.atPointer'
  | 'cursors.toggle' | 'grid.toggle' | 'snap.cycle'
  | 'view.fit' | 'view.fitYSel' | 'view.fitYAll' | 'view.fitYSelFull' | 'view.fitYAllFull' | 'view.back' | 'view.forward' | 'view.zoomIn' | 'view.zoomOut' | 'view.fullscreen'
  | 'edit.undo' | 'edit.redo' | 'edit.delete' | 'edit.escape'
  | 'file.open' | 'file.save' | 'file.export' | 'file.paste' | 'file.copyPng' | 'send.quick' | 'send.advanced'
  | 'help.palette' | 'help.shortcuts'
  | 'marker.peak' | 'marker.pit'
  | 'canvas.items' | 'canvas.inspect' | 'canvas.nudge' | 'canvas.pan'
  | 'mouse.pan' | 'mouse.boxZoom' | 'mouse.menu' | 'mouse.zoomX' | 'mouse.zoomY' | 'mouse.panX' | 'mouse.panY'
  | 'mouse.fit' | 'mouse.multi' | 'mouse.legend' | 'mouse.edit';

export interface KeyEntry {
  id: KeyActionId;
  /** The keys, the one a tooltip shows first. */
  keys: readonly string[];
  /** i18n key of the action's name in the shortcut sheet. */
  label: string;
  group: KeyGroup;
  /**
   * False for gestures and keys handled elsewhere (Space held, the paste event, the site's Ctrl+K, the focused plot's
   * own keys): listed, never matched by `keyAction`.
   */
  match?: false;
}

export const KEY_TABLE: readonly KeyEntry[] = [
  { id: 'tool.cursors', keys: ['V', '1'], label: 'plotter.keys.toolCursors', group: 'tools' },
  { id: 'tool.pan', keys: ['H', '3'], label: 'plotter.keys.toolPan', group: 'tools' },
  { id: 'tool.zoom', keys: ['Z', '2'], label: 'plotter.keys.toolZoom', group: 'tools' },
  { id: 'tool.marker', keys: ['M', '4'], label: 'plotter.keys.toolMarker', group: 'tools' },
  { id: 'tool.textbox', keys: ['T', '5'], label: 'plotter.keys.toolText', group: 'tools' },
  { id: 'tool.arrow', keys: ['A', '6'], label: 'plotter.keys.toolArrow', group: 'tools' },
  { id: 'tool.span', keys: ['X', '7'], label: 'plotter.keys.toolSpan', group: 'tools' },
  { id: 'tool.spacePan', keys: ['Space'], label: 'plotter.keys.spacePan', group: 'tools', match: false },
  { id: 'cursor.vAtPointer', keys: ['Shift+V'], label: 'plotter.keys.cursorV', group: 'tools' },
  { id: 'cursor.hAtPointer', keys: ['Shift+H'], label: 'plotter.keys.cursorH', group: 'tools' },
  { id: 'marker.atPointer', keys: ['Shift+M'], label: 'plotter.keys.markerAtPointer', group: 'tools' },
  { id: 'view.fit', keys: ['R'], label: 'plotter.keys.fit', group: 'view' },
  // O1a: Fit Y (Y auto-scale) of the selected trace or of all traces, over the X range in view or the whole X axis.
  { id: 'view.fitYSel', keys: ['Y'], label: 'plotter.fitY.sel', group: 'view' },
  { id: 'view.fitYAll', keys: ['Shift+Y'], label: 'plotter.fitY.all', group: 'view' },
  { id: 'view.fitYSelFull', keys: ['Alt+Y'], label: 'plotter.fitY.selFull', group: 'view' },
  { id: 'view.fitYAllFull', keys: ['Shift+Alt+Y'], label: 'plotter.fitY.allFull', group: 'view' },
  { id: 'view.back', keys: ['B'], label: 'plotter.keys.zoomBack', group: 'view' },
  { id: 'view.forward', keys: ['Shift+B'], label: 'plotter.keys.zoomForward', group: 'view' },
  { id: 'view.zoomIn', keys: ['+'], label: 'plotter.keys.zoomIn', group: 'view' },
  { id: 'view.zoomOut', keys: ['-'], label: 'plotter.keys.zoomOut', group: 'view' },
  { id: 'view.fullscreen', keys: ['F'], label: 'plotter.keys.fullscreen', group: 'view' },
  { id: 'cursors.toggle', keys: ['C'], label: 'plotter.keys.cursors', group: 'cursors' },
  { id: 'grid.toggle', keys: ['G'], label: 'plotter.keys.grid', group: 'cursors' },
  { id: 'snap.cycle', keys: ['S'], label: 'plotter.keys.snap', group: 'cursors' },
  { id: 'edit.undo', keys: ['Ctrl+Z'], label: 'plotter.keys.undo', group: 'edit' },
  { id: 'edit.redo', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], label: 'plotter.keys.redo', group: 'edit' },
  { id: 'edit.delete', keys: ['Delete', 'Backspace'], label: 'plotter.keys.delete', group: 'edit' },
  { id: 'edit.escape', keys: ['Esc'], label: 'plotter.keys.escape', group: 'edit' },
  { id: 'file.open', keys: ['Ctrl+O'], label: 'plotter.keys.open', group: 'file' },
  { id: 'file.save', keys: ['Ctrl+S'], label: 'plotter.keys.save', group: 'file' },
  { id: 'file.export', keys: ['Ctrl+E'], label: 'plotter.keys.export', group: 'file' },
  { id: 'file.paste', keys: ['Ctrl+V'], label: 'plotter.keys.paste', group: 'file', match: false },
  { id: 'file.copyPng', keys: ['Ctrl+Shift+C'], label: 'plotter.keys.copyPng', group: 'file' },
  // O1d-2: Send to FFT, Quick (no questions) and Advanced (the dialog).
  { id: 'send.quick', keys: ['Q'], label: 'plotter.send.keyQuick', group: 'file' },
  { id: 'send.advanced', keys: ['Shift+Q'], label: 'plotter.send.keyAdvanced', group: 'file' },
  { id: 'help.palette', keys: ['Ctrl+K'], label: 'plotter.keys.palette', group: 'file', match: false },
  { id: 'help.shortcuts', keys: ['?'], label: 'plotter.keys.shortcuts', group: 'file' },
  { id: 'marker.peak', keys: ['[', ']'], label: 'plotter.keys.markerPeak', group: 'marker' },
  { id: 'marker.pit', keys: ['Shift+[', 'Shift+]'], label: 'plotter.keys.markerPit', group: 'marker' },
  // U6a: the plot with the focus (components/Plotter/useCanvasKeyboard.ts handles these on the canvas itself).
  { id: 'canvas.items', keys: ['Tab', 'Shift+Tab'], label: 'plotter.keys.canvasItems', group: 'canvas', match: false },
  { id: 'canvas.inspect', keys: ['Enter', 'F2'], label: 'plotter.keys.canvasInspect', group: 'canvas', match: false },
  { id: 'canvas.nudge', keys: ['Arrows', 'Shift+Arrows'], label: 'plotter.keys.canvasNudge', group: 'canvas', match: false },
  { id: 'canvas.pan', keys: ['Left', 'Right'], label: 'plotter.keys.canvasPan', group: 'canvas', match: false },
  // The wheel (D38, ux.md §2): every wheel action needs a modifier; usePlotWheel.ts.
  { id: 'mouse.pan', keys: ['Middle-drag'], label: 'plotter.keys.mousePan', group: 'mouse', match: false },
  { id: 'mouse.boxZoom', keys: ['Right-drag'], label: 'plotter.keys.mouseBoxZoom', group: 'mouse', match: false },
  { id: 'mouse.menu', keys: ['Right-click'], label: 'plotter.keys.mouseMenu', group: 'mouse', match: false },
  { id: 'mouse.zoomX', keys: ['Ctrl+Wheel'], label: 'plotter.keys.mouseZoomX', group: 'mouse', match: false },
  { id: 'mouse.zoomY', keys: ['Ctrl+Shift+Wheel'], label: 'plotter.keys.mouseZoomY', group: 'mouse', match: false },
  { id: 'mouse.panX', keys: ['Shift+Wheel'], label: 'plotter.keys.mousePanX', group: 'mouse', match: false },
  { id: 'mouse.panY', keys: ['Alt+Wheel'], label: 'plotter.keys.mousePanY', group: 'mouse', match: false },
  { id: 'mouse.fit', keys: ['Double-click'], label: 'plotter.keys.mouseFit', group: 'mouse', match: false },
  { id: 'mouse.multi', keys: ['Shift+Click'], label: 'plotter.keys.mouseMulti', group: 'mouse', match: false },
  { id: 'mouse.legend', keys: ['Click', 'Alt+Click'], label: 'plotter.keys.mouseLegend', group: 'mouse', match: false },
  { id: 'mouse.edit', keys: ['Double-click'], label: 'plotter.keys.mouseEdit', group: 'mouse', match: false },
];

/** The shortcut sheet's groups in order, each with its i18n title. */
export const KEY_GROUPS: readonly (readonly [KeyGroup, string])[] = [
  ['tools', 'plotter.keys.groupTools'],
  ['view', 'plotter.keys.groupView'],
  ['cursors', 'plotter.keys.groupCursors'],
  ['edit', 'plotter.keys.groupEdit'],
  ['file', 'plotter.keys.groupFile'],
  ['marker', 'plotter.keys.groupMarker'],
  ['canvas', 'plotter.keys.groupCanvas'],
  ['mouse', 'plotter.keys.groupMouse'],
];

const BY_ID = new Map(KEY_TABLE.map((e) => [e.id, e]));

/** The keys of an action (empty for an id the table does not have). */
export function keysOf(id: KeyActionId): readonly string[] {
  return BY_ID.get(id)?.keys ?? [];
}

/** The keys as a tooltip shows them: "Z / 2". */
export function keyHint(id: KeyActionId): string {
  return keysOf(id).join(' / ');
}

/** A tooltip: the name, then its keys in brackets ("Box zoom (Z / 2)"); the name alone for an action without keys. */
export function withKeys(name: string, id: KeyActionId): string {
  const k = keyHint(id);
  return k ? `${name} (${k})` : name;
}

interface KeyLike {
  key: string;
  /** The physical key, read for the brackets (Norwegian keyboards type them with AltGr) and Alt+letter (macOS). */
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

const NAMED: Record<string, string> = { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Escape: 'Esc', ' ': 'Space', '−': '-', '=': '+' };

/** The event as the table writes a key ("Ctrl+Shift+C", "?", "Alt+Left"); Cmd counts as Ctrl. */
export function keyName(e: KeyLike): string {
  let key = NAMED[e.key] ?? e.key;
  // Alt with a letter types another character on macOS (Option+Y is ¥): the letter is read by its place then.
  if (e.altKey && !/^[a-z]$/i.test(key) && e.code && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  const letter = /^[a-z]$/i.test(key);
  if (letter) key = key.toUpperCase();
  // Shift is part of a printed character (?, +), but it is written with letters and named keys.
  const shift = e.shiftKey && (letter || key.length > 1);
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${shift ? 'Shift+' : ''}${e.altKey ? 'Alt+' : ''}${key}`;
}

const BY_KEY = new Map<string, KeyActionId>();
for (const e of KEY_TABLE) if (e.match !== false) for (const k of e.keys) BY_KEY.set(k, e.id);

/** The action a key press asks for, or null. The bracket keys are read by their place on the keyboard. */
export function keyAction(e: KeyLike): KeyActionId | null {
  if ((e.code === 'BracketLeft' || e.code === 'BracketRight') && !e.ctrlKey && !e.metaKey && !e.altKey) return e.shiftKey ? 'marker.pit' : 'marker.peak';
  return BY_KEY.get(keyName(e)) ?? null;
}

/** The groups the site's command palette lists (the others need a focused plot, a pointer or a selected marker). */
export const PALETTE_GROUPS: readonly KeyGroup[] = ['tools', 'view', 'cursors', 'edit', 'file'];

/**
 * The status line's hint for each canvas tool (U3b, F24, design.md §3): the tool with its keys, what a click or drag
 * does with it, then the gestures and keys that also work there, each with its keys and label from this table.
 */
export const TOOL_HINTS: Readonly<Record<InteractionTool, { tool: KeyActionId; does: string; also: readonly KeyActionId[] }>> = {
  cursors: { tool: 'tool.cursors', does: 'plotter.status.does.cursors', also: ['cursor.vAtPointer', 'tool.spacePan', 'mouse.boxZoom', 'mouse.zoomX', 'mouse.panX', 'mouse.panY'] },
  zoom: { tool: 'tool.zoom', does: 'plotter.status.does.zoom', also: ['mouse.pan', 'mouse.zoomX', 'mouse.zoomY', 'mouse.fit'] },
  pan: { tool: 'tool.pan', does: 'plotter.status.does.pan', also: ['mouse.boxZoom', 'mouse.zoomX', 'mouse.zoomY', 'mouse.fit'] },
  marker: { tool: 'tool.marker', does: 'plotter.status.does.marker', also: ['marker.atPointer', 'marker.peak', 'mouse.pan', 'mouse.zoomX'] },
  textbox: { tool: 'tool.textbox', does: 'plotter.status.does.textbox', also: ['mouse.pan', 'mouse.zoomX', 'mouse.zoomY'] },
  arrow: { tool: 'tool.arrow', does: 'plotter.status.does.arrow', also: ['mouse.pan', 'mouse.zoomX', 'mouse.zoomY'] },
  span: { tool: 'tool.span', does: 'plotter.status.does.span', also: ['mouse.pan', 'mouse.zoomX', 'mouse.zoomY'] },
};

/** The hint as the status line writes it: "Box zoom (Z / 2): drag a box to zoom · Middle-drag: Pan in X and Y · …". */
export function toolHint(tool: InteractionTool, t: (key: string) => string): string {
  const h = TOOL_HINTS[tool];
  const label = (id: KeyActionId) => t(BY_ID.get(id)?.label ?? id);
  return [`${withKeys(label(h.tool), h.tool)}: ${t(h.does)}`, ...h.also.map((id) => `${keyHint(id)}: ${label(id)}`)].join(' · ');
}
