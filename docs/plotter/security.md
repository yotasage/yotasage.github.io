# Plotter: security

The plotter has no server, so its risks come from untrusted files going into the page, from what the page writes out (code, TeX, SVG that the visitor later runs or compiles), and from data kept in browser storage that every tool on the site shares. The target is the smallest attack surface that automated checks can confirm. Every rule maps to a check in §7.

## 1. Trust boundaries

| Component | Trust |
|---|---|
| The page (`/plotter/main`) | Trusted first-party UI; treats everything below as untrusted |
| Loaded files (CSV, TSV, TXT, RAW, VCD, NPY, NPZ, WAV, JSON, Touchstone) | Untrusted: may be malformed, huge or hostile |
| Workspace files (`.ysplot.json`) | Untrusted, **including their settings**: a shared workspace may come from anyone |
| Pasted text, formulas, labels | Untrusted text |
| Exported files (Python, TikZ, SVG, PDF, CSV) | Leave the page and are run, compiled or opened elsewhere: what we write must be safe whatever the labels say |
| Browser storage (IndexedDB, `localStorage`) | Private to the profile but shared by every page on `https://yotasage.github.io` |
| Data worker | Same origin, our code; its messages are still validated (a bug must not become a crash or a confused state) |
| The FFT handoff channel (O1b, O1d-1) | `BroadcastChannel` `ys-fft-handoff` between the plotter and FFT tabs of this origin on this device, and the IndexedDB `ys_fft_handoff_v1` for a new tab; any page of the origin can post on or write to them, so each side validates every message and record (M3) |
| Service worker (X2) | Our code, controls `/plotter/` pages; must never serve content that page data can write |

## 2. Imports (`I1`–`I6`)

- **I1 Validate workspaces.** `deserializeWorkspace` checks the whole document against a schema: types, ranges (line width 0–20 px, opacity 0–1, font sizes 4–72 pt), colours as `#rgb`/`#rrggbb`/`#rrggbbaa` or a named palette id only, ids as `[A-Za-z0-9_-]{1,64}`, enums from their type lists, arrays capped in length, no `__proto__`, `constructor` or `prototype` keys. Unknown fields are dropped; an unknown newer schema is refused, never guessed. Done in B3b (`lib/plotter/validate.ts`, `validateFigure.ts`; F30, F45 fixed): invalid values are reset to their defaults and counted, missing fields filled from the defaults.
- **I2 Archive limits.** `.npz` (and any later ZIP-based format) is checked before decompression: at most 256 entries, entry names without `..`, `/` at the start or drive letters, declared uncompressed size at most 2 GB in total and at most 200 × the compressed size per entry. Done in B3b (`lib/waveforms/limits.ts`, F34 fixed): every entry is checked against these limits, with the declared sizes summed, in a first pass that unpacks nothing.
- **I3 Size limits.** Every reader has a cap on rows, columns, channels, signals and header length, with a plain message when it is reached (B3b; the values are in notes-B3.md). `.npy` headers are parsed with a length cap and the shape's product is checked against the bytes present before allocating.
- **I4 Formulas are parsed, never evaluated as code.** `lib/plotter/math.ts` has its own parser and evaluator (Verified 2026-12-04: no `eval` or `new Function` in `lib/plotter`, `lib/waveforms` or `components/Plotter`). Keep it so; the harness greps for both. Formula length and nesting depth are capped.
- **I5 Text renders as text.** Labels, file names, channel names and error messages go into React text nodes or canvas `fillText`, never `innerHTML` or `dangerouslySetInnerHTML` (Verified: none today; the harness greps for them in plotter code).
- **I6 Files are read, not fetched.** Readers never follow references inside a file (an `include`, a URL, a path); the only inputs are the bytes the visitor gave.

## 3. Exports (`X1`–`X5`)

One module, `lib/plotter/escape.ts` (B3), holds every escaping function; exporters may not build strings from document values any other way.

