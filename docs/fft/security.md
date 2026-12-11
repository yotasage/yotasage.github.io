# FFT tool: security

The plotter's [security.md](../plotter/security.md) covers the readers (`lib/waveforms/`, its I1–I6), the export
escaping (X1–X5) and the Send to FFT channel and store (M3); once A3 and E1 are done this tool uses that code, so those
rows apply here unchanged. This file lists what is the FFT tool's own.

## 1. Trust boundaries

| Input | Today | Rule |
|---|---|---|
| Files and pasted text | own parsers for text, NPY, WAV, SPICE (E20–E24) | only `lib/waveforms/` readers (D12): byte budgets, caps, streamed, errors with line and column |
| Settings link `#s=` | 4 KiB, base64url, prototype keys stripped, allow-lists (solid); X2a: v3 | kept; everything new in the link passes the same `sanitizeSetup`-style checks. X2a (v3, lib/fft/state/link.ts): `data.bytes` a safe integer ≥ 0, `data.fp` base36 of 1–16 characters, `data.fix` through data/readFix.ts `checkReadFix` (raw settings against `bytes`), `owned` only known Setup keys, `strip` through `sanitizeStrip`; each bad field dropped and named in `problems`, the rest kept; v1 and v2 never read them. The link never carries samples: only the file's size and a fingerprint of 1 024 samples a column (data/fingerprint.ts). check-misc row "hostile v2/v3 links" (22 links). X2c-1: `data.src` only 'pasted' or 'received' (unit test); a link waiting for its file is kept in `localStorage` `ys.fft.link.v1` as its `#s=` text (read back only as `#s=` + base64url ≤ 4 100 characters, then through `decodeLink` again) and is applied only to the dataset `linkMatches` calls 'same', or by the visitor's "Use the link's settings anyway" |
| `?fs=&f0=&n=` from `/simsetup/main` | read on mount | numbers checked against the limits module (E39) |
| Saved presets in `localStorage` (`fft:presets`) | only id and name checked; the setup is spread into the analysis (**E38**) | every stored setup through the same sanitiser as the link; unknown or out-of-range fields dropped with a note; read once into `ys.fft.*` |
| Autosave (IndexedDB, new in U1a; X1a: v2 `files`) | recent files keep the file as a Blob (`ys-fft-file` v1, list v2) | the plotter's L1–L4: versioned records, checked on read, a bad record skipped and reported, never trusted as code; X1a: every field of a file record checked (`blob instanceof Blob` with `size === blob.size`, names ≤ 1024 cleaned, the fix through `checkReadFix` with raw settings against the file size), a stored Blob only handed to the readers as a File, 256 MiB together; X1b-1b: every file opened is kept (worker-held ones too; pasted text as a text Blob; examples and plotter sends not), read back only through `loadRecentFile`/`checkStoredFile` (a bad record said and forgotten), the list's names shown as text only, Remove and Clear all delete the copies the session no longer shows, and the start screen's privacy line says files are kept in this browser |
| Plotter sends (`?handoff=`, channel, IndexedDB) | checked like a file import (`fftChannel.ts`, `checkHandoffFull`) | kept |
| Worker messages | posted by the page only | checked by a `checkRequest`-style validator (types, sizes, ids), as the plotter's M1–M2 |

## 2. Outputs

- Exports through the plotter's scene exporters and their escaping (SVG text, TikZ and LaTeX special characters,
  Python string literals in the matplotlib script, CSV formula injection guarded by a leading apostrophe).
- Results exports (CSV, JSON, LaTeX, Markdown, the report) escape dataset names, column names and notes the same way;
  the current `lib/fft/export/results.ts` is checked against the plotter's escape tests in S1 and moved onto
  `lib/plotter/escape.ts` in E2.
- Nothing leaves the device: no request outside the site (the harness checks every page load and export).

## 3. Checks (S1, then every step)

`npm run check` adds: hostile presets (unknown window, N = 1e12, strings, prototype keys), hostile links, hostile
autosave records, hostile worker messages, and the escape tests on names with `<`, `&`, `\`, `%`, `"`, `=`, newlines.
`npm run ui` checks that no request leaves the origin during the scripted session and every export.
