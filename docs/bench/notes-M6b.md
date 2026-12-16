# Instrument control, step M6b: the page for the files on a meter

Step M6b of phases B1b–B2 ([notes-B1b-B2-R0.md](notes-B1b-B2-R0.md), "M6a / M6b"): the page for M5's files on a
meter (D76, D77, D78) and BL527 in the worker. Built and checked on the simulated bench (`#sim-ownlog`) and the fake
Web Serial (`--serial`) only; no file query has been sent to a real meter.

## What was built

- **The worker refuses what would reach a meter during a read (BL527).** `BenchTools.guard(cmd)` (tools.ts), called
  by one line of `core.ts` before its own commands, refuses `log { on: true }` naming a meter whose files are listed
  or read (and Start all while any is), `panel` (Pause reading and Resume) and `disconnect` of it (and Disconnect all
  while any is) with "The files of <key> are being listed or read: wait for that, or cancel the read (it ends once
  the meter has finished sending)." Nothing is sent; Stop is never refused (a meter the tool logs is never read).
  `InstrumentView.files` is true meanwhile and `loggable` false; `BusyView.cancelling` marks a cancelled read.
  core.ts grew by 42 bytes (31 978).
- **Files on the meter** (`components/Bench/MeterFiles.tsx`, `bench-meterfiles`) on an HMC8012's card back (after
  the console) and in the bench view's details: **List its USB stick**, **List its internal memory** (with a tooltip
  that the meter takes a few seconds), the list ("Files on its USB stick: 3, listed at 14:02:31.") with each file's
  rows as the meter said them and "≈ 300.4 kB · about 13 s to read" estimated from them (only rows when the meter
  gave no number: "rows not known"), **Read to this computer**, then "Reading A1.CSV." with **Cancel**; the result
  "A1.CSV is saved as A1.CSV: 300.4 kB, 12 519 lines, read at 30.7 kB/s. It is in Files below as a stick file." with
  **Download**, or "Cancelled: nothing of A1.CSV was kept.", or the failure and every refusal in words (`whyOf`).
  The list, the read and the result are page memory for the visit (`lib/bench/view/stick.ts`), so turning the card
  or opening the details keeps them, and a read that ends while the front shows is said on the back.
- **The wait** (`Busy.tsx`): "Reading a file from the meter… 116.3 kB of about 300.5 kB · 3 s so far · 37.7 kB/s ·
  about 5 s left" with a progress bar, after 150 ms wherever it is drawn (the card's head while the front shows, the
  section while the back shows, the bench view's front); after Cancel "Cancelled: waiting for the meter to finish
  sending…" and the section: "Nothing of it will be kept. The meter goes on sending to the end of the file (up to
  about 100 s for 3 MB), and the tool sends it nothing until it is done."
- **What waits**: the card's and the front's Pause reading and Disconnect are off with "Its files are being read: this
  waits until that is done." (Start is off by `loggable`); the front's link key says the same; the section says "Until
  it is done, its readings pause, and its Start logging, Pause reading and Disconnect wait."; Start all and Disconnect
  all are refused by the worker, said in words in the page's action line (now put into words through `whyText`).
- **A supply** (D77): "Files on the supply · This tool does not read a supply’s files. Read its stick on a computer,
  or put it in a meter." No buttons.
- **Files** lists the result as "Stick file of HMC8012 SIM0001" with Download, Save to the folder (when a folder is
  set) and Delete as any other file. The INL & DNL analyser link stays the section's hint (as for every file).
- The honest note: "Reading the files on a meter’s USB stick or memory is so far checked on simulated meters only."
  howto.md has "Files on the meter". Words in English and Bokmål (`lib/ui/i18n/benchB2.ts`).
- Tests: 4 unit tests (225 of 225 bench tests): `worker/stick.test.ts` "M6b (BL527)" (each of Start, Start of two,
  Start all, Pause reading, Resume, Disconnect, Disconnect all refused during a read of A2.CSV; the meter's next line
  after `DATA:DATA?` came only after the read and its 3 s of quiet; Stop not refused; all work after it) and "a
  cancelled read says so in its wait"; `view/stick.test.ts` (2: the words of a listed file, the memory and waits).

## Choices (proposed, for the owner to confirm)

1. **Start all and Disconnect all are refused as a whole** while any meter's files are read, with the reason, rather
   than starting or disconnecting the others and skipping that meter: the safer and simpler choice (a "Start all"
   run that silently leaves one meter out would be a forced surprise). The read takes at most about 100 s.
2. **The read buttons stay on while the tool logs the meter or its own log runs**; the worker refuses with the reason
   (D61: the page does not know the meter's own log is on until it asks). The List buttons are off only while the
   meter is not connected (left to its panel included) or a list or read runs on it.
3. **The time left is from the bytes' rate** and leaves out the 3 s of quiet the read waits at its end; "about" covers
   it. The total is the estimate refined from the rows (M5), said "of about".
4. **The list is page memory for the visit**, not kept across a reload; after a reconnect it is still shown, and a
   read of a name listed on the earlier link is refused in words ("list its files again first").
5. **"Open in the INL & DNL analyser"** is the Files section's existing hint and link, as for every other file; no
   button of its own (the analyser opens files the visitor picks; nothing is handed over between pages).
6. **A cancelled read's wait** carries `cancelling` from the worker, so every place that draws it (card head, front,
   section) says it waits for the meter, also after a reload.

## Checks

- `npm run typecheck`, `npm run check:repo` (9 of 9), bench unit tests 225 of 225 on Node 26.8.1 and Node 22.24.0.
- `npm run build:export` (71 routes), served on 3061: `check.mjs --m6b` passes mf1–mf8 with a1, a2 and a4 (11 of 11).
  Measured: the waits first shown 190–210 ms after the click; A1.CSV (300 439 bytes) read in about 13 s at 30.7 kB/s;
  Cancel at about 80 kB, the bytes going on to the file's end (300.4 kB) before "Cancelled"; dark contrast 7.5.
- The full `check.mjs` on the static export: **160 of 160** (the 152 before and mf1–mf8), no older check changed.
- `check.mjs --serial`: **14 of 14** (w1–w12, mf9, a4). mf9: B0.CSV (101 202 bytes) read in 6.6 s at 30.8 kB/s over
  the fake Web Serial, the download equal byte for byte to the fake meter's file; meter 2 received `DATA:LOG:STAT?`,
  `DATA:LIST? EXT`, `DATA:POIN? "B0.CSV",EXT`, `DATA:DATA? "B0.CSV",EXT` and its next line 6.4 s later (the read and
  its 3 s of quiet). Two harness fixes on the way: w12 now takes a line on the drivers' lists first and the gate's
  stick patterns only for meter 2 in the second tab (its first form flagged the `DATA:LOG:STAT?` that connect and the
  clocks already send); w10 waits 3 s instead of 1 s after the connect before comparing the fake's byte count with
  the lines pulled, as the clock measurement after a connect (M4, `SYST:TIME?` every 50 ms for up to 2.5 s) could put
  a line between the two (it failed once by one 11-byte `SYST:TIME?`, before any M6b line was sent). The download
  clicks wait 0.5 s after the result shows (the wait's line leaves and the layout moves; one run missed the button).

## For later

- A real meter: everything in [notes-M5.md](notes-M5.md) "Before first real use" still waits for the owner.
- The time left could add the read's quiet wait (3 s on the stick) once the real meter's gaps are measured.
