# Instrument control, step M6a: the page for the clocks and the combined file

Step M6a of phases B1b–B2 ([notes-B1b-B2-R0.md](notes-B1b-B2-R0.md), "M6a / M6b"): the page for M3's combined file
(D73) and M4's clocks, measured and set (D74, D75). Built and checked on the simulated bench (`#sim`, `#sim-ownlog`)
and the fake Web Serial (`--serial`) only; nothing was sent to a real instrument.

## What was built

- **Clocks** (`components/Bench/Clocks.tsx`, `ClocksSection`, `bench-clocks`): a section of its own between the
  instruments and the files. Each HMC8012 and HMC8042 with its clock as measured ("6.116 s behind this computer,
  ± 4 ms · measured 2 min ago", ticking every 15 s) or "Not measured yet." (D61: only what was measured), a refused
  or failed measurement in words, **Check clocks** (every connected one, queries only) and **Set clocks from this
  computer…**. The `clocks` wait after every connect (1–2.5 s, "Measuring the instruments’ clocks… 2 of 4") shows
  here after 150 ms. `ClockLine` (`bench-clock`) is the same line on a card's back and in the bench view's details,
  with **Check clock** for that instrument alone.
- **Set clocks from this computer** (`components/Bench/SetClocks.tsx`, a native modal `<dialog>` as the
  diagnostics view): the connected instruments with their offsets and a tick box, by `setChoice`
  (`lib/bench/view/clocks.ts`): a meter ticked only when its own log is known off; a meter whose own log runs
  unticked and not tickable, with "Its own log runs: setting its clock would make that log’s times jump. Stop that
  log at the meter first."; **a supply always unticked** with "The tool cannot tell whether this supply logs on its
  own (its Log is not read): tick it only if it does not." **Set the ticked clocks…** says in place exactly what is
  sent and to which instruments (`SYST:DATE`, `SYST:TIME` timed to a second, `*OPC?`, `SYST:ERR?`, `SYST:LOC`);
  **Set the clocks** calls `client.setClocks(keys, ticked supplies)`; then each one's result with its offset before
  and after, a refusal or failure in words and the error queue. It says it is checked on simulated instruments only.
- **Combine files** (`components/Bench/CombineFiles.tsx`, `bench-combine`, a section of its own after Files): each data
  file with a tick box (one that cannot be combined off with the reason: still being written, means, another model),
  the rate (0.2–60 s, 1 s by default), **Make a combined file** (`client.combine`), the `combine` wait after 150 ms
  in rows with time left, then "Made Combined_….csv: n rows and 7 columns, from … to …" (a file without rows said
  as such) with Download; the file is in the list as "Combined file" with Download, Save to the folder and Delete
  like any other. The picked files' Delete is off while it is made.
- **Words**: `bench.clock.*`, `bench.comb.*`, `bench.busy.combine`, `bench.busy.setting`, `bench.files.combined` and
  the honest note's `bench.note.m6a` in `lib/ui/i18n/benchB2.ts` (English and Bokmål); the worker's English reasons
  for both turned into words by `whyOf` (`lib/bench/view/console.ts`), an unknown one shown as the worker wrote it.
- **The simulated bench's switch** (asked for by the R0 notes): `SimBenchOptions.ownLog` and the page's test hash
  `#sim-ownlog` (`SimTest` `own-log`): the second meter's own log runs, so the worker's refusal is real.
- `Busy` takes a word key (`label`); `BenchTool` no longer shows the `clocks` and `combine` waits at the top of the
  page. howto.md has "Combine files" and "Clocks"; modules-page.md and modules-worker.md are updated.
- **Tests**: `lib/bench/view/clocks.test.ts` (5: the words of an offset and its age, the tick boxes, the files a
  combined file takes, every reason of the worker in words, every key with English and Bokmål words and the same
  values). The browser harness's z1–z8 (`scripts/harness/bench/ui/check-m6a.mjs`, `--m6a`). The harness README's
  table of checks, 45 kB, is split into `checks.md` and `checks-2.md` (no file over 36 kB grows).

## Choices made (proposed, for the owner to confirm)

1. **Where the clocks are**: a Clocks section of their own (all instruments at a glance, with the two buttons) plus
   a line on each card's back and in the details. The set dialog is opened from the section only.
2. **Offsets to the ms** ("6.116 s", "38 ms") rather than D74's example "6.1 s": the measurement is good to a few ms,
   and the set's after-values (a few ms) would read "0.0 s" otherwise.
3. **A meter whose own log runs cannot be ticked** (D75 lets the page show it as not settable; the worker would refuse
   it anyway after asking again). A meter whose own log was not read yet is unticked but can be ticked, with a
   sentence. Escape and a click beside the dialog are held while a set runs.
4. **The waits of the clocks and the combined file show in their own sections**, after 150 ms, not at the top of the
   page: the wait after every connect would otherwise push the page down for 1–2.5 s at each connect.
5. **Combine files is a section of its own** after Files (a first try inside the Files section put its file list
   among the file rows, which the harness and a screen reader count as files). **Its defaults**: this session's finished files of every reading ticked, earlier sessions' unticked (a
   visible default changed in place); files that cannot be combined listed off with the reason; events, combined and
   stick files not listed. The picks and the rate last for the visit (page state).
6. **No Cancel for a combined file**: the worker has none, and a night of four instruments takes about a second
   (BL538). The picked files cannot be deleted from the click until the worker answers.
7. **The result line has its own Download**, beside the file's line in the list.
8. **The harness's test form `#sim-ownlog`** (the second meter's own log runs), as `#sim-stream` and `#sim-idle`.

## Checks and results

- Typecheck and check:repo (9 of 9) pass; the bench unit tests pass on Node 26 (221 of 221: 216 + 5 new).
- `check.mjs --m6a` on the static export: z1–z8 and a1, a2, a4 pass. Measured: after connect the four offsets were
  within ±2–7 ms of the simulated ones; a set left meter 1 at −9 ms and supply 1 at −3 ms (within ±50 ms), supply 2
  and meter 2 unchanged; a combined file of a 12 s run at 1 s had 12 rows and 7 columns, every cell equal to the
  one computed in the harness from the instruments' own files (26 blank cells, channel 2 of supply 1 off).
- The full `check.mjs` on the static export (served on 3061): **152 of 152** (the 144 before and z1–z8), in about
  8 minutes. A first full run failed 7 older checks (b5, c1, e2, f3, g1, d7, p6): the combine list, then inside the
  Files section, added `li` rows that the harness reads as files; Combine files became a section of its own (choice
  5) and every check passed again without changing a check. The clocks' wait after every connect shows in the Clocks
  section, not at the top, so no older check moved.
- `check.mjs --serial` (fake Web Serial, the simulators compiled with `sim/rtc.ts` and `sim/files.ts`): **13 of 13**;
  the lines the fake devices received include the clock measurement's `SYST:TIME?` and `SYST:DATE?` after each
  connect, every one on the drivers' allow-lists.

## For M6b

- `FilesList` lists a `stick` file as "<model> <serial>"; M6b's "Files on the meter" can reuse `SetClocks`'
  dialog pattern or a block on the card's back as `ClockLine` is.
- `whyOf` has no rules for M5's stick refusals yet (they would show in the worker's English); add them with words.
- BL537: disable Start, Pause reading and Disconnect of a meter while its `stick` wait shows. The `stick` and
  `stick-list` waits have the meter as `key`, so `BenchTool`'s top line does not show them: show them on the card.
- The combine part takes any finished data file; a stick file (the meter's own format) is not offered (D73).
