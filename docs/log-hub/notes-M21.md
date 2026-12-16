# Log hub: notes from M21 (the build's inline scripts, and workers from `blob:`)

2026-12-13, branch `log-hub`. Next.js 16.4.6 (Turbopack), Node 26.12.1, Windows 11. Browsers, headless, over
`http://127.0.0.1`: Edge 159, Chrome 158, Firefox 162. Scripts and how to rerun:
[scripts/harness/log-hub/measure/m21/](../../scripts/harness/log-hub/measure/m21/README.md) (`node run.mjs` there,
against an existing `out/`). Four builds of the same sources (the third
with a temporary page).

## 1. Inline scripts in the export

71 `.html` files: 70 pages (`404.html` among them) and Google's verification file, which has no script.

| Kind | Runs | Per page | Distinct over 70 pages | Bytes | Where |
| --- | --- | --- | --- | --- | --- |
| Turbopack's chunk list | yes | 1 | 70 | 571–837 | first script in `<head>` |
| Theme script (`pages/_document.tsx`) | yes | 1 | 1 | 729 | first in `<body>` |
| `__NEXT_DATA__` (`type="application/json"`) | no | 1 | 70 | 155–69 813 | end of `<body>` |

- Nothing else inline: 0 event handler attributes, 0 `javascript:` addresses. 11–18 scripts with `src` per page. Styles (information): 3 `<style>` elements on 3 pages, 451 `style=` attributes on 70 pages.
- The Turbopack script is two `TURBOPACK.push({otherChunks, runtimeModuleIds})` lines, the first (`_app`'s) the same
  on every page, the second the page's own: one hash per page.
- Builds 1, 2 and 4: every page's two executable hashes were the same (0 of 71 pages differ), and all 707 files in
  `_next/static/chunks` were byte-identical. The build id differs per build, but it is only in `src` addresses and in
  `__NEXT_DATA__`. So the hashes change only when the code does.
- The charset meta is before the first script on all 70 pages.

## 2. The theme script

Its hash is the same on all 70 pages and in every build: `sha256-fwU/Po1FhgCmmB4Rkg/AHyUG4eIWoXdqhVtBTG9P2fA=`. It
changes only when `THEME_INIT_SCRIPT` does, so **it need not move to a file**. If it should move (not tried): `public/theme-init.js` and a `<script src>` without `defer` in `<Head>` of
`_document.tsx`, so it still runs before the first paint, for one more blocking request per page load.

## 3. How Turbopack emits workers (read from the build)

`new Worker(new URL('./x.worker.ts', import.meta.url), opts)` becomes `e.r(LOADER)(Worker, opts)`. The loader is
`e.v(e.r(722730).f("static/chunks/turbopack-worker-1hrsqshz0gfey.js", [the worker's chunks…, the runtime]))`, and `f`
calls `new Worker(url, {...opts, type: undefined})` with `url` = that file on `location.origin` plus
`#params=` + JSON `[[chunk addresses, reversed], "", "/_next/", null, null]`.

- **One entry file for every worker** (927 bytes). It reads `location.href`, takes the list from `#params=` (or
  `?params=`, used for a `SharedWorker`), refuses an address on another origin, sets `TURBOPACK_NEXT_CHUNK_URLS`,
  `TURBOPACK_CHUNK_BASE_PATH` and three more, and loads all chunks with one `importScripts`, the runtime last.
- **Every worker is a classic worker**: `type: 'module'` in the source is dropped. 8 of the 15 are written as module.
- The runtime in the worker is the page's own runtime file (11 199 bytes). A chunk needed later is loaded with
  `importScripts(base + path)`, base `"/_next/"` unless `TURBOPACK_CHUNK_BASE_PATH` says otherwise. Entry file and
  runtime hold no `fetch`, `eval`, `new Function` or `import()`.
- 15 loaders for the 16 worker files the source names (`lib/plotter/worker.ts` is not in the build: no page uses
  `lib/plotter/workerClient.ts`), 37 call sites in 34 chunks. 4 of the 15 load chunks later
  (FFT, plotter engine, PDF, one more).
- In the workers' own chunks: `fetch` in the QR reader's (2, zxing's glue, with `XMLHttpRequest` as its fallback)
  and the plotter engine's (1); `new Function` in the EM simulation's FDTD worker (`lib/emsim/fdtd/cpu.ts:235`); `import()` in 4, and 2 read `self.location`. No `eval`.
- 19 worker constructors do not go through the loader: 11 start a `blob:` the code makes itself (fflate, the three.js
  loaders, Tesseract.js, and **`lib/viewer3d/occt.ts`, which already starts the STEP reader from a `blob:`**), 8 take an
  address from a variable (the Python playground's, pdf.js's).
- Not expected: the export also publishes the 15 worker entry files as TypeScript source
  (`_next/static/media/<name>.<hash>.ts`); a scan of `out/` will meet them.

## 4. Real workers from `blob:` under the planned policy

Scratch page with, first in `<head>`, `connect-src 'self' blob: data:; worker-src 'self' blob:; script-src 'self'
'unsafe-inline' 'wasm-unsafe-eval'`. Four workers of the export, each with one real request and a checked answer:
hash (SHA-256 of `abc`), the serial monitor's regex trial, the FFT worker (reads a CSV `File`, which loads 3 more
chunks), the QR reader (a symbol saying `M21`; needs `/qr/zxing_reader.wasm`). **Same in all three browsers.**

| Started as | hash | trial | FFT | QR |
| --- | --- | --- | --- | --- |
| a. its address, as the site does | ok | ok | ok | ok |
| a2. the site's own file by URL, importing the entry file | ok | ok | ok | ok |
| b. `Blob` with `importScripts(entry)`, list in the fragment as the site writes it | ok | ok | fails | fails |
| b. the same, origin in front of the addresses | ok | ok | ok | fails |
| b. module `Blob` with `import entry` | fails | fails | fails | fails |
| c. `Blob` of the entry file's text, list as the site writes it | ok | ok | fails | fails |
| c. the same, origin in front of the addresses | ok | ok | ok | fails |
| d. the site's own bootstrap doing the entry file's work, absolute addresses | ok | ok | ok | fails |
| e. d with a wrapper for root-relative addresses | ok | ok | ok | ok |
| f. b as the site writes it, with that wrapper | ok | ok | ok | ok |

- Why they fail: a `blob:` worker's base is its `blob:` URL, against which no address from `/` can be resolved. So the
  runtime's later `importScripts("/_next/…")` fails ("Failed to load chunk"), and so do zxing's `fetch("/qr/…wasm")`
  and its `XMLHttpRequest`. The module `Blob` fails because the entry file calls `importScripts`.
- A fragment on a `blob:` URL works: the worker sees it in `location.href`; `location.origin` is the page's.
- The wrapper (`ROOTFIX` in `page.js`, 5 lines) puts the origin in front of root-relative addresses in `fetch`,
  `importScripts` and `XMLHttpRequest.open`. A native `import("/x")` cannot be wrapped.
- **Inside every `blob:` worker that came up** (28 per browser): `fetch` and `importScripts` to the other origin
  blocked, `new Function` and `eval` blocked, WebAssembly allowed, the own origin allowed.
  **Inside the URL workers (a2)**: all of it allowed; 8 requests reached the other origin per browser, all from them.
- `securitypolicyviolation` events: only those the probes caused. Console (Edge, Chrome): the policy's reports and
  zxing's four lines per failed start.
- **occt-import-js**, start only: from a `blob:` as `lib/viewer3d/occt.ts` does today it **fails** under the policy
  ("call to Function() blocked by CSP"); from a URL it starts. Its glue has `newFunc(Function, …)`.

## 5. The source side (one experiment build, page removed)

- `new URL('./x.worker.ts', import.meta.url)` without `new Worker` gives the TypeScript source's address
  (`/_next/static/media/hash.worker.<hash>.ts`): no use for a worker.
- `const W = Worker; new W(new URL(…))` is still compiled to the loader and starts a URL worker.
- The loader calls whatever `Worker` names when the line runs. With `globalThis.Worker` set to a class of the site's
  own for the length of the usual line, that class got the real address with its `#params=`, exactly the form above
  (options `{}` for a module-written worker). A `blob:` worker built from it as in row f answered a hash request,
  in built site code with the policy in the page, in all three browsers.

## 6. Verdict for D80 and D76

**Yes, with a bootstrap.** Under Turbopack a site worker starts from `blob:`, loads its first and its later chunks
and answers, if the `Blob` is: the root-relative wrapper, then `importScripts(<entry file, absolute>)`, started with
the loader's own `#params=` fragment (row f); the address comes from swapping `Worker` around the usual line (5).
**D80 stands; Webpack need not be measured.**

Cannot start from `blob:` under D64's script rule, because they make code from text:

- **occt-import-js** (measured). It is a `blob:` worker **today**, so E2 as written breaks the 3D viewer's STEP, IGES
  and BREP reading: it has to become a URL worker with an entry file of the site's own (third tier).
- **The EM simulation's FDTD worker** (read, not run): `new Function` in `lib/emsim/fdtd/cpu.ts`. Third tier, or the
  kernels written without `Function`. If that file also runs on the page, D64 blocks it there too.
- Not confirmed: the pdf.js worker. `public/pdfjs/pdf.worker.min.mjs` (6.5.438) holds no `Function` constructor
  and no `eval` that a text search finds, unlike reviews.md says. Tesseract.js's worker names `Function` twice in
  fallbacks and is already a `blob:` worker. Neither was run here.

For D76's tiers: the second tier (a `blob:` start) is open to the site's own Turbopack workers, not only to vendor
ones: 14 of 15 by this reading. It needs one start helper, and a check of each worker for `self.location` and native
`import()` (the scan names 2 and 4). The third tier works as planned (a2) and leaves the worker's network open: the wrapper
is the only guard there. The helper leans on two Turbopack internals (the loader calling the global `Worker`, the
entry file reading the fragment); `workers.mjs` shows when an update changes them.

Measured: sections 1, 2 (hashes), 4, 5, occt's start. Read from the build, not run: section 3, the FDTD, pdf.js and
Tesseract points, the other 11 Turbopack workers.

## Not measured

Safari; an `https:` origin; GitHub Pages' own headers; the other 11 Turbopack workers and every vendor worker but
occt's start; `next dev`; a `SharedWorker`; the strict hash policy on a real page; revoking the `blob:` URL;
Firefox's console.

## For the coordinator to merge

- **plan.md D76**: replace "(not occt-import-js or the pdf.js worker, which need `Function`, which a `blob:` worker
  loses)" with "(not occt-import-js or the EM simulation's FDTD worker, which make code with `Function`; occt's worker
  is a `blob:` worker today and moves to a URL worker with the site's entry file; pdf.js 6.5's worker shows no
  `Function` and is checked in E2's step)". Add: "The site's own workers can start from `blob:` too (M21): one start
  helper takes the address Turbopack's loader hands to `Worker` and starts a `Blob` that wraps root-relative
  addresses and imports Turbopack's entry file."
- **plan.md D80**: replace the last sentence with "M21 (2026-12-13) showed that a worker started from a `blob:` URL
  loads Turbopack's chunks with a five-line wrapper, so Webpack is not looked at." The hashes were the same over three builds.
- **policy.md E1**: the same change to the occt and pdf.js words as D76; add `.ts` files under `_next/static/media`
  to what the post-build scan meets.
- **policy.md E2**: add "The 3D viewer's reader and the EM simulation's FDTD worker make code with `Function`; they
  run in URL workers (the reader is moved there) or their pages name `'unsafe-eval'` as their exception (D64)."
  And: "The theme script keeps one fixed hash and stays inline."
- **policy.md "Limits"**: add "A `blob:` worker cannot resolve addresses from `/`; the start helper's wrapper does
  it for `fetch`, `importScripts` and `XMLHttpRequest`, not for a native `import()`."
- **research-browser.md M21**: mark "**Measured 2026-12-13**, see notes-M21.md": one chunk-list script per page (70
  distinct), the theme script one constant hash, one shared classic entry file with the list in the fragment,
  `blob:` start works with a wrapper in the three browsers. Left: the list above.
- **reviews.md** "Libraries under the cheap script rule": the same two corrections (occt, pdf.js).