- **X1 Python.** Every string from the document goes into the script through one function that writes a valid Python string literal (escapes `\`, both quotes, line breaks and every control character, or uses `json.dumps`-style output, which is a valid Python literal for strings). Colours are validated (I1) and still escaped. Numbers are written with a function that only emits finite decimal numbers (`NaN` and infinities become `float("nan")` and so on). Column names are generated (`y_1`, `y_2`), never taken from file headers (F31).
- **X2 TikZ / LaTeX.** Labels are escaped for every TeX special character (`\ { } $ & # ^ _ % ~`), with `\textbackslash{}`, `\textasciitilde{}` and `\textasciicircum{}` for the three that `escapeTex` misses today (F32). Rich text (`V_{out}`) is converted from our own parsed runs, never copied raw. The exported file never contains `\input`, `\include`, `\write`, `\openout`, `\catcode` or `\csname` unless we wrote them.
- **X3 SVG.** Attribute values and text are XML-escaped; colours validated and escaped (F33). The SVG has no `<script>`, event attributes, `<foreignObject>` or external references.
- **X4 PDF.** Text is written through the PDF library's string encoding, never spliced into content streams by hand. No JavaScript, launch actions or links other than those the visitor typed.
- **X5 CSV.** Cells that start with `=`, `+`, `-`, `@`, tab or carriage return and are not numbers get a leading `'` (spreadsheet formula injection), and the export dialog says so in one line.

## 4. Local data (`L1`–`L4`)

- **L1 Namespaced storage.** IndexedDB `ys-plotter`, `localStorage` keys `ys.plotter.*`; every storage access is in `try/catch`; the plotter never reads another tool's storage. The migration (architecture §9) reads and then deletes the three old autosave places.
- **L2 Validate what is read back.** Autosave and recent files pass the same checks as an imported workspace (I1): another tool on the origin, or a bug, could have written them.
- **L2a Source records (O1c).** A dataset's `source` (file name and size, reader, instrument, header fields, byte order, data format) is stored with the autosave and the workspace file and read back by `checkSource` (validate.ts): typed, cut to `SOURCE_LIMITS` (64 fields; 64/256/32/128 characters), own keys only, unknown keys dropped; header text is shown as text only (I5).
- **L3 No telemetry, no third-party requests.** The harness's network check fails on any request outside the site's origin.
- **L4 Clear data.** A "Clear saved data" action in the File menu removes the plotter's databases and keys, and says what it removed.

## 5. Worker and tab messages (`M1`–`M3`)

- **M1** Both sides check each message's `type` against the protocol (architecture §8) and ignore unknown ones; numbers are checked to be finite and in range before they size an allocation or a canvas.
- **M2** Canvas sizes are capped (Proposed: 8192 px per side and 32 M pixels at export; DPR at most 3), so a hostile workspace cannot ask for a canvas that crashes the tab.
- **M3 Send to FFT across tabs (O1b, the owner's exception to architecture §11 rule 4; O1d-1).** The plotter (through its own relay worker, lib/waveforms/handoffRelay.ts, which takes the samples' buffer from the page) posts to an FFT tab already open on the `BroadcastChannel` `ys-fft-handoff`, or stores the send in IndexedDB `ys_fft_handoff_v1` (lib/waveforms/handoffStore.ts: one record per send under a random id, deleted when read and after 60 s, expired ones swept by an index without reading them) and opens `/fft/main?handoff=<id>` with `window.open(url, 'ys-fft')`: the id is an opaque token, the samples never go in the URL or sessionStorage. The channel carries only data from this device: a ping, a pong, a hello, an ack and the data message (a structured clone of every sample as a Float32Array or Float64Array). The FFT tool takes data only when it is addressed to its own tab id (or read by its URL's id) and passes `checkHandoffPayload` (lib/waveforms/fftChannel.ts) like a file import: version 2, a Float32Array or Float64Array of 8 to 201 326 592 samples (the plotter's 1.5 GiB byte budget at 8 bytes, as the FFT tool keeps Float64) whose buffer holds nothing more, a finite rate in (0, 1e15] Hz, the reduction and filled count checked, texts cut to 200/32 characters with control characters dropped, ids of 1–64 `[A-Za-z0-9_-]`; then every sample finite, scanned in slices of 2^20 (`scanHandoffSteps`). Unknown message kinds are ignored, never answered. Checked by `lib/waveforms/fftChannel.test.ts` (hostile sizes and buffers, NaN, Infinity, wrong types, foreign tab ids, a tab that pongs but never acks).

## 6. Service worker and install (`W1`–`W3`, X2)

- **W1** Scope `/plotter/` only; it caches the plotter's own page and build files from the site's origin, and nothing else.
- **W2** It never serves anything from storage that page content can write (IndexedDB, `localStorage`); its cache is filled only from network responses of the site's own files, and a new deploy replaces it as a whole.
- **W3** File handling (`launchQueue`) hands files to the same readers as Open, with the same limits.

## 7. Checks

| Rule | Check (harness `npm run check` unless named) |
|---|---|
| I1, L2 | Hostile workspace fixtures (wrong types, `__proto__`, huge arrays, colour `red"); import os` …, newer schema) are refused or cleaned; the page does not crash (`npm run ui`) |
| I2 | `gen-npz-bomb` and a path-traversal `.npz` are refused before allocation; worker memory stays under 100 MB |
| I3 | Fixtures at each cap and one past it give the plain message |
| I4, I5 | `grep` finds no `eval`, `new Function`, `innerHTML`, `dangerouslySetInnerHTML` in plotter code |
| X1 | Labels and colours with quotes, backslashes, line breaks and `__import__("os")` export to a script that `python -c "import ast; ast.parse(open(f).read())"` parses and whose string constants equal the labels (when Python is present; skipped with a note otherwise) |
| X2 | The same labels in TikZ: the file contains none of the forbidden control sequences outside our template; compiled with `pdflatex -no-shell-escape` when present |
| X3 | Exported SVG parsed by an XML parser; no `script`, `on*`, `foreignObject`, external `href` |
| X4 | Exported PDF has no `/JavaScript`, `/Launch` or `/URI` we did not write |
| X5 | CSV cells starting with `=` get the prefix |
| L2 | X1: the recent files' list (`recent` in `sessions`) is read entry by entry by `checkRecentList` (plain copies of own fields within limits, the thumbnail only bytes drawn as an SVG path, never decoded as an image); hostile or damaged entries are left out, a missing dataset drops its entry (`recent.test.ts`, the `start` ui area writes a hostile list into IndexedDB). Since P3b3 the worker's restore checks every stored dataset with `checkDataset` under one number cap and refuses a damaged autosave (chunk missing, of the wrong size or type, unreadable workspace) with an `error` (`storage.test.ts`); the page's `checkWorkspace` of the restored JSON comes with P3c1 |
| L1, L3 | Network log of a full `npm run ui` session has only same-origin requests; storage keys after the session all start with the plotter's prefixes |
| M1, M2 | Checked since P3b2 by `lib/plotter/worker/worker.test.ts` (`checkRequest`/`checkReply` of `worker/protocol.ts`): unknown types ignored without a reply; wrong version, NaN, Infinity, sizes outside 1–8192 CSS px, DPR outside 0.5–3, more than 32 M device pixels, slices over 2^24, ids over 200 characters, hostile datasets refused (a refused job is answered with `error`); replies: a frame of another size than requested, not an `ImageBitmap` from the worker, a slice longer than asked, refused. P3b3 adds `series` (≤ 64 traces, finite window, 1–8192 columns), `fftHandoff` (finite or null range), `store.save` (JSON ≤ 8 MB, ≤ 256 ids), `store.restore` (≤ 2 legacy texts) and their replies (series arrays of equal length, a handoff payload of ≤ 65 536 samples), in `lib/plotter/storage/storage.test.ts`. The page uses the protocol from P3c1 |
| W1–W3 | X2's checks: offline reload works; the cache holds only same-origin files; a fake `launchQueue` file goes through the same limits |

## 8. Residual risks

- A visitor can still run a hostile Python or TeX file they got elsewhere; we only promise that files the plotter writes are safe whatever the input said.
- Anything that runs on `https://yotasage.github.io` (any tool, or a future bug in one) can read the plotter's stored data. Data stays on the device, but it is not isolated from the site's other tools.
- Browsers may evict storage; installed apps with persistent storage are safer, and the page says to save a workspace file for anything that matters.
