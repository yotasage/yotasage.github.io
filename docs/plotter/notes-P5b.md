# P5b notes: the site's shared first load

Run: Claude (Claude Code, Opus), on the workstation (Windows 11), 2026-12-06; branch `plotter`. Started from
`312a5c2` (after N1r). Browser: Edge 158 headless.

## Result

First-load JavaScript, measured as B-JS is (every `/_next/static/**.js` the served HTML names, gzip level 9), from
`out/` of `npm run build:export` with `node scripts/harness/site/firstload.mjs`:

| Route | Before | After | Change |
|---|---|---|---|
| `/` | 190.4 kB (13 scripts) | 168.6 kB (11) | −21.8 kB |
| `/text-case/main` | 277.0 kB (17) | 183.3 kB (14) | −93.7 kB |
| `/pdf/main` | 237.4 kB (14) | 200.3 kB (12) | −37.1 kB |
| `/plotter/main` | 282.0 kB (18) | **237.9 kB (16)** | −44.1 kB |

`npm run perf -- --only B-JS,B-START` (plotter harness, `next start`): **B-JS 237.9 kB gzip** (768.5 kB raw, 16
scripts) against ≤ 282 kB: 44.1 kB of headroom for U1. **B-START 652 ms** (runs 656 / 643 / 652 ms; FCP 532 ms),
as at P5 (666 ms).

The code every page shares is now React and Next.js (about 112 kB with the runtime chunks and the build manifest),
the providers of `_app` with `next/link`, the shell's own words (`common`: header, footer, theme, 404, derivation
dialog; English and Norwegian, about 2.3 kB) and the first-paint excerpt of the page metadata (about 1.7 kB): one
14.1 kB chunk plus the 5.4 kB `_app` chunk, where before the translations (27.4 kB), the page metadata and citation
formats (15.1 kB), the PDF tool list (11.8 kB) and the `_app` chunk with the tool catalog (9.4 kB) were 63.7 kB.

## What moved

- **Translations.** `lib/ui/i18nCore.ts` starts with `common` only. `home` and `pdfTools` are registered by
  `lib/ui/i18nRegister/home.ts`, which `lib/ui/toolCatalog.ts` imports (so the home page, 404, command palette and
  settings, which show the catalog, get the words with it) and `pages/references.tsx` (tool titles); `pdfTools` also
  by `i18nRegister/pdf.ts` (the PDF pages). `common.ts` was split: `siteSettings.ts` (settings and command palette),
  `siteShare.ts`, `siteCite.ts`, `siteLicenses.ts`, `siteReferences.ts` and `bibliography.ts`, each registered by its
  dialog, page or component through `lib/ui/i18nRegister/` (`siteSettings`, `siteShare`, `cite`, `siteLicenses`,
  `siteReferences`, `bibliography`). Their keys stay in `lib/ui/translations.ts`, so `TranslationKey` and the EN/NB
  parity check cover them.
- **Page metadata.** `scripts/generate-page-meta.mjs` also writes `lib/generated/page-head.json`: per route the
  title, kind, date, short commit and the hash's first 8 digits (5.2 kB raw). `lib/ui/pageHeadMeta.ts` reads it for
  `PageHead` (the `citation_*` tags, unchanged in the static HTML) and the footer (date, commit, hash and the Cite
  label, as before at first paint). The full `page-meta.json` and the citation formats (`lib/citation.ts`) load when
  the visitor points at or focuses the footer's date, commit and hash (their tooltips show the full commit and hash,
  and the commit link gets the full hash; until then it links the short one, which GitHub resolves) and with the
  Cite dialog, which now takes the route and reads its metadata itself. `check-repo.mjs` checks the excerpt against
  `page-meta.json`.
- **Tool catalog.** `_app` loads `lib/ui/toolCatalog.ts` and `toolPrefs.ts` with `await import` after first paint
  to record the recent-tool visit, so the catalog and the PDF tool list are no longer in `_app`.
- **File inputs.** `DropTarget` and `FilePickerButton` moved from `components/PdfTools/ToolPage.tsx` to
  `components/PdfTools/FileInputs.tsx` (re-exported by `ToolPage.tsx`), so the text case, Base64 image and 3D viewer
  pages no longer load the PDF tools' words (48 kB) and tool list.

Nothing the visitor sees changed at first paint: footer, Cite dialog, language switch, home cards, OG and citation
tags are as before; the footer's tooltips name the full hashes once pointed at.

## How to keep it small

- A string set belongs to the module that shows it: add a file under `lib/ui/i18n/`, list it in
  `lib/ui/translations.ts` and register it with a side-effect import of `lib/ui/i18nRegister/<name>.ts` at the top of
  that module, never in `i18nCore.ts`. Norwegian that only one page needs can wait for Norwegian with
  `registerI18nNbLoader` (P5).
- Nothing in `_app`, `SiteFooter`, `PageHead` or `ToolHeader` may import `toolCatalog.ts`, `lib/pdf/tools.ts`,
  `lib/citation.ts` or `page-meta.json` statically; per-route facts for the first paint go in `page-head.json`.
- A page outside the PDF tools takes file inputs from `PdfTools/FileInputs.tsx`, not `ToolPage.tsx`.
- `node scripts/harness/site/firstload.mjs [--detail] [route …]` (after `npm run build:export`) prints the first load
  per route and, with `--detail`, each script; `MSYS_NO_PATHCONV=1` in Git Bash keeps the routes as they are.

## Checks

- `node scripts/harness/site/routes.mjs` (new; serves `out/` on 3029 with `serve.mjs`, Edge through the plotter
  harness's `playwright-core`): every route of `page-meta.json` and `/404` (68) loads with no page or console errors
  and no request to another origin, shows no untranslated key, has the footer's date, commit and hash, and gets the
  full hash in the tooltip and the full commit link after pointing at the hash (focus where the footer is out of
  the pointer's reach, as under the Python playground). Cite opens with the route's URL on `/`, `/plotter/main`,
  `/text-case/main` and `/pdf/merge`; the command palette, settings and share dialogs open with their words on
  `/text-case/main` and `/resistor/main`; the header's language button switches `/plotter/main`, `/text-case/main` and
  `/pdf/main` to Norwegian. All 68 pass.
- `npm run verify`: PASS (typecheck, 402 unit tests, check:repo with the new excerpt check, build:export).
- `npm run perf -- --only B-JS,B-START` (plotter): both PASS (above).
- Quick checks: resistor, calculator, QR reader, PDF and EM simulation `npm run check` PASS; plotter `npm run ui` with
  `UI_ONLY=lazy,rtb` PASS (24 PASS, 0 FAIL; every request same-origin, no console error).
- Two failures that are on `312a5c2` too (re-run there with this step's changes stashed, same result), not touched
  by this step: the plotter's `npm run check` "stream: gen-raw-50MB.raw … longest reader slice 10.6 ms over 10 ms"
  (10.3–11.6 ms across runs; a timing margin of the data core) and the Smith chart's `npm run check`
  "[tikz pixels] column minimal bw: 0.667 % of pixels differ between pdftoppm and the browser (< 0.5)" (1 of
  1 399 641 checks).
