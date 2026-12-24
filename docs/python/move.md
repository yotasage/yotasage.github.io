# Moving the Python playground to python.yotasage.com

Why: decisions D52 and D82 in [../log-hub/plan.md](../log-hub/plan.md) ("The playground's own domain") and the
reviewers' notes on O10 in [../log-hub/reviews.md](../log-hub/reviews.md). A visitor's Python code must not reach this
site's storage, `BroadcastChannel` or Web Locks, so the playground gets an origin of its own before the Log hub ships.
Branch `python-move`, worktree `E:\repos\yotasage-python-move`.

## Set up (2026-12-13, owner with Claude)

- `yotasage.com` is verified for the GitHub account (TXT `_github-pages-challenge-yotasage`, kept for good).
- Cloudflare DNS: CNAME `python` → `yotasage.github.io`, DNS only (grey cloud). No wildcard record, and no record for
  the bare domain or `www`: this site stays at `yotasage.github.io`.
- `yotasage/python-playground` (public): a one-line placeholder `index.html` on `main`, Pages from `main` `/`, custom
  domain `python.yotasage.com`, certificate issued (until 2027-03-13), Enforce HTTPS on. The first deploys failed on
  GitHub's side ("Deployment failed, try again later") during a GitHub Webhooks incident; nothing was wrong in the repository.

## Decisions (Claude's, 2026-12-13; the owner may change any)

| | |
| --- | --- |
| M1 | **`python-playground` builds from this public repository**, so no push key or token is stored here (the reviewers' advice). Its workflow checks out `yotasage/yotasage.github.io` at `main`, runs `npm ci` and the static export with the standalone switch (M3), keeps the playground's part (M4) and deploys it with `actions/deploy-pages` (Pages source: GitHub Actions). It runs every day, on a push to `python-playground` and with a button (`workflow_dispatch`). The build logic (the prune script) lives in this repository, so it changes with the code it builds. |
| M2 | **Same paths as today at the root of the new origin**: `/python/main`, `/python/*`, `/pyodide/`, `/monaco/`, `/_next/` and the rest of the service worker's `ALLOWED_PREFIXES`. Every path in `lib/python/origin.ts` and `public/python/coi-sw.js` is absolute, so nothing in the runtime changes. `/` is a small page that sends the visitor on to `/python/main`. |
| M3 | **One build switch, `NEXT_PUBLIC_PYTHON_STANDALONE=1`**, read in one module. Links from the playground to the rest of the site become absolute links to `https://yotasage.github.io`. The site already hard-navigates out of `/python/` (the `hardExit` branches, so the page leaves its COOP/COEP context), so the switch only puts the main site's origin in front of those hrefs, through one helper: the header's home pill (`components/UI/ToolHeader.tsx`), the footer (`components/SiteFooter.tsx`: References and Licenses; GitHub and Report an issue are absolute already), the command palette's `navigateTo` (`components/UI/CommandPalette.tsx`, every tool of `lib/ui/toolCatalog.ts`), "Open PDF tools" (`components/Python/PdfPreview.tsx`) and the 404 page's suggestions (`pages/404.tsx`). The Cite dialog's URL comes from `lib/citation.ts` and `SITE_ORIGIN`. The canonical URL and Open Graph URL (`SITE_ORIGIN` in `components/PageHead.tsx`) become `https://python.yotasage.com`. Without the switch, the site builds exactly as before. |
| M4 | **The prune script** copies from `out/` only: `python/` (the page and its workers), `pyodide/`, `monaco/`, `fonts/`, `flags/`, `_next/`, `og/python.png`, `pdfjs/`, `favicon.ico`, `licenses.html` (the playground serves vendored files, so their licences are shown on its origin too), `404.html`, and a `robots.txt`; it writes `index.html` (M2). It fails the build if a file that `python/main.html`, `coi-sw.js` or `origin.ts` names is missing. |
| M5 | **The old address is changed last**, after the owner has used the new one: `/python/main` on this site becomes a hand-over page that unregisters the old service worker, says that the playground has moved and forwards to `https://python.yotasage.com/python/main` (keeping `?net=` and the hash), with a visible link for when it does not; the home card (`lib/ui/toolCatalog.ts`) links there. No export (owner, 2026-12-14), and never a live bridge between the origins. |
| M6 | **Settings and files start empty on the new origin** (theme, language, layout, files, kept packages): the hand-over page says so. No export (owner, 2026-12-14). |

## Steps

| Step | What | Done when |
| --- | --- | --- |
| PM0 | This plan; a local trial: the full export, pruned by hand to M4's list (106 MB of the 179 MB export), served alone by the harness (`node ui.mjs --no-build`, Edge). | The playground's UI checks pass there, apart from those that open other routes of the site. **Done 2026-12-13:** 105 of 107 passed in Edge; the two failures are the checks that leave by the home link (the trial's `/` sends the visitor back to the playground), which M3 changes. |
| PM1 | The standalone switch (M3) and the prune script (M4) in this repository, with a check in `scripts/harness/python/`. | `npm run verify` passes; the harness's UI checks pass against the pruned output served alone; without the switch `out/` is byte-identical to before. **Done 2026-12-14:** `lib/ui/standalone.ts` (`mainSiteHref`, `SITE_ORIGIN`; citations and share links through `lib/citation.ts`), `scripts/python-standalone.mjs` (102.6 MB, 1,150 files; it also keeps `og/home.png` for `/licenses` and `/404`, and refuses an export built without the switch), `scripts/harness/python/standalone-check.mjs` (10 of 10) and `node ui.mjs --standalone` (Edge: 107 of 107, the home link answered by a stub page). The References link goes to the main site rather than copying `references.html`. Without the switch the export has the same 1,261 files and every page is the same apart from the build ID, the hashed asset names and the footer's content hash of the five routes whose sources changed: Next does not inline an unset `NEXT_PUBLIC_` variable, so the helper is in the bundle and reads `undefined` (false) at run time, and 139 of 707 chunks get new names; byte-identical is not reachable with the helper in the code. |
| PM2 | The workflow in `yotasage/python-playground` (the owner approves the push), Pages source switched to GitHub Actions. | `https://python.yotasage.com/python/main` serves the playground over HTTPS, `http://` redirects to `https://`. **Done 2026-12-14:** with the owner's OK, `main` took in `python-move` (`1dd5ac5d`) and was pushed, the Pages source became GitHub Actions and the workflow went to `python-playground` (`502edda`, the placeholder and `CNAME` removed); the first run passed check, build, deploy and record. `node ui.mjs --standalone https://python.yotasage.com` (Edge) then passed 106 of 107: the request blocks of the examples and packages checks now let the host under test through (they had aborted every request to it); the one failure was the first check timing out on the very first load from the network, which passed in the three runs before. One run also saw a Monaco page error (`[createInstance] ... depends on UNKNOWN service ICodeLensCache`) in the plots checks, not seen in the three other runs nor locally; watch for it. |
| PM3 | The owner uses the new address. | The owner says so. **Done 2026-12-14:** the owner tested the playground at python.yotasage.com; everything works. |
| PM4 | M5: the stub, the home card, `CLAUDE.md`, `docs/python/` and the Log hub plan's D52 marked done. | `npm run verify` passes; the old address leads to the new one (no export: owner, 2026-12-14). **Done 2026-12-14 on `python-move-2`** (the Log hub plan's D52 is left to that session): see "PM4: the old address" below. |
| PM5 | `/python/harness` off this site's origin: the engine harness only in the standalone build, its checks moved there (owner's OK, 2026-12-14). | `npm run verify` passes; `npm run check` passes against the standalone build; `npm run handover` proves this site's `/python/harness` loads no Python and registers no service worker; `ui.mjs` passes in Edge. **Done 2026-12-14 on `python-move-3`:** see "PM5: the engine harness" below. |
| PM6 | The playground's files and code off the main site (BL507). | The main export has none of them and nothing asks for them; the standalone site is as before. **Done 2026-12-24:** see "PM6" below. |

