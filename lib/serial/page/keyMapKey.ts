// The key that opens the serial monitor's key map (S6d2, D321), apart from the table (keyMap.ts) so the page's first load
// (components/Serial/useKeyMap.ts) does not carry the table, which comes with the key map's part.

/**
 * Whether `?` opens the key map (D321): the key is `?` without Ctrl, ⌘ or Alt, the focus is in no text field (input,
 * textarea, select, contenteditable) and not in the terminal while "Type in terminal" sends its keys.
 */
export function opensKeyMap(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; isComposing?: boolean }, focus: { field: boolean; typingTerminal: boolean }): boolean {
  return e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && !focus.field && !focus.typingTerminal;
}
