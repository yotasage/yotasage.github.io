// X2a (ux.md §8, research notes-X2-research.md §2): the FFT tool's one key table, the plotter's shape
// (lib/plotter/keys.ts) cut to what the first load needs: the rows a key press runs (id, keys, where it applies,
// whether a held key repeats it) written compactly, the matcher from a keydown to a row and the guard that says whether
// the page may act on it. The rows that are only listed (Space held, the paste event, Mod+K, the focused plot's own
// keys, the mouse), the sheet's groups and the palette's are in ./keySheet.ts, the words (`fft.keys.<id>`) in
// lib/ui/i18n/fftKeys.ts: both load with the sheet and the palette. Never import lib/plotter/keys.ts here: its table
// and its `BY_KEY` loop would come along on the first load.
//
// Key names as the plotter's: a letter in upper case ("Z"), a printed character as typed ("?", "+"), or a named key
// ("Delete", "Esc"), after the modifiers in the order Mod, Shift, Alt. Mod is Ctrl, or Cmd on a Mac (the event's
// `ctrlKey` or `metaKey`, as the plotter's Ctrl); `keyText` writes it for the visitor's platform. Shift is part of a
// printed character other than a letter ("?" is not "Shift+/").
//
// Every key the plotter binds means the same here where the FFT has that action (owner, 2026-12-10); the exceptions
// are listed in keys.test.ts and docs/fft/notes-X2a.md: the digits pick the views (and 6 the meter view), T zooms to
// the tone, C places cursor A, M pins a marker (Shift+M, the plotter's "marker at the pointer", does it in both), and
// Left and Right on the focused plot move the active cursor (the plotter's pan).

/** The rows a key press runs (`KeyRow`, read by `keyRows`). */
export type RunKeyId =
  | 'file.open' | 'file.export' | 'edit.undo' | 'edit.redo' | 'edit.delete'
  | 'tool.pointer' | 'tool.pan' | 'tool.zoom' | 'tool.arrow'
  | 'view.fit' | 'view.back' | 'view.forward' | 'view.tone' | 'view.band' | 'view.fitY' | 'view.zoomIn' | 'view.zoomOut'
  | 'tab.spectrum' | 'tab.time' | 'tab.harmonics' | 'tab.window' | 'tab.intnoise' | 'strip.meter'
  | 'cursor.a' | 'cursor.b' | 'peak.top' | 'peak.lower' | 'peak.higher' | 'marker.pin' | 'help.shortcuts';

/** Rows listed in the sheet only (./keySheet.ts `LISTED`): handled elsewhere, never matched. */
export type ListedKeyId =
  | 'file.paste' | 'edit.escape' | 'tool.spacePan' | 'help.palette' | 'note.edit' | 'canvas.step' | 'canvas.notes'
  | 'mouse.pan' | 'mouse.boxZoom' | 'mouse.zoomX' | 'mouse.zoomY' | 'mouse.panX' | 'mouse.panY' | 'mouse.fit';

export type KeyId = RunKeyId | ListedKeyId;

export interface KeyRow {
  id: KeyId;
  /** The keys, the one a tooltip shows first. */
  keys: readonly string[];
  /**
   * 'plot': only while the plot can take it (not under the meter view). Absent: anywhere on the analyzer's page. Every
   * row is off in a field the keyboard types into and while the Theory tab shows; a key without Mod or Alt is also
   * left to an open menu, list, dialog or phone sheet.
   */
  at?: 'plot';
  /** A held key repeats the action (zoom steps, the peak walk, undo); others act once per press. */
  repeat?: true;
  /** False for the listed rows: shown in the sheet, never matched. */
  match?: false;
}

/**
 * The rows a key press runs: "id keys…" separated by commas, the id followed by `!` for a plot key and `~` for one a
 * held key repeats (B-JS: one string instead of objects). X2b-1a: Alt+C, Shift+Alt+C and Alt+M place the cursor or pin
 * the marker at the exact bin under the pointer (Alt held is the hover's exact bin, U3b/U3c), as the page did before
 * the router.
 */
const SPEC =
  'file.open Mod+O,file.export Mod+E,edit.undo~ Mod+Z,edit.redo~ Mod+Shift+Z Mod+Y,edit.delete! Delete Backspace,' +
  'tool.pointer! V,tool.pan! H,tool.zoom! Z,tool.arrow! A,view.fit! R,view.back!~ B,view.forward!~ Shift+B,view.tone! T,' +
  'view.band! Shift+T,view.fitY! Y,view.zoomIn!~ +,view.zoomOut!~ -,tab.spectrum 1,tab.time 2,tab.harmonics 3,tab.window 4,' +
  'tab.intnoise 5,strip.meter 6,cursor.a! C Alt+C,cursor.b! Shift+C Shift+Alt+C,peak.top! P,peak.lower!~ N,' +
  'peak.higher!~ Shift+N,marker.pin! M Shift+M Alt+M,help.shortcuts ?';

let rows: KeyRow[] | undefined;
let byKey: Map<string, KeyRow> | undefined;