## PM2: the workflow (prepared 2026-12-14, not pushed)

The files for `yotasage/python-playground` are kept here, in [python-playground-repo/](python-playground-repo/):
[.github/workflows/deploy.yml](python-playground-repo/.github/workflows/deploy.yml) and
[README.md](python-playground-repo/README.md). Copy them to that repository's root when the owner approves.

- **Jobs.** `check` resolves the site commit with `git ls-remote`, which needs no token because the repository is
  public. `build` checks out the site at that commit with `fetch-depth: 0`, runs Node 22 and `npm ci`, the same checks
  as `nextjs.yml` (typecheck, tests, `check:repo`), then `NEXT_PUBLIC_PYTHON_STANDALONE=1 node
  scripts/build-export.mjs` and `node scripts/python-standalone.mjs out out-python`, and uploads the artifact with a
  retention of 1 day. `deploy` uses `deploy-pages`; it is the only job with `pages: write` and `id-token: write`.
  `record` commits `built-from.txt` with the `GITHUB_TOKEN`, and pushes made with that token start no new runs. The
  action versions are the same as in `nextjs.yml`.
- **When it builds.** Once a day at 03:23 UTC (owner, 2026-12-14: daily, not hourly), a check of a few seconds. It builds only when the site's `main` has moved
  since `built-from.txt` and the site's own Pages workflow (`nextjs.yml`) has finished with success for that commit.
  A broken `main` is therefore not built; a run that has not finished is tried
  again the next day. If the API cannot be read, the check warns and builds anyway. It also builds on a push to
  `python-playground`'s `main` (not for `built-from.txt` or the README), and with `workflow_dispatch` (`ref`: a
  branch or a full SHA; `force`).
