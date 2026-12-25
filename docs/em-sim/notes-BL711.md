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
---

# Second step, 2026-12-23 evening: the six scripts left, BL734 and BL732

The six scripts of "Left" above run to their end and declare their rows. Two of them (`ui-access`, `ui-browsers`)
showed faults of the page, fixed or reported below. The Export tab solves the via itself (BL734). The first load is
smaller but still over its budget (BL732).

## What was changed in the harness

- The six scripts open a part through `tabs.mjs` and end with `finish()` of `rows.mjs`. `ui-why`, `ui-release`,
  `ui-access` and `ui-browsers` ask the kit's `screenFit` where they asked `scrollWidth`.
- `ui-access.mjs`: `eachPart` runs an audit on every part in turn (each opened by its tab) and names the part with
  what it finds; `keyOpen` opens a tab by keys alone (Tab to the tab list, then the arrow keys), `tapOpen` by taps;
  `tokensOf` reads the colour tokens from the page in each theme. `ROWS` is 228 in Edge, Firefox and WebKit.
- `ui-browsers.mjs`: a browser that is not installed in the harness's playwright-core is "skipped: not installed", its
  rows counted as skipped (`finish()` and `ui.mjs` show them), never passed. Firefox 1572 and WebKit 2388 are
  installed here; nothing was installed.
- `ui-perf.mjs`: `EMSIM_NEXT` names the `.next` folder the server serves when it is not the repo's own.
- How the runs were made beside two other agents: one `next build` under the lock, then the build copied to
  `.local/emsim-serve/.next` (without `cache`, `dev` and the traces; `public` linked) and served from there with
  `next start .local/emsim-serve -p 3022`, so another agent's build could not change what the scripts saw; the scripts
  through `node ui.mjs - --base http://localhost:3022 --only …`, the lock held for each run and given back between.

## Rows, script by script

| Script | Before | Now | Why it stopped |
| --- | ---: | ---: | --- |
| `ui-session` | 11 | 11 | waited for `#via[data-loaded="true"]` to be visible, with the Stackup tab open |
| `ui-why` | 142 | 145 | clicked `[data-jlc-open]` from another tab; the page's own switch for the lines is gone |
| `ui-release` | 35 | 39 | six rows on the home page's card failed, then the status note's `p` was not there |
| `ui-access` | 218 | 228 | found no colour token of a surface in `styles/EmSim.module.css` and stopped before any page |
| `ui-browsers` | – | 62 | waited for the Trace results to be visible, in each browser |
| `ui-perf` | – | 17 | waited for the Trace results to be visible |

### Stale checks (the page is right, the check was behind)

- `ui-session`: no row asked anything else; every action opens the tab its controls are on.
- `ui-why`, "the lines are shown by default", "the switch hides every line", "hidden lines stay hidden after a
  reload", "the switch shows them again", "shown again after a reload (nothing stored)": the page's own switch
  (`data-whys-toggle`, `emsim.whys`) is gone; the lines follow the header's Teaching mode and are off in Standard, the
  default. Now: Standard shows none, Teaching shows them, Teaching is remembered over a reload, Quick hides them,
  Standard again after a reload shows none; at 390 px the header has no mode buttons and the mode is chosen in
  Settings by touch (two rows).
- `ui-why`, every state's "N expected lines there": a line was looked for anywhere in the page; under a hidden tab or
  a closed tool it is not on the page for a visitor. Now each state opens its tabs (and the Trace tab's four tools one
  at a time) and a line counts where it is not under `hidden`.
- `ui-why`, the links: followed from the tab the line is on; "no horizontal scroll" (6 rows) is the Stackup and the
  Trace tab inside the screen by `screenFit` (12 rows).
