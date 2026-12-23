# The harness kit

One way to start and stop the browser and the server, to wait, to press and to count, for every harness under
`scripts/harness/` (T3 of [docs/testing/review-2026-12.md](../../../docs/testing/review-2026-12.md)). Plain `.mjs`,
no packages of its own: it takes playwright-core from a harness that has it. New harnesses use it; an old one moves
when it is next changed. What was taken from which harness, and what the kit does not do yet, is in
[docs/testing/notes-T3.md](../../../docs/testing/notes-T3.md).

```js
import { … } from '../kit/index.mjs';
```

Check the kit itself with `node scripts/harness/kit/selfcheck.mjs` (77 checks, about 35 s; a group alone:
`… selfcheck.mjs flags`; `--next` also tries `next start`). `npm run check:repo` refuses a script under `scripts/`
that starts Chromium or Edge any other way than through the kit (`scripts/check-launches.mjs`, with its dated list
of the files that still do).

## An example

```js
// The text case converter turns a sentence into snake_case, on a desktop and on a phone.
import { click, desktop, harness, launch, phone, serveStatic, type, waitForText, watchPage } from '../kit/index.mjs';

const h = harness('text-case-ui', { alone: (name) => `node scripts/harness/text-case/ui-convert.mjs ${name.split(':')[0]}` });
const { base } = await serveStatic(); // out/ of `npm run build:export`, on a free port
const { browser } = await launch(); // Edge, signed out
for (const [name, context] of [['desktop', await desktop(browser)], ['phone', await phone(browser)]]) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  const page = await context.newPage();
  const watch = watchPage(page, { base });
  await h.guard(`${name}: a sentence becomes snake_case`, async () => {
    await page.goto(`${base}/text-case/main`);
    await type(page, '[aria-label="Input"]', 'hello big world');
    await click(page, page.getByRole('button', { name: 'snake_case' }).first());
    await waitForText(page, 'hello_big_world');
  });
  if (name === 'desktop') h.check('desktop: no error and no request elsewhere', watch.problems().length === 0, watch.problems());
  await context.close();
}
await h.exit({ expect: process.argv[2] ? 1 : 3 }); // summary, results line, browser and server ended, exit code
```

## Browser (`browser.mjs`)

