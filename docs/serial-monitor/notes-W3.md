# Notes of step W3 (R43: several logs selected and deleted at once)

Feedback-3's R43: the Logs view's file browser lets several logs be selected at once, so several can be deleted
together. Built 2026-12-11 by the W3 step agent beside W1 and W2.

## What was built

- **Selecting** (LogsView.tsx, D670–D673): click (unchanged), Ctrl/Cmd-click, Shift-click, Ctrl+A, Shift+↑/↓,
  Ctrl+Space, Escape; a checkbox on every line (hover, focus, while several are selected, always on a phone); a day's
  or logger's box for all its logs; on a phone taps add once something is ticked.
- **Several selected** (LogSelection.tsx, D674, D677): count, size in all, the writing note, Delete N logs, Download,
  Save to folder, Clear selection; in the details' place, on a phone a bar under the list.
- **One question** (D675, D676): "Delete 3 logs?", the one-log rule extended, logs being written left out and named;
  deletes one after another, tabs close, the next file shows; no undo, as for one log.
- lib `page/logPick.ts` with `logPick.test.ts`; 25 words each in serialLogView.ts / serialLogViewNb.ts; styles in
  SerialLogView.module.css (tokens only); harness `ui-w3.mjs`.

## Checks

- `logPick.test.ts` on its own: 6 of 6 (range both ways and over folded groups, toggle, Ctrl+A and a group's box,
  the plan with a log being written left out and the kept-only count, dropping gone keys, the file shown after).
- `npm run verify`: passes (typecheck both configs, every unit test, check:repo with EN/NB parity, build:export).
- `scripts/harness/serial`: `npm run check` 172 rows, 169 PASS, 0 FAIL, 3 SKIP (the usual information rows).
- `UI_ONLY=logs,phone npm run ui`: 73 rows, 73 PASS, with the four new rows of `ui-w3.mjs` (three logs by click,
  Shift and Ctrl, one question, files gone, next shown; Ctrl+A, Delete asks for all, Escape keeps them, Escape clears,
  a day's box, Clear selection; a log being written left out and named in the question; 390 px boxes 34 px wide, a
  tap keeps the list, bar buttons 40 px, page 390 px wide). U3a's and U3b's rows (the tree's keys, Delete of one, the
  writing row that changes nothing else in the tree) pass unchanged.
