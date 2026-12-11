# Serial monitor: notes from S6d2 (the key map, colour rules and macros in the Inspector, the status line; 2026-12-09)

Fixes findings 5 and 6 of [notes-S6r.md](notes-S6r.md) and the status line S6c2 saw as "closed · 0 lines" on a live
port at 1024 px ([notes-S6c2.md](notes-S6c2.md), "Seen on the way"). S6d1 worked beside it on wrapping and the hidden
lines bar (`terminalView.ts`, `terminalRows.ts`, `lib/serial/view/`), which this step did not touch. Decisions
D320–D325 (D326–D329 unused).

## Findings

| # | Fix | Evidence (area: row) |
|---|---|---|
| 5 | **The key map** (D320–D322). One table, `lib/serial/page/keyMap.ts` (`KEY_GROUPS`, `KEY_TABLE`: 42 keys in 7 groups, from useReading.ts, SerialTool.tsx, terminalView.ts with select.ts's `shiftMove`, Terminal.tsx, SendBar.tsx with keys.ts's `keyBytes`, FindBar.tsx, the editors, TermMenu.tsx and MacroRow.tsx; `keyName`, `opensKeyMap`; test `keyMap.test.ts`), listed by `components/Serial/KeyMap.tsx`, the plotter's ShortcutsModal in the serial studio's look (`styles/SerialKeys.module.css`, the plotter's `useDialogFocus`), a part loaded on first use and on idle (lazy.tsx, its wait floating under the title bar after 150 ms). `?` opens it when the focus takes no typed text and is not in the terminal with Type in terminal on (`useKeyMap.ts`, a capture listener on the window, so the terminal never moves that `?` to the send bar); `?` again, Escape, × or a click outside close it and the focus goes back where it was; while it is open the page's keys wait. The title bar's Keys button (`IconKeys`, `aria-keyshortcuts="?"`, `aria-expanded`) opens it too; below 768 px the button gives way as the command palette does. Words in `lib/ui/i18n/serialKeys.ts` / `serialKeysNb.ts`, registered by the key map's part through `lib/ui/i18nRegister/serialKeys.ts` (English when it loads, Norwegian through `registerI18nNbLoader` when chosen), so neither they nor the table weigh on the first load; the button's title and the wait are `serial.shell.keys`, `serial.shell.keysLoading` in serial.ts. `opensKeyMap` is in `keyMapKey.ts` for the same reason. Space, the menu key and Right-click are words; the other key names are the keys' own. | keys: "? in the terminal opens the key map …", "the title bar's Keys opens it …", "? in the send bar types "?"; in Type in terminal it goes to the device …", "the key map: text ≥ 4.5:1 and a ≥ 2 px focus ring ≥ 3:1 … in Light, Dark and High Contrast" (text 6.74 / 6.62 / 17.18; rings 6.3 / 5.9 / 16.6), "in Norwegian the key map says "Taster" …" |
| 6 | **Colour rules and macros live in the Inspector** (D323, D325). `components/Serial/InspectorFrame.tsx` gives both the Inspector's anatomy (dot, title · kind, ×; the rail while the Inspector is hidden), Escape from anywhere on the page as the logger editor's (D289), the focus into the section when it opens and back to the opener when it closes. `RulesInspector.tsx` is Inspector › Colour rules (moved from ReadingPops.tsx's `ColourRules`; each rule a card: on, text, Aa, `.*` / line or match, text or background / its colour, ↑, ×). `MacroEditor.tsx` is now Inspector › Macro (same fields, no Popover; the name field takes the focus). The toolbar's Colours (no ▾: it is no menu now) opens and closes Inspector › Colour rules (`aria-expanded`, pressed while shown; a hidden Inspector is shown again); the macro row's `+` and a right-click (a long press) open Inspector › Macro, the macro edited marked `data-editing`. `ColoursPop` and the macro popover are gone, so no control has two homes. In `useReading.ts`: `rulesOpen`/`setRulesOpen`, `setMacroEdit` (the two take turns), `inspectTick` (each opening shows a hidden Inspector). SerialTool.tsx picks the Inspector: colour rules, a macro, a tile, the logger editor, the port; a tile or a logger opened later closes the rules and the macro; a macro closes when another port is shown. Undo is the hub's as before (a text typed right after "+ Rule" joins the add, D134). The phone's Inspector sheet shows both. | keys: "Colours opens Inspector › Colour rules (one home) …", "the macro row's + and right-click open Inspector › Macro …", "390 px: Colours and the macro row's + open the Inspector's sheet …"; rules (all rows, now through the Inspector); send: "a new macro on F6; Ctrl+Z takes it back", "send on connect …" |
| S6c2's status line | **Cause:** the status line read the mirror when it was handed over, before the port's first batch ("closed · 0 lines · 0 lines/s"), and then only on its 500 ms tick, which runs late while the page is busy starting (chunks, the idle preload of the parts, other sessions' builds). Measured with the old code at 1024 px (3 runs): the chip said "closed" for 440–600 ms after the port opened. **Fix** (D324): `SerialStatusLine.tsx` takes `state` (`states[active]`, from the client's 'state' events) and reads the mirror at once when it changes; the rate's samples are kept across it. Now the chip says "open" in the same read as the mirror (0 ms after it, both runs). | keys: "1024 px, opened at 1024: the status line says "open" within 300 ms of the port opening and the lines kept", "1024 px, opened at 1440, then 1024 (S6c2 steps) …" |

## Files

- New: `lib/serial/page/keyMap.ts`, `keyMapKey.ts` and `keyMap.test.ts`; `components/Serial/KeyMap.tsx`, `useKeyMap.ts`,
  `InspectorFrame.tsx`, `RulesInspector.tsx`; `styles/SerialKeys.module.css`, `styles/SerialInspect.module.css`;
  `lib/ui/i18n/serialKeys.ts`, `serialKeysNb.ts` (in `lib/ui/translations.ts` for the keys' types, registered by
  `lib/ui/i18nRegister/serialKeys.ts`, which KeyMap.tsx imports); `scripts/harness/serial/ui-keys.mjs` (area `keys`).
- Changed: `MacroEditor.tsx` (Inspector › Macro), `MacroRow.tsx` (no popover), `ReadingTools.tsx` (Colours toggles the
  Inspector section; `rulesShown`), `ReadingPops.tsx` (Marks only), `lazy.tsx` (`MacroEditor`, `RulesInspector`,
  `KeyMap` with their waits; `ColoursPop` removed), `useReading.ts` (`rulesOpen`, `setRulesOpen`, `inspectTick`),
  `SerialTool.tsx` (the Inspector's choice, the key map, `state` to the status line), `SerialTitleBar.tsx` (`keys`
  prop), `SerialStatusLine.tsx` (`state`), `icons.tsx` (`IconKeys`); `styles/SerialPhone.module.css` (Keys gives way
  below 768 px); words in `serialSend.ts`/`Nb` (`rules.kind`, `rules.close`, `macro.kind`, `macro.close`,
  `tb.coloursTitle`), `serialPhone.ts`/`Nb` (`loading.rules`, `loading.macro`, `noInspector`), `serial.ts`/`Nb`
  (two lines after `serial.shell.examplesTitle`: `serial.shell.keys`, `serial.shell.keysLoading`); harness `ui.mjs` (area `keys`),
  `ui-rules.mjs` and `ui-send.mjs` (they wait for the sections in `#serial-right-pane`).
- Not touched: `terminalView.ts`, `terminalRows.ts`, `lib/serial/view/` (S6d1's), `SerialToolbar.tsx`,
  `lib/ui/i18nRegister/serial.ts` (left as it was).

## Results

- `npm run verify`: **rc=0** (both typechecks, 1051 unit tests pass of 1054 with 3 skipped, check:repo with the EN/NB
  parity and the 40 kB budget, build:export of 69 routes). `next build` rewrote AGENTS.md; restored with
  `git checkout -- AGENTS.md`.
- `npm run ui` areas rules, send, connect, phone and keys: **82 of 82 rows PASS** (`.local/s6d2-ui2.log`; keys alone
  again after the last change, 14 of 14). Area bjs **FAILS: B-JS 123.9 kB** (budget 120). This step's share is small: it
  first measured 125.3 kB with the key map's words and table on the first load, then moved both into the key map's part
  (now about 1 kB of its own: `useKeyMap`, `keyMapKey`, the Keys button, the Inspector's choice, three `dynamic` parts).
  The rest came with S6c1, S6c2 and S6d1 after a99c88a8's 111.9 kB; the coordinator should decide where to win it back.
- Screenshots in `.local/serial-shots/`: `keys-1440-{light,dark,hc,nb}.png`, `keys-rules-1440.png`,
  `keys-macro-1440.png`, `keys-rules-phone.png`, `keys-macro-phone.png`, `keys-status-1024-{fresh,resized}.png`.

## For the coordinator to merge

### modules-page.md

- New section "Key map and the Inspector's reading sections (S6d2)":
  - `lib/serial/page/keyMap.ts` (`KeyGroup`, `KeyEntry`, `KEY_GROUPS`, `KEY_TABLE`, `keyName`, `opensKeyMap`; test
    `keyMap.test.ts`): every key of the page, the one list the key map shows (D320). `components/Serial/KeyMap.tsx` (the
    dialog, lazy part `KeyMap`; `styles/SerialKeys.module.css`; the plotter's `useDialogFocus`), `useKeyMap.ts`
    (`useKeyMap(typingTerminal)` → `{ open, show, close }`, `takesText(el)`; `?` on the window's capture phase, D321).
    `SerialTitleBar.tsx` takes `keys: { open, onOpen }` (the Keys button, `serial-keys-button`). Words
    `lib/ui/i18n/serialKeys.ts` + `serialKeysNb.ts`, registered by `lib/ui/i18nRegister/serialKeys.ts`, imported by
    KeyMap.tsx (the part); `keyMapKey.ts` holds
    `opensKeyMap` apart from the table, for the first load.
  - `InspectorFrame.tsx` (head, ×, rail, Escape, focus in and back; D323), `RulesInspector.tsx` (Inspector › Colour
    rules, lazy part `RulesInspector`, `serial-rules`), `MacroEditor.tsx` (Inspector › Macro, lazy part `MacroEditor`,
    `serial-macro-editor`); `styles/SerialInspect.module.css`. `useReading.ts` returns `rulesOpen`, `setRulesOpen`,
    `inspectTick`; `ReadingTools.tsx` takes `rulesShown`; SerialTool.tsx's Inspector order: colour rules, macro, tile,
    logger editor, port.
  - `SerialStatusLine.tsx` takes `state` (D324).
  - Harness: `ui-keys.mjs` (area `keys`).
- In the S5b line (line 42): "`ReadingTools.tsx` (toolbar group, colour rules editor, bookmarks)" → "(toolbar group:
  find, filter, Colours, Marks ▾, undo)"; "`MacroRow.tsx` (macros, editor, repeat …)" → "(macros, repeat …; the editor
  is Inspector › Macro since S6d2)".
- In S5d1's lazy list (lines 90–93): `ColoursPop` is gone (ReadingPops.tsx holds `MarksPop` only); add
  `RulesInspector` and `KeyMap`.

### decisions-build-4.md

| D320 | **The key map:** one table of every key (`lib/serial/page/keyMap.ts`, 7 groups) listed by a dialog after the plotter's shortcut sheet, loaded on first use; opened by `?` and by a Keys button in the title bar; Escape, ×, `?` or a click outside close it, the focus back where it was; words in their own pair (serialKeys), registered by the map's part so the first load carries neither them nor the table | Chosen 2026-12-09 (S6d2) | ux.md "Keys", design.md's title bar "help"; S6r finding 5 |
| D321 | **When `?` opens it:** not with Ctrl, ⌘ or Alt, not in a field that takes typed text (text inputs, textarea, select, contenteditable; a checkbox or a button does not count), not in the terminal while Type in terminal sends its keys; heard on the window's capture phase so the terminal does not move the `?` to the send bar; while the map is open the page's other keys (F-keys' macros, Ctrl+F …) wait | Chosen 2026-12-09 (S6d2) | ux.md "Keys": typing anywhere else focuses the send bar, so `?` is taken before that |
| D322 | **Below 768 px the Keys button gives way** as the command palette does (D302's one-row title bar); a keyboard's `?` still opens the map, shown there as one column from the bottom | Chosen 2026-12-09 (S6d2) | the 390 px title bar has no room; a phone seldom has a keyboard |
| D323 | **Colour rules and macros in the Inspector, their one home:** Inspector › Colour rules (opened and closed by the toolbar's Colours, no longer a ▾ popover) and Inspector › Macro (opened by the macro row's `+` and a right-click); both on a shared frame with ×, Escape from anywhere (D289), the focus in and back to the opener; the two take turns; a tile or a logger opened later takes the Inspector; a macro closes when another port is shown; the Inspector's order is rules, macro, tile, logger, port. The port Inspector stays what shows with nothing selected (design.md's "Colour rules (no selection)" reads here as "opened from Colours"), so the port's settings keep their place | Chosen 2026-12-09 (S6d2) | design.md "One home per control"; S6r finding 6; notes-S5b "move … there when it can" |
| D324 | **The status line reads the mirror at once when the source's state changes,** besides its 500 ms tick; the rate's samples are kept across it | Chosen 2026-12-09 (S6d2) | S6c2 saw "closed · 0 lines" on a live port: the first read came before the first batch and the next tick ran late while the page started; measured 440–600 ms of "closed" with the old code |
| D325 | **A colour rule in the Inspector is a card:** on, text, Aa, `.*` on the first row; line or match and text or background on the next; its colour, ↑ and × after, wrapping in 280–400 px | Chosen 2026-12-09 (S6d2) | S6r finding 6 (the popover's row wrapped its × alone) |

### plan.md

- S6d2 done: S6r findings 5 (the key map: `?` and Keys) and 6 (colour rules and macros in the Inspector), and the
  status line's "closed · 0 lines" on a live port (D320–D325), notes-S6d2.md.

### design.md / ux.md (if the coordinator keeps them in step)

- design.md "The shell" toolbar: `[Colours ▾]` → `[Colours]` (it opens Inspector › Colour rules); title bar "help" is
  the Keys button (D320). "One home per control": Colour rules' shortcut is "Colours on the toolbar opens it".
