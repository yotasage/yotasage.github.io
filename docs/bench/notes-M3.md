# Instrument control, step M3: the combined file (engine)

Step M3 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3, built on branch `bench` on 2026-12-16 (D20, D61, D73, D78,
D79). Engine only: no page change, nothing sent to any instrument (M3 sends no line at all), no browser run (M6a
does the page). The API is in [modules.md](modules.md) (`combine.ts`, `names.ts`, `store.ts`) and
[modules-worker.md](modules-worker.md) (`combine`, `worker/combine.ts`, `CombineReply`, busy `combine`).

## What was built

- **`lib/bench/log/combine.ts` (pure).** `combineFiles(sources, options)` reads data files of every reading (the
  HMC format and plain CSV, of meters and supplies, as the tool writes them) and writes one plain CSV (D71's shape:
  `#` lines, a names line with units, the local ISO time with offset and ms, CR LF) with a row every 0.2, 0.5, 1, 2,
  5, 10 or 60 s of the PC clock, on whole multiples of the rate. A column per meter and quantity
  (`HMC8012 029970603 DCV [V]`, or the nickname: `Ref left DCV [V]`), four per supply (U1, I1, U2, I2). The `#` lines
  say the rule, and for each column its instrument (model, serial, nickname), its reading period and where that came
  from (`ADC rate Fast (a reading every 0.097 s)`, `polled every 1 s`) and its files.