- B-JS: 119.2 and 119.4 kB ≤ 120 on the two exports measured (both with W1's, W2's and W6's work in the same tree);
  W3's code and words are all in the Logs view's lazy part, so they add nothing to the first load.
- Found on the way: the shell stops Escape at its root while the Logs view is shown (D349), so React's `onKeyDown`
  never sees it; the tree's Escape is a native listener of its own. The delete question's close now runs before the
  focus effect, so the focus is back on the tree after Keep them.
- Screenshots looked at: `w3-logs-1440-three.png` (the panel, the day's "some" box), `w3-logs-390-three.png` (the
  bar under the list).

## What is left

- BL645 (one ZIP for several downloads), BL646 (howto and Guide words). Not looked at in Dark and High Contrast by a
  screenshot; the box uses tokens only (`--pl-line-strong`, `--pl-accent`, `--pl-on-accent`, `--pl-panel`).

## For the coordinator to merge

### Decisions (decisions-build-8.md)

| Id | Decision | Status | Why |
| --- | --- | --- | --- |
| D670 | **Selecting several logs:** a click previews one and ends a selection of several (unchanged); Ctrl/Cmd-click adds or takes away one, starting from the log shown; Shift-click selects the shown logs from the anchor (the last log clicked or Ctrl-clicked), Ctrl+Shift-click adds them; Ctrl+A every shown log; Shift+↑/↓ extends; Ctrl+Space toggles the focused log or a group's logs; Escape ends it (the log shown is the selection again); kept in module memory with D425's lifetime | Chosen 2026-12-11 (W3) | The file managers' and WAI-ARIA multi-select tree's conventions; single-log behaviour stays as it was |
| D671 | **A checkbox on every line, shown on a hover or focus, while several are selected, and always on a phone or a screen without hover;** a tick is membership of the selection of several only (the log shown alone is highlighted, not ticked); the box is a picture with its own click, the keys reach the same (D421) | Chosen 2026-12-11 (W3) | Always-on boxes clutter a compact tree at desktop width; Explorer's item check boxes work this way; a phone has no Ctrl or Shift |
| D672 | **Phone (< 768 px): once a log is ticked, a tap on a line adds or takes it away**; the selection is a bar under the list (count, size, Delete, Download, Save, Clear, 40 px) and the list stays shown | Chosen 2026-12-11 (W3) | What phones' file apps do in a selection; the details are another pane on a phone (D428) |
| D673 | **A day's or logger's checkbox (or Ctrl-click, Ctrl+Space on it) selects all its logs, folded or not**, a second click takes them away; three states; Shift ranges and Ctrl+A take shown logs only | Chosen 2026-12-11 (W3) | The group's line says how many logs it holds; "all shown" is what Ctrl+A means elsewhere |
| D674 | **Several selected take the details' place**: count, size in all, the writing note, Delete N logs, Download, Save to folder, Clear selection, a line on the keys; the reader's tabs stay mounted and come back as left | Chosen 2026-12-11 (W3) | The brief; reading state (D462) is not lost |
| D675 | **One question for several**: names the log when one is deleted, else "Delete N logs?" with the one-log rule extended (all kept only here: cannot be undone; all saved: only the copies go; mixed: both counts); logs being written are left out (as one log's Delete is off while it is written) and the question and the selection say so; Delete is off when every selected log is being written; no undo; the Delete key asks the same | Chosen 2026-12-11 (W3) | The brief; the one-log rules extended, no new kind of undo |
| D676 | **The deletes run one after another through the one-log path** (each tab closes, D461); a log that fails stays selected with its message on the status line; then the first file left after the first deleted shows (D424 extended); "Deleting: n of N done…" past 150 ms | Chosen 2026-12-11 (W3) | One code path for deleting; every wait is shown |
| D677 | **Download and Save to folder for several go one log after another** through the one-log actions, each its own wait; the first save asks for the folder inside the click and a refusal stops the rest; logs being written are skipped | Chosen 2026-12-11 (W3) | Cheap and exact; a ZIP of several is BL645 |

### Module map (modules-page.md, under "The Logs view")

- W3 (R43, D670–D677): `LogsView.tsx` gains the selection of several (`kept.sel`, `kept.anchor`; TreeRow's `check`
  and `onCheck`; the checkbox `serial-log-check` / `serial-logtree-check` with `data-state`; the section's
  `data-multi`; the question's `data-n` and `serial-logdel-writing`); `LogSelection.tsx` (the panel or the phone's bar
  `serial-logsel` with `serial-logsel-count`, `-size`, `-writing`, `-busy`, `-delete`, `-download`, `-save`, `-clear`).
- lib `page/logPick.ts` (`shownFiles`, `pickRange`, `pickToggle`, `groupFiles`, `groupState`, `pickGroup`, `pickPlan`,
  `PickPlan`, `pickKeep`, `afterRemoveAll`, `KEPT_ONLY`; test `logPick.test.ts`).
- Harness `ui-w3.mjs` (`w3Logs` in area logs, `w3Phone` in area phone; joined to the areas after `AREAS` in ui.mjs).

### Backlog (BL645–BL649)

| Id | What | Why left out |
| --- | --- | --- |
| BL645 | Download of several logs as one ZIP (fflate is already a dependency) instead of one download each | One download each was cheap and exact; browsers ask once to allow several downloads |
| BL646 | The visitors' howto.md and the Guide's logs chapter: selecting several logs (Ctrl, Shift, Ctrl+A, the checkboxes, the phone's taps) | The shared docs and the Guide are W1's and W7's in this feedback |
