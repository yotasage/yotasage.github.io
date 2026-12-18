# Notes from step G6a: format 2's SCPI trace, the module (2026-12-18)

`lib/debuglog/trace2.ts` turns the raw tuples of `tuple.ts` into format-2 lines and back; nothing is wired into the
sinks yet (G6b, after G5). Tests: `lib/debuglog/trace2.test.ts` (13). The lines: the events line shape of
`format.ts` (`time<TAB>source<TAB>kind<TAB>details`, source = the instrument's key, its quoting and numbers), with format 1's limits from `KeyTap` (commands and replies clipped to 512 characters,
latencies to 0.1 ms):

```
…09:30:00.412+01:00  HMC8012:029677825  reply    cmd=FETC?; ms=4.1; text=+1.23456789E+00
…09:30:00.614+01:00  HMC8012:029677825  same     n=7; max_ms=4.6
…09:30:00.640+01:00  HMC8012:029677825  reply    cmd=FETC?; ms=3.9; text=+1.23457012E+00
…09:30:02.001+01:00  HMC8012:029677825  reply    cmd="CONF?;ADCR?;TRIG:MODE?"; ms=7.2; text="\"VOLT:DC 10,0.1\";1;IMM"
…09:30:05.500+01:00  HMC8012:029677825  timeout  cmd=FETC?; waited_ms=500.3
…09:31:10.020+01:00  HMC8012:029677825  send     cmd=CONF:VOLT:DC 10
```
- `reply` and `timeout` are a whole exchange: the send was at the line's time minus `ms` (`waited_ms`), so it is not
  written. A `send` line is a send that nothing answered (a write). A send is held until its reply, timeout or the
  key's next send; `tick` writes one held over `holdMs` (10 s) as a `send` line, and its late answer then says
  `send=above` (`expand` adds no second send).
- `same n=7; max_ms=4.6`: 7 more exchanges equal to the key's last `reply` line (same command, same text), none slower
  than `max_ms`, after the key's line before and the last one's reply at the line's time. `send`, `timeout` and
  `reset()` end the reference: the key's next reply is written in full. A `same` line's time is its last repeat's,
  so it can be a few ms earlier than another key's line written just before it (G6b: do not assume sorted times).

## The fold and when it is written
Per key one state in a `Map` and one open fold. A repeat costs one `Map.get`, two string compares (command, text),
the slow and age checks and three number updates. The fold is written when: the reply's text changes; the command
changes (and the other command's reply is written in full; so is the first reply after it); a reply is slow (`slowMs`,
default **60 ms**: R4's analysis threshold, above which every `FETC?` reply was a host stall seen on all four meters at
once, while normal replies are 3–9 ms; the slow reply gets a full line); a timeout or a write; the fold's first repeat
is `maxFoldMs` old (default **5 s**: a quiet reading still shows up every 5 s, ≤ 0.2 lines/s a key, and a repeat is
never placed more than 5 s off), checked at each repeat and by `tick(now)`; `reset()` (call at a new file part, so a
part never starts with a `same` it cannot place); `flush()` (close: also the held sends). `fold: false` writes every
exchange in full (one line each), the "every exchange in full" choice and a shape for captures.

## What the fold loses, exactly
Each folded repeat's own latency (kept: the fold's most, and every reply at 60 ms or more as its own line; the links
category's per-minute lines keep median and 95 %) and each repeat's own time (kept: the last one's; `expand` spreads
them evenly after the key's line before, which is exact for a steady poll). `expand` gives a folded reply `ms: NaN`,
`maxMs` and `folded: true`, its send `maxMs` before it. Nothing else: the test expands a 10-minute R4-like trace
(4 HMC8012 keys, `FETC?` ~38/s, reading changing 5/s, a state poll every 2 s, a write every 2 min, slow replies
including shared host stalls, timeouts with `SYST:ERR?`) and finds every command, reply text and their order per key,
every unfolded time to ≤ 0.5 ms (sends ≤ 0.55 ms) and latency to 0.1 ms, every slow reply, timeout and write on a line
of its own, and every folded repeat no slower than its `max_ms`. Same as format 1 also: tabs/CR/LF become spaces.

## Measured (synthetic trace above, 10 min scaled to an hour; Node 22, machine shared with another agent)
| | plain MB/h | vs format 1 | gzip MB/h |
|---|---|---|---|
| Format 1 (send + reply lines, as today) | 85.5 (R4 measured 87) | 1 | 6.40 (13.4×) |
| Format 2, one line per exchange (`fold: false`) | 51.1 | 1.67× | — |
| Format 2 folded (default) | 13.6 | **6.3×** | **1.48 (58× of format 1)** |
| Folded, a fold ended by a reply riding on that reply's line (estimate) | 9.4 | 9.1× | 1.11 (77×) |

Lines: 181 060, 90 540, 27 251. Fold fields `n, max_ms, min_ms, mean_ms, span_ms` gave 16.5 MB/h, `n, max_ms,
mean_ms` 14.6; `n, max_ms` is kept (the span is the gap to the key's line before). Encoder ~460 ns a tuple on the whole trace (a full line's `detailsText` dominates), ~290 ns on the fold's own path:
about 0.1 ms a second for 4 meters at 38/s. `expand` ~1 µs a tuple.

**Why not 13×:** retention.md's ~13× is 1.75 × (38 polls / 5 changes); it counts the fold as free. With the reading
changing 5/s every change costs a full line *and* a `same` line, plus a state poll's three lines. In stored bytes the
200 MB trace cap holds ~135 h (5.6 days) gzip'd at 1.48 MB/h; 2 weeks needs ~0.6 MB/h.
## API for G6b
`new Trace2Writer(emit, { fold, slowMs, maxFoldMs, holdMs })`, `emit(t, key, kind, details)` → e.g.
`rec.line(t, key, 'scpi', kind, details)` (string details pass `field()` unchanged); `add(tuple)` from the taps;
`tick(now)` with the recorder's 3 s flush; `reset()` when the trace sink starts a part; `flush()` at stop;
`drop(key)`; `counts` (tuples, lines, folded). Reader: `expand(text | lines, timeOf = Date.parse)` →
`{ tuples, unplaced, other }`; `parseDetails(details)`. Constants `CMD_MAX`, `TEXT_MAX`.
## Open questions

1. A fold that the key's next reply ends could ride on that reply line (`…; before=7/4.6`): 9.1× instead of 6.3×,
   but a reply line then speaks of the lines before it. Not built. 2. Per-command references (a state poll would not
   end the `FETC?` fold; a `same` line would then need its command): small gain at a state poll per 2 s. Not built.
## For the coordinator to merge

- modules.md: `lib/debuglog/trace2.ts` — format 2's SCPI trace: `Trace2Writer` (one line per exchange, repeats
  folded into `same n; max_ms`, flushed on change, slow reply, command change, timeout, write, every 5 s, `reset`,
  `flush`; `tick` for held sends), `expand`/`parseDetails` (format-2 lines back to tuples), `CMD_MAX`, `TEXT_MAX`.
- modules.md: `lib/debuglog/trace2.test.ts` — R4-like synthetic trace round trip, each flush rule, interleaved keys,
  quoting, sizes and speed (diagnostics).
- Backlog: (a) open question 1 (measured 9.1×); (b) open question 2; (c) G11: R4's analysis scripts read format 2
  through `expand`'s rules (lat.mjs's `ms=` regex already skips `same` lines, which are not `reply`).
