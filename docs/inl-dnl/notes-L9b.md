# Notes from step L9b (report and script)

## Built

- **File hashes in the core:** `open` hashes each file's bytes with Web Crypto (`sha256Hex` in `worker/core.ts`, in the
  worker; files over 512 MB are not hashed, `HASH_MAX_BYTES`) into `Part.sha256`, sent as `PartInfo.sha256` (checked
  by the protocol: a string of at most 64 characters or null). The Logs panel's part menu shows its first 16 hex
  digits (the whole hash as the tooltip and `data-sha`) and copies it.
- **One-page report** (`lib/inl/export/report.ts`, loaded on first use from the Export menu; `components/Inl/reportInput.ts`
  assembles its text from the page): A4 portrait as PDF (one display list of the whole page at 0.8 pt per unit,
  written by the plotter's PDF writer with STIX Two Text embedded) and HTML (every text escaped, the charts as inline
  SVG with their font subsets as data URLs, a CSP meta that loads nothing). Title, date, tool and page commit
  (`getPageHeadMeta`), files (log, readings, clock times in UTC, size, SHA-256), the pair and its clock, the settings
  changed from automatic (`changedSettings`), the summary as a table (a row per tile key, a column per source, the
  tiles' own text via `summaryTiles` of ResultTiles), what the bars cover (D23), INL and DNL of every source (the
  differential first) as many rows as fit, and the method.
- **Python script** (`lib/inl/export/script.ts`, F31): `A_B_inl_from_visits.py` reads the visits CSV and prints per
  log a table and `SUMMARY <log> end-point|best-fit: LSB=… maxDNL=… maxINL=…` lines (repr, full precision);
  `--out` writes the per-code table. The page's weights, line and counted runs per log are written in as defaults
  (log names only as `pyStr` literals). Only rows with Role `run` make levels (the core's `levelRecords` takes no
  `outside-run` visit). It leaves out the D23 bars, the pair's differential, the ideal line and normalised combining,
  and says so in its docstring.

## Harness

`npm run ui` area `report` (`ui-report.mjs`, owner's A0/B0 only): the part menus' SHA-256 equal Node's (A0
`f3ce4f6d…`, B0 `7e35e21a…`); the PDF is one 595.3 × 841.9 pt page with a font subset, and pdf.js extracts the file
names, both hashes and all six max |DNL|/|INL| tiles; the HTML opened in Edge has the same text, 6 SVGs, no script and
no request; the script run with Python 3.14 on the exported visits CSV prints A's −0.20714477678597876 / −0.10632929122802008
and B's −0.20428649754265205 / −0.10776316765889722, equal to the tiles (relative difference 0). Unit tests:
`export/report.test.ts` (3), and core.test.ts checks the hashes against `node:crypto`.

## Notes for later

- A visit in two runs is in the CSV with one run; the script counts it by that one (the core by any counted run).
- The arrow of the chart builders' "major carry 31→32" is not in STIX Two Text, so PDFs (figures and report) fall back
  to a font a reader must substitute (BL279); the report's own text writes the step as `31–32`.
- Leftovers: BL278 (a longer report), BL279 (arrow glyph), BL280 (bars and the differential in the script), BL281
  (hashing files over 512 MB as they stream).
