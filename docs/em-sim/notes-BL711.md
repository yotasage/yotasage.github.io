# BL711: the EM simulation's page checks after the tabs

2026-12-23, branch `backlog-fixes`. The page became a Workbench with tabs on 2026-11-21 (`1d9f5878`) and its words
were moved to `lib/ui/i18n/` on 2026-11-25 (`d76046f4`). BL711 named six page scripts that stopped at their first rows from then on and two more that failed rows. The whole
run showed more: of the 30 scripts 13 further ones stopped early or failed, so `npm run ui` had not passed for a month
and only 9 scripts checked anything to their end. This step brought 15 scripts to the tabs (the eight of the row and
seven more with the same cause), and decided for every row that then failed whether the check was stale or the page
was wrong. Six scripts are left (see "Left").

## What was changed in the harness

- `tabs.mjs` (new): the one place that knows the tabs. `openTab(page, part)` opens a part by its tabs as a visitor
  does and waits until it is shown and its chunk is loaded; `waitOpen` waits for the part a link's hash opens;
  `isOpen`, `openParts`, `workspaceTab`, `partTab`. No script holds a tab selector of its own.
- `rows.mjs` (new): `finish()` ends a script with `ROWS <name> passed=… failed=… skipped=… declared=…` and exit code 1
  when a row failed or fewer rows were checked than the script's `ROWS` constant declares.
- `ui.mjs`: reads every script's count (`readRows`), fails a script that exits 0 without a count or with fewer rows
  than declared, ends with a table of all scripts, and takes `--only a.mjs,b.mjs`.
- Fixed pauses replaced where a row was touched: the "not loaded with the page" rows wait for the network to be idle,
  the off-screen rows wait for the player's `data-player-running`, the hash to `#waves` waits for the tab. The pauses
  left in those rows are of the kind "nothing may happen" (a frame that holds).

## Rows, script by script

Counts are rows checked; "before" is the last recorded count from the step notes.

| Script | Before | Now | Why it stopped |
| --- | ---: | ---: | --- |
| `ui-via` | 108 | 108 | clicked `nav a[href="#via"]`: the section nav is gone |
| `ui-data` | 41 | 43 | scrolled to `#via`, which is hidden while another tab is open |
| `ui-drag` | 76 | 76 | waited for the Trace results to be visible; the page opens on Stackup |
| `ui-examples` | 103 | 121 | clicked `nav[aria-label="Sections"] a[href="#examples"]` |
| `ui-equations` | 341 | 342 | waited for the Trace results to be visible |
| `ui-theory` | 182 | 185 | waited for the Trace results to be visible, then the nav's Theory link |
| `ui-player` | 58 | 60 | ran to its end; two rows failed |
| `ui-waves3d` | 49 | 50 | ran to its end; one row failed (and time budgets on a loaded PC) |
| `ui-trace` | 65 | 65 | not in BL711's row: waited for the Trace results to be visible; then chose the stackup preset, which is on the Stackup tab |
| `ui-general` | 65 | 65 | not in the row: waited for the Trace results to be visible |
| `ui-fields` | 105 | 105 | the same |
| `ui-tools` | 55 | 55 | the same |
| `ui-calc` | 43 | 43 | the same |
| `ui-export` | 56 | 56 | not in the row: scrolled to `#export` and `#via` |
| `ui-report` | 36 | 36 | the same |

### Stale checks (the page is right, the check was behind)

- `ui-via`, "Via in the section nav", "the nav link loads it": the nav became the Workbench's tabs. Now: Via among the
  Workbench tabs, not loaded and not shown with the page, loaded and shown by its tab.
- `ui-data`, the via's and the sweep's data: the script scrolled to the Via section and the Sweep tool to have them
  solved. Now it opens the Via tab, the Trace tab, and comes back to Export, as a visitor does.
