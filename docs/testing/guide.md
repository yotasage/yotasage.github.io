# Testing a tool

How tools on this site are tested. Read this before writing a tool's first check; it is short on purpose. The reasons
and the numbers behind the rules are in [review-2026-12.md](review-2026-12.md); tests that run for hours, use real
instruments or cross the internet have their own rules in [long-runs.md](long-runs.md).

The owner does not review code, so the checks are what stands between a mistake and the site. A check is worth having
when it would fail if the tool were wrong.

## The kinds of check

| Kind | Answers | Where | When it runs |
| --- | --- | --- | --- |
| **Unit** | Does this function do what it says? | `lib/**/*.test.ts` | Every `npm test`, and CI before each deploy |
| **Unit timing** | Is this function fast enough, alone? | `lib/**/*.timing.test.ts` | `npm run test:timing`, on a quiet PC, before a merge that touches it; never in CI |
| **Engine** | Are the numbers and files right, against something we did not write? | `scripts/harness/<tool>/`, `npm run check` | Every step that touches the engine |
| **Page** | Can a person do the task, by mouse, keyboard and at phone width? | `npm run ui` | Every step that touches the page |
| **Every page** | Does each page open clean, ask no other site, work by keyboard, in Norwegian, dark, light and at phone width, and do one small task? | `npm run check:pages` | Before a merge that touches shared parts or several pages |
| **Stylesheets** | Does a change that should not be seen really not show, on any page? | `cssorder.mjs` (seconds) and `stylediff.mjs` (10 minutes) in `scripts/harness/site/`, against a copy of the export from before | After moving or renaming stylesheets, changing shared parts or upgrading Next.js: [why](../hygiene/notes-first-load-css.md) |
| **Budget** | Is it fast and small enough? | `npm run perf` or `bench` | On a quiet PC, before a merge |
| **Field** | Does it hold for hours, with real devices, networks and faults? | [long-runs.md](long-runs.md) | Before a tool that logs, connects or controls something is relied on |

A small tool needs unit checks and a short page check. A calculating tool adds engine checks. Only tools that log,
connect or control something need the field.

## Keep doing

1. **Compare with something independent.** numpy and MATLAB (FFT, INL & DNL), openEMS and exact solutions (EM),
   `kicad-cli` (PCB), published test vectors (QR codes, Noise), the meters' own logs (Instrument control). A check
   that repeats the tool's own formula only shows that it was typed twice.
2. **Round trips:** write a file and read it back with another reader; encode and decode; solve and put the answer back.
3. **Real files and devices early.** Read them where they are, never copy them into the repo.
4. **An independent review with probes** before a calculating or connecting tool is called done: another model gets the
   code and the goal, not our conclusions, and runs its own inputs.
5. **Seeded random cases**, with the seed printed when one fails.
6. **Before and after, alternated,** for speed: the PC's own drift is often larger than the change.
7. **Look for the cause of a check that fails now and then.** Several turned out to be real faults in the tool. Make it
   fail on purpose first: slow the real work down (a pause of 40 or 300 ms in it), or run a dozen copies at once.
8. **Say what was not checked,** in the step's notes and the page's status note.

## Stop doing

1. **Wall-clock limits in `npm test`.** They fail when the PC or CI is busy, and a failed test stops the deploy. Count
   steps or use a counting clock (a slice is "two steps", not "10 ms"); time belongs in `npm run test:timing` for one
   function (a `*.timing.test.ts` file beside the unit test, same runner, one file at a time) and in `npm run perf`
   for the tool. `npm run check:repo` refuses an `assert` on elapsed real time in a `*.test.ts` file. A code path
   that reads the real clock by default (a logger's time check, a slow-rule check) gets a clock that stands still in
   its test rig. How the existing ones were split: [notes-T2.md](notes-T2.md).
2. **Mixing a fake clock with real background work** (compression, files, workers). Wait for the work itself, not for an
   amount of fake time.
3. **Fixed pauses in page checks** (`waitForTimeout`). Wait for what should appear, with a time limit (the kit's
   `waitFor`, `waitForText`, `waitForDownload`). A pause is right only when the check is that nothing happens: the
   kit's `settle(why, ms)` and `never`, which the summary counts.
4. **"Passes on a rerun" as an ending.** Find the cause, or give it a backlog row. Twice seen is not chance.
5. **Exact comparisons of numbers across computers.** Node versions and operating systems differ in the last digit.
   Compare within a stated tolerance; keep exact comparison for text and whole numbers.
6. **Checks that cannot fail:** a loop over an empty list, `>= 0` on a count, a skipped part counted as passed,
   `scrollWidth > innerWidth` for a page's width (use the kit's `screenFit`).
