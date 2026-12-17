# Instrument control, step K5: the browser harness on the fake Web Serial, and the OG image

Step K5 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3 (D28, D62, D54), built on branch `bench` on 2026-12-16. Harness
and one page line only: no engine, worker or serial monitor file changed, nothing installed, nothing sent to an
instrument and no real port opened. Where the code lives: the harness's README (`scripts/harness/bench/ui/README.md`,
files and the checks w1–w12) and [modules.md](modules.md)'s paragraph on the browser harness.

## What was built

- **`check.mjs --serial`** runs `check-serial.mjs`: the page **without `#sim`**, so every instrument is reached
  through `SerialPorts`, `SerialLink` and the bench core exactly as a real one, over the serial monitor's fake Web
  Serial (`fakeSerial.js` and `lib.mjs`'s `fakeSerialScript`, both unchanged; `lib.mjs` is imported for that one
  function and pulls in only Node built-ins, Playwright being loaded only inside `launchEdge`).
- **`fake/devices.mjs`**: compiles the serial monitor's `run.ts` and `clock.ts` (what `fakeSerial.js` calls) and the
  bench's `sim/hmc8012.ts`, `sim/hmc8042.ts`, `clock.ts`, `scpi/policy.ts` and the two drivers' lists with the
  worktree's TypeScript into one classic script (about 120 kB, half a second). Each of the fake's five ports is a
  cable: `bench-port-1` … `bench-port-4` (vendor 0x0AAD, products 0x00FF and 0x0135) look up which simulator is on
  them when opened, so a check can cross two cables; `bench-other` is a board of another vendor (0x1209) granted to
  the site. A line received goes to the simulator's `command`; its reply comes 1.8 to 9 ms later; a new line first
  cancels a pending reply and the meter queues `-410`, as `transport/sim.ts` does. Each line received is kept as
  text in `globalThis.__benchFake.lines` of the realm that opened the port (the fake's own `received` keeps only byte
  counts and times; w10 checks the two agree). The compiled allow-lists go to Node, so w12 judges by the site's lists.
- **`fake/inject.mjs`**: the tab gets the script by `Page.addScriptToEvaluateOnNewDocument` before it navigates
  (the cache off); the worker by `Fetch` on the browser's own session at the response stage, the `_next/static` chunk
  holding `__BENCH_WORKER__` prefixed with the same script and every other script handed on. In the export the
  worker is `turbopack-worker-*.js`, which `importScripts` its chunks; the prefix runs before the chunk's module
  reads `navigator.serial`. `cdp.mjs`'s `newPage` is used on `about:blank` first, so it is unchanged.
- **`check.mjs --og`** writes `public/og/instruments.png`: `#sim` drawn at 2400 × 1260 at half scale (1200 × 630
  pixels), the bench view two per row, the note folded, no scroll bar; `pages/instruments/main.tsx` names it with an
  `ogAlt`. The picture shows the four fronts (two meters reading ±2.4 V, the supplies with CH1 6 V on and off).

## The run (`--serial`, about 2 minutes)

Tab 1, nothing granted but the other vendor's board: Add instrument with the other board chosen (nothing offered),
then with meter 1's cable (bound by `*IDN?`); three more granted with supply 2's held open by the tab (`failed`, then
Connect all again once let go); 30 s of Start all (`--minutes` sets it; 10 is D45's ten-minute run); meter 1's cable
pulled 4 s and back (same file); both meters pulled, crossed and plugged back in swapped order (each file keeps its
meter); Stop all, every file downloaded, each meter row matched against its own simulator's conversions; Connect on
load ticked. Tab 2, four granted, meter 2 streaming: three connect on load, Stop the stream behind its question, the
console, and the allow-list judgement over both tabs' 4 400-odd lines.

Results on the static export served on 3061: `--serial` 13 of 13 twice in a row (w1–w12 and a4); meters 5.0 rows a
second, supply 1 1.0; meter 1 lost about 110 ms after the pull and back about 0.5 s after the plug; 215 and 230 rows,
every one a conversion of its own meter, none of the other's; 29 different lines received, none outside the lists,
`DATA:STREAM 0` once.

`--minutes 10` (D45's ten-minute log, about 13 minutes in all): w1–w7 and w9–w12 passed; meters 5.00 rows a second
over 601 s, 3 069 and 3 083 rows, every one a conversion of its own meter (of 3 107 and 3 104 made), none of the
other's; 53 656 lines received over both tabs, none outside the lists. w8 failed only on its events-file order (the
first loss wrote `fault, gap, disconnect` where the short run had `disconnect, fault, gap`), which w8 now accepts in
either order; the two default runs after that change passed 13 of 13. Two harness faults the long run found and that
are fixed: the lines are taken from the worker as JSON text every 30 s (thousands of objects at once are too many
for `returnByValue`), and the question Stop all asks after 10 minutes is answered.

## Found on the way

- A lost instrument's gap in the events file is `disconnect`, `fault` and `gap` (the order varies), then `connect`
  and `state` when it is back; there is no `resume` line for a lost link (that kind is for HOLD and the like). w8
  checks that each `gap` is followed by a `connect` and that no new `file` line comes.
- The port list shows only ports with something to say (`PORT_SHOWN`); bound ports are not listed, so w2 reads the
  panel, not a port line.
- The full `check.mjs` (on `#sim`, untouched by this step) failed f4 once of two runs: after the renderer was killed,
  both recovered meter files `_3` had one row whose time was not later than the row before, at the first staircase
  step about 2 s after the start (rows 9 and 10). The second run passed 136 of 136. It looks like the held-value
  tracker's start (BL521's family: a re-centring before the first change narrows the bounds), not the crash; noted
  in BL528 for the decision on D61.
- The files list gives rows only in its meta line; the panels show rows only when pinned (check.mjs pins them in v-checks),
  so w5 and w6 read the files list.

## Proposed for the owner to confirm

- Serial numbers `WS0001`–`WS0004` for the fake's instruments (not `SIM…`, since the page treats them as real).
- `--serial` is an entry of its own, not part of the full run (which stays on `#sim`, about 10 minutes); its default
  of 30 s of logging keeps it near 2 minutes, and `--minutes 10` gives D45's ten-minute log.

## Left (BL528)

Not covered over the fake yet: the fake's receive errors (`inject`: Break, Framing, BufferOverrun) and a
`NetworkError` without a disconnect; a port whose close never returns (D48) over Web Serial; the console's
refusals and names over Web Serial (checked on `#sim` by K3); phone width and Bokmål of the port lines. See
docs/backlog/bench.md.