- `ui-drag`, every row: the drawing with the handles is on the Trace tab. Every page opens it first.
- `ui-examples`, loading: by the header's Examples workspace. Every link: the script goes back to Examples before the
  next one, because a link now takes the page to the Workbench. New rows (17 + 1): after each link the page shows the
  Trace or the Via tab, whichever the link is about; Examples is among the header's workspaces.
- `ui-examples`, "a tap takes you to the Via section (top −20 to 140 px)": at 390 px the panel lands at 309 px (under
  the header and the tab bar; seen on a screenshot) or at 78 px, depending on whether the Via chunk was there when the
  page scrolled (see "Seen, not changed"). Both show the section's start. The limit was the place a long page was
  scrolled to; now: the Via tab shown and its heading in the window, clear of the sticky header (91 px on a phone) and
  in the upper half.
- `ui-trace`, `ui-general`, `ui-fields`, `ui-tools`, `ui-calc`: every page opens the Trace tab first; `ui-trace`
  opens the Stackup tab for the preset and the board files and the Trace tab for the classes' buttons; its row
  "section link in the nav" is "Trace among the Workbench tabs, chosen". `ui-export`, `ui-report`: the via, a sweep,
  the calculators and a field map are made by opening the Via and the Trace tab and coming back to Export.
- `ui-equations`, every page: the numbers are on the Trace and the Via tab, opened first.
- `ui-equations`, "no first-load script holds … the panel": the panel was found by one of its sentences ("This number
  is not in the results now"), which since the translation is among the page's words (`emCore.ts`), not in the panel's
  code. The panel's code is now found by `data-eq-bind`, an attribute only it writes; no first-load script holds it.
- `ui-theory`, loading: by the header's Theory & References workspace; "a typed width updates the theory": the width
  is typed on the Trace tab and the theory opened again. New rows (3): the workspace is in the header; a clicked
  citation opens the References tab with its entry on screen; the browser's Back returns to the theory.
- `ui-player`, "off screen the loop rests", and `ui-waves3d`, "with both views off screen the loop rests": the scripts
  scrolled to the top of the page, which on the one long page was far from the player. The Waves tab's page is short,
  so the player stayed in the window and rightly played on. The page is not at fault: the player rests when it leaves
  the window. Now: another tab open (what takes the player off screen since the tabs), then back; `ui-player` also
  scrolls until the player is really out of the window. New rows: back on the Waves tab it plays on.

### Faults of the page

1. **The first load of the page had doubled** (fixed for the parts below; the rest is a new backlog row).
   `ui-equations` "no first-load script holds KaTeX…", "KaTeX arrives with the panel" and `ui-theory` "no first-load
   script holds KaTeX or the theory", "KaTeX arrives with the theory" failed for real: every visitor loaded KaTeX and
   the whole theory's text before seeing anything. First-load JavaScript was 383.9 kB gzip (187.6 kB before the
   redesign, budget 200).
   - KaTeX (74.9 kB gzip): the redesign's Teaching callouts import `KatexSpan` in `EmSimTool.tsx`; they show only in
     Teaching mode. Now loaded with `next/dynamic` when a callout shows (as `components/UI/SettingsModal.tsx` does).
     New row in `ui-equations`: in Teaching mode the Stackup tab's callout shows its formula as maths.
   - The theory's and the examples' words (41 % of the tool's words, both languages): `lib/ui/i18nRegister/emsim.ts`
     registered every word of the tool with the page. They now register with their chunks
     (`i18nRegister/emsimTheory.ts`, `emsimExamples.ts`, imported by `Theory.tsx` and `Examples.tsx`), the way the
     serial monitor's and the FFT tool's lazy parts do. Only those chunks use these keys (checked by a scan of every
     key of the five files against `components/EmSim`, `lib/emsim`, `components/Equations` and the page).
   - After both: 264.9 kB gzip. Still over the budget: see "Left".
2. **The Export tab offered no via data and did not say why** (fixed). On the long page the Via section was solved by
   the time a visitor reached Export. With tabs, Export opened first (or by a link `…#export`) lists only the trace's
   data; the Touchstone button is off, and nothing said that the via is solved when its tab is opened. Now a note
   under the list says so until the via's data is there (`em.dat.viaNote`, English and Norwegian). Rows in `ui-data`.
3. **The player's scale note had lost the drive's volts** (fixed). The scale is in V/m, and the note under it said
   "for differential drive: A + 1 V, B − 1 V". The translation of 2026-11-25 made it "the differential drive (entry
   A − entry B)" and, for a single via, "the entry drive" where it said "a 1 V pulse at the port": the Waves tab no
   longer said anywhere that the drive is 1 V. The four lines name the volts again, in both languages. `ui-player`'s
   row holds the words. (`driveText` in `lib/emsim/wavesPlayer.ts` is no longer used by the page.)

