# Notes from S5d4: Norwegian on first use for every serial word file (B-JS)

Step S5d4 (2026-12-09) applied D236 to the serial monitor's other word files, fixed three Norwegian words in
serialSession.ts (notes-S5d2.md) and brought the status note's "Not yet" line up to date.

## What changed

- **D236 for every serial word file.** `.local/s5d1-split-nb.mjs` was run with `SKIP=serialFilesStore`. Each of
  `serial`, `serialPorts`, `serialSend`, `serialSelect`, `serialLoggers`, `serialValues`, `serialLogs`,
  `serialSession`, `serialNote` and `serialFiles` in `lib/ui/i18n/` now keeps only `en`. Its Norwegian is in
  `<stem>Nb.ts` (`nb: Record<keyof typeof en, string>`, so a missing or extra key stops `tsc`). The script's output was
  checked by hand: the header comments were rewritten (the script's replacement missed headers that wrap over two
  lines), and the Nb files name S5d4.
- `lib/ui/i18nRegister/serial.ts` registers the eleven English dictionaries at once with `registerI18n(en, {})` and
  loads their eleven Norwegian files with one `registerI18nNbLoader`, which `wantLocale('nb')` starts.
  `lib/ui/translations.ts` imports `en` and `nb` from each pair, so the EN/NB parity check still sees both.
- **serialFilesStore.ts stays as it is** (new D260). It is not on the serial page's first load: only
  `lib/serial/page/keptStore.ts` registers it, through `lib/ui/i18nRegister/serialFilesStore.ts`, when the storage
  manager's Data tab opens on any page. The script would have registered it with the serial page's words, so its
  lines were taken out of the register file again.
- **serialSession.ts (Norwegian):** `part.loggers` is now "Loggere", `rec.title` is "Loggfiler fra et tidligere
  besøk" and `rec.dismissTitle` says "i Loggfiler" (the glossary's D223).
- **Status note** (`serialNote.limits`). The phone layout, settings in a link and the size of the kept logs are done,
  so the line no longer lists them. It now reads: "Not yet: a logger running over an opened saved log (its preview
  already works there). Later: live plots of the values and a hex view." In Norwegian: "Ikke ennå: en logger som
  kjører over en åpnet lagret logg (forhåndsvisningen virker allerede der). Senere: fortløpende plott av verdiene og
  heksvisning." (D253, phase 2's T1 and the later list.)

## First paint in Norwegian

This works as D236 and S5d1's serialPhone have it. The static HTML is English, as it was before, because the locale
lives in `localStorage`. After hydration `wantLocale('nb')` fetches the Norwegian chunks and the page re-renders.
Measured with Norwegian chosen before load (Edge, next start): the start screen read "Prøv et eksempel" 8 ms after the
shell at 1440 px and 9 ms after it at 390 px. The status note and the phone bar ("Paneler") were also Norwegian.
Switching to English and back at run time works at both widths.

## Measured

| Check | Result |
|---|---|
| B-JS (`check-bjs.mjs`, D238) | **111.9 kB** (was 123.0 kB; −11.1 kB), in 4 chunks; 244.4 kB with the shared ones |
| `npm run verify` | typecheck PASS; `npm test` 1037 tests, 0 failed; build:export PASS (69 routes, run alone, because verify stopped at check:repo); check:repo: EN/NB parity PASS, **one FAIL from before this step**: `docs/serial-monitor/decisions-build-2.md` is 47.2 kB, over the 40 kB budget (47.1 kB at d9f82a9e; this step did not touch it) |
| `UI_ONLY=bjs,start,phone npm run ui` | 33 rows, 33 PASS (English, including start's run-time switch to Norwegian) |
| start and phone with Norwegian chosen before load (a scratch script that wraps `runStart` and `runPhone` and adds `site.lang = nb`) | phone: 17 of 17 PASS in Norwegian. start: 7 PASS and 2 FAIL, and the 2 are expected: one compares the card names with the English ones; the other presses the language button and waits for Norwegian, but a page already in Norwegian switches to English |

## For the coordinator to merge

- **decisions-build-2.md** needs a split first: it is over the 40 kB budget, so `npm run verify` fails at check:repo.
  - D236's row, decision cell: "**Norwegian on first use:** each serial word file's Norwegian moves to `<stem>Nb.ts`,
    loaded by `registerI18nNbLoader` when Norwegian is chosen (English until it arrives); serialPhone in S5d1, the
    other ten in S5d4 by `.local/s5d1-split-nb.mjs` (B-JS 123.0 → 111.9 kB)". Status cell: "Chosen 2026-12-09
    (S5d1), done in S5d4".
  - New row: `| D260 | **The storage manager's words stay together:** serialFilesStore.ts keeps English and Norwegian
    in one file, registered by keptStore.ts when the Data tab opens on any page, not by the serial page's register |
    Chosen 2026-12-09 (S5d4) | Not on the serial page's first load; the Data tab is used rarely, on any page |`
- **modules.md**, the "Words" line: "[lib/ui/i18n/serial.ts](../../lib/ui/i18n/serial.ts) (English; its Norwegian
  is serialNb.ts), registered by [lib/ui/i18nRegister/serial.ts](../../lib/ui/i18nRegister/serial.ts), which
  registers every serial word file's English at once and loads their `<stem>Nb.ts` files when Norwegian is chosen
  (D236, S5d4); serialFilesStore.ts stays together and is registered with the Data tab (D260)".
  - Wherever a step's line names `lib/ui/i18n/serialX.ts`, add "+ serialXNb.ts".
- **plan.md**:
  - S5d1's row: "**Done** 2026-12-09; B-JS ≤ 120 kB reached in S5d4".
  - S5d's row: "S5d4 (Norwegian on first use, B-JS 111.9 kB) done".
  - New row: `| S5d4 | Norwegian on first use for every serial word file (D236, D260), B-JS 123.0 → 111.9 kB; three
    Norwegian words in serialSession.ts; the status note's "not yet" | **Done** 2026-12-09 ([notes-S5d4.md](notes-S5d4.md)) |`
