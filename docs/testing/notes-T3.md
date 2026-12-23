# T3: the shared harness kit, with T7 and the rest of BL506 (2026-12-23)

What was built for T3 and T7 of [review-2026-12.md](review-2026-12.md), what was taken from which harness, the proof
that Edge is started signed out, and what the kit does not do yet. How to use the kit is in
[its README](../../scripts/harness/kit/README.md).

## What there is now

`scripts/harness/kit/` (plain `.mjs`, no packages, 11 files, the largest 29 kB):

| File | Holds |
| --- | --- |
| `index.mjs` | Every export, for `import { … } from '../kit/index.mjs'` |
| `browser.mjs` | `launch` (Edge through Playwright, signed out), `signedOut`, `playwrightDisabledFeatures`, `commandLineOf`, `signedOutProblems`, `spawnEdge` and `cdpClient` (msedge.exe over raw CDP), `desktop`, `phone`, `playwright`, `edgePath` |
| `server.mjs` | `serveStatic`, `startNext`, `buildNext`, `startProcess`, `portInUse`, `freePort` |
| `wait.mjs` | `waitFor`, `waitForText`, `waitForDownload`, `watchPage`, `shownText`, `settle`, `never`, `withLimit` |
| `press.mjs` | `click`, `type`, `key`, `tap` |
| `count.mjs` | `harness(tool)`: `check`, `skip`, `guard`, `done`, `exit` |
| `results.mjs` | The results line of T7 and the command that prints what changed between runs |
| `cleanup.mjs`, `orphan.mjs` | Ending what was started, on every way out; a Node server ending itself when its harness is gone |
| `selfcheck.mjs` | 67 checks of the kit itself (68 with `--next`) |

First users: `scripts/harness/site/routes.mjs`, `live.mjs` (`npm run check:live`), `serve.mjs`, `tasks.mjs` and
`firstload.mjs`. No tool's own harness was changed.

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
starting it that way on the owner's PC. 39 harness files still do (below); Playwright's own `--disable-sync` and
`msForceBrowserSignIn` are all they have.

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
- **`scripts/harness/emsim/edge.mjs`** (new today, another agent's) keeps its own copy of Playwright's list; it can
  become `launch` or `signedOut` of the kit when that harness is next changed.

## What the kit does not do yet

- **Persistent contexts.** `signedOut(chromium)` gives the options for `launchPersistentContext`, but there is no
  helper and no look at the command line for it (the serial monitor's `pico.mjs` keeps a profile with the owner's one
  grant, the only profile that is not temporary).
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

## What is left for the old harnesses

They move when next changed (the review's rule), not in one go. Counted today, outside the Log hub's folder:

| What | Count |
| --- | --- |
| Fixed pauses (`waitForTimeout`) | 1,139 (none in the kit or `site/`) |
| Files that start a browser through Playwright themselves | 74 in 10 folders |
| … of them without `msImplicitSignin` | 39 (the review said three): Smith chart 26, resistor 6, INL & DNL 2, Python 2, PDF 1, QR reader 1, serial monitor 1 (`lib.mjs`, used by all its areas) |
| … passing it the old way, which drops Playwright's 16 | 4: `plotter/ui-lib.mjs`, `fft/ui-lib.mjs`, `python/handover.mjs`, `serial/pico.mjs` |
| … through a helper with its own copy of Playwright's list | The EM simulation's 31, through its new `edge.mjs` (another agent's, not committed when this was counted) |
| Files that start `msedge.exe` directly (one entry, correct) | `serial/background.mjs`, `serial/storage.mjs`, `bench/ui/cdp.mjs` |
| `next build` and `next start` launchers of their own | One per tool with a page check (plotter, FFT, INL & DNL, serial monitor, Smith chart, EM simulation, …), each on a fixed port |

The cheapest first move for a tool is its launcher: replace the body of its `launchBrowser`/`launchEdge` with the kit's
`launch({ chromium })` (one file for the plotter, the FFT tool and the serial monitor; every script for the Smith
chart and the resistor lookup, which have no shared launcher).