- `ui-release`, the card: the title is in an `h3`, the group is "Electronics & RF" with the badge "RF & Signal
  Integrity" (it was the category "Electronics"), the description names vias where it named "fields drawn" (a tag says
  "Field plots"), the icon is 28 px in a 46 px chip (the row asked 30 px), and the icon's colour is the card's accent of
  each theme (`#0d9488` light, `#2fb3a0` dark: two rows; the row knew only the old dark page's).
- `ui-release`, the status note: one line with a Details button where it was two paragraphs and "More". Now: closed
  (its lead, the button names no box), opened (the texts of `statusText.ts`, the button names the box that holds
  them), "Assumptions & limitations" closed then open; the label is "Status and release notes for this tool".
- `ui-access`, the token table: the colours are the design system's, resolved by the browser; read from the page in
  each theme. "The dark tokens are the same by the system and by the switch" presses the header's Dark button.
- `ui-access`, "every section loaded" / "everything open": each part in turn; a finding names its part.
- `ui-access`, landmarks "navigation ≥ 1": the page's navigation is its tabs; now every tab list shown is named with
  one tab chosen and every panel shown has a name. "aria-controls without aria-expanded" does not apply to a tab
  (it says `aria-selected`).
- `ui-access`, "the first Tab stop is the home link": the header's "Skip to content" link comes first, then the home
  link. Its slide-in (140 ms) was measured half way: a focused element is looked at once its own transition is over.
- `ui-access`, page contrast: the header's "/" and the footer's "·" and "|" (2.2:1) are separators, not text.
- `ui-access`, "reduced motion: no animation runs": the design system stops motion by making it 0.01 ms long, where
  the page had `transition: none`; an animation or transition of 1 ms or less counts as none.
- `ui-access`, the tasks: the theme by the header's Dark and Light buttons and the short lines by Teaching (both in
  Settings at 390 px), the status note by Details and then "Assumptions & limitations", "jump to a section from the
  bar" by the header's and the Workbench's tabs; every task opens its tab first, by keys or by taps.
- `ui-browsers`: every feature opens its tab; "taps: a section link in the bar" is "taps: the header's and the
  Workbench's tabs"; "no sideways scroll (390)" is every part by `screenFit`. "Via handle by mouse and by keys"
  focused the handle by script after a mouse drag, which is not a keyboard focus in Firefox (no ring, rightly): the
  handle is reached by Tab now.
- `ui-access`, "the via's 6 layer labels inside the drawing" at 320 px, in Firefox only: the lowest label's box reached
  0.6 px past the drawing. Firefox's client box also holds the label's outline in the background's colour and about 1 px
  more; the text's own box (`getBBox`) ends at 118.0 of 120 px in Firefox and in Edge. The row measures that box now.
- `ui-perf`: a chunk's trigger is its tab opened; "first result shown" is "first result ready" (the Stackup tab is
  the one shown); a trace width for the via's model is typed on the Trace tab.

### Faults of the page

1. **Text and marks too pale in the light theme** (fixed, `b716f881`). `ui-access`: nine token rows (the accent
   3.3 to 3.7:1 on the three surfaces, on its tint 3.1:1, white on it 3.7:1; the warning colour 2.8 to 3.2:1; the
   error colour 4.3:1 on a raised surface), the page's contrast rows (links, the status note's badge and Details, a
   pressed unit or digits button) and the marks rows (a handle 2.2 to 2.8:1; in the dark theme 2.7:1 on the via's
   drill). A visitor saw pale teal links and pressed buttons. The light theme keeps the page's own darker teal,
   amber, red and handle colour of before the redesign (`styles/EmSim.module.css`), the dark theme a lighter handle.
   The header's own accent is the design system's (BL736 is the site-wide row).
2. **Back did not return from a followed link** (fixed, `2c0891ef`). `ui-access`, "follow a short line's link and
   come back", by keys and by touch: a line's link on the Via tab opens its topic in the Theory; Back then changed
   the address only and the Theory stayed. The page remembers the tab and the scroll of each followed link.
3. **The Examples workspace's panel had no name**, the other two were named only by a panel inside (fixed,
   `2c0891ef`): the three workspace panels are named by the header's tabs (`emsim-ws-tab-…`).