- **The cell rule (D73, D61).** Each cell is the instrument's latest row at or before the tick, its field as sent
  (spaces trimmed), never interpolated. Blank when: that row is older than the larger of the rate and 1.5 times the
  instrument's reading period; the tick is after the last row of the row's file (until the next file's first row);
  the field is no number (a meter's `Overrange`/`Invalid` row, an off supply channel); before the instrument's first
  row. A row whose every cell is blank is not written.
- **Times.** An HMC file's rows: the header's date, the time of day, the header's `#UTC Offset` (constant in a file:
  the writer starts a new file when it changes), a day added when the time of day falls by more than 12 h (D40,
  D50; files a day apart and a file across midnight join as the INL & DNL analyser joins them). Plain CSV: its ISO
  time with offset. The time column is written in the worker's zone (`store.time.zone`).
- **Streaming.** Each track (a meter quantity or a supply) reads its files one after the other in 1 MiB slices of
  the Blob (`blob.slice().arrayBuffer()`); rows are parsed in bytes, the latest row's fields copied into 40 bytes a
  column; the output goes out in 256 kB pieces. What is held at once: 1 MiB a track and the output piece. The work
  gives the event loop back every 15 ms of real time (a macrotask) and reports its progress then, in input rows.
  Ticks where nothing stands are jumped over to the next row's tick (a night between two files costs nothing).
- **`lib/bench/worker/combine.ts`, command `combine { files: FileRef[], rateMs }` (PROTOCOL stays 4, additive,
  D79).** `Combiner.run` checks every file named before any is read, then creates `Combined_<yyyy-mm-dd>_<hhmmss>.csv`
  (the local time it was made; `-2` for a second one in that second) as a file of this session through
  `store.create`, so it is listed (`StoredFile.kind` `combined`, new), downloadable once released and copied to the
  folder like any other while one is set (K2's `toFolder`, nothing added). Answer `done.combined: CombineReply`.
  Busy `combine` (`key` null) with `done`/`total` input rows (the journal's row counts of the files). One at a time.
  A combine that fails or is stopped (shutdown) closes and deletes its half-made file. Client
  `combine(files, rateMs)`. `core.ts` is unchanged: `BenchTools` has one `case` and stops a combine in `end()`.
- **Names and kinds.** `combinedName(local, n)`, `isCombinedName(name)` in `names.ts`; `store.ts`'s `stored()` gives
  `kind: 'combined'` to such a name (also for one found on load).

## Choices made (proposed, for the owner to confirm)

1. **The last row of a file stands at its own time only.** A file ends with a stop, a reload, a power cycle, a new
   setting or an hour's gap, and the data file does not say when its log stopped; so a tick after its last row is
   blank until the next file's first row (D73's "across a stop or new file"). At 0.2 s this blanks at most one or two
   ticks at the end of each file. BL522: the events file's `file-closed` time would let it stand until then.
2. **A hole inside a file is bridged up to D73's bound.** The data file cannot tell missed polls from a lost link or
   a supply with every output off (D52 writes no rows then), so the rule is D73's literal one: a row stands while it
   is no older than the larger of the rate and 1.5 reading periods. At 0.2 to 1 s a hole of a few readings blanks
   at once; at 60 s a supply switched off shows its last values up to 60 s after. BL522 (read the events file).
3. **The reading period comes from each file's header:** a meter's ADC rate (Slow 200 ms, Medium 100 ms, Fast 97 ms,
   `adcPeriodMs`), a supply's poll interval (`#Logging Interval[s]`, `# Polled every … s`). A file without it is
   refused.
4. **Plain CSV of every reading is combined too** (the brief named HMC files; D73 says finished files and D71 makes
   plain CSV of every reading a choice, so refusing it would leave such a log out). Mean files are refused ("holds
   the mean over each 10 s: … pick the instrument's file of every reading"); BL523 for a mean per tick.
5. **A column per meter and quantity:** a meter whose files have different functions (DCV, then ACV) gets a column
   each, so no value stands under another unit. Columns: meters first, then supplies, each by serial.
6. **Labels:** the nickname (commas, quotes, brackets and semicolons become spaces, `Ref, left` → `Ref left`), with
   the serial added when two instruments share it; else `<model> <serial>`.
7. **No row where every cell is blank**, so files a day apart (or a night with nothing logging) are a jump in the
   time column, not tens of thousands of empty rows.
8. **Rows out of order:** a row earlier than the row before it of the same instrument is skipped and counted
   (`skipped`; never seen in the tool's own files, whose rows never go back); two files of one instrument whose times
   overlap are refused when found ("… overlap in time: combine them one at a time"), and the half-made file deleted.
9. **One combined file at a time;** at most 64 input files.
10. **The progress counts input rows** (D78 says rows): the journal's row count of each file is known before a byte
    is read, while the output's row count is not.
11. **A combined file is not an input,** and not combined again.

## Tests (5 new; bench unit tests 189 → 194)

- `log/combine.test.ts` (3): two simulated meters (SLOW and FAST) and two supplies (one with CH2 off) behind their
  drivers from 23:57:30, across midnight, M1 with a 25 s front-panel gap and a reload into a new file after
  midnight (the second file has the next day's date), S1 with every output off for 20 s: combined at 0.2 s, 1 s and
  60 s, every row and cell equal to a computation in the test from the readings the drivers gave (a binary search
  per instrument, its own last-of-file and bound checks; not from the files), M1 blank at every tick between its
  files, S2's CH2 always blank, the header's column lines, and the output read back by `parseDelimitedText` (times,
  names with units, NaN exactly at the blanks). By hand: an `Overrange` row blank, a step back skipped, a line that
  is no row skipped, midnight, plain CSV beside HMC; refusals (a mean file, every bad rate, no data file, no ADC rate,
  two overlapping files of one meter), and two files a day apart without rows for the night.
- `log/combinePerf.test.ts` (1): a 10-hour night from 19:00 (two meters at SLOW and FAST with over-range readings
  and a 10-minute hole, two supplies polled with jitter, one with CH2 off and a 70-minute hole that starts a new
  file): 612 750 input rows in 5 files (19.0 MiB) combined at 1 s (35 999 rows, every cell checked as above) and at
  0.2 s (179 999 rows, 21.2 MiB), within 5 s and 64 MB each, progress at least every second.
- `worker/combine.test.ts` (1): through the client on the simulated bench: refused while being written, a mean
  file, an events file, an unknown file, a bad rate, a file named twice, none; then a meter (HMC) and a supply
  (plain CSV) at 1 s: stored as `combined`, `ready`, its size and rows; the `combine` wait begun at 0 and ended at
  all input rows; every cell equal to the D73 rule applied to the inputs as `parseHmcLog`/`parseDelimitedText` give
  them; the nickname in the column; after a reload the files found on load combine into the new session and a
  combined file is refused as input.

## Results

- Bench unit tests: 194 of 194 on Node 26.8.1 and on Node 22.24.0; none failed in any run.
- The 10-hour night (owner's laptop, Node 26, the file alone): 169 ms at 1 s (3.6 M input rows/s), 246 ms at 0.2 s;
  inside the full bench run 0.74 s and 1.1 s (Node 26), 0.81 s and 1.24 s (Node 22). Peak growth of heap and array
  buffers 9–36 MB (garbage of the 1 MiB slices not yet collected included; the inputs are 19 MiB). The longest time
  between two progress reports: 16–67 ms. A one-off run of the same set over 24 hours (1 485 137 rows, 46.1 MiB):
  0.73 s at 1 s, 0.98 s at 0.2 s (52.1 MiB out), peak +30 MB; R0's bar (24 h of two meters in under 30 s) is met
  about 30 times over.
- `npm run typecheck` passes; `npm run check:repo` 9 of 9; `npm run build:export` passes (71 routes).
- Sizes: `combine.ts` 27 386 B, `worker/combine.ts` 7 004 B, `protocol.ts` 23 171 B, `core.ts` unchanged (31 735 B);
  no file over 36 kB grew.

## For M6a (the page)

- **Command:** `client.combine(files: FileRef[] { session, id }, rateMs): Promise<CombineReply>`; rates from
  `COMBINE_RATES_MS` (0.2, 0.5, 1, 2, 5, 10, 60 s), default `COMBINE_DEFAULT_MS` (1 s), at most `COMBINE_MAX_FILES`
  (64), all from `lib/bench/log/combine.ts` (pure, safe for the page). Offer as choices the `FileView`s with
  `kind === 'data'`, `state` `ready` or `interrupted`, whose `dataKind(name).avgS === 0` (every reading); others
  can be shown greyed with the reason (`combineNameRefusal(name)` of `worker/combine.ts` is pure too, but in a worker
  file: copy the rule or move it if the page needs it). A rejection's message is English, as every worker message.
- **The result:** a `FileView` of this session with `kind: 'combined'` (new: the file lists must show it, Download
  as any file; it goes to the folder by itself while one is set; Delete as any file). `CombineReply` has `rows`,
  `columns`, `first`/`last` (Unix ms; null and 0 rows when nothing stood at any tick, which deserves a sentence),
  `skipped` (0 in the tool's own files).
- **The wait:** busy `combine`, `key` null, `done`/`total` input rows; show after 150 ms with time left from the rate
  so far. A night of four instruments takes about a second, so the wait is often never seen.
- **Words (EN and NB):** "Combine files", the rate choice, the rule in one or two sentences (each cell is the latest
  reading at or before the row's time, blank when it is older than the rate or 1.5 readings, after a file ends, for
  an off channel), the refusals, and the honest note's line that the combined file is checked on simulated
  instruments and hand-made files only.
- **Deleting an input while it is being combined** makes the combine fail (its Blob can no longer be read) and the
  half-made file is deleted; the page may disable Delete of the picked files while the `combine` wait runs.