/** The rows a key press runs, in the table's order (made once from `SPEC`). */
export function keyRows(): readonly KeyRow[] {
  if (!rows) {
    rows = SPEC.split(',').map((s) => {
      const [head, ...keys] = s.split(' ');
      const row: KeyRow = { id: head.replace(/[!~]/g, '') as RunKeyId, keys };
      if (head.includes('!')) row.at = 'plot';
      if (head.includes('~')) row.repeat = true;
      return row;
    });
    byKey = new Map();
    for (const r of rows) for (const k of r.keys) byKey.set(k, r);
  }
  return rows;
}

/** What a keydown carries that the matcher and the guard read (a KeyboardEvent is one). */
export interface KeyLike {
  key: string;
  /** The physical key: Alt with a letter is read by its place (macOS types another character). */
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
  target?: unknown;
}

const NAMED: Record<string, string> = { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Escape: 'Esc', ' ': 'Space', '−': '-', '=': '+' };

/** The event as the table writes a key ("Mod+Shift+Z", "?", "Shift+M"): the plotter's `keyName` with Mod for its Ctrl. */
export function keyName(e: KeyLike): string {
  let key = NAMED[e.key] ?? e.key;
  if (e.altKey && !/^[a-z]$/i.test(key) && e.code && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  const letter = /^[a-z]$/i.test(key);
  if (letter) key = key.toUpperCase();
  const shift = e.shiftKey && (letter || key.length > 1);
  return `${e.ctrlKey || e.metaKey ? 'Mod+' : ''}${shift ? 'Shift+' : ''}${e.altKey ? 'Alt+' : ''}${key}`;
}

/** The row a key press asks for, or null. */
export function matchKey(e: KeyLike): KeyRow | null {
  keyRows();
  return byKey!.get(keyName(e)) ?? null;
}

/** The part of an element the guard reads (an HTMLElement is one); framework-free for the tests. */
export interface KeyTarget {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

/** The page's state the guard needs: the Theory tab shows (the analyzer is inert), the meter view covers the plot. */
export interface KeyContext {
  away: boolean;
  meter: boolean;
}

/**
 * A dialog, menu, list, open select or phone sheet keeps its plain keys (type-ahead, Escape): the plotter's OWN_KEYS and
 * the FFT's sheets. X2b-1a: also an open toolbar menu (components/Fft/ToolbarMenu.tsx, a disclosure whose panel is a
 * group, not a menu: it marks itself `data-own-keys` while open, with the focus on its button or in its panel).
 */
export const OWN_KEYS = 'dialog,[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[role=combobox][aria-expanded=true],[data-sheet],[data-own-keys]';

/** Whether the keyboard types into `el`: a text field (not a checkbox, range or button input), a text area, a select or editable content. */
export function typesInto(el: unknown): boolean {
  const t = el as KeyTarget | null;
  if (!t || typeof t !== 'object') return false;
  const tag = t.tagName;
  return !!t.isContentEditable || tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && /^(text|search|number|email|url|tel|password|)$/.test(t.type ?? ''));
}

/** Whether the page may act on a key press matched to `row`, in the order the router checks it. */
export function keyMay(e: KeyLike, row: KeyRow, ctx: KeyContext): boolean {
  if (e.defaultPrevented || ctx.away || typesInto(e.target) || (e.repeat && !row.repeat) || (row.at && ctx.meter)) return false;
  const t = e.target as KeyTarget | null;
  return e.ctrlKey || e.metaKey || e.altKey || !t?.closest?.(OWN_KEYS);
}

/** The row a key press runs, or null: `matchKey` and then `keyMay`. */
export function routeKey(e: KeyLike, ctx: KeyContext): KeyRow | null {
  const row = matchKey(e);
  return row && keyMay(e, row, ctx) ? row : null;
}

/** Whether the visitor's platform writes Mod as ⌘ (`navigator.platform` or `userAgentData.platform`). */
export const isMacPlatform = (platform: string | undefined): boolean => /mac|iphone|ipad|ipod/i.test(platform ?? '');

/** A key as the visitor reads it: "Ctrl+Shift+Z", or on a Mac "⇧⌘Z" (Alt ⌥, Shift ⇧, Mod ⌘). */
export function keyText(key: string, mac: boolean): string {
  if (!mac) return key.replace('Mod+', 'Ctrl+');
  const m = /^((?:Mod\+|Shift\+|Alt\+)*)(.+)$/.exec(key)!;
  const has = (k: string) => m[1].includes(k);
  return (has('Alt') ? '⌥' : '') + (has('Shift') ? '⇧' : '') + (has('Mod') ? '⌘' : '') + m[2];
}

/** The keys of a row a press runs, as a tooltip and the sheet show them: "V", "Ctrl+Shift+Z / Ctrl+Y". */
export function keyHint(id: RunKeyId, mac = false): string {
  return (keyRows().find((r) => r.id === id)?.keys ?? []).map((k) => keyText(k, mac)).join(' / ');
}
