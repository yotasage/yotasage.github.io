# T3: the shared harness kit, with T7 and the rest of BL506 (2026-12-23)

What was built for T3 and T7 of [review-2026-12.md](review-2026-12.md), what was taken from which harness, the proof
that Edge is started signed out, and what the kit does not do yet. How to use the kit is in
[its README](../../scripts/harness/kit/README.md).

## What there is now

`scripts/harness/kit/` (plain `.mjs`, no packages, 12 files, the largest 34 kB):

| File | Holds |
| --- | --- |
| `index.mjs` | Every export, for `import { … } from '../kit/index.mjs'` |
| `browser.mjs` | `launch` (Edge through Playwright, signed out), `launchPersistent` (the same on a profile that is kept), `signedOut`, `playwrightDisabledFeatures`, `playwrightEnabledFeatures`, `commandLineOf`, `signedOutProblems`, `spawnEdge` and `cdpClient` (msedge.exe over raw CDP), `desktop`, `phone`, `playwright`, `edgePath` |
| `measure.mjs` | `screenFit` and `sideways`: whether a page fits its screen's width (BL723, below) |
| `server.mjs` | `serveStatic`, `startNext`, `buildNext`, `startProcess`, `portInUse`, `freePort` |
| `wait.mjs` | `waitFor`, `waitForText`, `waitForDownload`, `watchPage`, `shownText`, `settle`, `never`, `withLimit` |
| `press.mjs` | `click`, `type`, `key`, `tap` |
| `count.mjs` | `harness(tool)`: `check`, `skip`, `guard`, `done`, `exit` |
| `results.mjs` | The results line of T7 and the command that prints what changed between runs |
| `cleanup.mjs`, `orphan.mjs` | Ending what was started, on every way out; a Node server ending itself when its harness is gone |
| `selfcheck.mjs` | 78 checks of the kit itself (79 with `--next`) |

