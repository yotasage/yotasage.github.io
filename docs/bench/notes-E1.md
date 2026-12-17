# Instrument control, B1a: notes of step E1 (engine), 2026-12-14

What was built is in [modules.md](modules.md). This file has the decisions taken while building, what the tests
measured, and what is left open. Nothing here ran against a real instrument: everything is unit tests on
simulated instruments and a fake clock.

## What ran

- `npm run typecheck` (both configs; `lib/bench/**/*` is now in `tsconfig.strict.json`): clean.
- `npm test` on Node 26.8.1: 2 106 tests, 2 102 pass, 3 skipped, 1 failure outside the bench (the plotter's
  10M-sample timing budget in `lib/plotter/worker/sliced.test.ts`, known on this laptop).
- The 56 bench tests on Node 22.24.0 (CI's version): all pass, with the same D34 numbers digit for digit.
- Not run: `npm run verify`, `check:repo`, a build, a browser, a real instrument.

## The second review's changes (A to F)

- **A, the hold rule.** Done, with a stricter test than "no change by t_next + 0.5 T". The driver keeps bounds
  on the time of the conversion that gave the value on show. A change bounds a conversion between the send time
  of the poll before and the arrival of this reply; the bounds move on by T per conversion and each change
  narrows them (to a few ms after some seconds). A value that did not change is kept as a row of its own once a
  poll was *sent* after the latest moment its conversion can have come, plus a quarter of the slack: so it is
  certain, under the model, that the conversion happened, however late the reply is. The row is stamped at the
  tick: the middle of the bounds plus the average delay with which changes are seen, so held and changed rows are
  on one time scale. The tick then moves by T, never 1.5 T. When a change comes before a held row was counted,
  the held rows are given first (`kept: 'timeout'`), so being late loses nothing. Before any change was seen the
  bounds are a whole period wide and rows are counted by time alone.
- **B, the console.** No console API was built. The guard is `consoleRefusal` and `ScpiSession.queryOnly`: one
  query per line, any `;`, CR or LF refused (the line is judged before it is trimmed: `"ADCR?\n"` is refused),
  no argument, never `MEAS`, `READ`, `DATA`, `HCOP`, `LOG` (also as `MEASURE`, `HCOPY`, and anywhere in the
  header), and only queries on the policy's `console` list. The supply's list has no `MEAS` query either. The
  drivers' compounds go through `submit`/`query` and the allow-list.
- **C, identity.** `lib/bench/links.ts`. A driver lives on one session, a session on one transport, and neither
  is used again after its link ended. `LinkFeed` turns a port with fixed callbacks into one `Transport` per life;
  bytes reach only the current life's sink. `LinkRouter.adopt` gives the new transport to a fresh session that
  only identifies, and calls `onBound` with the key `<model>:<serial>` when `*IDN?` has answered; the page makes
  a new driver there. Tested with two alike meters that drop and come back on swapped ports.
- **D, a frozen supply.** `ScpiSession` races every close of its transport against `closeTimeoutMs` (2 000,
  injectable); when the close does not return the status goes from `closed` to `frozen`, `onEnded(info, true)`
  fires, and `LinkRouter` refuses to adopt that transport object again. `SimTransport.hang()` is the simulator's
  mode (writes never finish, `close()` never returns).
- **E, the selection.** Every poll line ends with `INST:NSEL <found>`; it is also put back after a failed poll,
  after the state is read, on pause, and on stop before `SYST:LOC`.
- **F, all outputs off.** `SupplyReading.anyLive` and `SupplyState.anyLive`, and a `live` event when it changes.

## D34: what the tests measured

Simulated meter, 10 minutes of fake time per case, the measured latency (median 2 to 3 ms, 1 % up to 41 ms), 3 %
of the replies split over two chunks, the meter's clock +76 ppm (SLOW) and −25 ppm (MED) off. "Not yet due" are
rows whose tick had not been reached when polling stopped.

| Rate | Input | Conversions | Kept | Missed | Doubled |
| --- | --- | --- | --- | --- | --- |
| SLOW, 40 polls/s | every conversion a new value | 3 000 | 3 000 | 0 | 0 |
| SLOW | staircase, 2.5 s flat steps (2 760 held rows) | 3 000 | 3 000 | 0 | 0 |
| SLOW | single repeats among changes (944 held) | 3 000 | 3 000 | 0 | 0 |
| SLOW, 5 min | latency 0.5 to 80 ms (0.4 T), repeats | 1 501 | 1 500 | 0 (1 not yet due) | 0 |
| SLOW, 5 min | latency up to 0.4 T, flat steps | 1 501 | 1 500 | 0 (1 not yet due) | 0 |
| MED, 50 polls/s | every conversion a new value | 6 001 | 6 001 | 0 | 0 |
| MED | staircase (5 760 held) | 6 001 | 6 000 | 0 (1 not yet due) | 0 |
| MED | single repeats (1 991 held) | 6 001 | 6 001 | 0 | 0 |
| MED, 5 min | latency up to 0.4 T, repeats | 3 001 | 3 001 | 0 | 0 |
| MED, 5 min | latency up to 0.4 T, flat steps | 3 001 | 3 000 | 0 (1 not yet due) | 0 |
| FAST, shown every 96 ms | new value / repeats / staircase | 6 251 | 6 251 each | 0 | 0 |
| FAST, shown every 98 ms | new value / repeats / staircase | 6 123 | 6 123 each | 0 | 0 |

- The tolerance the tests assert: at SLOW and MED the kept rows equal the conversions one for one, in count and
  in text, except for at most 2 rows not yet due at the stop; on a staircase that starts flat, at most 1 row on
  the first step (see below; it did not happen with these seeds).
- Held rows are stamped within 9.7 ms (SLOW) and 10.3 ms (MED) of where a change at that conversion would have
  been stamped. On a flat input rows are 200 ms apart to 0.5 ms.
- FAST: the driver starts from 97 ms (10.2 to 10.5 changes a second were measured) and learns the period from
  the change times, also from flat steps (96.00 and 98.00 ms learnt to 0.02 ms). With the true period further
  than about 2 % from 97 ms and long flat steps the count cannot be told from the timing; the real run decides.

## Decisions taken in this step

1. **The clock is the bench's own** (`lib/bench/clock.ts`, milliseconds). The serial monitor's `VirtualClock`
   counts in seconds and belongs to `lib/serial/devices`; the idea is the same.
2. **The poll path makes no promise.** `ScpiSession.submit` takes a sink; bytes and the allow-list answer are
   cached per command text; one watchdog timer serves every command (it is re-armed a few times a second while
   polling, not once per query). A promise per `transport.send` remains.
3. **After a timeout the timed-out command is rejected only when the recovery is over**, with the instrument's
   error entries in `ScpiError.errors`.
4. **Identify listens for 300 ms before it asks** (a meter streaming at SLOW sends every 200 ms). A connect
   takes at least that long. Bytes that never stop and look like stream values give `streaming`; nothing is sent.
5. **"Stop the stream" does not exist yet.** D34 says the page offers it; the brief says no code path in B1 may
   send `DATA:STREAM`. The allow-lists hold no `DATA:STREAM 0`, so a streaming meter can only be reported. The
   step that builds the button must add that one line to a policy of its own.
6. **The meter's range and null are read for DC V only.** The other functions' range and null queries are not in
   the notes, and a query that is not allowed in the mode hangs; their range comes from `CONF?`. `CONF?` rounds
   the range differently from `VOLT:DC:RANG?` (`4.0000001E-01`), so while polling the range is read again only
   when `CONF?` changed.
7. **The state is read again every 10 s while polling** (`CONF?;ADCR?;TRIG:MODE?` as measured, then for DC V the
   auto range and null queries, then `SYST:ERR?`), each a normal queued query between two polls.
8. **Over range is `NaN` at ≥ 9.9E+37 or ≥ 1.24 × range**, as the notes infer; unmeasured on DC V. The text is kept.
9. **The supply's poll is two lines a second**, plus a third every 5th poll: the measured readings line with
   `INST:NSEL?` in front and `INST:NSEL <found>` at the end; arming, `ISUM<n>:COND?` and the master; set values
   and trip flags. Only the readings line (without the first and last part) was measured on the real supply. If a
   combined line gets no answer the driver sends every query on its own from then on and says so (`compound`
   event); `compound: false` starts that way.
10. **A selection the visitor changes is honoured:** each readings line reads `INST:NSEL?` first; a new value
    becomes the one put back.
11. **Blank until trusted:** a channel's values are given only once it has been seen armed with the master on
    for 700 ms (rule 8: stale for 0.3 to 0.65 s). Rule 7 (the panel and `OUTP:CHAN?` can disagree with EasyRamp)
    is not handled.
12. **Readings are emitted while every output is off** (all blank, `anyLive` false): E2 writes no row then.
13. **A fatal fault ends a driver.** Three timeouts in a row, `notAnswering`, a refused command or a lost link
    stop the polling with a `fault` (fatal) and a `gap` event. Reconnecting is a new link, session and driver.
14. **The probe for a channel-naming read** tries `MEAS:VOLT? OUT1`, `(@1)` and `CH1` once on `start` when
    `probeChannelRead` is set and the session holds `HMC8042_PROBE_POLICY`; each result is a `probe` event and
    polling is unchanged.

## Open

- **The first step of a flat start.** Before the first change the driver does not know where in the period it
  is, so the count on that first flat stretch can be one row short. Inherent to polling.
- **A second function, a trigger mode other than AUTO, the meter's own averaging:** conversions then do not come
  every T; the driver would count by T all the same. `trigMode` is in the state for E2 or the page to warn on.
- **Auto range** changes the range by itself; the driver notices within 10 s and the settings key changes.
- **What `FETC?` does to the key lock (D41), a real supply's answer to the status and slow lines, Web Serial on
  an HMC8042, and whether `port.close()` returns on a frozen supply** wait for the real run.
- **`SerialLink` reconnects on its own** (`waiting`, `resume`). E3 must call `feed.lost()` on its `lost` event
  and `router.adopt(feed.next(), label)` after every successful open or resume, and must not send
  `connectCommands`.
- **Unknown instruments** get `*IDN?` and `SYST:ERR?` only; one that does not know `SYST:ERR?` shows as
  `notAnswering` after its first timeout.
