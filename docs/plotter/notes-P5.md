# P5 notes: lazy loading and the first-load budget

Run: Claude (Claude Code, Opus), on the workstation (Windows 11), 2026-12-06; branch `plotter`. Browsers: Edge 158
headless for `npm run ui` and `npm run perf`, Playwright's WebKit for the WebKit run. Started from `8698e5d` (P4b).

## Result

| Budget | Before | After | Verdict |
|---|---|---|---|
| B-JS (first-load JS of `/plotter/main`, gzip 9) | 403.2 kB gzip, 1381.6 kB raw, 16 scripts (S1c) | **281.6 kB gzip, 905.7 kB raw, 18 scripts** | ≤ 282 kB: PASS |
| B-START (cold start to the drawn example) | 372 ms at S1c (before the data worker of P3; HEAD was not re-measured) | **666 ms** (runs 518 / 700 / 666 ms; FCP 520 ms) | ≤ 1.5 s: PASS |

B-JS is now judged by `perf.mjs` (≤ 282 kB gzip: the S1c baseline − 30 %). The same method (every
`/_next/static/**.js` the served HTML names, gzip level 9) on `/text-case/main` gives 276.9 kB: the site's shared
code (React and Next.js 75 kB, the site-wide i18n of `common`, `home` and `pdfTools` 27 kB, the PDF tool list 12 kB,
`page-meta.json` and citations 30 kB, the build manifest 5 kB, …) is about 176 kB of every page's first load, so the
plotter's own first-load code went from about 227 kB to about 106 kB gzip. The margin under the budget is small (0.4 kB):
a later step that adds page code must load it on first use too, or take something shared out of `_app` (the
site-wide i18n and `page-meta.json` are the largest; a site-wide change, not done here).

## What loads on first use

Measured along the way (the served build, gzip 9; each step on top of the one before):

| Change | First load (gzip) |
|---|---|
| Earlier agent's moves (LocalHost to `localHost.ts`, `exportBasics.ts`, `render/full.ts`) and the `next/dynamic` swaps of the guide (KaTeX 75 kB), examples gallery, Export, Shortcuts, CSV mapping, data table dialogs, command palette and Style panel; dialogs mounted from first opening (`useOpenedOnce`); `signalNames` out of `studioJobs.ts` (formula engine `math.ts` and decoders no longer on the page); type-only imports | 308.9 kB |
| `AnalysisPanel` lazy; the workspace reader (`workspace.ts`, `validateFigure.ts`) by `await import` in `usePlotterSession`; `checkRequest` out of `protocol.ts` into `worker/checkRequest.ts` (so `validateFigure.ts` leaves the page) | 295.6 kB |
| Norwegian plotter strings in `lib/ui/i18n/plotter{,Shell,Studio}Nb.ts`, loaded by `registerI18nNbLoader` only when Norwegian is chosen; the Data tab, span inspector, selection bar, axis popover and context menu lazy | 285.6 kB |
| The left Inspector tab as `InspectorTab.tsx`, `LoadPanel` behind a gate, the right panel's item properties as `ItemProperties.tsx` | 281.6 kB |

- Views and panels show a small "Loading…" with a spinner (`plotter-lazy-loading`) in their place while the chunk
  arrives; dialogs show it centred over the page. On the local server every part opened in 55–150 ms on first use
  (`ui-lazy.mjs` prints the times); the Guide fetches two scripts (KaTeX and the guide).
- The canvas's selection bar, axis popover and context menu and the load panel show nothing while their small chunk
  arrives (they are mounted only while shown; the load panel from the first read on).
- The analysis panel under the plot asks for its chunk right after the first render, so it is there before anyone
  reaches it; the first example is drawn by the data worker meanwhile.
- The workspace reader is asked for at mount, in parallel with the data core's `store.restore`, so a restore waits for
  no extra round trip; Open workspace and Save use the same promise.
- Norwegian: the page renders in English until `I18nProvider` has read `site.lang` (as before), then the plotter's
  Norwegian strings arrive in one chunk and the page re-renders (`notifyListeners`). `check-repo.mjs` checks a
  `<stem>Nb.ts` file against its `<stem>.ts` (a missing or extra key still fails).
- Install-ready rules hold: every lazy chunk is one of the site's own `/_next/static/` files (the session check "every
  request is same-origin" passes), nothing new is kept in memory only, and files still come in through one way
  (`openFiles`).

## Checks

- `npm run perf -- --only B-JS,B-START,B-PAN,B-LONG` (Edge, worker host, against `next start`):

  | Row | Result | Verdict |
  |---|---|---|
  | B-JS | 281.6 kB gzip (905.7 kB raw, 18 scripts) | PASS (≤ 282 kB) |
  | B-START | drawn 666 ms (518 / 700 / 666 ms) | PASS |
  | B-PAN (gen-10M-4ch) | work p95 3.2 ms, p99 3.4 ms; worker frame p95 2.3 ms | PASS |
  | B-PAN (preset) | work p95 1.8 ms, p99 2.0 ms | NOTE |
  | B-LONG | 0 long tasks | PASS |
- `npm run ui` (with the new `lazy`/`lazynb` area): Edge, worker host: the full run gave 152 PASS, 3 FAIL, 1 XFAIL, the 3 FAILs where `ui-panels.mjs` and `ui-undo-fields.mjs` read the Style panel and the Data tab right after their click; they now wait for the lazy part (8 s), and those two areas run again passed (19 PASS, 0 FAIL); Edge with `PLOTTER_HOST=local` 162 PASS, 0 FAIL, 1 XFAIL; WebKit 162 PASS, 0 FAIL, 1 XFAIL, 1 SKIP; no XPASS. The session check "every request is same-origin" passes in all three.
- `npm run check` (harness): 151 PASS, 0 FAIL, 7 SKIP. The site's `npm run verify` (typecheck, unit tests, check:repo, static export) passes.
