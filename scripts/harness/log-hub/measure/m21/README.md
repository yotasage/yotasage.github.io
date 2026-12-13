# M21: what the Turbopack export emits, and workers from `blob:`

Measurement step M21 of the Log hub plan ([docs/log-hub/notes-M21.md](../../../../../docs/log-hub/notes-M21.md) has
the results). Nothing here is Log hub code or site code. Node built-ins only; the servers listen on `127.0.0.1`
(ports 8780 and 8781) and the browsers are the installed Edge, Chrome and Firefox, headless, each with a throwaway
profile folder in the system's temp folder that the script deletes.

## Run it again

It builds nothing: it reads an existing `out/` (from `npm run build:export`).

```
node scripts/harness/log-hub/measure/m21/run.mjs
```

prints three parts: the inline scripts of every exported page, how the build emits workers, and a table of real site
workers started in ten ways under the planned meta policy, in each browser (about one minute per browser). It exits 1
when a browser sent no report or a profile folder could not be removed.

| Option | What it does |
| --- | --- |
| `--out dir` | Another export than `out/` |
| `--no-browsers` | Only the two static parts (a second or two) |
| `--browsers edge,firefox` | Only these browsers (`edge`, `chrome`, `firefox`; one that is not installed is skipped) |
| `--only text` | Only the table rows whose `worker variant` holds this text, e.g. `--only "fft d"` |
| `--save file.json` | Save every page's executable inline script hashes |
| `--compare file.json` | Compare them with a saved file: build twice, save after the first, compare after the second |
| `--json file.json` | The browsers' full reports (probe answers, violations, console lines, requests) |
| `--page route` | Instead of the table: open that exported page with the policy put in after its charset meta, and print what it posts to `/__m21/report`. Give the route without its leading slash (Git Bash rewrites `/x` into a Windows path) |

## Files

| File | What it is |
| --- | --- |
| `run.mjs` | The one command: both static parts, the servers, the browsers, the table |
| `inline.mjs` | Questions 1 and 2. Every `out/**/*.html`: inline scripts by kind, whether they run, sizes, SHA-256 hashes as a policy wants them, inline event handlers, `javascript:` addresses, styles. Runs alone too |
| `workers.mjs` | Question 3. Reads `out/_next/static/chunks`: the loader modules Turbopack makes of `new Worker(new URL(...))`, the one entry file they share, each worker's chunk list, and which network or code-from-text APIs its chunks name. Runs alone too. `MARKERS` names a loader by strings only its code holds; a build that changes them needs new markers |
| `server.mjs` | The site server (the export, plus the scratch routes under `/__m21/`) and the other origin |
| `page.js` | The scratch test page's script: the ten ways to start a worker, one real request per worker with a checked answer (SHA-256 of `abc`, a regex trial, a CSV read that loads three chunks later, a QR symbol that needs the wasm file), and the start of the 3D viewer's reader |
| `probe.js` | The first lines put into each started worker: what it may fetch, import and make from text |

## The table's rows

`a` is how the site starts the worker today. `a2` is a file of the site's own started by URL that then imports
Turbopack's entry file (the third tier of plan D76). `b` is a `Blob` that imports the entry file, `c` a `Blob` holding
the entry file's text, both with the chunk list in the `blob:` URL's fragment, written as the site writes it (`#rel`,
addresses from `/`) or with the origin in front (`#abs`). `d` is a bootstrap of the site's own that does the entry
file's work with absolute addresses. `e` and `f` add a wrapper that puts the origin in front of root-relative
addresses in `fetch`, `importScripts` and `XMLHttpRequest`, which a `blob:` worker cannot resolve itself.

## Question 5 was a one-off

A temporary page `pages/m21-exp.tsx` (not committed) asked what Turbopack makes of a worker's address outside
`new Worker(...)`; it was built once, run with `--page m21-exp`, and removed. Its text and answers are in the notes.
