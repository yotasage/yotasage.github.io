/**
 * The serial monitor's key map (S6d2, ux.md "Keys", D320): every key the page has, by group, after the plotter's
 * lib/plotter/keys.ts. The key map dialog (components/Serial/KeyMap.tsx) lists this one table, so a key added to a
 * handler is added here as well. Where the keys are handled:
 * - page: components/Serial/useReading.ts (Ctrl+F, Ctrl+Shift+F, Ctrl+B, Alt+↓/↑, F1–F12, Ctrl+Z/Y), SerialTool.tsx
 *   (Ctrl+= / Ctrl+− / Ctrl+0, `?`), the site's command palette (Ctrl+K), StartScreen.tsx (Escape back to the terminal, W6
 *   D704; closing the terminal has no key: Ctrl+W and Ctrl+Shift+W are the browser's);
 * - terminal and select: components/Serial/terminalView.ts `onKey` (with lib/serial/view/select.ts `shiftMove`) and
 *   Terminal.tsx (Shift+F10, the menu key); a printable key moves to the send bar (SendBar.tsx `keyHook`);
 * - send: SendBar.tsx `onKey`; typing: SendBar.tsx `keyHook` with lib/serial/page/keys.ts `keyBytes`;
 * - bars: FindBar.tsx; editors: LoggerEditor.tsx, ReadingInspector.tsx (Escape), PortInspector.tsx (number fields),
 *   TermMenu.tsx (menus), MacroRow.tsx (right-click).
 *
 * Key names as the plotter writes them: modifiers in the order Ctrl, Shift, Alt; arrows as ↑ ↓ ← →; a printed
 * character as typed ("?"). They are the keys' own names, the same in English and Norwegian, except the few written as
 * an i18n key (`serialKeys.space`, `serialKeys.menuKey`, `serialKeys.rightClick`; `keyName`).
 */

export type KeyGroup = 'page' | 'terminal' | 'select' | 'send' | 'typing' | 'bars' | 'editors';

export interface KeyEntry {
  id: string;
  /** The keys, each a way to do it (shown as "a / b"). */
  keys: readonly string[];
  /** i18n key of the action's words (lib/ui/i18n/serialKeys.ts). */
  label: string;
  group: KeyGroup;
}

/** The groups in the dialog's order, each with its title's i18n key. */
export const KEY_GROUPS: readonly (readonly [KeyGroup, string])[] = [
  ['page', 'serialKeys.g.page'],
  ['terminal', 'serialKeys.g.terminal'],
  ['select', 'serialKeys.g.select'],
  ['send', 'serialKeys.g.send'],
  ['typing', 'serialKeys.g.typing'],
  ['bars', 'serialKeys.g.bars'],
  ['editors', 'serialKeys.g.editors'],
];

const k = (id: string, group: KeyGroup, keys: readonly string[], label = id): KeyEntry => ({ id: `${group}.${id}`, keys, label: `serialKeys.k.${label}`, group });

export const KEY_TABLE: readonly KeyEntry[] = [
  k('map', 'page', ['?']),
  k('find', 'page', ['Ctrl+F']),
  k('filter', 'page', ['Ctrl+Shift+F']),
  k('mark', 'page', ['Ctrl+B']),
  k('markNext', 'page', ['Alt+↓', 'Alt+↑']),
  k('macro', 'page', ['F1–F12']),
  k('undo', 'page', ['Ctrl+Z']),
  k('redo', 'page', ['Ctrl+Y', 'Ctrl+Shift+Z']),
  k('bigger', 'page', ['Ctrl+=', 'Ctrl+−']),
  k('size0', 'page', ['Ctrl+0']),
  k('palette', 'page', ['Ctrl+K']),
  k('startBack', 'page', ['Esc']),
  k('meterBack', 'page', ['Esc']),

  k('follow', 'terminal', ['End']),
  k('top', 'terminal', ['Home']),
  k('page', 'terminal', ['PgUp', 'PgDn']),
  k('line', 'terminal', ['↑', '↓']),
  k('freeze', 'terminal', ['serialKeys.space']),
  k('menu', 'terminal', ['Shift+F10', 'serialKeys.menuKey']),
  k('other', 'terminal', ['a–z, 0–9…']),

  k('selChar', 'select', ['Shift+← → ↑ ↓']),
  k('selLine', 'select', ['Shift+Home', 'Shift+End']),
  k('selPage', 'select', ['Shift+PgUp', 'Shift+PgDn']),
  k('selWord', 'select', ['Ctrl+Shift+←', 'Ctrl+Shift+→']),
  k('selDoc', 'select', ['Ctrl+Shift+Home', 'Ctrl+Shift+End']),
  k('selAll', 'select', ['Ctrl+A']),
  k('copy', 'select', ['Ctrl+C']),
  k('selClear', 'select', ['Esc']),

  k('send', 'send', ['Enter']),
  k('sendRaw', 'send', ['Ctrl+Enter']),
  k('history', 'send', ['↑', '↓']),
  k('search', 'send', ['Ctrl+R']),
  k('take', 'send', ['Enter', 'Tab', '→']),
  k('back', 'send', ['Esc']),

  k('typeKeys', 'typing', ['a–z, Enter, ↑ ↓ ← →…']),
  k('typeCtrl', 'typing', ['Ctrl+A–Z']),
  k('typeCopy', 'typing', ['Ctrl+Shift+C', 'Ctrl+Shift+V']),
  k('typeOff', 'typing', ['Ctrl+]']),

  k('findNext', 'bars', ['Enter', 'Shift+Enter']),
  k('barClose', 'bars', ['Esc']),

  k('close', 'editors', ['Esc']),
  k('field', 'editors', ['Enter', 'Esc']),
  k('menuMove', 'editors', ['↑', '↓', 'Home', 'End']),
  k('macroEdit', 'editors', ['serialKeys.rightClick']),
];

export { opensKeyMap } from './keyMapKey';

/** A key's name as shown: the i18n key's words for the few written that way, else the key as written. */
export function keyName(key: string, t: (k: string) => string): string {
  return key.startsWith('serialKeys.') ? t(key) : key;
}
