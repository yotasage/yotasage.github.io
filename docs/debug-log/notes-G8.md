# Notes of step G8: long faults as episodes (2026-12-18)

Step G8 of [plan.md](plan.md) (retention.md "Long faults"). Branch `debug-log`. Module map: [modules.md](modules.md).

## What changed

- `lib/debuglog/episode.ts`: `EpisodeKeeper`, `EpisodeSettings`, `EPISODE_DEFAULTS`, `episodeSettings`,
  `readEpisodeSettings`. The engine (`capture.ts`) makes one unless `episodes: false` (or `on: false`); `observe`
  hands every hit of the trigger table to it. Nothing changed in `record.ts` or the bench: the bus's timeouts and
  every probe line already reach `observe`.
- **Opening:** the first hit opens an episode; its hits go to the engine's own trigger windows exactly as in G7 (30 s
  before, extended while hits come, at most `openingMs`, which is also the engine's `maxWindowMs` default). A fault
  that ends inside its opening is one capture as before and writes no episode line.
- **Middle:** a hit `openingMs` after the first is folded (`observe` → `'folded'`): no window, no hourly count.
- **Closing:** `quietMs` with no hit ends it: `window` of the ring's last `closingMs` (`capture-nnnn-episode-close`,
  the episode's highest severity) and `episode-end`. Stop ends an open long episode the same way, `still_going=yes`
  (the closing window ends at Stop, so it is not `stopped`). One timer at the earliest of the fold period's end, the
  next sample and the quiet time's end.
- **One episode at a time** (the brief's "or say how you join them"): a fault that starts while another is going joins
  it, in the opening as a reason of the opening capture, in the middle as a change with a capture of its own; each
  kind and source has its own minute lines; the episode ends when all are quiet. A kind and source is new once per
  episode (a lag that comes and goes is not recaptured every time).

## The episode's events lines (source `capture`, category `log`)

| Kind | When | Details |
|---|---|---|
| `episode-begin` | first hit after the opening | `episode, since, opening_s, triggers, faults, captures` |
| `episode-minute` | each fold period (default 1 min) with hits, per kind and source; the part at the end | `episode, trigger, source, n, every_s, min_ms, max_ms` (e.g. `link-timeout; M2; n=60; every_s=1; min_ms=997; max_ms=1003`) |
| `episode-change` | a new kind (`change=kind`), source (`source`), or a value ≥ `riseFactor` × the highest captured (`rise`, `value_ms`, `was_ms`) | `episode, change, trigger, source, value_ms, was_ms, capture` |
| `episode-end` | quiet time over, or Stop | `episode, since, last, length_s, triggers, faults` (`link-timeout M2 x604799, …`), `captures, samples, changes, capture, still_going` |

Captures: samples `capture-nnnn-episode-sample` (severity 1, so the budget drops them first; from the sample's time
on), changes named by their hit (`capture-nnnn-link-timeout`, 30 s before and after; a change inside an open change
window extends it), closing `capture-nnnn-episode-close`. All through `window` (no hourly limit; the budget as any).
A value is the hit's `value` or its details' `ms` (a timeout's wait).

## Settings (`EpisodeSettings`, defaults)

`on` true · `openingMs` 10 min · `quietMs` 60 s · `closingMs` 2 min · `sampleMs` 10 s · `sampleEveryMs` 10 min ·
`sampleFastMs` 1 h (samples every 10 min within it, from 20 min: the opening covers the first 10) · `sampleLaterMs`
1 h · `foldMs` 1 min · `riseFactor` 2 · `changeMs` 30 s. `readEpisodeSettings` keeps whole ms from 1 s to 30 days and a
factor above 1. The ring keeps the longest of Mark now, before, closing and change, plus 10 s.

## Measured (Node 22, `episode.test.ts`, fake clock)

A week: meter M2 timing out every second for 7 days, M1, M3, M4 polled 38 times a second (replies new every 200 ms
with six noisy digits), M3 timing out too for an hour from 3 h 5 min, the worker 300 ms late every 5 s for 20 min a day
in, 4 s for 2 of those minutes; recovery at 7 days. Every capture gzipped on its own as the bench stores it:

| | gzip | plain |
|---|---:|---:|
| Total (captures + episode's events lines) | **1.49 MB** | 22.8 MB |
| Opening (10.5 min, 3 meters at 38/s) | 0.32 MB | |
| 172 samples | 1.00 MB | |
| Events lines (10 516, about 10 150 of them minute lines) | 38 kB | 1.39 MB |

177 captures (opening, 172 samples, 3 changes, closing), none dropped or counted. The test feeds every second of the
faults and the healthy meters only where a capture can read them (open captures, a sample from its start, 40 s before
a planned change, 150 s before the recovery: 3 229 of 604 980 s); elsewhere ten seconds at a time (a stretch ends the
second before a sample) with the clock moved on and back so each hit's time is its own. The week runs in 2.6–7 s on
the laptop shared with G10 (23 s once while the whole debug log suite and G10's work ran beside it).
The synthetic replies gzip 14.7:1; real ones (7.7:1 in BL552) would give about 2.8 MB: still inside the ~4 MB target.

## Tests

`episode.test.ts` (5): the week; a short fault one capture as before, no episode line; a fault going at Stop;
two faults at once (one episode, own lines) and faults apart (two episodes); settings read back and shorter timings
kept, and off. `captureLog.test.ts` (+1): an episode through `DebugLog` and the bus (12 min of timeouts, Stop: the
lines in the events file, opening and closing files). Three G7 tests of the non-episode path (the 10-minute cut, the
two storms) now say `episodes: false`: with episodes their hits are a folded middle.

## For G9 (page)

- Advanced: the timings above (`EpisodeSettings`, check with `readEpisodeSettings`), at least opening, sample period,
  quiet time and closing ring; carry them as the engine's `episodes` (`DebugCaptureOptions.engine.episodes`; the
  bench's `DebugEnv.captures` is G10's file). `index.ts` does not export `episode.ts` yet: add it with the page.
- The view: `CaptureStats.episodes`, `episodeOpen` ("a fault going since …"), `folded`; the download lists
  `episode-*` lines with the captures.
- Done here: modules.md, plan.md (G8 done), backlog BL585–BL587 (bench.md; BACKLOG.md counts 439).