### Seen failing on purpose

With the page broken in three places (no via note in Data; an example's link always opening Trace; the Via chunk
loaded with the page), rebuilt and run:

- `ui-data`: "before the Via tab was opened the list has no via data and a note says where it comes from" failed.
- `ui-examples`: "the page shows the Via tab of the Workbench (trace)" failed for the five via links, and the script
  then ended by its exit code at the tap row.
- `ui-via`: "the Via section is not loaded with the page, and not shown" failed.
- The runner: `ui-via` declaring 109 rows with 108 checked gave `FAILED … exit 1` and `0 of 1 UI scripts passed`.
- The four first-load rows and the drive-note row failed before their fixes and pass after.

## Seen, not changed

- A link to `#waves` lands with the section's start 245 px down the window where `#via` and `#export` land at 78 px:
  the scroll happens before the chunk has made the page long enough. The section is on screen either way.
- The Norwegian tab is "Bane" while the theory's words say "Leder-seksjonen" for the same place.
- After an example's link the keyboard focus is on the link, which is then hidden, so Tab starts from the top of the
  page; closing an equation opened by such a link has no visible place to give the focus back to.

## The whole `npm run ui`, 2026-12-23 08:07–08:33

While two other agents ran builds and page checks on the same PC. 19 of 30 scripts passed; `size.mjs` failed.

| Script | Passed | Failed | Declared | Result |
| --- | ---: | ---: | ---: | --- |
| `ui-stackup` | 53 | 0 | – | passed |
| `ui-trace` | 65 | 0 | 65 | passed |
| `ui-jlcpcb` | 36 | 0 | – | passed |
| `ui-drag` | 76 | 0 | 76 | passed |
| `ui-general` | 65 | 0 | 65 | passed |
| `ui-fields` | 102 | 3 | 105 | time rows only |
| `ui-tools` | 55 | 0 | 55 | passed |
| `ui-calc` | 43 | 0 | 43 | passed |
| `ui-theory` | 185 | 0 | 185 | passed |
| `ui-via` | 108 | 0 | 108 | passed |
| `ui-viadrag` | 110 | 0 | – | passed |
| `ui-viascroll` | 19 | 0 | – | passed |
| `ui-viaplots` | 65 | 0 | – | passed |
| `ui-viafields` | 39 | 3 | – | time rows only |
| `ui-viafeeds` | 18 | 0 | – | passed |
| `ui-export` | 56 | 0 | 56 | passed |
| `ui-data` | 43 | 0 | 43 | passed |
| `ui-report` | 36 | 0 | 36 | passed |
| `ui-equations` | 342 | 0 | 342 | passed |
| `ui-examples` | 120 | 1 | 121 | the tap row, see below |
| `ui-via3d` | 42 | 0 | – | passed |
| `ui-why` | – | – | – | stops early (left) |
| `ui-release` | – | – | – | 6 rows failed, then stops (left) |
| `ui-waves` | 37 | 1 | – | time row only |
| `ui-player` | 60 | 0 | 60 | passed |
| `ui-waves3d` | 48 | 2 | 50 | time rows only |
| `ui-access` | – | – | – | stops at once (left) |
| `ui-browsers` | – | – | – | stops early (left) |
| `ui-perf` | – | – | – | stops early (left) |
| `ui-session` | – | – | – | stops early (left) |