- **Fixed in the draft.**
  - A shallow checkout would have given wrong footer dates, commits and citations, because
    `generate-page-meta.mjs` reads `git log` for each route; the checkout now has `fetch-depth: 0`.
  - The checks did not run before the build; they now do, as in `nextjs.yml`.
  - The output folder was `dist/`, which `next build`'s `tsc` would read if the folder were left behind; it is now
    `out-python/`, which tsconfig excludes.
  - The scheduled build now waits for the site's own deploy to pass.
  - Tags are not resolved (an annotated tag's `ls-remote` SHA is not a commit).
  - `NEXT_TELEMETRY_DISABLED=1`.
- **Checked locally.**
  - The YAML parses with the jobs, needs and permissions above.
  - The check step's script was run with `schedule` (new commit: builds after the gate; same commit: skips), `push`
    (rebuilds), and `workflow_dispatch` with an unknown branch (fails with an error).
  - The build steps ran on Node 22 in the worktree, except `npm ci`, which would replace the worktree's
    `node_modules`; the site's own CI runs `npm ci` on Node 22 with the same lockfile.
- **Facts behind it** (from GitHub's docs, 2026-12-14):
  - Standard runners are free in public repositories.
  - Pages' limit of 10 builds an hour does not apply to Actions workflows.
  - Schedules in public repositories are switched off after 60 days without activity; the commits to
    `built-from.txt` count as activity.
  - Free-plan artifact storage is 500 MB, hence the 1-day retention.
- **Going live needs the owner's OK for each of these:**
  1. PM1 on the site's `main`, pushed; or push `python-move` and dispatch with `ref=python-move`.
  2. Pushing the workflow and README to `python-playground`; the placeholder `index.html` and the `CNAME` file can go,
     since an Actions deploy does not use them.
  3. Switching that repository's Pages source to GitHub Actions. The custom domain and Enforce HTTPS stay.

## PM4: the old address (2026-12-14)

- **The page.** In the main site's build, `pages/python/main.tsx` renders `components/Python/PythonMoved.tsx`, with a
  `noIndex` head, so the sitemap leaves it out. Under the switch it still renders the playground.
- **What the page does.** It unregisters every service worker whose scope is `/python/` (the old `coi-sw.js`, which
  may still be serving the page). Then it forwards with `location.replace` to
  `https://python.yotasage.com/python/main`, keeping the query (`?net=`; the new origin asks again before any network
  use) and the hash. It forwards at most 3 s after the page starts, even if unregistering hangs.
- **What it says.** The playground has moved, and files and settings start empty there. A button leads to the same
  address, also without JavaScript. Texts in EN and NB are in `lib/ui/i18n/python-move.ts`. No export (owner,
  2026-12-14).
- **Links to the new address.** The home card, the command palette and the 404 suggestions use
  `https://python.yotasage.com/python/main` (`lib/ui/toolCatalog.ts`; `toolPath` strips the origin for
  `findToolByPath`, the 404 slugs and search). `check-repo` accepts that link for `pages/python/main.tsx`.
- **The standalone build's links are as in PM1.** `mainSiteHref` leaves `/python/*` local, so nothing on the new
  origin leads back to the hand-over page, and the hand-over page links only to the new origin.
- **What stays on the main site.**
  - `/scratchpad/main` has its own storage (`yotasage-notepad-db`) and uses `/monaco/`.
  - `pages/python/harness.tsx` stays for now: the engine checks (`check.mjs`) run on the main build's
    `/python/harness`.
  - The heavy files (`public/pyodide/` 48 MB, `public/python/`) and the playground's page chunk are still in the main
    export. Removing them is not a one-line change (the site's workflow runs `next build` itself, and the engine
    checks must move first), so it is BL507 (done: PM6).
  - W1's warning still names Scratchpad, which the new origin does not have: BL508.
- **Checks.**
  - `npm run handover` (new): 15 of 15 in Edge, Firefox and WebKit, 5 checks each. It checks the home card's link, the
    page's text and noindex, the old service worker registered, then unregistered by the page, the forward with
    `?net=off#keep` kept, the button without JavaScript, and no sideways scroll at 375 px.
  - `npm run ui`, which now always builds and tests the standalone site: 107 of 107 in Edge.
  - `npm run standalone`: 10 of 10.
  - `npm run verify` passes.

## PM5: the engine harness (2026-12-14)

- **Why.** After PM4, `https://yotasage.github.io/python/harness` still ran the engine on this site's origin and
  registered a `/python/` service worker for anyone who opened it.
- **This site.** `pages/python/harness.tsx` renders the engine harness only under the switch. In the main build the
  route is the same `PythonMoved` hand-over page as `/python/main`, with a `noIndex` head. It loads no Python, starts
  no worker and unregisters `/python/` workers.
- **Why a hand-over page and not leaving the route out.** Next builds every file under `pages/`. The deploy's
  `next.config` is written by CI, so pages cannot be excluded there, and `build-export.mjs` requires an HTML file for
  every page.
- **python.yotasage.com.** The prune script leaves `python/harness.html` out of the deployed site, and keeps it only
  with `--with-harness`, as the engine checks use it. It is a test page, not something visitors use. It registers the
  service worker and puts a test API on `window`, including `clearAllPythonData`, on the origin that holds the
  visitors' files. It runs no visitor code and nothing outside the origin can call it, but there is no reason to
  serve it.
- **The checks.** `check.mjs` builds the standalone site, prunes it with `--with-harness` into `out-python/` and serves
  that alone. On the same machine, with other sessions' agents running:
  - before the change (the main build): 415 passed, 14 failed of 429 (Edge warm restart 3.7 s against the 3 s budget,
    and a WebKit packages cascade after a 20 s timeout);
  - after the change (the standalone build): 412 passed, 17 failed of 429, all timing or load. The parts with
    failures were rerun on the same build: Edge examples 48 of 48, corpus and display in all three browsers 193 of
    193. Every check has passed on the standalone build.
  - `npm run handover` adds a sixth check (the route's HTML, no `/pyodide/` or `/python/*.js` request, no service
    worker left): 18 of 18 in Edge, Firefox and WebKit.
  - `ui.mjs`: 107 of 107 in Edge.
  - `standalone-check`: 10 of 10; the deployed site has 1,148 files, without the harness page.
- **Left.** The heavy files (BL507, done in PM6 below). `/python/coi-sw.js` is still served here, but nothing on this
  site registers it any more.

## PM6: the playground's files off the main site (BL507, 2026-12-24)

- **Result.** The main export went from 1,310 files and 177.3 MB to 1,266 files and 129.0 MB. The script of the page
  `/python/main` here has no playground code any more.
- **The files.** [scripts/prune-main-export.mjs](../../scripts/prune-main-export.mjs) removes a list of named paths from
  `out/` after the build: `pyodide/`, `python/rt/`, the six worker and helper scripts and `python/xterm.css`. Both
  `scripts/build-export.mjs` and one step of `.github/workflows/nextjs.yml` run it.
  - It does nothing when `NEXT_PUBLIC_PYTHON_STANDALONE` is 1.
  - It removes nothing and exits 1 when the folder is not an export of the main site (home page, `/python/main` and
    `/python/harness` are looked at), when a page or script that stays asks for a listed file, or when a path leads out
    of the folder through a link. In the deploy that step has `continue-on-error`, so the site then goes out whole.
  - `npm run check:live` asks the live site for the files (404) and for the old service worker (200).
- **Why not the copy scripts.** The playground's workflow runs `npm ci` without the variable and sets it only for
  `build-export.mjs`, so `public/` must always be complete. `npm run dev` needs that too.
- **The code.** `pages/python/main.tsx` and `harness.tsx` load the playground (`components/Python/PlaygroundPage.tsx`)
  and the engine harness (`EngineHarness.tsx`) with `next/dynamic` behind
  `process.env.NEXT_PUBLIC_PYTHON_STANDALONE === '1'`, read in the page itself.
  - Next.js folds that to a constant, and leaves the import out, only when the variable has a value.
    `build-export.mjs` therefore gives `next build` a `0` when nobody set it, and `nextjs.yml` has the same line.
  - Where nobody sets it (`npm run build`, `npm run dev`) the page is the same and the playground's chunks are only
    built, never loaded.
  - `require()` does not work there: the server gets a promise from it, and the standalone site was built with this
    page instead of the playground, a page that forwards to itself. `python-standalone.mjs` now refuses such a site,
    and `npm run standalone` checks that the workbench is in the HTML.
- **What stays here.** The two hand-over pages, `og/python.png`, `/monaco/` (Scratchpad) and `/python/coi-sw.js`: a
  returning visitor's browser asks for its old service worker once more before the page unregisters it.
- **`/licenses`** keeps Pyodide's notices and names `python.yotasage.com/pyodide/` as the place it is served from.
- **To undo it:** take the step "Leave out the Python playground's files" out of `nextjs.yml`, or revert the commit.

## Open

- T5 (the serial monitor's Python devices in a frame from the new origin) follows the reviewers' list in reviews.md;
  not part of this move.
- Whether `/` should later be the playground itself instead of a page that sends the visitor on.