4. **A control that Tab reached above the window was put under the sticky header** (fixed, `ba8c3565`; engines that do not scroll a focused control themselves, here Playwright's WebKit: `ui-access` in
   WebKit, "every Tab stop is scrolled into view", the Via tab's selects and the units at 390 px). The redesign
   dropped the page's `scroll-padding-top`; the page's own scroll of a focused control now goes to the middle of the
   window, as Edge's does.
5. **Reported, not fixed: WebKit logs "ResizeObserver loop completed with undelivered notifications"** while the
   checks open every part; nothing fails for a visitor. Both scripts list it as KNOWN instead of a page error. Which
   observer it is was not found (it did not come with the page merely opened, nor on `/resistor/main` or
   `/smith-chart/main`).

BL733 (a tab naming a panel that is not there) was fixed in the shared tabs before this step (`f0d0f96c`); the
row of `ui-access` for it passes.

### Seen failing on purpose

The served copy of the build was broken in five places (the built files edited, then put back): the light accent pale
again, the Examples panel named by a tab that does not exist, the short lines shown in every mode, the status note's
lead changed, the Export tab's own via solve given a job the worker refuses.

- `ui-access` (audit part): "contrast light: --accent on --bg 3.49:1" and four more token rows, "every panel shown
  has a name: unnamed panel emsim-ws-panel-examples", "every aria-controls, aria-labelledby … names an element:
  aria-labelledby="emsim-ws-tab-exampleX"", and the page's contrast rows failed.
- `ui-why`: "in Standard mode, the default, no line is shown (29 shown)", "Quick mode hides every line" and "back in
  Standard no line is shown" failed.
- `ui-release`: "closed at first, the note shows its lead" failed.
- `ui-data`: "with Export opened first the via's data is in the list by the Export tab's own solve (trace)" failed.
- The changed lead also gave React's error 418 (the page as built and as drawn differ), which failed every "no page
  errors" row: those rows work too.
- Before their fixes the rows of faults 1 to 3 failed in the first full run of `ui-access` (198 passed, 27 failed).

## BL734: the Export tab solves the via itself

Done (`2c0891ef`). `components/EmSim/exportVia.ts` (in the Export chunk) runs the via's job on the Trace section's
worker client, on a channel of its own, while the Export tab is shown and the Via tab's part is not in the page, and
feeds `viaRun`; the Data list, the Touchstone file and the report have the via. Nothing of the Via tab's part is loaded
(`ui-data`: `#via` stays `data-loaded="false"`), so the first load did not grow. A wait over 150 ms shows "Solving the
via for its results, its TDR and its S-parameters…", a via that cannot be solved says why. The plots' figures still
come from the Via tab (they are drawn from what is shown there).

## BL732: the first load

| | JS gzip | CSS gzip |
| --- | ---: | ---: |
| Before the redesign | 187.6 kB | under 30 kB |
| Start of the first step | 383.9 kB | 39.7 kB |
| End of the first step | 264.9 kB | 39.7 kB |
| The Via, Waves and Export tabs' words and short lines with their parts | 237.4 kB | 39.9 kB |
| `whys.ts` out of the page (`whyTopics.ts`) | 228.4 kB | 39.9 kB |
| The Norwegian of the first load's words on demand (`*Nb.ts`) | 216.8 kB | 43.6 kB |
| 2026-12-24: `ee.ts` split by tool, its Norwegian on demand (`emShellNb.ts`), and the design system's styles in global sheets (BL755) | 210.4 kB | 18.5 kB |
| Budget | 200 kB | 30 kB |

The CSS grew by itself in the row before the last, by a build with other tools' changes in it and none of this page's (see below).

What is left, of 216.8 kB of script: React and Next.js 105 kB (React DOM 73.4, the router and runtime 31.9); the
site's frame of every page 20 kB (footer, providers, the words of the header, settings and footer) and its manifests
5 kB; the design system's header, tabs and callouts with the shell words of three tools 12.7 kB (`lib/ui/i18n/ee.ts`
holds the resistor lookup's and the Smith chart's beside this page's); the page's code 53 kB (the Stackup and the
Trace tab with their drawings 29.3, the setup, its link, presets, JLCPCB's list reader and units 24.1); the page's
English words about 20 kB. (Shares measured on the 228.4 kB build; only the words changed since, and
`ee.ts` is now `emShell.ts`, `smithShell.ts` and `resistorShell.ts`, each with its own tool.) React, Next.js and the site's frame are 130 kB of it before the page's first
line, so the budget of 200 leaves the page 70 kB, and its code, its English words and the header take about 86.

The CSS was not the page's to shrink (it was the site's, and BL755 did it:
[hygiene/notes-first-load-css.md](../hygiene/notes-first-load-css.md)): measured on the 39.9 kB build, of 230.9 kB in the four stylesheets of the first load, 136.7 kB
is other tools' (the PDF tools' 62 kB, seven of the Smith chart's 38 kB, the serial monitor's 13 kB, the Base64
converter's 10 kB, Instrument control's 6 kB, the plotter's 4 kB), put into the chunks this page loads by the
bundler, which groups the CSS modules of different pages; the page's own with the design system's and the footer's is
36.8 kB, global rules 57.4 kB. Every page of the site is likely to carry others' styles the same way.

## The whole `npm run ui`, 2026-12-23 22:56 to 2026-12-24 00:41

All thirty scripts against one build (`Fsqw0ou6MSLKY8NMl7BRs`: the page as committed in `40c0ec2c`, apart from the via
labels' lower limit, 2 px different and since taken back), in four parts with the lock given back between, while
other agents worked on the same PC.

| Script | Passed | Failed | Skipped | Declared | Time | Result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `ui-stackup` | 53 | 0 | 0 | – | 10 s | passed |
| `ui-trace` | 65 | 0 | 0 | 65 | 11 s | passed |
| `ui-jlcpcb` | 36 | 0 | 0 | – | 12 s | passed |
| `ui-drag` | 76 | 0 | 0 | 76 | 52 s | passed |
| `ui-general` | 65 | 0 | 0 | 65 | 17 s | passed |
| `ui-fields` | 104 | 1 | 0 | 105 | 52 s | time row |
| `ui-tools` | 55 | 0 | 0 | 55 | 22 s | passed |
| `ui-calc` | 43 | 0 | 0 | 43 | 10 s | passed |
| `ui-theory` | 185 | 0 | 0 | 185 | 26 s | passed |
| `ui-via` | 107 | 1 | 0 | 108 | 18 s | time row |
| `ui-viadrag` | 107 | 3 | 0 | – | 71 s | time rows |
| `ui-viascroll` | 19 | 0 | 0 | – | 9 s | passed |
| `ui-viaplots` | 65 | 0 | 0 | – | 27 s | passed |
| `ui-viafields` | 41 | 1 | 0 | – | 28 s | time row |
| `ui-viafeeds` | 18 | 0 | 0 | – | 5 s | passed |
| `ui-export` | 56 | 0 | 0 | 56 | 17 s | passed |
| `ui-data` | 44 | 0 | 0 | 44 | 19 s | passed |
| `ui-report` | 36 | 0 | 0 | 36 | 13 s | passed |
| `ui-equations` | 342 | 0 | 0 | 342 | 44 s | passed |
| `ui-examples` | 121 | 0 | 0 | 121 | 14 s | passed |
| `ui-via3d` | 42 | 0 | 0 | – | 52 s | passed |
| `ui-why` | 145 | 0 | 0 | 145 | 56 s | passed |
| `ui-release` | 39 | 0 | 0 | 39 | 9 s | passed |
| `ui-waves` | 38 | 0 | 0 | – | 249 s | passed |
| `ui-player` | 60 | 0 | 0 | 60 | 92 s | passed |
| `ui-waves3d` | 50 | 0 | 0 | 50 | 99 s | passed |
| `ui-access` | 228 | 0 | 0 | 228 | 218 s | passed |
| `ui-browsers` | 61 | 1 | 0 | 62 | 874 s | the label row in Firefox, see below |
| `ui-perf` | 17 | 0 | 0 | 17 | 212 s | passed |
| `ui-session` | 11 | 0 | 0 | 11 | 130 s | passed |

`size.mjs` fails: 216.8 kB of script against 200, 43.6 kB of CSS against 30 (BL732).

The one row of `ui-browsers` that failed is its run of `ui-access` in Firefox (226 of 228: the via's lowest label at
320 px, light and dark). The row's measurement was at fault (see the stale checks); corrected after this run, `ui-access`
in Firefox gives 228 of 228, and its layout part passes in Edge and WebKit (120 of 120 each) and fails with the labels
taken 3 px lower. `ui-browsers` as a whole was not run again after that.

### Time rows, failing on a loaded PC (not judged, not loosened)

The four scripts were run a second time at 01:05, with other agents' runs beside them (the processor stood at 100 %
when looked at a few minutes later).

- `ui-fields`: "microstrip E at 1×" (task 9.0 ms per frame, budget 8); the second time "pair-microstrip lines at 1×"
  (10.3 ms) instead.
- `ui-via`: "one via solve within 30 ms after the first"; the second time 31.8, 35.1 and 19.4 ms.
- `ui-viadrag`: the three drags at 4× (work p95 23 to 29 ms, budget 12; the second time 29 to 62 ms).
- `ui-viafields`: "top: first picture within 50 ms" (59 ms once of five); passed the second time (42 of 42).

All four passed at 20:55 to 21:02 on the build before the Norwegian words were split off. That the split is not the
cause: `ui-perf`, on the same build as the table, met every budget it checks (the via's solve p95 29.0 and 11.2 ms of
30, the antipad drag at 4× work p95 6.7 ms, 6.0 on the build before). They want one run on a quiet PC.

### Switching to Norwegian

Looked at once by a script that was not kept: the page opened in English, switched to Norwegian, and every text, label
and title of the Stackup, Trace and Via tabs compared with the same page opened in Norwegian: nothing left in English
that the other had in Norwegian (193, 100 and 274 texts).

## Left

1. BL732: 10.4 kB of script over the budget, as above. The CSS is within its budget since 2026-12-24 (BL755).
2. The time rows on a quiet PC.
3. `npm run recheck` (40 minutes) was not run.
4. The 9 scripts that show "–" under Declared still declare no row count.
5. Which observer makes WebKit log its resize message was not found.
