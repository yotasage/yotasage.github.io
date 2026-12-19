# Debug log: keeping faults on long runs

The owner's question (2026-12-18): what happens when the debug log reaches its 200 MB cap, why it gets there so fast
with every category ticked and compression on, and how to keep what a fault left in the log on runs of days or weeks.
Two research agents looked at it the same day from the same brief, each on its own: Gemini 4 Neon (high) and Opus 5.5
(high). Their findings and the owner's answers are below; the decisions and steps are in [plan.md](plan.md)
("Keeping faults on long runs", G5–G11).

## How it is now (origin/main of 2026-12-18)

- `PartsSink` (`lib/debuglog/sink.ts`) writes numbered parts of a twentieth of the cap (10 MB) and, past the cap
  (`DEFAULT_CAP_BYTES`, 200 MB), deletes the oldest part but the first (header and environment). A `log dropped`
  line says how many bytes went; the chip shows what is kept.
- The cap counts **plain** bytes. "While written" compression (`lib/bench/worker/compress.ts`, BL558) gzips closed
  parts on disk every 5 minutes, but the sink is never told their stored size (BL560), so compression saves disk and
  keeps no more history.
- A fault in a deleted part is gone. Only part 1 and the newest ~190 MB stay.

## Where the bytes come from

| Source | Plain | Notes |
| --- | --- | --- |
| Every category but the SCPI trace | 0.1–0.2 MB/h (Gemini: 90 kB/h, 2.1 MB a day) | Lines a minute and events only; ~94 days to 200 MB plain |
| SCPI trace, R4 (4 meters, `notes-R4.md`) | **87 MB/h** measured | 981 MB written in 11 h; the cap dropped 9 hours |
| SCPI trace, synthetic (4 × 38 `FETC?`/s, Opus) | 82 MB/h | two lines per exchange, ~78 B a line |
| SCPI trace, 2 meters + 2 supplies at 40 Hz (Gemini) | 45 MB/h | ~161 B per poll (send ~63 B, reply ~98 B) |

- The trace is about 500 times the rest. The HMC8012 is polled 20–50 times a second (`lib/bench/drivers/hmc8012.ts`)
  so as to see each conversion, but its reading changes 5 times a second: **about 87 % of the replies repeat the one
  before**.
- gzip of this text: 15–17:1 in Node on synthetic lines, 7.7:1 measured on BL552's simulated debug lines, 11:1 when
  every reply changes. Counted as stored bytes, 200 MB holds about 1–3 days of the full trace.
- gzip is cheap: 139 MB/s in Node; in the worker about 2.3 s per 21 MB in slices (BL552), about 10 s an hour at R4's
  rate.
- **The cap disturbs what it measures.** Four of R4's five slow OPFS writes came 6–10 s after the cap deleted a 10 MB
  part. A design should write and delete less, not only keep more.
- 200 MB stored is 1.5–3.4 GB as text when downloaded plain: too large for an editor, an issue or a paste into an AI.

## Options looked at

