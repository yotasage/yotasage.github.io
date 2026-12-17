# Step C2: the run bar and the warnings

Plan: [ui-combine.md](ui-combine.md). Module map: [modules-redesign.md](modules-redesign.md) ("The frame", "Styles").

## What changed

- **The run bar is arranged as Gemini's** (`SessionBar.tsx`, `.run*` in `BenchFrame.module.css`), in Fable's tokens,
  icons, chips and `Popover`:
  - At the left: the state ("Logging for" and the time, 1.25 rem mono, or "Not logging").
  - After a thin rule, the facts: "5.32 kB written · 4 of 4 logging". While nothing logs this is Fable's "4 of 4 connected".
  - Then what needs a look: `run-warnings` ("N new warnings"), `run-hidden` and `run-dropped`.
  - Pushed to the right: the run's tools `run-stop`, `run-note` and `run-about`. Their panels line up with the chip's
    right edge.
  - After a rule: Start all with its size tag, and Stop all.
  - While logging, the bar's left is tinted green (Gemini's gradient, `--bn-go-soft`) above Fable's green line.
  - The long-run question still takes the bar. It hides the facts, the warnings, the tools and Start all.
  - The bar is 52 px (`--bn-run`, was 56).
- **Kept from Fable:** every id and `data-*` hook, the words (`bench.run.*`; Gemini's "Auto-stop" and "Nothing is
  being logged." were not taken), the buttons' looks (`btnGo`, `btnStop`) and the phone's `LogStrip`.
- **A phone (390 px):** the first line holds the state and whichever of Start all or Stop all can be pressed. The
  second line holds the warnings and the tools; the tools scroll sideways (positioned, chips whole, no ellipsis). The
  bar is 121 px high.
- **Left out of Gemini's bar:**
  - its Simulated chip: Fable's `sim-note` tag stays in the Instruments view's bar.
  - its Read-only note: it is in the top bar.
  - its notice strips under the bar: hidden and dropped stay chips, as the brief asks.
- **Warnings:** Fable already does what Opus shows, so nothing changed:
  - the "N new warnings" chip in the run bar;
  - the amber count on the Diagnostics tab, which also reads on the 60 px folded rail (corner badge);
  - in the Diagnostics view, warning rows newer than the instrument's acknowledge mark are tinted amber with a left
    bar and a "NEW" tag (`row[data-new]`, `newTag`).
  - "New" is the page's unacknowledged count (`diag.unseen` and `seq > acked`). Nothing changed in `lib/bench`.

## Measured (Node 22, dev server on 3061, `#sim`)

| Window | Rail | Run bar | Cards | Document |
| --- | --- | --- | --- | --- |
| 1366×768 | 60 px | 52 px | four in a row, top 148 px | 1366×768, nothing scrolls (idle, logging, with warnings) |
| 1920×1080 | 200 px | 52 px | four in a row | 1920×1080 |
| 390×844 | none | 121 px | | 390 px wide |

- The bar's parts are separated by wide gaps at both widths. At 1366, while logging with warnings, the left group ends
  at 655 px and the tools start at 909 px.
- Looked at in light, dark and high contrast: idle, logging, with new warnings, and the Diagnostics view with two new
  rows (faked through the harness's message hook, as x5 does).

## Checks

- `check.mjs`: **160 of 160**.
- `--serial`: **14 of 14**.
- No harness check needed changing, so there are no new rows in `scripts/harness/bench/ui/notes-redesign.md`.
- typecheck passes.
- check:repo passes (9 checks).
- Bench unit tests: 34 files, **233 of 233** on Node 22.24.0.
- build:export passes (71 HTML routes).

## For the owner / later steps

- The "new" tag is Fable's (solid amber, upper case), not Opus's (outlined, lower case). It does the same job.
- On a phone the run bar is two lines. With many alerts, the alerts take the room first and the tools' row scrolls.
- C5's OG image will show the new bar.
