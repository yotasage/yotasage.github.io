# CLAUDE.md

A personal collection of browser tools (smart calculator, simulation setup calculator, QR code generator and reader, PDF tools, Base64 image
converter, text case converter, 3D viewer, PCB viewer, resistor lookup, Smith chart, EM simulation, INL & DNL analyser), so the owner does not have to use other people's sites with ads and bad design. Next.js 16 Pages Router,
React 19, TypeScript 7, deployed to GitHub Pages at https://yotasage.github.io/.

> **Before starting multi-step work:** For any feature, phase, or plan work beyond a quick single-file fix, **read [docs/agent-workflow.md](docs/agent-workflow.md) before writing code** and follow it (coordinator + one step subagent at a time, targeted briefs, watchdog schedule, verification bar, and per-step commits). **First check whether another session or agent is active in this checkout; if one is, work in a worktree of your own** (see "A folder of your own" under Working with Claude). `AGENTS.md`, `GEMINI.md`, and `.agents/rules/agent-workflow.md` all point here so every AI tool follows the same workflow.

## Hard constraints

- **No server, ever.** The site is a static export. Everything runs client-side (JS or WebAssembly). Not allowed:
  API routes (`pages/api`), `getServerSideProps`, middleware, ISR/`revalidate`, rewrites/redirects/headers in config,
  the default `next/image` loader, dynamic routes without `getStaticPaths`, or features that need a backend service.
  `getStaticProps` is fine (runs at build time). One exception (owner, 2026-12-11): the instrument control tool (the lab bench) may talk to an
  optional local helper program the visitor runs on their own computer, listening on `127.0.0.1` only, for
  instruments a browser cannot reach (LAN, vendor DLLs). It is not a server of the site, the site stays a static
  export, and USB/serial instruments work without it (WebUSB, Web Serial). See [docs/bench/plan.md](docs/bench/plan.md) D1–D2.
- **Every tool is reachable from a card on the main page** ([pages/index.tsx](pages/index.tsx): an entry in `TOOLS`,
  with an icon in `components/Home/ToolIcon.tsx`). Don't add placeholder cards for tools that don't exist.