First users: `scripts/harness/site/routes.mjs`, `live.mjs` (`npm run check:live`), `serve.mjs`, `tasks.mjs` and
`firstload.mjs`. No tool's own harness was changed in T3; the tools' launches moved on 2026-12-23 ("The old harnesses'
launches", below).

## What was taken from where

| From | Taken | Changed on the way |
| --- | --- | --- |
| `site/serve.mjs` | The static server that answers as GitHub Pages does (`/a/b` is `a/b`, `a/b.html` or `a/b/index.html`; `404.html`) | Any folder, any free port (`port: 0`), `no-store`, a path outside the folder is a 404 also on Windows, a port in use is refused in plain words |
| `site/live.mjs` | playwright-core taken from the plotter harness's `node_modules`; the page's text and its fields' values as what a visitor reads (`shownText`, `waitForText`); requests to another origin as a fault | The origin is compared whole (`http://127.0.0.1:3029` no longer covers `:30290`) |
| `site/routes.mjs` | A limit with a name on every wait (`withLimit`, `until`); one recorder of errors per page (`watchPage`) | – |
| `plotter/ui-lib.mjs` | The order Edge, Chrome, Playwright's Chromium, returned as `{ browser, name, version }`; `startSite`: the build tried once more, `next-env.d.ts` and `AGENTS.md` written back, the port asked before use, `next start` waited for 60 s, ended with its children by pid on exit and Ctrl+C; `waitFor` as a poll of any condition; the phone context (touch, `isMobile`, pixel ratio 3) | `waitFor` throws with what was expected and what was there instead of returning `false`, and sleeps without a page (no `page.waitForTimeout`); the server is started without a shell, so the pid is the server's own; its `settle` (wait for a change of state) is `waitFor` here, and the kit's `settle` is the named pause |
| `fft/ui-lib.mjs` | `check(area, name, ok, detail)`, `skip` with a reason, `guard` (a part that throws is a failed row, not the end of the run), the counts at the end | One name per check; no expected-failure rows; no `retry` (a second try hides a check that fails now and then) |
| `serial/lib.mjs` | `record` and `printSummary` (PASS, FAIL, SKIP and the time), results kept under `.local/`, `timeLimit`, a static server with paths served from memory (`virtual`) | One line per run in one file instead of a file per run |
| `serial/storage.mjs`, `background.mjs` | `msedge.exe` started directly for what Playwright cannot do, with `--no-first-run --no-default-browser-check --disable-sync --disable-features=msEdgeWelcomePage,msUndersideButton,msImplicitSignin`; a CDP client of our own with a limit on every call; `Browser.close` first, then the end by pid | The profile is always a new temporary folder that is removed; the CDP port is picked by Edge (`--remote-debugging-port=0`, read from the profile's `DevToolsActivePort`, as `bench/ui/cdp.mjs` does), so two harnesses never meet on a port |
| `smith/ui.mjs` | A run that goes on after a failure and lists the failures at the end; "Port N is taken: stop what serves it first" | – |

Not taken, on purpose: fixed CDP and server ports, `taskkill` or `kill` of anything not started by the caller, a shell
around the server command, a second try of a failed check.

## Edge signed out: the proof (BL506)

**What was wrong.** Playwright 1.65 starts Chromium with `--disable-sync` and one `--disable-features=` of 16 entries.
Five launchers added `args: ['--disable-sync', '--disable-features=msImplicitSignin']` (four now that `site/live.mjs` uses the kit). The browser's command line then
has two `--disable-features`, and Chromium keeps the last. Seen on Edge 159.0.4402.72, in the browser's own report of
its command line (CDP `SystemInfo.getInfo`, and the same on the page `chrome://version`):

```
--disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,AvoidCorsURLLoaderRestartOnRedirect,TcpPortRandomizationWin,OptimizationHints,NetworkTimeServiceQuerying,AimEnabled,PreconnectToSearch,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion
--enable-features=CDPScreenshotNewSurface,SkipListAccountsWithoutGaiaCookies … --disable-sync … --disable-sync --disable-features=msImplicitSignin
```

That the last one wins was measured in a page, not taken from the command line: with
`--disable-features=FedCm,WebOTP,WebUSB,WebHID,WebShare,EyeDropper,…` alone, `IdentityCredential`, `OTPCredential`,
`navigator.usb`, `navigator.hid`, `navigator.share` and `EyeDropper` are gone from the page; with a second
`--disable-features=msImplicitSignin` after it, all six are back. So those launchers are signed out (their entry
is the last) but run without Playwright's 16, among them `msForceBrowserSignIn`.

**What the kit does.** `--disable-sync` is Playwright's own. For the features:

1. *Playwright's list, read at run time.* `playwrightDisabledFeatures(chromium)` asks this playwright-core to start
   Node as the "browser" (`executablePath: process.execPath`). Node refuses the first switch and ends; Playwright's
   error carries `<launching> … --disable-features=… …`, and the list is read from there. No browser is started, no
   copy of the list is kept in the repo, and each harness's own playwright-core version gives its own list. When the
   line is not there (a later Playwright words it differently) the kit stops with a message rather than guess.
2. *One merged entry.* `ignoreDefaultArgs: ['--disable-features=<Playwright's 16>']` takes Playwright's argument out
   (it matches the whole argument, which is why the exact list is needed), and `args` gets
   `--disable-features=<Playwright's 16>,msImplicitSignin` plus what the harness asked for in `disableFeatures`.
3. *Asked back.* After the start `launch` reads the browser's command line and closes the browser with an error
   unless `--disable-sync` is there and there is exactly one `--disable-features` holding all of them.

**Seen** (`node scripts/harness/kit/selfcheck.mjs flags`), the only `--disable-features` on the command line:

```
--disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,AvoidCorsURLLoaderRestartOnRedirect,TcpPortRandomizationWin,OptimizationHints,NetworkTimeServiceQuerying,AimEnabled,PreconnectToSearch,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion,msImplicitSignin
```

and for `spawnEdge`: `--disable-features=msImplicitSignin,msEdgeWelcomePage,msUndersideButton,Translate` (the last one
asked for by the check), with `--disable-sync` and `--user-data-dir=…\Temp\harness-kit-edge-…`.

The self-check has thirteen checks on this: the list is read; one entry; it holds Playwright's 16 and
`msImplicitSignin`; `--disable-sync`; `chrome://version` shows the same; the profile is in the temporary folder and
gone after the close; a harness's own features join the entry; a feature in the entry is off in a page (WebUSB); and,
the other way round, the old way is refused (three entries) and its first entry has no effect in a page, and command
lines without the feature or without `--disable-sync` are refused.

**Not tested:** whether Edge started through Playwright *without* `msImplicitSignin` signs in. Finding out means
starting it that way on the owner's PC. 39 harness files did when this was written; two still do (below), and
Playwright's own `--disable-sync` and `msForceBrowserSignIn` are all they have.

## Seen failing on purpose

Each by breaking the kit, running the self-check, and putting the kit back (compared byte for byte afterwards).

| Broken | What went red |
| --- | --- |
| Playwright's entry not taken out (the old way) | `launch` closed the browser: "there are 2 --disable-features entries, and the browser keeps only the last" |
| The same, with `launch`'s own look turned off | "one --disable-features …" (2 entries), "it holds every entry …" (missing msImplicitSignin), "chrome://version shows the same single entry" |
| `msImplicitSignin` left out of the merged entry | `launch` closed the browser: "there is no --disable-features" (the entry then equals the one taken out, and Playwright drops both) |
| `waitFor`'s message without what was there | Three checks on the message |
| `waitFor` going on past its limit | "waitFor ends at its limit" |
| A run without checks counted as fine | "a run without checks ends with exit code 1" and "a run of skips only …" (exit 0 seen) |
| The static server left open by `stop` | "the port is free after stop" |
| `stop` of a server process doing nothing | "stop ends the server and its child, and frees the port" (server alive, child alive) |

Found by the self-check while it was written, not planted: `results.mjs` ignored the tool named on its command line;
a covered button's error did not name what covered it (Playwright's log comes with colour codes); `phone` gives 980 px
to a page without a viewport tag, as a real phone does.

## First users: counts before and after

| Script | Before | After |
| --- | --- | --- |
| `site/routes.mjs`, fresh export, the same `out/` for both | 71 routes: 69 ok, 2 failed (`/python/main`, `/python/harness`), exit 1 | 71 routes: 69 passed, 0 failed, 2 skipped with their reason, exit 0; the 69 lines are the same, with the same `(cite ok)`, `(nb ok)` and `(dialogs ok)` |
| `site/live.mjs --base` on the local export | 32 tools opened, 17 did a task, exit 0 | 33 checks passed (the 32 tools, and "every task of tasks.mjs is for a route", which was a silent loop), 17 did a task, exit 0 |
| `npm run check:live`, on this branch (not pushed) | – | Ran through in 41 s without waiting: GitHub's two runs of `b92a64e1` passed, "this checkout is the pushed commit" failed as it must on a branch, the page comparison was skipped for that reason, 32 tools opened on the live site and 17 did a task |

What changed in what they do, all of it:

- **The two Python hand-over routes are skipped with a reason in `routes.mjs`.** `/python/main` and `/python/harness`
  forward to python.yotasage.com, so the old script counted them as two failed routes ("request to another origin") on
  every run since the move. Their check is `npm run handover` in `scripts/harness/python`.
- **`routes.mjs` now starts Edge signed out** (it passed no flags), and serves on any free port instead of 3029, which
  is also the FFT harness's port.
- **`tasks.mjs` types and clicks as a person** (the kit's `type` and `click`) instead of `fill`. All 17 tasks give
  their answers, locally and on the live site.
- `live.mjs` without a task waited 500 ms for errors; that is now `settle('no error … just after the tool is up', 500)`,
  counted in the summary (15 pauses, 7.5 s).

## Found on the way (for the backlog)

- **Stimulus generator:** the field "Bin (Ncyc)" puts 1 back the moment it is emptied, so a visitor who clears it and
  types 101 gets 1101. Found when the task first cleared the field before typing; `type` now types over the
  selection, as most people do, so the live check passes. Not fixed.
- **`routes.mjs` needs an export made after the last `generate-page-meta.mjs`:** `npm run check:live` and every
  `npm install` write `lib/generated/page-meta.json` again; when commits came in between, the footers in `out/` no
  longer match it and seven routes fail with "footer lacks the hash". It says nothing about why. T6 could compare
  with the metadata the export was built with.
- **`scripts/harness/emsim/edge.mjs`** (new that day, another agent's) kept its own copy of Playwright's list; it
  is the kit's `launch` since the move below.

## What the kit does not do yet

- **Persistent contexts** got `launchPersistent` on 2026-12-23 (the serial monitor's `pico.mjs` keeps a profile with
  the owner's one grant, the only profile that is not temporary). A persistent context has no browser to ask, so its
  command line is read from the page `chrome://version`.
- **A profile of the caller's for `spawnEdge`:** it makes and removes its own, so the serial monitor's `storage.mjs`
  (which opens one profile twice, and whose native folder dialog is found by the profile's name) and `background.mjs`
  still start `msedge.exe` themselves.
- **WebKit and Firefox** (the plotter's `PLOTTER_BROWSER=webkit`).
- **Hover, drag, wheel and pinch.** Only click, tap, type and key.
- **What is tool-specific stays with the tool:** fake devices (the serial monitor's Web Serial), canvas pixels,
  screenshots, storage recorders, accessibility passes.
- **A harness ended from outside** leaves an Edge started by `spawnEdge` (Playwright's own browsers end when their
  pipe closes) and a server that is not Node. Node servers end themselves within a second.
- **The static export itself:** `buildNext` is `next build`; the export is still `npm run build:export`. The shared
  lock of agents working side by side (`.local/harness.lock`) is not the kit's business.
- **Results list:** only harnesses on the kit add lines; a run that stops before `done()` adds none; a line names the
  failed and skipped checks, so a check that is new or removed is not told from one that passed; on Windows the PC
  load is a 0.4 s sample, as Windows keeps no one-minute average.
- **`expect`** is a number kept by hand in each harness.
- **No filter for check names:** each harness reads its own arguments and says in `alone` how one check is run.

## The old harnesses' launches (BL506, 2026-12-23)

Every harness that could be moved starts Chromium or Edge through the kit now, and `npm run check:repo` refuses a
script under `scripts/` that starts one any other way (`scripts/check-launches.mjs`: `chromium.launch(`,
`launchPersistentContext(`, a `channel: 'msedge'`, or a browser's own `--remote-debugging-port` or `--user-data-dir`
in a string; a dated list holds the files that still do, each with the number of such lines it may have, never more).

"The simple pair of flags" that several harnesses were given in the meantime (`--disable-sync`,
`--disable-features=msImplicitSignin` in `args`) was the second `--disable-features` that replaces Playwright's list:
signed out, but without Playwright's 16. They pass through the kit's merged entry now.

| Harness | Launch place | Scripts behind it | Seen on the browser's own command line |
| --- | --- | --- | --- |
| Smith chart | `smith/edge.mjs`, `launchEdge(chromium)` | 26 | one `--disable-features` of 17 (Playwright's 16 and `msImplicitSignin`), `--disable-sync`; `ui.mjs` run against an export |
| Resistor lookup | `resistor/edge.mjs`, `launchEdge(chromium)` | 6 | the same; `ui.mjs` 193 of 193 |
| QR code reader | `qr-reader/ui.mjs` (the kit's `launch` with the fake camera's three switches) | 1 | the same, and the camera rows pass; 32 of 32 |
| PDF tools | `pdf/ui.mjs`, `launchBrowser` | 1 | the same; 38 of 39 (row 18 fails with the old launch too, see below) |
| Plotter | `plotter/ui-lib.mjs`, `launchBrowser(args)` | every area, `perf`, `bench`, `shots` | the same, with `perf.mjs`'s `--enable-precise-memory-info --enable-blink-features=ForceEagerMeasureMemory` kept |
| FFT | `fft/ui-lib.mjs`, `launchBrowser(args)` | every area, `perf`, `bench`, `shots` | the same |
| Python playground | `python/edge.mjs`, `launchEdge(chromium)` | 3 (`check`, `ui`, `handover`); Firefox and WebKit as before | the same |
| EM simulation | `emsim/edge.mjs`, `launchEdge(chromium, { args })` (its copy of Playwright's list is gone) | 31 | the same, and for the WebGPU scripts one `--enable-features` of Playwright's two and `Vulkan`, with `--enable-unsafe-webgpu --use-angle=d3d11 --ignore-gpu-blocklist` kept; `ui-calc.mjs` 43 of 43, `ui-via3d.mjs` 42 of 42 |
| Serial monitor | `serial/lib.mjs`, `launchEdge()`; `pico.mjs` through `launchPersistent` | every area; `pico.mjs` by reading only (the real board) | the same for `lib.mjs`; `launchPersistent` in the kit's self-check on a temporary profile |

Read back with `HARNESS_SHOW_FLAGS=1`, which makes the kit print the feature switches of each start, and with a
script that starts each launch place and asks `commandLineOf` and `signedOutProblems`.

`--enable-features` has the same trap: a harness's own entry replaces Playwright's (`CDPScreenshotNewSurface`,
`SkipListAccountsWithoutGaiaCookies` in 1.65). The kit merges the two into one entry when a harness asks for a
feature, and looks for it on the command line.

## What is left for the old harnesses

Counted on 2026-12-23, after the move:

| What | Count |
| --- | --- |
| Fixed pauses (`waitForTimeout`) | not counted again (1,139 before) |
| Files that start a browser through Playwright themselves | 3: `inl/check-py.mjs`, `inl/ui.mjs`, `log-hub/reach/ui.mjs` (74 in 10 folders before) |
| … of them without `msImplicitSignin` | 2: the INL & DNL analyser's `check-py.mjs` and `ui.mjs` |
| … passing it the old way, which drops Playwright's 16 | 1: `log-hub/reach/ui.mjs` |
| … through a helper with its own copy of Playwright's list | none (the EM simulation's 31 before) |
| Files that start `msedge.exe` (or another browser) directly, one entry, correct | `serial/background.mjs`, `serial/storage.mjs`, `bench/ui/cdp.mjs`, and the Log hub's `csp/run.mjs`, `protocol/wc.mjs`, `measure/m1/browsers.mjs`, `m10/lib.mjs`, `m11/run.mjs` (Firefox), `m17`, `m21`, `p5` |
| `next build` and `next start` launchers of their own | One per tool with a page check (plotter, FFT, INL & DNL, serial monitor, Smith chart, EM simulation, …), each on a fixed port |
| Page-width checks of the old form (`scrollWidth` against `innerWidth`) | see "Phone width" below |

All of them are on the rule's list in `scripts/check-launches.mjs`. The INL & DNL analyser's, Instrument control's
and the Log hub's folders were left alone on purpose (each has a session of its own).

## Phone width: the kit's measure (BL723, 2026-12-23)

`screenFit(page)` (`measure.mjs`; the measure that `site/pagechecks.mjs` got in T6, moved here) replaces
`document.documentElement.scrollWidth > innerWidth`, which cannot fail on a phone (the page is shown zoomed out and
`innerWidth` grows with it) nor on a page whose root or a box hides its overflow (what sticks out is cut off, and the
document never gets wider). Text that the page itself shortens with an ellipsis is not counted as cut off: the serial
monitor's Inspector title at 1024 px showed that the first time the measure met it.

| Harness | Checks moved | Run | Result |
| --- | --- | --- | --- |
| Resistor lookup | 5 (`ui.mjs`, `ui-design.mjs`, `ui-theory.mjs`, `shots.mjs`, `shots-design.mjs`) | `ui.mjs` whole | 193 of 193 |
| QR code reader | 2 (320 and 390 px) | `ui.mjs` whole | 32 of 32 |
| PDF tools | 1 (34 routes at 390 px) | `ui.mjs` whole | the row passes |
| Smith chart | 29 in 23 scripts | `node ui.mjs - <base>`, all 22 scripts against an export | every row that asks for the page's width passes; what fails is what failed before (23 label boxes, 10 tabs of 30 px, 28 rows of contrast and 200 % text) and frame-time limits on a PC that was busy |
| FFT | the phone area's `sideways` (7 calls) and its Export sheet; `ui-window.mjs` | `--area=phone,window` | 45 of 45 |
| Plotter | the phone area (4 sizes) | `UI_ONLY=phone` | 2 rows fail: a fault of the page, below |
| Serial monitor | the phone area's `pageWidth` (5 rows), `ui-shellfix.mjs` (2 rows) | `UI_ONLY=phone,connect` | all pass |
| Python playground | the hand-over page's 375 px row | `node handover.mjs --no-build` | 6 of 6 |

**What the measure found:** the plotter on a phone. The measurement chips along the bottom of the plot are a row that
hides its overflow (`.measChips`, `overflow: hidden`, as wide as the plot): at 390 × 844 the chip "Rise (10–90%)
122.1 ns" runs from 284 to 430 px, 40 px past the screen, and at 360 × 740 70 px past it, with nothing to bring the
rest into view. Not fixed here (a row that wraps or scrolls is the plotter's own design choice).

**Not moved**, each a read of the document's `scrollWidth` beside a larger measurement of one part: 11 in the FFT
tool's other areas, 5 in the plotter's, 18 in the serial monitor's, 27 in the EM simulation's scripts (one per
script, at 320, 390 and 1440 px), 12 in the Python playground's page check (which needs a standalone build to run),
the Smith chart's print row and its 200 % text pass (`ui-a11y.mjs`, which has its own cut-off measure), and
everything in the INL & DNL analyser's and Instrument control's folders. Each needs its area run afterwards, since
the measure is stricter: BL723's rest.

**Found on the way, not of these changes:**

- *PDF tools, Edit metadata:* the Download button sometimes goes away a moment after "Save metadata" shows it (seen
  gone within 100 ms in 1 of 3 tries, and row 18 of `pdf/ui.mjs` failed 2 of 2 runs on an export, with the old way of
  starting Edge as with the kit's). The page clears its result in an effect that follows every field
  (`pages/pdf/edit-metadata.tsx`), and that effect can run after the result has come.
- *Smith chart, `ui-derive.mjs`:* the row "panel and theory: scrolls without a Tab stop" at 320 px failed three
  times while the PC was busy and passes on a quiet one (four runs, with and without these changes): the Tab stop of
  a wide equation is set in an effect after the tab opens, and the row reads at once.
- *Serial monitor, `connect`:* "RX and TX lights blink" and the pressed toggles' contrast each failed once in three
  runs beside another harness, on rows these changes do not touch.
