# l8 on A and B (2026-12-17)

Check l8 (`check-looks.mjs`: < 3 % of a core of script + layout + style per look over 10 s, four instruments
logging) passed in the full run on 969cd7c0 (Standard 2.15 %, Screen 2.42 %) and failed twice on 80bfaa2f/4154c42a
(4.78/4.15 % and 5.65/3.89 %) while the laptop was in use. Regression or load?

A = static export of 969cd7c0, B = of bench-ui-c7 (4154c42a: BL557's tolerance fields, BL558's compression table,
80bfaa2f's Reset fixes), served side by side and run in turn with the new `--looks` flag (a1, a2, l1–l8 alone),
Node 22, Edge; CPU load from `Win32_Processor.LoadPercentage` just before each run.

| Run | Build | Load | Standard | Screen | l8 |
| --- | --- | --- | --- | --- | --- |
| 1 | A | 53 % | 3.03 % | 2.06 % | fail |
| 2 | B | 15 % | 2.91 % | 2.31 % | pass |
| 3 | A | 4 % | 2.72 % | 1.92 % | pass |
| 4 | B | 13 % | 3.16 % | 2.46 % | fail |
| 5 | A | (not read) | 2.67 % | 3.01 % | fail |
| 6 | B | 52 % | 2.70 % | 2.49 % | pass |

Means: A 2.81 / 2.33 %, B 2.92 / 2.42 %; about 0.1 point apart against a spread of 0.4 (Standard) and 1.1 (Screen)
within A alone. Layouts 8.1–8.8/s and style recalcs 41–46/s in every run, A and B alike.

**Verdict: load, not a regression.** B costs the same as A. What the diff added runs only when a card's back or
Settings is open (the plan control's tolerance fields while "Only when it changes" is on; the compression table)
or in the worker, which l8 does not measure; `useCompressSync` keys its send on the policy's text. No fix.

Left as found: l8's 3 % has little margin even alone (2.7–3.0 % for Standard on both builds), so one busy
moment fails it; the full run measures it later in a page with many files (62–71 style recalcs/s against 41–46
here), so it starts nearer the line, and its 4–6 % were measured while the laptop was in use.