- **Self-hosted assets only.** No CDN scripts, fonts, workers or wasm. pdf.js files are copied into `public/pdfjs/`
  the 3D viewer's readers and decoders (Open CASCADE, Draco, Basis Universal) into `public/3d/` and the QR code reader's
  zxing-wasm reader into `public/qr/` and h5wasm (the plotter's HDF5 reader) into `public/h5wasm/` on install.
- **Files the user gives a tool never leave the device.** No uploads, no analytics, no third-party requests.
  Owner's direction (2026-12-11): exceptions only for tools the owner names, only with explicit approval from the
  person at the machine, clearly visible while on, and impossible to start any other way. Remote sending only from a
  planned Log hub tool ([docs/log-hub/plan.md](docs/log-hub/plan.md); the local hub is being built since 2026-12-30, the remote link waits for its frozen protocol)
  that the serial monitor and the bench feed tab to tab; the bench talks only to its instruments and local helper. The
  rules (C1–C11, approved 2026-12-11, extended 2026-12-13) and their enforcement: [docs/connections/policy.md](docs/connections/policy.md).
- **Check the licence of a new dependency.** MIT/BSD/Apache-2.0/ISC are fine, and so are (approved 2026-11-25)
  PSF-2.0, HPND/MIT-CMU, the matplotlib licence, CC0/public domain, SIL OFL-1.1 fonts (the full OFL text shown on
  `/licenses`, also when a package leaves it out), and MPL-2.0 for files served unmodified with a link to their source
  (stop and ask before modifying an MPL file, or if it carries the "Incompatible With Secondary Licenses" notice).
  Licences that only forbid changing or selling the files (e.g. BaKoMa CM fonts, Adobe AFM with its notice file kept
  alongside) are fine when the files are served unmodified and free. Every vendored file, including libraries and
  fonts bundled inside a package, is listed on `/licenses`. GPL-only/LGPL-only/AGPL, unknown or missing licences
  need the owner's decision. The owner approved `h5wasm` (2026-12-07; NIST's software licence: keep the notice,
  credit NIST, mark changes; bundled HDF5 under The HDF Group's BSD-style licence, with its LBNL/LLNL notices) as the
  site's HDF5 reader for the plotter and any later tool, chosen over `jsfive` for its full HDF5 coverage; serve it
  unmodified as separate files lazy-loaded from `public/` and list it with every bundled notice on `/licenses`.
  The owner approved `occt-import-js` (LGPL-2.1, Open CASCADE) for the 3D viewer, on the condition that it is served
  unmodified as separate files from `public/3d/occt/` and listed on `/licenses` with a link to its source.

## Build and deploy

- There is **no `next.config` in the repo**. In CI, `actions/configure-pages` (`static_site_generator: next`) creates
  one with `output: 'export'` and `images.unoptimized`, then `next build` writes `out/` and `scripts/prune-main-export.mjs` takes the Python playground's files out of it. So a local `npm run build`
  is *not* a static export: something that breaks the export (see constraints above) passes locally and fails only
  in CI. Check new code against the constraints by reading it, not just by building.
- The Pages source (Settings → Pages → Build and deployment) must be **GitHub Actions**. With "Deploy from a branch",
  GitHub also runs its own Jekyll build on every push, and whichever deploy finishes last wins, so the site can end
  up showing README.md instead of the app.
- CI runs on Ubuntu with Node 22 (`npm ci`); development is on Windows with a newer Node. Import paths must match
  file name case exactly. Unit tests must give the same result on both: CI's V8 12 differs in the last bit of some
  maths (`Math.pow(10, -4)` is a bit low; `lib/plotter/ticks.ts` uses `exp10` for exact powers of ten), and the
  runner sets `TZ=Europe/Oslo` so local-time labels match CI. Node 22 is installed with nvm (owner, 2026-12-10;
  the default stays 26): run `"C:/Users/Jonat/AppData/Local/Author Software/nvm/installs/v22.24.0/node.exe" scripts/run-unit-tests.mjs` to reproduce CI.
- `postinstall` runs [scripts/copy-pdfjs-assets.mjs](scripts/copy-pdfjs-assets.mjs) (→ `public/pdfjs/`),
  [scripts/copy-pdf-wasm-assets.mjs](scripts/copy-pdf-wasm-assets.mjs) (→ `public/pdf-wasm/`, `public/ocr/`),
  [scripts/copy-3d-assets.mjs](scripts/copy-3d-assets.mjs) (→ `public/3d/`), [scripts/copy-qr-assets.mjs](scripts/copy-qr-assets.mjs) (→ `public/qr/`),
  [scripts/copy-h5wasm-assets.mjs](scripts/copy-h5wasm-assets.mjs) (→ `public/h5wasm/`, loaded by URL in `lib/waveforms/h5runtime.ts`),
  [scripts/copy-fonts.mjs](scripts/copy-fonts.mjs) (→ `public/fonts/`, self-hosted Inter Variable and JetBrains Mono Variable),
  [scripts/collect-licenses.mjs](scripts/collect-licenses.mjs) (→ `lib/generated/third-party-licenses.json`, shown by
  `/licenses`; the list is found by scanning imports in `pages/`, `components/`, `lib/`),
  [scripts/generate-sitemap.mjs](scripts/generate-sitemap.mjs) (→ `public/sitemap.xml`, git-ignored), and
  [scripts/generate-page-meta.mjs](scripts/generate-page-meta.mjs) (→ `lib/generated/page-meta.json`, per-route
  last-changed date, git commit, and SHA-256 content hash for [lib/citation.ts](lib/citation.ts); its excerpt
  `page-head.json` is all PageHead and the footer load up front, through `lib/ui/pageHeadMeta.ts`). All outputs are
  git-ignored. After adding, updating, or removing any dependency in `package.json`, always run `npm install` (or
  `npm install --package-lock-only`) so `package-lock.json` and the licence list stay in sync for CI `npm ci`.

## Verifying changes

- `npm run verify`: full verification pipeline — runs `npm run typecheck` (`tsc --noEmit` + `tsc -p tsconfig.strict.json --noEmit`), `npm test` (Node 22 unit tests across `lib/**/*.test.ts` via `scripts/run-unit-tests.mjs`), `npm run check:repo` (static-export bans, case-sensitive relative imports, 40 kB budget/ratcheted allowlist, licence coverage, route/PDF/OG consistency, EN/NB i18n parity, generated page metadata, and `package.json` ↔ `package-lock.json` sync), and `npm run build:export` (local static export into `out/`, automatically cleaning up temporary `next.config.mjs` and restoring `next-env.d.ts`). Run before saying a change is done.
- `npm test`: runs all unit tests under `lib/**/*.test.ts` via `scripts/run-unit-tests.mjs` (zero external dependencies; compiles with `tsc` to a temp dir and executes with Node's built-in `node:test`). **No limit on real time in these** (they fail on a busy PC or CI runner and stop the deploy): count steps or read a counting clock; `check:repo` refuses an `assert` on elapsed real time in a `*.test.ts` file.
- `npm run test:timing`: the limits on how long real work takes, in `lib/**/*.timing.test.ts`, one file at a time; run it on a quiet PC before a merge that touches a timed part. Never part of `verify` or CI (`check:repo` keeps it out). What was moved and how: [docs/testing/notes-T2.md](docs/testing/notes-T2.md).
- `npm run typecheck`: runs both the repo-wide `tsconfig.json` (`strict: false`) and `tsconfig.strict.json` (`strict: true`, `noUnusedLocals: true`, covering shared UI, equation, simsetup, and foundation modules), always without an incremental cache (TypeScript 7.0.2's cache misses changes to global declarations, BL546; `check:repo` keeps `"incremental": false` and `--incremental false`).
- `npm run build`: plain Next.js build (non-export); rewrites import paths in `next-env.d.ts` (`next dev` writes them back), so restore it with `git checkout -- next-env.d.ts` rather than committing the change. Prefer `npm run build:export` or `npm run verify` to match GitHub Pages CI.
- `npm run dev`: dev server on port 3000 bound to `0.0.0.0` (the owner tests on a phone). It stays on 3000 because the
  Gemini cloud session uses it (owner, 2026-12-04); earlier it was 3020 because the Live Preview extension of VS Code
  serves on `127.0.0.1:3000`, which wins over `0.0.0.0:3000` for `localhost`.
- End-to-end tool verification harnesses live in `scripts/harness/`. A new harness starts its browser (Edge, signed out) and server, waits, presses and counts
  with the shared kit `scripts/harness/kit/` (README there; `node scripts/harness/kit/selfcheck.mjs` checks the kit, `node scripts/harness/kit/results.mjs`
  shows checks that changed between runs); an old harness moves onto it when next changed.
- `npm run check:engines` (about 10 s): the calculator's, resistor lookup's and QR code reader's engine checks; `-- smith` for others by
  name. `.github/workflows/checks.yml` runs them on each push to `main`, with the Smith chart once a night, beside the deploy and never stopping it.
- `npm run check:pages` (about 2 minutes, after `npm run build:export`): every page of the export in Edge, six rows each: opens (no error, no missing
  file, **no request to another origin**, title, heading, status note, footer), Tab to the first control, Norwegian and back, dark and light with
  measured contrast, 390 px with touch, and one small task with a known answer per tool. A new tool gets a task in `scripts/harness/site/tasks.mjs`
  or a reason in its `NO_TASK`, or the run fails. Run it before a merge that touches shared parts or several pages; not in CI. [docs/testing/notes-T6.md](docs/testing/notes-T6.md).
- After a change to stylesheets that should not be seen, to shared UI parts or to the version of Next.js: `node scripts/harness/site/cssorder.mjs --before <copy of the old out/>`
  (seconds; names rules that win only by load order and have a new winner), then `stylediff.mjs` beside it. `firstcss.mjs` has each page's first load. Styles that tools
  share go in the global `styles/ui-kit.css` or `ui-fields.css`, never in a CSS module (`check:repo`): [docs/hygiene/notes-first-load-css.md](docs/hygiene/notes-first-load-css.md).
- **After every push to `main`: `npm run check:live`** (commit first; it runs until GitHub is done, about 5 minutes). It waits for GitHub's runs and shows
  what failed, checks that every page on the live site has the pushed commit and content hash, opens each tool in Edge and does the same small tasks
  there (`scripts/harness/site/tasks.mjs`; one marked `notLive` waits until its fix is published). A push is done when this passes.

## Layout and conventions

- Tool entry pages are `pages/<tool>/main.tsx`. **Every file under `pages/` becomes a route**, so helpers go in
  `lib/<tool>/` (framework-free logic) and `components/<Tool>/` (React). Styles are CSS modules in
  `styles/<Tool>.module.css`.
- Each page renders [components/PageHead.tsx](components/PageHead.tsx) (shared `<title>`, meta description, canonical URL,
  Open Graph and Twitter tags, `/favicon.ico`) referencing static `1200×630` social previews in `public/og/`, a home
  link with `components/icons/home.tsx` at the top, and `html, body` styles in `<style jsx global>`. Synthetic built-in
  demo files for the PCB and 3D viewers live in `public/samples/`. The dark background is `#2b2b2b`.
  [pages/_app.tsx](pages/_app.tsx) adds [components/SiteFooter.tsx](components/SiteFooter.tsx)
  (`Cite this tool`/`Cite this page` opening [components/UI/CiteModal.tsx](components/UI/CiteModal.tsx) via
  [lib/citation.ts](lib/citation.ts), `Licenses`, `GitHub`, `Report an issue` paired with
  [.github/ISSUE_TEMPLATE/feedback.md](.github/ISSUE_TEMPLATE/feedback.md), plus per-page last-changed date, commit
  link, and short SHA-256 content hash) to every page in normal document flow.
- Layouts must work at phone width.
- PDF tools: 33 client-side tools / 34 routes under `pages/pdf/` (Phase 1–4 complete) registered in
  [lib/pdf/tools.ts](lib/pdf/tools.ts) (hub tiles on `/pdf/main`), using shared frames/grids/prompts in
  `components/PdfTools/` (`PageGrid`, `PasswordPrompt`, `ContinueWith`) and shared form fields from
  `components/UI/Fields.tsx`. Heavy pdf-lib jobs offload to `lib/pdf/worker.ts` via `lib/pdf/workerClient.ts`,
  `lib/pdf/handoff.ts` chains outputs between tools in memory, and `lib/pdf/breakdown.ts` inspects PDF size
  composition. Phase 4 adds self-hosted QPDF WASM (`public/pdf-wasm/`), Ghostscript 10.08.0 WASM (`public/pdf-wasm/gs/`,
  run in a module Web Worker for PDF/A and vector-preserving max compression; the repo is licensed `AGPL-3.0-or-later`
  in [LICENSE.md](LICENSE.md) to satisfy Ghostscript's AGPL-3.0 terms), and Tesseract.js OCR with bundled
  `tessdata_fast` models (`public/ocr/`). Verify changes with `npm run check` and `npm run ui` in
  `scripts/harness/pdf/` and update the status table/module map in [docs/pdf-tools-plan.md](docs/pdf-tools-plan.md) and
  [docs/pdf-tools-modules.md](docs/pdf-tools-modules.md).
- Citations: entries live in [references.bib](references.bib). Load them with `loadReferences()` from
  `lib/references.ts` **only in `getStaticProps`** (it uses `node:fs`), then cite with the `Bibliography` class in
  `components/Bibliography.tsx` (IEEE style, numbered by first citation). An unknown key stops the build.
- 3D viewer: formats are listed in [lib/viewer3d/formats.ts](lib/viewer3d/formats.ts) and read in
  [lib/viewer3d/load.ts](lib/viewer3d/load.ts) (STEP/IGES/BREP in a worker, [lib/viewer3d/occt.ts](lib/viewer3d/occt.ts));
  the scene is [lib/viewer3d/viewer.ts](lib/viewer3d/viewer.ts). Files a model refers to are matched by name among the
  opened files and never fetched from elsewhere. The page loads three.js only when a file is opened. With several
  files, each is in a group that the Positions panel can move apart; that offset is for the view only, so statistics
  (`withoutOffsets` in `lib/viewer3d/stats.ts`) and saved files (`exportCopy` in `lib/viewer3d/export.ts`) leave it out.
- PCB viewer: built in steps by [docs/pcb-viewer/plan.md](docs/pcb-viewer/plan.md), whose [model.md](docs/pcb-viewer/model.md) must match
  [lib/pcb/model.ts](lib/pcb/model.ts) (millimetres, Y up). Files are recognised by content in
  [lib/pcb/detect.ts](lib/pcb/detect.ts), read and made into a `Board` in [lib/pcb/load.ts](lib/pcb/load.ts) (ZIPs
  expanded with fflate), Gerber in `lib/pcb/gerber/`, Excellon in `lib/pcb/excellon.ts` (read once, plotted with a
  format; files without one are fitted to the pads in `lib/pcb/drill.ts`), the board shape in `lib/pcb/outline.ts`,
  layer kinds and order in [lib/pcb/identify.ts](lib/pcb/identify.ts). Design files (KiCad: `lib/pcb/kicad/`, an
  S-expression reader read one top-level item at a time; Altium: `lib/pcb/altium/`, on the records of `altiumts`, which
  `altium/board.ts` loads with `await import('altiumts')` only when an Altium file is opened, so it stays a chunk of its
  own; `package.json` overrides its `typescript ^5` peer dependency; PADS ASCII: `lib/pcb/pads/`, where `ascii.ts` reads
  the header, units, sections and what each version writes differently, and `planes.ts` makes the plane areas whose
  flood is not saved and the CAM planes; EAGLE XML boards and libraries: `lib/pcb/eagle/`, with an XML reader of its own,
  the design rules in `rules.ts` and the polygons, whose copper EAGLE does not store, drawn from their outlines by
  `pours.ts`) become a `Design`, which `lib/pcb/design/build.ts` turns into layers for every design format (pads as
  flashes, openings from `design/pads.ts`, planes from `Design.planes`: negative, or plane areas under the layer's
  copper, with what they keep clear of cut out; text with the Newstroke stroke font in `lib/pcb/font/`: layout adapted
  from KiCanvas, MIT; glyphs generated from the font author's own CC0 release, never from KiCad's GPL
  `newstroke_font.cpp`; notices in `lib/pcb/font/LICENSE.*.txt`); `design/open.ts` is loaded with `await import` only
  when a design file is opened.
  Text metrics are checked against `kicad-cli` plots and, for Altium, PADS and EAGLE, their prints and Gerber files.
  The view is Canvas 2D in `lib/pcb/render/`: paths are built once per layer (`prepare.ts`; never call
  `closePath()` on a `Path2D`, it is very slow in Chromium), each layer of the picture is drawn into its own canvas
  (`paint.ts`, shared with the PNG export) and composited by `view.ts`: stacked in the layer view, as the board looks
  in the realistic view (chosen by layer kind and side only); gestures move the last frame until they pause.
  Measuring snaps with the grid index of `lib/pcb/points.ts`; exports are in `lib/pcb/export/`. A click is looked up
  with the per-layer item index of `lib/pcb/hits.ts` and described by `lib/pcb/inspect.ts`, which also makes the
  component and net lists and the highlights only from `Board.objects`, `Board.placements` and the layers (so every
  format gets them); the BOM and pick-and-place CSVs (`export/csv.ts`) follow KiCad's position files. PDF
  (`export/pdf.ts`, with `@cantoo/pdf-lib` loaded by `await import`) and DXF (`export/dxf.ts`) are vectors in board
  millimetres; layers with clear items are first flattened with polygon booleans in `export/flatten.ts` (`clipper2-ts`,
  BSL-1.0, also loaded by `await import`). Pick-and-place files over Gerber sets are read by `lib/pcb/pnp.ts` (formats
  recognised by content, column mapping, fitting units and origin to the pads) and drawn as a marker layer per side by
  `lib/pcb/markers.ts`, which `load.ts` loads with the stroke font only when such a file is opened. The KiCad export
  (`export/kicad.ts`, loaded by `await import` when the save card saves a KiCad board) writes an Altium, PADS or EAGLE
  `Board.design` as a `.kicad_pcb` in KiCad 9's format (version 20241229); the warning the card shows before saving
  comes from `export/kicadnotes.ts`. Check a change to it with `kicad-cli` (`pcb export gerbers|svg`, `pcb drc` must
  read the file) and by comparing kicad-cli's Gerbers with the viewer's own layers, as the plan's notes from S9 describe.
- Resistor lookup: built in steps by [docs/resistor/plan.md](docs/resistor/plan.md) (module map, design direction,
  `notes-S<n>.md`; `facts.md` has the tables). Framework-free logic in `lib/resistor/` (E-series, colour code, SMD
  markings, `draw.ts` for the self-contained SVG drawings with the stroke font of `glyphs.ts`, `tikz.ts` for the same shapes as
  TikZ, `export.ts`; the combination search `combine.ts` in a worker through `combineClient.ts`, networks in `network.ts` and
  `analyse.ts`, pasted value lists in `values.ts`, their form in the link and in `localStorage` in `lists.ts`; the design mode: parts in
  `technology.ts`, circuits in `circuits.ts`, worst case and RSS over temperature in `design.ts`, suggestions in `suggest.ts`,
  asked for in a second instance of the same worker through `designClient.ts`), the page in
  `components/Resistor/` (`ResistorTool.tsx` holds the state and the link, `view.ts` resolves what is drawn; `Combinations.tsx` with
  `combo.ts` for its link state and `ValueLists.tsx` for the visitor's lists; `DesignSection.tsx` with `design.ts` for its link
  state, the reading of its fields and its sentences, `DesignDetails.tsx` for an opened suggestion with the range chart and
  `Schematic.tsx`; `Theory.tsx` with `TheoryFigures.tsx` for the theory; the page cites from `references.bib`, loaded in
  `getStaticProps` of `pages/resistor/main.tsx` into one `Bibliography` that `ResistorTool.tsx` hands to the sections, and
  `docs/resistor/sources.md` says what each source may be cited for), styles and theme variables in
  `styles/Resistor.module.css` (the Combinations section in `styles/ResistorCombos.module.css`, the Design section in
  `styles/ResistorDesign.module.css`, the theory in `styles/ResistorTheory.module.css`), checks in `scripts/harness/resistor/` (`npm run check`, `npm run ui`).
- QR code reader (`pages/qr-reader/main.tsx`): codes are read by zxing-wasm (ZXing-C++ in WebAssembly, the reader
  build only; MIT and Apache-2.0) in `lib/qrread/zxing.ts`, run in a worker (`scan.worker.ts` through `scanClient.ts`,
  on the page when no worker can be made); the wasm is loaded from `/qr/` through `locateFile`, never from its
  default CDN, and the harness hands it over as bytes (`useWasmBinary`). `images.ts` turns files, PDF pages (through
  `lib/pdf/pdfjs.ts`) and camera frames into pixels; `content.ts` works out what a code holds and calls the parsers in
  `network.ts` (links, Wi-Fi, eSIM, email, SMS, geo), `cards.ts` (vCard, MeCard, iCalendar), `payments.ts` (EPC,
  Swiss QR bill, crypto), `codes.ts` (GS1, Matter, BCBP), `otp.ts` (otpauth, the Google Authenticator export, codes
  by Web Crypto); `sequence.ts` joins structured append. The page is in `components/QrRead/` (`Camera.tsx`,
  `SourceView.tsx`, `ResultCard.tsx` with `ContentView`, `RawView` and `SymbolView`, the status note in
  `Status.tsx`), styles in `styles/QrRead.module.css`, checks in `scripts/harness/qr-reader/` (`npm run check`:
  round trips of the generator's own symbols, every generator content type and the standards' test vectors;
  `npm run ui [base URL]`: the page in Edge with a fake camera that plays a generated video). The generator's QR
  Model 1 symbols are right (`lib/qr/model1.test.ts`); ZXing-C++ finds versions 7 to 12 only in a clean picture of just the code, 13 and 14 not (BL61). Real eSIM codes to test with are in
  `C:UsersJonatDownloadseSIM` (`check.mjs` reads them where they are and never prints their content): the
  owner's own, never to be copied into the repo or uploaded anywhere.
- Smith chart (plan finished with M9.4): [docs/smith-chart/plan.md](docs/smith-chart/plan.md) (decisions, status,
  "State at the end of the plan"), `howto.md` for visitors. **Where code lives: the module map**, `modules.md` (`lib/smith/`:
  engine, solver, sweep, teaching, export), `modules-page.md` (`components/Smith/`, `pages/smith-chart/main.tsx` with the
  state and undo history, `styles/Smith*.module.css`) and `modules-harness.md` (checks); read the part you need rather
  than the code. Engine and drag stay outside React (`chartView.ts`, `pathLayer.ts`, `live.ts`); the status note is
  `Status.tsx`, the short lines `whys.ts`, every claim's source `claims.md`, citations from `references.bib` in
  `getStaticProps`. Checks in `scripts/harness/smith/`: `npm run check` (engine and TikZ compiles), `npm run ui` (next
  build, then every browser script against `next start` on 3021), `npm run recheck` (both, plus the resistor harness,
  as one table of every milestone's "done when"; about 25 minutes).
- EM simulation (plan phase 1 finished with M9.3): [docs/em-sim/plan.md](docs/em-sim/plan.md) (decisions, status,
  "State at the end of phase 1"), `howto.md` for visitors, `engine.md` (the model and each solver's contract),
  `later.md` (phase 2, waits for the owner). **Where code lives: the module map**, `modules.md` (`lib/emsim/`),
  `modules-page.md` (`components/EmSim/`, `pages/em-sim/main.tsx`; the Via and Waves sections in
  `modules-page-via.md` and `modules-page-waves.md`, theory, equations and examples in `modules-page-teach.md`) and `modules-harness.md` (checks); read the part you need rather than the code. The status
  note's texts are in `components/EmSim/statusText.ts`, the short lines in `whys.ts`, every claim's source in
  `claims.md`, citations from `references.bib` in `getStaticProps`. Checks in `scripts/harness/emsim/`: `npm run check`
  (engine), `npm run ui` (next build, then every browser script against `next start` on 3022), `npm run recheck` (both,
  plus the Smith chart's checks on the shared equation modules, as one table of every step's "done when"; about 40
  minutes). openEMS on the owner's PC is for the harness's reference fixtures only.
- Smart Calculator (`pages/calculator/main.tsx`, plan in [docs/smart-calculator/plan.md](docs/smart-calculator/plan.md)):
  zero-dependency unit-aware engineering calculator in `lib/calc/` (`units.ts`, `display.ts` (display units, number
  format setting), `constants.ts`, `value.ts`, `hints.ts`, `bases.ts`, `rf.ts`, `ast.ts`, `parse.ts`, `calculus.ts`,
  `eval.ts`, `invert.ts`, `layouts.ts` with `layoutPresets.ts`, `examples.ts`, `guide.ts`, `storage.ts`) with 7-exponent
  SI dimensional analysis (prefixes atto to peta, resistor code `4k7`/`4R7`, number bases, RF functions, noise
  densities), complex phasors, symbolic differentiation/integration + Gauss-Kronrod quadrature, 26 bidirectional
  equation layouts with shareable `SmartCalcLayoutV1` JSON import/export, editable variables with Excel TSV copy, and a
  display setting (notation, digits). Examples live only in the Examples tab (owner, 2026-12-19: no sample buttons in
  the workflows), each card showing its input in LaTeX and its live result. Plan and Round 2 (D0–D6) in the plan. React
  UI lives in `components/Calculator/` and styles in `styles/Calculator*.module.css` (EN/NB in
  `lib/ui/i18n/calculator.ts` and `calculatorGuide.ts`). Checks in `scripts/harness/calc/` (`npm run check`, `npm run ui`).
- Plotter & waveform viewer (`pages/plotter/main.tsx`; plan written and answered 2026-12-04; built on branch
  `plotter` through Checkpoint 3): [docs/plotter/plan.md](docs/plotter/plan.md) (goal, decisions, owner answers, open
  questions, status). The "Two runs side by side" comparison is over: on 2026-12-07 the owner chose Claude's run, and
  `main` was replaced with `plotter` (the Gemini run's commit was dropped from the history; a local tag `gemini-run`
  may still exist on the workstation). Later steps work from `main` as usual. `findings.md` (every known problem with its label and the step that fixes
  it), `architecture.md`, `performance.md` (budgets, fixtures), `design.md` (the plotter's own design language; it need
  not match the site), `ux.md` (interaction rules; every wheel action needs a modifier), `security.md`,
  `milestones.md` / `milestones-2.md`, `research.md`. **Where code lives: the module map**, `modules.md` (`lib/plotter/`,
  `lib/waveforms/`), `modules-engine.md` (data, render, worker, storage) and `modules-page.md` (`components/Plotter/`); read the part you need rather than the code.
  `lib/waveforms/` is shared with the FFT tool. Feature freeze until the plan's U6. Checks will live in
  `scripts/harness/plotter/` (S1).
- INL & DNL analyser (`/inl-dnl/main`; phases 1–6 merged into `main` 2026-12-09;
  phases 7–8 and W7, R18–R26 but R24, on `inl-dnl-2`, merged into `main` 2026-12-10): [docs/inl-dnl/plan.md](docs/inl-dnl/plan.md) (decisions, status, "State at the end of the plan"), `howto.md`
  for visitors. Phase 5 (the studio rework, R13–R16) finished with V6b ("State at the end of phase 5" in plan.md). **Where code lives: the module map**, `modules.md` (`lib/inl/` engine, `lib/inl/worker/` worker),
  `modules-page.md` (`components/Inl/`, `styles/Inl*.module.css` in the plotter's studio look, words in
  `lib/ui/i18n/inl*.ts`) and `modules-harness.md`; read the part you need rather than the code. Checks in
  `scripts/harness/inl/`: `npm run check` (engine, numpy references), `npm run ui` (next build, then the browser areas
  against `next start` on 3028), `npm run bench`. The owner's logs: [test-files.md](docs/inl-dnl/test-files.md), read
  by exact name only. `lib/waveforms/` is shared with the plotter and FFT; `lib/inl/worker/core.ts` is at the 40 kB budget.
  Phase 6 (the headline strip: `components/Inl/Headline*.tsx`, `lib/inl/headline/`, decisions D40–D48) finished with H3.
  Phase 9 added twenty figures to the theory (`lib/inl/theory/`, `components/Inl/theoryFig/`) and phase 10 the Export tab
  (`lib/inl/exportTab/`, `components/Inl/export/`, module map `docs/inl-dnl/modules-export-tab.md`), on branch `inl-dnl-3`, merged into `main` and pushed 2026-12-11 (`b192b164`). The backlog sweep of 2026-12-18 to 12-24 (steps K0–K32, notes in `docs/inl-dnl/`, closed rows in [docs/backlog/done-inl.md](docs/backlog/done-inl.md)) took `main` in on 2026-12-25.
- Serial monitor (`/serial-monitor/main`; phase 1, S0–S6, and the owner's first feedback, U1a–U4b, merged into `main`
  2026-12-10; built on branch `serial-monitor` in its own worktree `E:\repos\yotasage-serial`, dev server 3055, harness
  `next start` on 3050): [docs/serial-monitor/plan.md](docs/serial-monitor/plan.md) (requirements, owner answers, ground
  rules, "State at the end of phase 1", phases and status), [feedback-1.md](docs/serial-monitor/feedback-1.md) (R13–R22),
  `howto.md` for visitors, decisions in `decisions*.md` (D346 on in `decisions-build-5.md`), `test-files.md` (the owner's
  Pico 2 on COM11: what it prints, which commands the harness may send, never 1200 baud). **Where code lives: the module
  map**, `modules.md` (`lib/serial/` engine, `lib/serial/logger/`, `lib/serial/worker/`, `lib/serial/devices/`, the
  harness; the logging engine, shared with other tools, in `lib/logging/`, and its page parts in `components/Logging/`: [docs/logging/modules.md](docs/logging/modules.md)) and `modules-page.md` (`components/Serial/`, `styles/Serial*.module.css`, words in `lib/ui/i18n/serial*.ts`,
  English and `*Nb.ts`, words of a lazy part with that part); read the part you need rather than the code. Checks in
  `scripts/harness/serial/`: `npm run check` (engine, worker, devices), `npm run ui` (next build, then the areas in Edge
  with a fake Web Serial in page and worker), `npm run perf`, `soak`, `background`, `pico` (the real board, after the
  owner's one click in its own Edge profile). Backlog BL600–BL699. Phase 2 waits until the owner has used the tool
  (BL616: rethink captures and their tiles). The second feedback (captures as steps, one list that tiles and loggers
  pick from) was built in V0–V6 on 2026-12-11: [feedback-2.md](docs/serial-monitor/feedback-2.md).
  The third feedback (W1–W7, [feedback-3.md](docs/serial-monitor/feedback-3.md)) was built on 2026-12-11.
- Python playground: lives at **https://python.yotasage.com/python/main** (since 2026-12-14, [docs/python/move.md](docs/python/move.md)),
  built by the repository `yotasage/python-playground` from this one (its workflow's source copy is in
  `docs/python/python-playground-repo/`): `NEXT_PUBLIC_PYTHON_STANDALONE=1` (read in `lib/ui/standalone.ts` and by the pages `pages/python/*` and `/licenses`;
  links to other pages become `https://yotasage.github.io` links), then `scripts/python-standalone.mjs out out-python`.
  On this site `/python/main` is a hand-over page that unregisters the old service worker and forwards there; the home
  card links there. Plan, module map and checks in `docs/python/` (`npm run ui`: the standalone site; `npm run handover`:
  the old address; `npm run standalone`: the pruned files). The main site ships none of the playground's files (BL507): `scripts/build-export.mjs` and
  `nextjs.yml` build with the variable at `0`, which keeps its code out of the pages, and run
  `scripts/prune-main-export.mjs` (an explicit list of paths; `public/` keeps everything for `npm run dev` and the
  playground's own build). A new file in `public/python/` goes on that list.
- Log hub (`/log-hub/main`, no page yet; its logging engine is being moved into shared code since 2026-12-30, D103, branch
  `logging-engine` in `E:\repos\yotasage-serial`; L0 to L2 merged into `main` and published 2026-12-30): [docs/log-hub/plan.md](docs/log-hub/plan.md) (decisions D1–D86;
  D87 on in `decisions-2.md`: O11 answered 2026-12-18, WebSocket only with POST reserved; steps 0–6), `protocol.md`
  (the link protocol, version 1, with `protocol-ws.md` and `protocol-post.md`, checked in four review rounds by two other LLMs; frozen only after the link
  rehearsal's lab run and the owner's fault tests at home, D89; the night of 2026-12-18 did the rest, `night-2026-12-18.md`), `reviews.md`, `engine-steps.md` (moving the serial monitor's logging
  engine into `lib/logging/`, L0–L10; storage, loggers, the worker's `LogHost` and the page's `LogClient` are there since L1 to L3, the page's logic of loggers and captures (lists, builder, row, preview) since L9, the loggers' list and editor in `components/Logging/` since L5, the capture builder and the regex trial since L10, the saved logs' page logic and the storage manager's entry per tool since L6; only L4 and L8b are left and wait), `research-*.md`; the rules for any connection beyond the site in
  [docs/connections/policy.md](docs/connections/policy.md). Branch `log-hub` in the worktree `E:\repos\yotasage-log-hub`:
  the step-1 measurements M1–M21 (owner's go 2026-12-13; scripts in `scripts/harness/log-hub/measure/`, each leaving
  `docs/log-hub/notes-M<n>.md`), one agent at a time. Kits in `scripts/harness/log-hub/`: `reach/` (the test the owner
  runs from a lab PC, `GUIDE.md`), `rehearsal/` (the link rehearsal; `GUIDE.md` for its lab run), `protocol/`, `csp/`. Playwright keeps a page "visible": anything about hidden tabs is
  measured in a plain browser window over raw CDP, and Edge is started with `--disable-sync --disable-features=msImplicitSignin`
  (a new Edge profile otherwise signs in to the owner's Microsoft account and syncs; docs/agent-workflow.md, BL506). The Python playground runs on its own origin since 2026-12-14, as the Log hub needs before it
  ships (D52, D82: a subdomain of the owner's `yotasage.com`, repository `yotasage/python-playground`); this site stays
  at `yotasage.github.io`.
- FFT & Spectrum Analyzer (`/fft/main`; plan written and answered 2026-12-07; phases 0–5 (S, A, P, U, X, E),
  Checkpoint 3 and its fixes F1–F4 built on branch `fft` in the worktree `E:\repos\yotasage-fft` (the owner's dev
  server 3032, harness `next start` on 3029), merged into `main` 2026-12-11): [docs/fft/plan.md](docs/fft/plan.md)
  (goal, decisions, owner answers), [status.md](docs/fft/status.md) (every step, the checkpoints' summaries for the
  owner), [coordinator.md](docs/fft/coordinator.md) (how the steps were run, lessons, the agreements with the INL & DNL
  session), `findings.md` / `findings-page.md`, `accuracy.md` (budgets against numpy/scipy and MATLAB),
  `performance.md`, `architecture.md`, `design.md`, `ux.md`, `security.md`, `milestones.md` / `milestones-2.md`,
  `research.md`, decisions in `decisions*.md`, and the `notes-<step>.md` each step leaves. **Where code lives: the
  module map**, `modules.md` (index, at the 40 kB budget: split it before it grows) with its parts `modules-state.md`,
  `modules-dsp.md`, `modules-waveforms.md`, `modules-page*.md` and `modules-harness*.md`; read the part you need rather
  than the code. Engine in `lib/fft/` (worker `lib/fft/worker/`, exports and the one-page report in
  `lib/fft/export/`, figures through the plotter's scene in `lib/fft/plot/`), shared DSP in `lib/dsp/` (the INL & DNL
  analyser will use its sine fit and metrics: keep their signatures), the page in `components/Fft/`, styles
  `styles/Fft*.module.css` on the studio tokens, words in `lib/ui/i18n/fft*.ts` (English and `*Nb.ts`). Checks in
  `scripts/harness/fft/`: `npm run check` (accuracy against numpy/scipy, exports, report), `npm run ui` (next build,
  then the browser areas against `next start` on 3029), `npm run perf` (budgets), `npm run bench` (the four benchmark
  tasks). Next: phase 6 (N1–N10), R1 (the page's status note, `howto.md`, Open Graph image) and the studio layout of the
  INL & DNL analyser (D57–D64). Backlog BL300–BL399 in `docs/backlog/fft.md`. The owner's DAC signals in
  `E:\OneDrive - NTNU\MEAS` are test files, read by exact path only.
- `tsconfig` uses `"module": "node16"`, so our own files count as CommonJS and the ES-module-only add-ons of three.js
  (`three/examples/jsm/...`) can only be loaded with `await import(...)`, or imported as types with
  `import type ... with { 'resolution-mode': 'import' }`. A dynamic import of one of our own files needs
  `// @ts-expect-error` (TypeScript wants a `.js` extension, which Turbopack does not resolve); see
  `components/Viewer3D/Viewer3D.tsx`.
- The equation engine (text → tree, TeX printer, evaluator) is shared in `lib/equations/` (and `lib/complex.ts`): the Smith
  chart (`lib/smith/equations.ts`, which re-exports it) and the EM simulation (`lib/emsim/equations.ts`, numbers from
  `lib/emsim/eqvalues.ts`) each keep their own registry and symbols. The derivation dialog (taking a built derivation
  as data), `mathHtml` and `wide.ts` are shared in `components/Equations/`; each page builds its own steps and numbers.
- Math is rendered with `components/KatexSpan.tsx`. `lib/useReplayHighlight.ts` replays the highlight on elements a
  `#link` jumps to.
- `package.json` holds only what the site and its build use. The unused leftovers (`peerjs`, `socket.io`,
  `socket.io-client`, `@jaames/iro`, `clsx`, `@testing-library/*`, `@types/jest`, Tailwind/PostCSS/autoprefixer) were
  removed on 2026-11-18; they were behind every `npm audit` warning. There is no Tailwind; styles are CSS modules.
- Next.js stops `next build` once (exit 1, after every page is built) when it detects a coding agent and the installed
  version has a security advisory; a retry within 5 minutes passes, and CI never sees it. The fix is a patch upgrade
  of `next` (`npm view next dist-tags`), not a workaround.

## Waiting on

- **Breadboard tool, waiting for Fritzing's answer.** Built on the local branch `breadboard` (steps B0–B6 done, not
  pushed). Fritzing's FAQ asks other software not to use its part graphics, so on 2026-11-15 the owner emailed
  support@fritzing.org (Fritzing GmbH) asking for permission; the letter is in
  `.local/Breadboard/letter-to-fritzing.md`. **Push nothing of `breadboard` until they answer.** At the start of a
  session, remind the owner to check for a reply if none is recorded here, and ask whether to send a polite reminder
  after about two weeks (2026-11-29). On 2026-12-07 the owner chose to wait another week before a reminder: ask
  again from 2026-12-14 (still no reply on 2026-12-08). On 2026-12-14, still no reply, the owner chose to wait longer:
  ask again from 2026-12-21. When they answer: their conditions decide whether to merge and publish, keep
  it private, or draw our own part pictures (options in `docs/breadboard/notes.md` on the branch, "Licences in plain
  words"; the GPL audit in `docs/breadboard/code-provenance.md`). Then update or remove this note.

## Working with Claude

- **The owner does not review code or diffs.** Write the code the best way possible and never trade performance for
  readability; quality comes from harness checks against independent computations and measured budgets.
- **The tools are made for the owner's own use** and are published as they are. A tool may go live before the owner
  has tried it, with an honest note at the top of its page on what works, what is checked and how, and what is not
  done yet. Any text about how others use a tool (accuracy, no guarantees) is written in the site's own friendly words:
  never quote or paraphrase the owner's remarks about it, and keep it kind and brief.
- **Every wait is shown** (owner, 2026-12-07): whenever a tool calculates, loads a file or does anything else the
  visitor waits for, it says clearly what it is doing, shows the progress where the work can be counted, and gives a
  sense of how long is left (an estimate from the rate so far). Short waits (under ~150 ms) show nothing. Plotter: step
  O3 in `docs/plotter/milestones-2.md`.
- **No forced modes** (owner, 2026-12-07): anything a tool picks on its own (a layout, an axis kind, an alignment, a
  unit) is a default with a visible, easy way back where the change shows, plus undo; never a mode the visitor cannot
  leave. Plotter: ux.md §1.
- **The studio tools look and work as one** (owner, 2026-12-10): the plotter, the FFT tool and the INL & DNL analyser
  are in many ways the same tool; the FFT and INL & DNL tools are specialised plotters, the plotter the general one.
  Keep them unified: the same layout (Data and Traces on the left, Inspector on the right, tables in the bottom dock),
  the same toolbar (groups, order, icons, sizes, pressed and disabled looks, tooltips), the same row, panel and menu
  behaviour. Differences only where a tool's specialisation needs them (its own charts, results and settings). Prefer
  the plotter's parts imported unchanged; a fix found in one tool's shared look goes into the plotter's files (after
  the other studio branches' coordinators agree) so all three get it. A shared studio kit is BL464.
- **Lasting knowledge goes in this repo** (CLAUDE.md or `docs/`), not only in Claude's local memory, so it follows the
  repo to other machines: the owner's preferences, lessons learnt, where test files are.
- **Large work in steps by agents** follows [docs/agent-workflow.md](docs/agent-workflow.md): steps sized so one agent
  stays under about 200k tokens of context, heavy steps split into research, code and check, briefs that name the
  files to read and a verification bar, and a watchdog that resumes agents stopped by usage limits or lost connections.
- **A folder of your own when another agent works in this one** (owner, 2026-12-18): before starting multi-step work,
  check whether another session or agent is active in this checkout (`git status` and `git log` showing changes or
  new commits that are not yours, files changing while you work, `git worktree list`). If one is, do not work beside
  it; make a new worktree in the repos folder
  (`git worktree add E:\repos\yotasage-<tool> -b <tool>`, as `yotasage-serial` and `yotasage-fft`) and work, run
  harnesses and commit there, on the branch named after the tool. Merge into `main` when the work is done.
- **No file over 40 kB is read whole.** Docs are split into parts with an index before they reach 40 kB (as
  `docs/pcb-viewer/` and `docs/backlog/`). For a large code file, list its outline first (`grep -n` for top-level declarations or methods),
  then read only the range needed (`offset`/`limit`). Notable large files now include `styles/PdfTools.module.css`,
  `lib/pcb/export/kicad.ts`, `lib/pcb/pads/board.ts`, `lib/pcb/kicad/board.ts`, `lib/pcb/altium/board.ts` (splitting the
  PCB files is BL29), and `lib/smith/solve.ts` — see [docs/hygiene/plan.md](docs/hygiene/plan.md) for the full ≥ 40 kB
  inventory and budget tracking (EN/NB translations are split under `lib/ui/i18n/` and re-exported by
  `lib/ui/translations.ts`). Never read `package-lock.json` or the generated glyph data
  `lib/pcb/font/newstroke-glyphs.ts`.
- **Never search the owner's home folder or any OneDrive folder** (no `find`, `dir /s`, `ls -R`, Glob or Grep over
  them, at any depth): OneDrive downloads cloud-only files when they are read, and the laptop has no room for them
  (owner, 2026-12-04). Look up tools with `command -v` and known install paths only, and read a file only by its exact
  path.
- **Ask the owner before installing any software** (programs, Python packages, browser builds, global npm tools);
  packages inside a harness's own `package.json` count too (owner, 2026-12-04).
- **Test files** are on the owner's machines; read them where they are and never copy them into the repo (one exception: small excerpts of the owner's R&S RTB2004 captures, owner 2026-12-06, see docs/plotter/test-files.md). PCB samples
  are listed in [docs/pcb-viewer/test-files.md](docs/pcb-viewer/test-files.md). Real 3D models for the
  3D viewer (JLC/EasyEDA component models, STEP and WRL) are in
  `E:\OneDrive - NTNU\ULDAC\PCB\models\jlc-export\libraries\JLC\3dmodels`. Paths under OneDrive may exist on other
  machines; paths under `Downloads` or `Program Files` may not.

## Docs

- [README.md](README.md): what the site is, tools, getting started, how to add a tool.
- [docs/npm-and-node.md](docs/npm-and-node.md): npm, NVM for Windows and Next.js commands explained.
- [docs/pdf-tools-plan.md](docs/pdf-tools-plan.md) and [docs/pdf-tools-modules.md](docs/pdf-tools-modules.md): PDF tools roadmap, libraries, licence notes, module map, and Phase 2–4 execution history.
- [docs/pcb-viewer/](docs/pcb-viewer/plan.md): PCB viewer plan, in parts: `plan.md` (index: goal, formats, step
  status, how a step is run and verified), `test-files.md`, `architecture.md`, `model.md`, and `s1.md`–`s9.md` (each
  step's scope and the notes it left for later steps).
- [docs/smith-chart/](docs/smith-chart/plan.md): Smith chart plan (built in steps on the branch `smith-chart`), in
  parts: `plan.md` (index: goal, decisions, milestones and status, how a step is run), `howto.md` (for visitors),
  `modules.md` (module map, index and lib; the page in `modules-page.md`, the checks in `modules-harness.md`),
  `engine.md`, `solver.md`, `learning.md`, `milestones.md`, and the `notes-<step>.md` each step leaves.
- [docs/em-sim/](docs/em-sim/plan.md): EM simulation plan (phase 1 done; branch `em-sim`): `plan.md`, `howto.md` (for visitors), `milestones.md`, `engine.md`,
  `later.md`, and the `notes-<step>.md` each step leaves.
- [docs/smart-calculator/plan.md](docs/smart-calculator/plan.md): Smart Calculator plan (`/calculator/main`), module map, `SmartCalcLayoutV1` JSON schema, and step status (C0–C6).
- [docs/fft/](docs/fft/plan.md): FFT & Spectrum Analyzer improvement plan (the plotter's treatment), in parts:
  `plan.md` (index), findings, `accuracy.md`, `performance.md`, `architecture.md`, `design.md`, `ux.md`, `security.md`,
  `milestones.md`, `research.md`.
- [docs/plotter/](docs/plotter/plan.md): Plotter & waveform viewer improvement plan (performance, studio UI, UX,
  export), in parts: `plan.md` (index), `findings.md`, `architecture.md`, `performance.md`, `design.md`, `ux.md`,
  `security.md`, `milestones.md`, `milestones-2.md`, `research.md`, `modules.md`, `modules-page.md`.
- [docs/inl-dnl/](docs/inl-dnl/plan.md): INL & DNL analyser plan (owner's request 2026-12-07; branch `inl-dnl`,
  steps L0–L15 and R1, finished 2026-12-08; phases 5–6 after it; merged into `main` 2026-12-09; phases 7–8 on `inl-dnl-2`, merged 2026-12-10): `plan.md` (index: goal, requirements, ground rules, open questions, status), `decisions.md`,
  `milestones.md`, `research.md`, `architecture.md`, `performance.md`, `ux.md`, `design.md`, `security.md`,
  `test-files.md` (the owner's HMC8012 staircase logs `A0.CSV`/`B0.CSV` in `E:\OneDrive - NTNU\MEAS`, read by exact
  name only) and `modules.md`.
- [docs/serial-monitor/](docs/serial-monitor/plan.md): Serial monitor plan (owner's request 2026-12-09; phase 1 and the
  first feedback's U1–U4 merged into `main` 2026-12-10): `plan.md` (index), `feedback-1.md`, `decisions*.md`,
  `architecture.md`, `ux.md`, `design.md`, `examples.md`, `performance.md`, `security.md`, `milestones.md`,
  `test-files.md`, `modules.md`, `modules-page.md`, `howto.md`, and the `notes-<step>.md` each step leaves.
- [docs/bench/](docs/bench/plan.md): Instrument control plan (`/instruments/main`, working name "the bench"; owner's request 2026-12-11, answers 2026-12-14 in `plan.md` D6–D27; planning, no code yet):
  control, log and live screen views of bench instruments over a local helper (LAN), WebUSB and Web Serial.
  `plan.md` (index, decisions, open questions), `lab-setup.md` (the owner's instruments and network, measurements on
  the two HMC8012s), `interfaces.md` (LAN, VXI-11, USB VCP and USB TMC compared), `hmc8012.md` (the meter's command set as measured, including the undocumented `DATA:STREAM`), `hmc8042.md` (the power supply's command set as measured over USB, 2026-12-14), `firmware.md`, `research-*.md`; probe scripts in
  `scripts/harness/bench/probe/` (with a local Web Serial/WebUSB test page in `browser/`).
- [docs/log-hub/](docs/log-hub/plan.md): Log hub plan (owner's direction 2026-12-11; reviewed 2026-12-13): `plan.md`
  (index, decisions, open questions, steps), `proposals.md`, `protocol.md`, `reviews.md`, `engine-steps.md`, `remote-link.md`,
  `measurements.md` (step 1, M1–M21, with the `notes-M<n>.md` each leaves), `findings.md` (what they mean for the design), `research-browser.md`, `research-network.md`,
  `research-engine.md`; with it
  [docs/connections/policy.md](docs/connections/policy.md) (C1–C11, E1–E4).
- [docs/testing/](docs/testing/guide.md): how tools are tested; read `guide.md` before writing checks for a tool and `long-runs.md` before a run of hours, real devices or the internet; `review-2026-12.md` has the evidence and the improvement list T1–T12.
- [docs/agent-workflow.md](docs/agent-workflow.md): how to run large work with Claude agents cheaply and safely, with
  the measured cost of the PCB viewer build.
- [docs/ui-redesign/plan.md](docs/ui-redesign/plan.md): Modern High-Polish SaaS Design System v2 spec (`styles/design-system.css`, `lib/ui/{theme,mode,i18n,translations}.*`, `components/UI/{ToolHeader,PillTabs,TeachingCallout}.tsx`, self-hosted Inter & JetBrains Mono fonts) rolled out across every route on the site (`/`, `/licenses`, `/simsetup/main`, `/resistor/main`, `/smith-chart/main`, `/em-sim/main`, `/qrcode/main`, `/qr-reader/main`, `/base64-image/main`, `/text-case/main`, `/pdf/*`, `/3d-viewer/main`, `/pcb-viewer/main`).
- [docs/sharing/plan.md](docs/sharing/plan.md) and [docs/sharing/channels.md](docs/sharing/channels.md): sharing-readiness plan (metadata, Open Graph previews, built-in demo files, home/footer polish) and pre-share / community-posting playbook.
- [docs/browser-sync-extension.md](docs/browser-sync-extension.md): exploration notes (2026-12-19, not scheduled) on using a Chrome/Firefox Manifest V3 extension with `storage.sync` to sync `localStorage` data across devices without a server.
- [docs/hygiene/plan.md](docs/hygiene/plan.md) and [docs/hygiene/notes-H4.md](docs/hygiene/notes-H4.md): engineering hygiene and guardrails plan (`npm run verify`, `scripts/check-repo.mjs`, `scripts/build-export.mjs`, 40 kB file-size budget, `tsconfig.strict.json`, and TypeScript strictness audit baseline).
- [docs/BACKLOG.md](docs/BACKLOG.md): index for wanted-but-unscheduled work across every tool (ids `BL<n>`, never reused; holds the next free ID and links to category files under `docs/backlog/`: `em-sim.md`, `em-sim-2.md`, `pcb-viewer.md`, `smith-chart.md`, `plotter.md`, `python.md`, `other.md`, `inl-dnl.md`, `inl-dnl-2.md`, and `done.md` with `done-2.md` for completed/merged history). Work left out of a step goes here.

## Commits

Commit only when asked. Messages are one paragraph of tagged, user-facing changes in past tense or present state:
`ADDED: …`, `CHANGED: …`, `FIXED: …`, `REMOVED: …`, `UPDATED: …` (several tags per message, each a full sentence
describing what is visible on the site or in the repo). See `git log` for examples.

Work done in steps is committed after every step without asking again, on a branch named after the tool: the owner
wants to see the progress in the history and to go back to a single feature without a large jump.