The tap row of `ui-examples` failed in this run on the limit this step had first given it (the panel's edge at 78 px
against the header's 91 px; it had been 309 px in every run before). The row now looks at the section's heading; see
the stale checks above.

### Time rows, failing on a loaded PC (not chased, not loosened)

- `ui-fields`: "microstrip E at 1×" and "pair-microstrip lines at 1×" (task per frame 31 and 38 ms, budget 8), and
  "pair-microstrip lines at 4×: the drag ran (19 frames)".
- `ui-viafields`: "side: full picture within 300 ms", "top: first picture within 50 ms", "top: full picture within
  300 ms".
- `ui-waves`: "C45 on WebGPU in 42.38 s, estimate 13.82 s (within 2×)"; in the run before also the 3 mm trace on the
  CPU against its estimate.
- `ui-waves3d`: "1440 px at 1× speed" and "390 px, dpr 3 at 2× speed" (interval p95 83 and 217 ms, budget 20); which
  of its four playback rows fail changes from run to run.
- `ui-drag` prints two notes at 4× (task per frame 14.9 and 12.7 ms, budget 12) and does not fail on them.

## Left

1. **Six scripts still stop early**, all since the redesign, none named in BL711's row:
   - `ui-why`: clicks `[data-jlc-open]` (Stackup tab) from the Trace tab, and its rows on the switch
     `[data-whys-toggle]` have nothing to press: the "why" lines are shown by the header's Teaching mode now
     (`data-whys` on the page's root follows it) and are off by default, where they were on. A rewrite around the
     mode, not a change of selectors.
   - `ui-release`: six rows on the home page's card fail (title, group, description, icon size and colour, place after
     the Smith chart: the home page was redesigned too), then it stops at the status note, which is now a line with a
     "show" button instead of two paragraphs and a "More".
   - `ui-access`: stops in its first second, before any page: it reads the page's colour tokens from the stylesheet
     source and finds none for a surface (`ui-access.mjs:113`); the page's colours are the design system's now.
   - `ui-browsers`: "trace results" and the Via section wait for hidden parts, in Chromium, Firefox and WebKit.
   - `ui-perf`: waits for the Trace results to be visible. A script of budgets: wants a quiet PC when repaired.
   - `ui-session`: waits for `#via[data-loaded="true"]` to be visible.
2. **`size.mjs`: the first load is over its budgets**: JavaScript 264.9 kB gzip (budget 200; 187.6 before the
   redesign, 383.9 before this step), CSS 39.7 kB gzip (budget 30). What is left in the first load beyond the
   tool: the design system's header, settings, share and command palette, the words of the Via, Waves and Export
   tabs (used only by chunks that load later; they can move with them as the theory's did, but their keys are also
   built from parts, so each chunk that uses them must register them), and the design system's two stylesheets
   (120 and 89 kB raw).
3. The other 14 scripts declare no row count yet (`ui.mjs` shows "–"): they end with the older count line, which the
   runner reads, and fail by exit code; declaring is one line each (`finish()` of `rows.mjs`).
4. `npm run recheck` was not run (40 minutes); its rows for the six scripts above will fail.

## Proposed backlog rows

- EM simulation: bring `ui-why`, `ui-release`, `ui-access`, `ui-browsers`, `ui-perf` and `ui-session` to the page as
  it is since the redesign (item 1 above), then run `npm run recheck` on a quiet PC.
- EM simulation: the first load is 265 kB gzip of JavaScript against a budget of 200 and 40 kB of CSS against 30
  (item 2 above).
- EM simulation: the tabs' accessibility wiring. The Via, Waves, Export, Theory and References tabs name a panel by
  `aria-controls` (`emsim-wb-panel-via`…) that does not exist (the panels' ids are `via`, `waves`…); the header's
  three workspace tabs have no ids and their panels no names; after an example's link the focus is on a hidden link.
- EM simulation: Export could solve the via by itself (load the Via tab's chunk when Export opens) instead of
  asking the visitor to open the Via tab first.