| Option | Keeps a fault days into a run? | Cost and risk |
| --- | --- | --- |
| Count the cap in stored bytes (owner; BL560) | 8–17 times more history: days, not weeks | Trivial; with compression Plain it counts plain bytes; huge plain downloads |
| Keep (pin) the parts that hold a fault, own cap (owner) | Yes, coarsely: a part is ~7 min of trace, ~99 % of what is kept is quiet; a fault just after a part starts loses its lead-up unless the part before is pinned too | Low complexity; still writes 87 MB/h and deletes 10 MB files (R4's stalls); a fault storm pins every part |
| Events and trace in separate files with their own caps | **Every event, all run long** (0.1–0.2 MB/h never reaches its cap) | Medium; two files per session |
| Capture windows around faults (a ring in memory, written on a trigger, like an oscilloscope's pre-trigger) | **Full detail around every fault a probe sees**; ~0.1 MB gz per 60 s window, ~1.5 MB a night at R4's 15 triggers | Medium–high; a crash loses the ring (the rolling trace covers it); faults no probe sees need the rolling trace |
| One line per exchange (send time = reply time − ms) | Lossless | 1.75 times smaller; needs format 2 |
| Fold repeated replies (`same n=37; max_ms=4.1`, written when the reply changes or its latency stands out) | Keeps every change and every slow reply; loses each repeat's own latency (the per-minute link lines and the captures keep it) | ~13 times smaller: ~2 weeks in 200 MB stored; one Map lookup and string compare per reply |
| Sampling, binary or delta encoding | Sampling misses single-poll glitches; binary breaks "readable by a person" and gains little over gzip | Rejected |
| Smaller parts | Finer pinning | A deletion every ~1.4 min at the full rate; slower load (`readFound` touches every part); not needed once deletions are rare |
| Copy debug parts to the visitor's folder | Everything, as far as the disk allows (1–3.8 GB for 2 weeks of the full trace) | Every part written twice; the folder's permission lapses after a browser restart; antivirus on that folder is itself a stall suspect |
| A guard on the OPFS quota | Keeps the measurement logs safe when the disk fills | Chromium gives an origin up to ~60 % of the disk; not-persistent storage can be evicted |

Both agents ranked the same combination first: stored-byte caps, events apart from the trace, capture windows with a
trigger table, a folded rolling trace, and clear words on what was kept and dropped; the folder copy and the quota
guard after.

## Long faults (owner's question, 2026-12-18)

A fault that lasts minutes, hours or days (a meter unplugged and timing out on every poll, a tab frozen all night) is
one **episode**, not a capture after a capture until the budget is full:

1. **Opening, in full:** the 30 s before the first trigger and everything while triggers keep coming, up to 10 minutes.
2. **Middle, folded:** per kind and source one line a minute in the events (`timeout meter-2: ×58, every 1.0 s,
   waited 1000–1003 ms`), so the events do not fill either; a 10 s sample of the full trace every 10 minutes in the
   first hour, then every hour; and a new full capture when the fault changes character (a new kind, another source
   joining, a higher severity such as lag rising from 300 ms to 4 s).
3. **Closing, in full:** a 2-minute ring runs all the while; after 60 s without a trigger the episode ends, the ring's
   last 2 minutes are written (the recovery), and an `episode-end` line gives the length and totals.
4. A fault still going at Stop ends its episode there, with the ring, marked as still going.

Rough sizes (gzip): a few seconds ~0.1 MB, 10 minutes ~1–1.5 MB, a day ~2 MB, a week ~3–4 MB.

## Owner's answers (2026-12-18)

1. The rolling trace folds repeated replies by default (about 2 weeks of history); every exchange in full stays a choice.
2. Slow storage operations trigger a capture.
3. Defaults: events 1 GB, trace 200 MB, captures 500 MB, all counted stored.
4. The download is one text file with the events and the captures, and the trace as its own compressed file.
5. Debug logs may be copied to the visitor's folder for weeks-long runs.
6. A new log format (version 2: one line per exchange, fold lines, capture files) is fine; the R4-era analysis
   scripts (`scripts/harness/bench/analysis/`) are adapted.
7. Long faults are folded as episodes, as above.

## Details of the owner's brief for G5–G11 (2026-12-18)

What the build follows beyond the decisions above (the owner's task text of 2026-12-18):

- **Caps:** a part not yet compressed counts at its plain size (the count errs on the safe side); each cap is shown
  with how many hours or days it holds at the current rate.
- **Triggers** (each a tick box with a threshold the visitor can change): the worker 250 ms or more late, or held up;
  a link fault, a timeout or a receive error; a storage operation over 200 ms; the log's own write over 200 ms, or a
  write that failed; a clock jump over 1 s; an uncaught error or a rejected promise; a USB port added or removed; the
  page frozen or discarded, or the page more than 1 s late **while visible** (a hidden page's lateness is the
  browser's normal throttling and is no trigger).
- **Captures:** `capture-begin` and `capture-end` lines name the reason; a trigger while a window is open extends that
  window; **each capture is a small file of its own**, so dropping one never deletes a 10 MB file. The budget: the
  first capture of each kind and source is always kept; the lowest severity is dropped first, oldest first; a limit
  of captures per kind and source an hour, the rest only counted in the events. "Mark now" is on the chip's panel.
- **Format 2:** the send time is the reply time minus `ms` (lossless, 1.75 times smaller). The fold
  (`same n=37; max_ms=4.1`) is written when the reply changes, a reply is slow, the command changes, a timeout
  happens, **or every few seconds**. R4's analysis scripts (`scripts/harness/bench/analysis/`) are adapted.
- **Saying what was kept:** `dropped` lines give the time span lost ("trace from 02:00 to 11:00 dropped"), each part
  records its first and last time; the chip reads like "Debug log on · 41 MB · 12 captures"; the Files view like
  "events: whole run · trace: last 9 d · 12 captures (3 dropped)"; a `summary-hour` checkpoint goes into the events,
  so a crash keeps the summary.
- **Quota guard:** every cap held within a share of the free OPFS quota; on a `QuotaExceededError` the trace goes
  first, then captures, never the events, with an events line saying so; an index file per debug folder, so a load
  does not touch every part.
- **Build rules:** off still costs nothing (G1–G3's tests pass); the worker never stalls (the log measures its own
  writes, captures are formatted in slices of about 2 000 lines a task); every wait is shown and nothing is a forced
  mode (CLAUDE.md); unit tests on Node 22 as in CI; `npm run typecheck` and `npm run check:repo` before each commit,
  `npm run verify` at G9 and G10; the bench's browser harness (`--g3`, `--c9`) for every step that touches the page
  or the files; a `notes-G<n>.md` per step, `modules.md` updated, the step marked done in `plan.md`; work left out
  to the backlog (ids from BL570, see docs/BACKLOG.md).

## The owner's answers on the open points (2026-12-19)

- **BL575, the fold's line:** kept as built: a `same n=…; max_ms=…` line of its own (readable; 6.3 times smaller than
  format 1, about 5.6 days in the 200 MB trace cap at R4's rate). More history comes from a larger trace cap in
  Settings (300 MB: about 8 days), not from a denser line.
- **BL580, overlapping captures:** kept as built: each capture holds its own 30 s before and after, so it explains its
  fault on its own; the repeat (at most 30 s, about 50 kB) is accepted.
- **BL585, a fault that ends inside a long episode:** built in G8b (notes-G8b.md): when one kind and source of an episode has been quiet
  for the quiet time, its last 2 minutes are written as a capture of its own (`…-episode-close-<source>`) with an
  `episode-part-end` line (about 0.1 MB a recovery, under the captures' budget).
- **BL586, an episode open at a crash:** built in G8b (notes-G8b.md): the `summary-hour` checkpoint carries the open episode (since,
  faults, captures), and the next load closes it with `episode-end` marked `cut=yes` and the last time seen.
- **BL587, samples on month-long faults:** kept as built: hourly samples after the first hour (about 4.3 MB a month,
  under 1 % of the captures' budget).
