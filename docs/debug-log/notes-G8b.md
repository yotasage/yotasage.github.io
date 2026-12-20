# Notes of step G8b: a part's recovery inside a long episode, and an episode cut by a crash (2026-12-19)
The owner's answers of 2026-12-19 in [retention.md](retention.md) (BL585, BL586), on G8, G5 and G10. Branch `debug-log`.

## BL585: a part that ends inside the episode (`lib/debuglog/episode.ts`)

- A part is one kind and source of the open long episode. Quiet for `quietMs` while another part goes on (its last
  hit before the episode's), it has ended. Its recovery is the ring's `closingMs` up to that end, written through the
  engine's `window` as `capture-nnnn-episode-close-<source>` (`sourceSlug`: lower case, digits, hyphens, at most 40;
  `HMC8012:0296` → `hmc8012-0296`), with an `episode-part-end` line: `episode, trigger, source, since, last, length_s,
  n, capture` (n: its hits since `since`).
- **No double capture:** the capture waits `closingMs − quietMs` (1 min by default). If the episode ends in that time
  its closing holds the part's last hit and recovery, so the part gets only its line, naming the closing, written just
  before `episode-end`. The last part (its last hit the episode's) has no line: the closing is its recovery. A part
  that ended inside the opening gets its line when the episode turns long, naming the opening's capture. A part that
  comes back while its capture waits has it written then; it runs again (no change capture: new once per episode) and
  may end again. Stop: waiting parts are in the stop's closing.
- The ring keeps `2 closingMs − quietMs` too (capture.ts `keepMs`; 180 s by default, under the 310 s it kept).
  `CAPTURE_RE` (debugcaptures.ts) takes digits in a stem, so a found session lists these files. `episode-begin`'s
  `faults` count the opening's hits only (as its `triggers`), so begin + minute lines add up to the hits.

## BL586: an episode open at a crash

- `summary-hour` (record.ts) adds, while a long episode is open, `episode, episode_since, episode_faults` (counted to
  the last minute lines written: `EpisodeKeeper.checkpoint()`), `episode_captures, episode_samples`; the summary's
  comment lines add `episode N: open since …; faults: …; captures=…; samples=…` (summary.ts `DebugSummary.episode`).
- `lib/debuglog/episodeCut.ts` (new): `scanEpisodes(text)` follows the lines from the last checkpoint (minute lines add
  hits, `episode-begin` opens, `episode-end` or `stop` closes, each `capture-begin` but Mark now's counts), `cutText`.
- `readFound(dir, wall, cut?)` (debugindex.ts): when it reads the events' tail and the log was not stopped and
  `cut(session)` allows, it reads back to the last `summary-hour` (1 MB slices of whole lines; the whole file in a log
  of under an hour) and writes `# episode cut: …` and `episode-end … cut=yes; still_going=unknown` at the last line's
  time **as a new last part** `<session>_part-<n+1>.txt`: a found file is written to already (index, compress), a `.gz`
  part cannot be appended to, and the listed parts stay as they are. The index is rebuilt with it, so the next load
  reads no tail; one that does finds the end after the checkpoint. The worker (debuglog.ts `scanNow`) allows it for
  sessions neither its own nor held by a tab (`DebugEnv.held`, default `heldSessions()`): another tab's live log is
  never written to. The download's contents block then lists that part like any other.

## Measured and tests (Node 22, fake clock)

The G8 week (M3 timing out for an hour, the lag for 20 min) now has their two recoveries (115 kB gzip together):
total **1.60 MB** gzip (captures 1.57 MB, events 38 kB; was 1.49 MB), 179 captures, none dropped; about 2.2 s.

- `episode.test.ts` (6): the week asserts both part ends (lines, 2-minute captures ending a minute after the last hit,
  M3's timeouts then replies, three `episode-close` captures in all); new: two meters quiet 30 s apart (the first only
  named in the closing), a part ended in the opening, a part that comes back.
- `lib/bench/worker/debugcut.test.ts` (new, 3): the checkpoint's fields; a crash at 14 min closed on load with exact
  hits, captures, samples, `last`; nothing again on a second load, without the index, or when held; a log without a
  checkpoint; `scanEpisodes` on lines; through the worker rig on reload (held: nothing; free: written and listed).

## For the coordinator to merge

- **modules.md**, lib/debuglog: `episode.ts` add "G8b: parts end inside an episode (`episode-part-end`,
  `…-episode-close-<source>`, `sourceSlug`), `checkpoint()`"; new row `episodeCut.ts` | `scanEpisodes`, `cutText`,
  `CHECKPOINT_MARK`, `CutEpisode`, `EpisodeScan` | G8b: the episode a crash left open, from the last `summary-hour`,
  and its `episode-end cut=yes`. `record.ts`: "`summary-hour` carries an open episode"; `summary.ts`:
  "`DebugSummary.episode`"; `captureTypes.ts`: kind `episode-part-end`. Bench worker: `debugindex.ts` "G8b:
  `readFound(dir, wall, cut)` closes a cut episode as a new last part"; `debuglog.ts` "`DebugEnv.held`";
  `debugcaptures.ts` "`CAPTURE_RE` takes digits"; test `debugcut.test.ts`.
- notes-G8.md's lines table gains `episode-part-end`; retention.md / plan.md: BL585 and BL586 **done**
  (backlog → done-2.md). howto.md (G9b): a fault that ends inside a long one has its own recovery file; an episode
  cut by a crash ends `cut=yes` in the next load. The analysis scripts may list `episode-part-end` lines.
