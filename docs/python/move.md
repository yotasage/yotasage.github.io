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
| M5 | **The old address is changed last**, after the owner has used the new one: `/python/main` on this site becomes a stub that unregisters the old service worker, offers the Scratchpad export and links on; the home card (`lib/ui/toolCatalog.ts`) links to `https://python.yotasage.com/python/main`. Data moves by export and import, never through a live bridge between the origins. |
| M6 | **Settings and the Scratchpad start empty on the new origin** (theme, language, layout, files): the stub says so and how to carry files over. |

## Steps

| Step | What | Done when |
| --- | --- | --- |
| PM0 | This plan; a local trial: the full export, pruned by hand to M4's list (106 MB of the 179 MB export), served alone by the harness (`node ui.mjs --no-build`, Edge). | The playground's UI checks pass there, apart from those that open other routes of the site. **Done 2026-12-13:** 105 of 107 passed in Edge; the two failures are the checks that leave by the home link (the trial's `/` sends the visitor back to the playground), which M3 changes. |
| PM1 | The standalone switch (M3) and the prune script (M4) in this repository, with a check in `scripts/harness/python/`. | `npm run verify` passes; the harness's UI checks pass against the pruned output served alone; without the switch `out/` is byte-identical to before. **Done 2026-12-14:** `lib/ui/standalone.ts` (`mainSiteHref`, `SITE_ORIGIN`; citations and share links through `lib/citation.ts`), `scripts/python-standalone.mjs` (102.6 MB, 1,150 files; it also keeps `og/home.png` for `/licenses` and `/404`, and refuses an export built without the switch), `scripts/harness/python/standalone-check.mjs` (10 of 10) and `node ui.mjs --standalone` (Edge: 107 of 107, the home link answered by a stub page). The References link goes to the main site rather than copying `references.html`. Without the switch the export has the same 1,261 files and every page is the same apart from the build ID, the hashed asset names and the footer's content hash of the five routes whose sources changed: Next does not inline an unset `NEXT_PUBLIC_` variable, so the helper is in the bundle and reads `undefined` (false) at run time, and 139 of 707 chunks get new names; byte-identical is not reachable with the helper in the code. |
| PM2 | The workflow in `yotasage/python-playground` (the owner approves the push), Pages source switched to GitHub Actions. | `https://python.yotasage.com/python/main` serves the playground over HTTPS, `http://` redirects to `https://`. |
| PM3 | The owner uses the new address. | The owner says so. |
| PM4 | M5: the stub, the home card, `CLAUDE.md`, `docs/python/` and the Log hub plan's D52 marked done. | `npm run verify` passes; the old address leads to the new one with the export offered. |

## Open

- T5 (the serial monitor's Python devices in a frame from the new origin) follows the reviewers' list in reviews.md;
  not part of this move.
- Whether `/` should later be the playground itself instead of a page that sends the visitor on.