| Export | What it does |
| --- | --- |
| `launch({ chromium, channels, headless, args, disableFeatures, enableFeatures, … })` | Starts Edge through Playwright (else Chrome, else Playwright's Chromium), **signed out**, and returns `{ browser, name, channel, version, commandLine, features, enabled, close }`. `chromium` is the caller's; without it, playwright-core of the plotter harness (or the first harness that has it). Other options go to `chromium.launch`. A harness's own switches go in `args` as they are (GPU, fake camera, memory info) |
| `launchPersistent(profile, { chromium, channel, headless, args, … })` | The same for a profile that is kept between runs (`chromium.launchPersistentContext`; the serial monitor's `pico.mjs`, where the owner granted a port once). `profile` is a folder of the harness's own. The command line is read from `chrome://version`. Returns `{ context, commandLine, features, enabled, close }` |
| `signedOut(chromium, { args, disableFeatures, enableFeatures })` | The `{ args, ignoreDefaultArgs, features, enabled }` that both use |
| `playwrightDisabledFeatures(chromium)`, `playwrightEnabledFeatures(chromium)` | The features Playwright disables and enables itself, read from this playwright-core at run time |
| `commandLineOf(browser)`, `signedOutProblems(commandLine, features)` | The running browser's own command line, and what is wrong with one (an empty list when nothing is) |
| `spawnEdge({ headless, args, disableFeatures, url })` | Starts `msedge.exe` itself for what Playwright cannot test (a hidden or minimised tab), signed out, on a profile in a temporary folder. Returns `{ pid, port, endpoint, cdp, profile, commandLine, close }`; `close()` ends it by its pid and removes the profile |
| `cdpClient(url)` | A small CDP client: `send(method, params, sessionId)`, `on(listener)`, `close()` |
| `desktop(browser)`, `phone(browser)` | A context of 1280 × 900, and one of 390 px with touch |
| `playwright(from)`, `edgePath()` | playwright-core from a harness's `node_modules`; where Edge is installed (`HARNESS_EDGE` overrides) |

**Signed out.** A new Edge profile signs in to the Windows user's Microsoft account and syncs unless Edge gets
`--disable-sync` and the feature `msImplicitSignin` disabled. Playwright passes `--disable-sync` and one
`--disable-features=…` of its own, and a second `--disable-features` in `args` *replaces* the first (the browser keeps
the last). So never write `args: ['--disable-features=…']` beside Playwright: `launch` takes Playwright's entry out and
passes one merged entry (features given in `disableFeatures` or the old way in `args` join it), then asks the browser
for its command line and closes it again unless the single `--disable-features` there holds Playwright's entries and
`msImplicitSignin`. `--enable-features` is replaced by a later one in the same way, so a harness's own
(`--enable-features=Vulkan` in `args`, or `enableFeatures`) is merged with Playwright's into one entry too, and looked
for on the command line. Every profile is a temporary folder that is removed (`launchPersistent` keeps the folder it
is given); the kit never opens the owner's own profile. With `HARNESS_SHOW_FLAGS=1` each start prints the feature
switches of the browser's own command line, for any harness script:

```
HARNESS_SHOW_FLAGS=1 npx tsx ui.mjs http://127.0.0.1:3020     (in scripts/harness/resistor)
[kit] Edge 159.0.4402.72 started signed out: --disable-features=…,msImplicitSignin --enable-features=… --disable-sync
```

## Measuring (`measure.mjs`)

| Export | What it does |
| --- | --- |
| `screenFit(page, { screen })` | Whether the page fits its screen's width: `{ fits, over, pageWidth, width, problems, … }`. `over` is how many px reach past the screen, `problems` says it in words and names up to three elements. `screen` is the page's own viewport width unless given |
| `sideways({ screen })` | The measure itself, for `page.evaluate(sideways, { screen })`: `{ width, zoomedOut, scrollWidth, moved, wide, cut, reach }` |

Never ask `document.documentElement.scrollWidth > innerWidth` (BL723). On a phone it cannot fail: a page wider than
the screen is shown zoomed out and `innerWidth` grows with it. And on a page whose root or a box hides its overflow
the document never gets wider: what sticks out is cut off. `screenFit` compares the screen's own width with the right
edge of what is on the page: it fails when the page moves sideways or is zoomed out, and when a control or a text
begins on the screen and ends past it with nothing around it that scrolls sideways.

## Server (`server.mjs`)

| Export | What it does |
| --- | --- |
| `serveStatic({ dir, port, virtual })` | Serves a folder (`out/` unless given) on 127.0.0.1 as GitHub Pages does, in this process. `port: 0` (the default) takes a free port. Returns `{ base, port, stop }` |
| `startNext({ port, root, path })` | `next start` on the build in `.next`; waits until `path` answers. Returns `{ base, port, pid, stop }` |
| `buildNext({ root })` | `next build`, tried once more when it fails (Next.js stops an agent's first build on an advisory), `next-env.d.ts` and `AGENTS.md` written back |
| `startProcess({ command, args, port, path, timeout, what })` | Any server command: waits until it answers, fails with what it printed when it ends first |
| `portInUse(port)`, `freePort()` | Whether anything answers on a port; a port that is free now |

A port that already answers is refused with "port N is already in use: stop what serves it first" (the kit never
stops a process it did not start). `stop()` ends the process with its children by the pid the kit got and waits until
the port is free. The same happens on every way out of the process: the end, `process.exit`, an uncaught error,
Ctrl+C. A harness stopped from outside (a time limit, Task Manager) runs no code; a Node server the kit started
notices within a second and ends itself (`orphan.mjs`).

## Waiting (`wait.mjs`)

| Export | What it does |
| --- | --- |
| `waitFor(what, fn, { timeout, every, saw })` | Polls `fn` until it gives something truthy and returns it. At the limit: "waited 10 s for *what*; there was: …" (`saw()` says what was there; else the last value or error) |
| `waitForText(page, textOrPattern, { timeout, gone })` | Until the text shows in the page or one of its fields (or is gone); the failure quotes what the page read |
| `watchPage(page, { base, ignore })` | Records page errors, console errors and requests to another origin; `problems()` lists them |
| `waitForDownload(page, act, { timeout })` | Does `act()` and returns the file that arrived: `{ name, bytes, text() }` |
| `shownText(page)` | The page's text and its fields' values |
| `settle(why, ms)` | The one honest pause: when the check is that nothing happens. `why` is required, at most 5 s |
| `never(what, fn, { during })` | Watches that `fn` stays falsy for a while; fails the moment it does not |
| `withLimit(what, promise, ms)` | A limit for a single call that has none |

`page.waitForTimeout` is never needed. The summary counts the deliberate pauses.

## Pressing (`press.mjs`)

| Export | What it does |
| --- | --- |
| `click(page, target, { timeout })` | Waits until the target is shown and enabled, then clicks with the pointer. Fails with "not shown", "disabled" or what covers it; `force` is refused |
| `type(page, target, text, { clear, delay })` | Clicks the field, selects what is there and types over it, key by key |
| `key(page, combo, { on })` | Presses a key or combination; with `on`, on that element once it is shown |
| `tap(page, target)` | A finger's tap, in a `phone` context |

A target is a selector (its first match) or a Playwright locator.

## Counting (`count.mjs`)

`const h = harness(tool, { alone, expect, quiet })`, then:

| Method | What it does |
| --- | --- |
| `h.check(name, ok, detail)` | A check that ran. A failure prints the detail and `alone(name)`: the command that runs it by itself |
| `h.skip(name, why)` | A check that did not run, and why. Never counted as passed |
| `h.guard(name, fn)` | Runs `fn`: passed when it returns, failed with the error's first line when it throws |
| `h.done({ expect })` | Prints "tool: 12 passed, 0 failed, 1 skipped in 8.2 s (…)", adds the results line, returns the exit code |
| `h.exit({ expect })` | `done`, then ends everything the kit started, then leaves with the exit code |

The exit code is 1 when a check failed, **when no check ran**, or when fewer ran than `expect`.

In Git Bash an argument that starts with a slash (a route, as in `node scripts/harness/site/routes.mjs /hash/main`)
is turned into a Windows path before Node sees it: put `MSYS_NO_PATHCONV=1` in front of the command there.

## The results list (`results.mjs`)

Every run that ends through `h.done()` adds one JSON line to `.local/harness-results.jsonl` (git-ignored): date,
commit (and whether the tree had changes), tool, arguments, passed, failed, skipped, seconds, the PC's load when the
run began, browser and Node version, and the names of the checks that failed or were skipped.

```
node scripts/harness/kit/results.mjs [tool] [--last 20]
```

prints, per tool and arguments, the checks whose outcome changed between runs, one letter per run (`.` passed, `F`
failed, `s` skipped), and how many of the changes came with the same code. `HARNESS_RESULTS=off` writes no line
(use it when breaking something on purpose); `HARNESS_RESULTS=<file>` uses another file.

The load is the share of all processors in use by other programs: the system's one-minute average where it keeps one;
on Windows, which keeps none, a sample of 0.4 s taken before the kit starts a browser or a server (`loadOver` says
which).