7. **Harness files named after steps** (`ui-u4b.mjs`). Name them after what they check (`ui-loggers.mjs`).
8. **Copying another tool's launcher, server and wait helpers.** Use the shared kit, `scripts/harness/kit/` (its
   [README](../../scripts/harness/kit/README.md) lists every export): browser, server, waits, presses, the count and
   the results line. An old harness moves onto it when it is next changed.
9. **Taking a push as published.** Run `npm run check:live` after every push to `main`.

## Rules for every new check

- **See it fail once.** Break the code on purpose (or feed it a wrong answer) and watch the check go red before
  trusting it. For a tool's most important checks, note what was broken.
- **Count what was checked.** Print passed, failed and skipped; fail when the count is zero or lower than expected.
  A skip says why. The kit's `harness()` does this (`check`, `skip`, `exit({ expect })`) and adds the run to the
  results list; `node scripts/harness/kit/results.mjs` shows the checks that changed between runs.
- **Check across sizes.** Engineering values run from femto to giga. Any solver, tolerance or rounding is tried at
  1e-15, 1 and 1e9; scaling the input must scale the answer.
- **Try the edges:** zero, minus zero, negative, empty, one item, not a number, the largest allowed, one more than that.
- **Try combinations,** not only features one at a time: most of the calculator's faults were two correct rules meeting.
- **End everything it starts,** with a time limit on every wait: servers, browsers, timers, workers. The kit's servers
  and browsers end on every way out, by the pid they were started with; never stop a process by its name.
- **Start Edge through the kit** (`launch`, `launchPersistent` for a profile that is kept, or `spawnEdge` for a
  hidden tab over raw CDP): it starts Edge signed out and looks at the browser's own command line to be sure. A
  harness has one launch place that its scripts import (`edge.mjs`, or `launchBrowser` in its `ui-lib.mjs`). Never
  call `chromium.launch` yourself, and never put `--disable-features=…` beside Playwright: a second entry replaces
  Playwright's own list. Give the kit your switches in `args`; it merges `--disable-features` and
  `--enable-features` into one entry each. `npm run check:repo` refuses a script that starts Chromium or Edge any
  other way.
- **Ask the kit whether a page fits its screen** (`screenFit(page)`), never `scrollWidth > innerWidth`: that cannot
  fail on a phone, which shows a wide page zoomed out, nor on a page that hides its overflow and cuts a part off.
- **Press like a person:** the kit's `click`, `type`, `key` and `tap` wait until the element is shown and enabled
  and use the pointer and the keyboard; setting a value by script (`fill`, `evaluate`) skips what a visitor meets.
- **Failures explain themselves:** what was expected, what came, the seed or file, and how to run that check alone.

## Faults to try on purpose

Pick those that can happen to the tool; note the ones left out.

| Area | Faults |
| --- | --- |
| Files | Empty, cut short, wrong type, very large, odd names, decimal comma, a hostile archive |
| Storage | **Disk full**, browser quota reached, a write cut short, storage cleared, private window |
| Page | Reload in the middle, two tabs of the tool, hidden or minimised for an hour, PC asleep, tab closed by the browser |
| Devices | Unplugged, unplugged at the hub, silent, answering late, answering garbage, in use by another program |
| Network | Route down, route that swallows everything, other end restarted, saved but the answer lost, slow |
| Time | Clock changed, summer time, midnight, a run longer than the first test |
| Repeats | The same failure thousands of times: does it slow down, and do the logs stay readable? |

## Checklist for a new tool

**Before building**
- [ ] What must never go wrong (a wrong number, a lost row, a setting sent to an instrument)? Each gets a check.
- [ ] What independent source will the results be compared with?
- [ ] Which faults from the table apply?
- [ ] For a page with a new way of working: the owner tries a small version before the rest is built.

**Before a step is done**
- [ ] Unit and engine checks pass, and the new ones were seen failing.
- [ ] The whole page check was run, not only the new part.
- [ ] `npm run verify` passes. If the step uses newer JavaScript or streams, also with Node 22, which CI uses.

**Before it goes live**
- [ ] An independent review with probes (calculating or connecting tools).
- [ ] English and Norwegian, light and dark, 390 px wide, keyboard only. `npm run check:pages` (after
      `npm run build:export`) looks at each of these on every page as it opens, and does one small task per tool;
      the tool's own page check goes further in.
- [ ] A small task with a known answer for the tool in `scripts/harness/site/tasks.mjs` (`check:pages` fails a
      tool that has neither a task nor a reason).
- [ ] The page's status note says what is checked and what is not.
- [ ] A field run if the tool logs, connects or controls.

**After the push**
- [ ] `npm run check:live` passes. The new tool's small task in `scripts/harness/site/tasks.mjs` serves both it
      and `npm run check:pages`.

**When a fault is found later**
- [ ] A check that fails because of it is written first, then the fix.
- [ ] Ask which kind of check should have caught it. If a whole kind was missing, add it here.
