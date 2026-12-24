# T6 and part of T12: a page check for every route (2026-12-23)

What was built for T6 of [review-2026-12.md](review-2026-12.md) ("a page check for every route in one go") and for
the part of T12 that gives every tool without a harness of its own its first check. How to write a check is in
[guide.md](guide.md); the kit it stands on is [notes-T3.md](notes-T3.md).

## What there is now

```
npm run build:export        the static export, as before
npm run check:pages         every page of it, in Edge
```

`scripts/harness/site/routes.mjs` (the old route pass, grown), with `pagechecks.mjs` (what is measured inside a page),
`tasks.mjs` (one small task per tool, shared with `npm run check:live`) and `files.mjs` (tiny files written out by
hand for the tasks). No package was added and the kit was not changed.

The routes are the pages found in the export itself (every HTML file Next.js wrote), so a new page is checked without
anyone adding it to a list. Each route gets eight rows (six until the `names` and `tabs` rows of 2026-12-23):

| Row | What must hold |
| --- | --- |
| `opens` | No page error, no console error, no failed request for a file of the site, **no request to another origin** (watched through all six rows). A title, one main heading, a description, the canonical address, no raw translation key, the status note where the page has one, and the footer's date, commit and hash as the export was built with; the full hash once the visitor points at it. On a few routes also Cite, the command palette, settings and share |
| `keyboard` | Tab from the top of the page reaches the first control of the page's content within 60 presses. Every stop on the way is at least 4 × 4 px, on the screen, not covered, and looks different with the focus than without |
| `norwegian` | The header's language button: the heading changes, at least half of the controls' and headings' words change, no raw key shows, the footer is Norwegian, and the button brings English back |
| `themes` | The header's theme buttons: the page's background turns dark and light, and no text is under 4.5:1 (large text 3:1) against what is painted behind it, in both, as the page opens and with each of the header's workspaces open (WCAG AA; 3:1 for all text until 2026-12-24, BL736 below) |
| `names` | Every `aria-controls`, `aria-labelledby`, `aria-describedby` and `for` of an element a person or a screen reader meets names an element that is in the page, as the page opens and with each of the header's workspaces open in turn (BL733, below) |
| `fields` | Every number field that is shown, as the page opens, with each of the header's workspaces open in turn, and behind the dialogs, panels and tabs that `openers.mjs` lists, holds exactly the number typed over it key by key, whatever its limits; once left it shows a number again (BL735, below) |
| `tabs` | At 390 and at 320 px: every tab (`role="tab"`) that is shown is 44 px high or more, and inside the screen or inside a row of its own that scrolls sideways; no box cuts it off (BL724, below) |
| `phone` | At 390 px with touch: the page is no wider than the screen, no control or text is cut off at the right edge with no way to reach the rest, the home link and the first control are inside the screen and on top, and a tap on the home link leads home |
| `task` | One small task with an answer known beforehand, and the result still there after a switch to Norwegian and back |

and five rows about the whole: every task is for a page of the export; the export was built from this checkout's page
metadata; every address of the sitemap is a page of the export; every status note of the dictionary shows on its page;
every route of the export was visited. A tool (a route ending in `/main`) without a task and without a reason in
`NO_TASK` is a failed row, so a new tool cannot arrive without one.

One row alone: `npm run check:pages -- /hash/main --kind task` (each failure prints its own command). `--dir` takes
another copy of the export, `--jobs` the number of pages open at a time (4, or 8 on a PC with 16 threads or more).

## The last run

On the export of `874d4655` (the last page fix), built and copied under the shared lock, then served from the copy:

```
71 pages in the export; 69 visited, 2 handed over to another site; 383 rows of opens, keyboard, norwegian, themes, phone, task.

site-pages: 383 passed, 0 failed, 5 skipped in 86 s (Edge 159.0.4402.72, PC load 31 %, 171 deliberate pauses, 34.2 s)
```

77 to 108 s over five whole runs on this PC, four pages at a time, while two other agents' harnesses ran. The 383 rows
are 69 pages × 5, 33 tasks and 5 rows about the whole. The five skips, each printed with its reason: the tasks of
the INL & DNL analyser and Instrument control, the two Python hand-over routes, and one row for the 31 other PDF
tools. The 171 pauses are 200 ms before each page is closed (errors that come just after the last row still count).

`npm run check:live -- --no-wait` on this branch: 36 passed, 1 failed ("this checkout is the pushed commit", as it
must on a branch), 2 skipped; 35 pages opened on the live site and 32 of them did a task. `npm run typecheck`,
`npm run check:repo` and `npm test` pass.

## Decisions, row by row

Every row that failed while this was built was either a fault of the check or a fault of a page. These were the
decisions.

**The check's own faults, found by breaking pages on purpose**

- *Phone width could not fail.* A phone shows a page that is wider than its screen zoomed out, and `innerWidth` grows
  with the page, so "scrollWidth is larger than innerWidth" was never true: a 500 px wide bar passed. The measure is
  now the screen's own 390 px, and a page that is zoomed out fails. The old route pass and every harness that asks
  `scrollWidth > innerWidth` in a phone context have the same blind spot. (Since 2026-12-23 the measure is the kit's,
  `scripts/harness/kit/measure.mjs`, which `pagechecks.mjs` imports; the tools' harnesses that moved to it are
  listed in [notes-T3.md](notes-T3.md), "Phone width". Text that a page shortens with an ellipsis is no longer
  counted as cut off.)
- *Contrast by ancestors only was wrong* on the colour picker: its "Current" and "Previous" labels stand over a
  coloured layer that is their sibling in the markup, not their parent. The background is now what the browser paints
  under the text's own place (`elementsFromPoint`, with layers the pointer passes through counted too), and text
  over a picture is left out and counted as not measured.
- *A gradient as the plain mean of its colours was wrong too:* the current month's card in Time & date fades from 6 %
  of the accent to the surface, and the mean made it look teal (14 texts at 2.5:1 that are 3.9:1). Each colour of
  a gradient is now weighed by how solid it is.
- *The focus check's first break proved nothing:* the style that took the outline away also set `border-color:
  inherit`, which is itself a visible difference. Broken again with the outline and shadow only, ten stops failed.
- *The language share counted names.* On `/licenses` and `/references` most "controls" are package names and links,
  which are the same in both languages. Only headings, buttons, labels, tabs, legends and summaries count now, and
  only texts with a plain word in them ("katex0.19.1 · MIT" is a name). `/licenses` is still a list of names
  ("Brotli decoder (adapted in …)"), so its share is not judged, with the reason in the script; its heading, footer,
  raw keys and the way back are.
- *The first control on a phone* was the serial monitor's terminal, which lies under the start card. The first control
  is now the first one that is on top where it stands; the ones behind are named in the row.
- *A page that did not come up counted as visited.* It now does not, so "every route of the export was visited" can
  fail (seen with a page file that is no real page).

**Instrument control's status note** is behind the "Read-only" button of its own top bar, so no page shows its lead as
it opens. It is left out of "every status note shows", with the reason in the script; the tool is another session's.

**Console errors known to be harmless:** none. The list in the script is empty; nothing is filtered.

## Page faults found

| Tool | What a visitor saw | What was done |
| --- | --- | --- |
| Image editor | **Switching the language threw away every open picture and all unsaved work** (a blank "Untitled 1" took their place). The same happened to a picture opened or dropped in the page's first moment: it showed and vanished. The effect that makes the first blank document ran again whenever the words of the page changed | Fixed: it starts over only while the workspace holds nothing of the visitor's. Found by the task on the live site (slower start-up), then by the task's language switch |
| Image editor | Tab stopped on a hidden file input: the focus vanished for one press between the header and "New" | Fixed (`tabIndex={-1}`) |
| Time & date | The days of the neighbouring months in the calendars were nearly invisible (1.4:1 to 1.6:1; set to 34 % opacity) | Fixed: the quiet ink at full strength, the middle ink on the highlighted week (at least 3:1) |
| Lorem ipsum | "Copy block" under each paragraph was faint until pointed at (2.7:1 to 3.0:1) | Fixed: no fading |
| Timestamp converter | In the dark theme the small notes on the selected time-zone row ("Local", "GMT+1") were 2.7:1 | Fixed: the middle ink on the selected row |
| Image editor | In the dark theme the selected layer's opacity figure was 3.0:1 | Fixed the same way |
| IEEE-754 inspector | In the light theme the heading "Exponent" (amber on the grey well) was 2.8:1 | Fixed: the amber mixed towards the ink |
| Derivative solver | In the light theme the link "Integrate expression" (orange on its own orange tint) was 2.6:1 | Fixed the same way, in the style both calculus solvers share |

Not fixed, for the backlog (the coordinator writes it):

- **The quiet ink of the dark theme is weak everywhere:** `--ds-ink-3` is `#71717a`, 3.7:1 on the dark surface and
  under 3:1 on any tinted row. Text under 4.5:1 (WCAG AA for small text) is on most pages: the run prints the count
  per page (the home page 75, the PDF hub 73, the references 201). Lifting the token is one line and changes the look
  of every page, so it is the owner's choice.
- **Regex tester in Norwegian:** the explanations of the pattern's parts ("Start anchor: Asserts position at the start
  of the string", "Alternation (OR)") stay English; the page around them is Norwegian.
- **IEEE-754 inspector in Norwegian:** the presets "Min norm" and "Max finite" stay English.
- **Serial monitor on a phone:** the terminal under the start card can take the keyboard focus while the card covers it.
- **Other hidden file inputs** (`srOnly` in ten components) may be Tab stops too: the keyboard row stops at the first
  control of the content, so it saw only the image editor's.

## The tasks, and what each answer was checked against

33 routes do a task: 30 of the 32 tools with a page here (all but the two below), the home page and two PDF tools. 16 are new:

| Route | Task | The answer comes from |
| --- | --- | --- |
| `/` | Search "smith" | One card left of all |
| `/lorem-ipsum/main` | 4 paragraphs of 7 words | 4 × 7 = 28, and the paragraphs' words counted by the script itself |
| `/time-date/main` | The calendar of 2024 | 29 February 2024 was a Thursday in ISO week 9 (Python's `datetime`) |
| `/scratchpad/main` | A new note, two lines typed | 2 lines, 5 words, 30 characters, counted by hand |
| `/paint/main` | Open a picture | The PNG is written out byte by byte in `files.mjs`: 7 × 5 px |
| `/base64-image/main` | Choose the same picture | Base64 of its bytes by Node's own encoder |
| `/3d-viewer/main` | Open a box of 10 × 20 × 30 (an STL written out by hand) | Volume 6000, surface 2·(200 + 600 + 300) = 2200 |
| `/pcb-viewer/main` | Open the built-in demo board | 33 footprints and 16 named nets counted in the file by the script; its outline runs 56 × 38 mm |
| `/plotter/main` | Open a CSV of a 50 Hz sine, 50 whole periods | Frequency 50 Hz, duty cycle 50 % by construction |
| `/fft/main` | The same CSV | 50 Hz, 1.5 V peak, RMS 1.5/√2 = 1.061 V, 0.51 dBV (Python) |
| `/qr-reader/main` | The generator's PNG of a link, read back | ZXing-C++ (not ours) gives back the text that went in |
| `/em-sim/main` | Widen the default microstrip to 0.25 mm | Z0 must fall, and delay = √εeff / c for both (a rule of physics between two figures the page shows; no absolute value) |
| `/serial-monitor/main` | The simulated GPS receiver | Every NMEA sentence's checksum, worked out by the script (XOR, NMEA 0183) |
| `/pdf/main` | Search "watermark" | That tool left, Merge gone |
| `/pdf/merge` | Merge files of 1 and 2 pages (PDFs written out by hand) | 3 pages, counted in the downloaded file's bytes with Node's zlib, without the site's code |
| `/pdf/reader` | Open a hand-written PDF | pdf.js shows its text and "/ 2" |

The 17 older tasks are unchanged. Weak by nature: `/`, `/pdf/main` and `/qrcode/main` (a count the page shows), the
EM simulation (a rule, not a value) and the serial monitor (our own simulated device, though the checksum rule is
NMEA's).

**No task, with the reason printed as a skipped row:** the INL & DNL analyser and Instrument control (their own
sessions), the 31 other PDF tools (their harness), the two Python hand-over routes (they forward to another site).

**For `npm run check:live`:** the tasks are the same, through the same `doTask`. `/paint/main` carries `notLive`
until the fix above is published: take the flag out after the push. The serial monitor's real port is not touched.

## Seen failing on purpose

On a copy of the export, broken by hand, and with two answers changed in `tasks.mjs` (all put back):

| Broken | What went red |
| --- | --- |
| An image from `https://example.com` on `/chmod/main` | `opens`, `phone` and `task`: "request to another origin" |
| A script that is not there on `/color/main` | "failed request: 404 for /no-such-file.js" |
| A script that throws on `/regex/main` | "page error: broken on purpose" |
| A 500 px wide bar on `/integral/main`; buttons of 430 px with the page's overflow hidden on `/derivative/main` | `phone`: "the page is 501 px wide on a 390 px screen", "cut off at the right edge" |
| A Norwegian word replaced by its key; a Norwegian heading replaced by the English one | `norwegian`: "untranslated keys in Norwegian: base.title"; "the heading stays …" |
| The dark theme given the light theme's colours on one page; all text of a page made pale in light | `themes`: "the page's background does not turn dark and light"; "172 of 174 texts are under 3:1" |
| The focus outline and shadow taken away on one page | `keyboard`: "the focus does not show on 10 stops" |
| The last digit of SHA-256("abc"); the box's surface as 2201 | `task`, with what the page read instead |
| A commit changed in the export's script | `opens` of that page (the footer no longer agrees with the page as built) and "the export was built from this checkout's page metadata" |
| A page of the sitemap deleted; a page file that is no real page; a status note's lead reworded | The three rows about the whole, and "is a page of the export and did not come up" |

Real faults seen by the rows before they were fixed: the image editor's lost picture (`task`), its hidden Tab stop
(`keyboard`), and the six faint texts (`themes`).

## BL717

The footers are compared with the page metadata **the export was built with**, read from the export's own script,
so an export older than `lib/generated/page-meta.json` no longer fails seven routes with "footer lacks the hash".
One row says it in plain words instead: how many pages were built with another commit or hash, why, that they were
checked against their own build, and that `npm run build:export` makes the export of now.

## What it would need to run in CI

Not in CI in this step. It would need: a browser on the runner (GitHub's Ubuntu image has Chrome, which the kit takes
when there is no Edge; otherwise Playwright's own Chromium), `npm ci` in `scripts/harness/plotter` for
playwright-core, and the export of the same job (`out/`). About two to three minutes beside the deploy, never
stopping it, as `checks.yml` does for the engines. Fonts differ on Linux, which can move a text across the 390 px
edge; expect a first round of findings that are the runner's.

## What is left

- The rows look at a page as it opens. A second tab, a dialog or a result area is seen only where a task goes there.
- `keyboard` ends at the first control of the content; the whole Tab order of a page is its own harness's work.
- `themes` cannot judge text inside pictures (canvas, SVG) or over a picture; the high-contrast theme is not pressed.
- `norwegian` judges by share; a single English sentence among Norwegian ones passes (the regex tester's did).
- Tasks for the INL & DNL analyser and Instrument control, by their sessions.
- The PCB viewer's own harness (the other part of T12) is still outside the repo (BL29).
- T6 in CI.

## Later the same day: six faults the check had found (BL716, BL722, BL720, BL706, BL721, BL719)

Each got a row, a task or a unit test that failed first, then its fix. What changed in the check:

- **`keyboard` now looks at every Tab stop of the page as it opens**, not only the ones before the first control of
  the content (`unseenStops` in `pagechecks.mjs`): each must be there to see (at least 4 × 4 px, not fully
  transparent, not parked off the page, not in a box closed to nothing) and on top where it stands once brought into
  view. Right although unseen: a stop that shows once it has the focus (the "Skip to content" link), one that stands
  for its visible label when the label looks different with the focus (drawn checkboxes, the Smith chart's Z/Y/ZY),
  and the places named in `SURROGATES` in `routes.mjs` (Monaco's typing place, the Smith chart's handle keys) while
  their widget can be seen. On the export of before it failed on `/hash/main` (three hidden file inputs) and
  `/serial-monitor/main` (the terminal under the start card). No page needed an exception (`UNSEEN_STOPS_LEFT` is
  empty; the INL & DNL analyser and Instrument control pass). It sees a page as it opens: the colour picker's hidden
  file input, in a part not shown then, was found by reading and mended with the others.
- **A task may name words for the Norwegian page** (`nb: { shown, gone }` in `tasks.mjs`): texts that must show and
  texts that must be gone while the page is in Norwegian after the task. The regex tester's explanations and the
  IEEE-754 inspector's presets have them; both failed on the export of before.
- **Three tasks type as a visitor who does not select first, or faster than the page gets a turn:** the stimulus
  generator's bin emptied key by key (it read 1101), the QR generator's JPG quality typed at a person's pace over
  the old number (it read 100; typed with no pause between the keys the old field passed, so the pace is part of
  the check), and 450 presses of Backspace back to back in the Scratchpad (React's error #185). All three carry
  `notLive` until the fixes are published.
- **`themes` judges small and large text by their own limits** (large: from 24 px, or 18.66 px bold) and reads the
  colours with transitions switched off: a page whose frames stalled was measured half changed now and then (the
  dark ink on the light cards, 1.04:1), which failed `/` and `/paint/main` in one run of this step.
- **`phone` waits for the first control of the content** (up to 4 s) instead of looking once as the page comes up:
  Instrument control enables its buttons about 0.3 s later, and the row failed on it six times of six when the
  timing shifted (it had passed by finding another button in that first moment).
- **Small text was still held to 3:1** (4.5:1 since 2026-12-24, BL736 below). With the third ink raised (`--ds-ink-3`: dark `#71717a` → `#85858f`, light
  `#64748b` → `#5d6c82`; guarded by `lib/ui/designTokens.test.ts`), the pages with small text under 4.5:1 went from
  65 of 69 (61 in the dark theme) to 27 (2 in the dark theme). `PAGES_SMALL=4.5 npm run check:pages -- --kind themes`
  lists them: `/`, `/404`, `/references`, `/pdf/main` and the tools 3D viewer, base converter, Base64 image,
  Boolean, calculator, colour, derivative, EM simulation, INL & DNL, integral, Lorem ipsum, number formats, image
  editor, PCB viewer, QR reader, QR generator, regex, Scratchpad, simulation setup, Smith chart, stimulus, Time &
  date and timestamp. What is left is each tool's accent colour as small text in the light theme (green `#059669`
  is 3.8:1 on white, white on the orange button 3.6:1), the colour picker's labels on its own swatches and one badge
  of the PDF hub in the dark theme (4.4:1). The row can go to 4.5:1 once those are mended.

## Small text at 4.5:1 (BL736, 2026-12-24)

Measured at 4.5:1 for small text and 3:1 for large, on 69 pages, with every workspace of the header open in turn
(21 576 texts; before, only the page as it opens was looked at): 95 weak texts on 26 pages as they open (89 in the
light theme) and 318 more behind the workspaces. After: one, the INL & DNL analyser's own "Files stay on this device"
(`CONTRAST_LEFT` in `routes.mjs`, dated; another session's file).

- **One rule instead of a colour per place** (`styles/design-system.css`, "The accent as text"): `--ds-accent-text` is
  the tool's accent for words and `--ds-accent-fill` the accent behind white words. Both keep the accent's hue and
  saturation and change its luminance only as far as needed: at most 0.117 as text and 0.18 behind white in the light
  theme, at least 0.31 as text in the dark one. An accent that is already dark (or light) enough stays exactly as it is. The plain
  `--ds-accent` still paints borders, icons, dots, bars, sliders and charts. `--ds-good-text`, `--ds-warn-text` and
  `--ds-bad-text` are the same for the state colours, and `--ds-good-fill` for a green button.
- A browser without relative colours (`color(from …)`) gets a mix of the accent with the ink.
- Words on two tints of the accent, one over the other, need a little more: three places mix the text shade with 12 to 16 %
  ink (the derivative's link to the integral, the regex tester's flavour filter, the Smith chart's "More").
- Opacity on words is gone where it made them weak (the base converter's presets, the colour picker's labels, the
  references' counts): the middle ink says the same.
- The colour picker's words on a swatch are black where neither its dark ink nor white reaches 4.5:1.
- The studio tools (plotter, FFT, INL & DNL) have tokens of their own and were left alone, and so was Instrument
  control: every computed colour of the INL & DNL analyser's 976 texts and Instrument control's 97 is the same
  before and after, in both themes.
- `lib/ui/designTokens.test.ts` holds every accent of the site to 4.5:1 as text and behind white words, on every surface and tint.
- Seen failing: the row on an export of the old colours, 27 pages of 69.
- The Smith chart's `ui-a11y`: every text on the page passes. It now reads the text shades as text, waits out the
  footer's fade before it reads the footer, and leaves out the dots and slashes between links (hidden from a screen
  reader). What still fails there is not text on the page: the borders of form fields (1.4:1 light, 1.9:1 dark; 3:1 is
  asked), three grid lines on the light chart, and two part colours on the raised surface (4.38:1 and 4.46:1).

## The tabs on a phone (BL724, 2026-12-23)

A row of its own, `tabs`, in `scripts/harness/site/rows.mjs` (`tabsMeasure` runs in the page, `tabsRow` asks it at 390
and then at 320 px in the kit's phone, whose page is made narrower with `setViewportSize`; the `phone` row then loads
the page again at 390 px). `rows.mjs` also took the Tab walk of the `keyboard` row, so `routes.mjs` stays under 40 kB.

On the export from before the fix it failed on 32 pages: every page with the shared `PillTabs` (30 px tabs, 26 px for
the small size; the header's last tab past the screen's edge in a row that scrolled), and the own tab strips of the
Boolean simplifier (34 px), the colour picker (28), the regex tester (28, and "Quick reference" reaching 354 px on a
320 px screen), Time & date (36), the image editor (26) and the Scratchpad (28).

The fix is in `styles/DesignSystem.module.css` (the spec said nothing about a row that does not fit, so it wraps:
docs/ui-redesign/plan.md has the rule now) and six small rules in those tools' own style files.

Exceptions, named and dated in `TABS_LEFT` of `routes.mjs`: the plotter, the FFT tool and the serial monitor are asked
40 px (the studio tools' own touch size, docs/plotter/design.md; every other fault of their tabs still fails), and
the INL & DNL analyser's title bar (32 px by `styles/InlShell.module.css`, another session's) is left with a note.

## The elements a page's attributes name (BL733, 2026-12-23)

The row `names` (`namesMeasure` and `namesRow` in `rows.mjs`) runs last on the desktop page: it looks, presses each of
the header's workspace tabs (the first one last, so the page ends as it opened) and looks again, since most pages
make a panel only while it is shown. An id named by a hidden or inert element is not counted, a label's `for` always.

On the export from before the fix it failed on 9 pages: the shared tabs named `<prefix>-panel-<id>` for every tab,
and the page had that element only for the open tab, or under another id (Smith chart, resistor lookup, EM
simulation, QR code reader, stimulus, FFT, INL & DNL, serial monitor); the EM simulation's status note and its
"All JLCPCB stackups" button named a box that is made only while open.

The fix: `PillTabs` names a panel only while an element with that id is in the page (looked up in a layout effect
after each render of the tabs, so not even one frame shows a name of nothing), and takes `panelIds` for panels that
keep the id a `#link` jumps to. The Smith chart's, the resistor lookup's and the EM simulation's tabs name their
panels that way, and the Smith chart's three workspaces have ids and are named by their header tabs.

Exception, named and dated in `NAMES_LEFT` of `routes.mjs`: Instrument control's "Zoom: Fit" button names a menu that
is made only while open (`components/Bench`, another session's). Not looked at: `aria-owns`, `aria-activedescendant`,
`aria-details`, `aria-errormessage`, and what a second tab, a dialog or a result area names (the row sees a page as
it opens and each workspace's first view).

The whole run with both new rows, on an export of `18ebb3fd` served from a copy: 71 pages, 69 visited, **521 passed,
0 failed, 5 skipped** in 63 s (the 383 rows of before and 69 pages × 2).

## The number fields (BL735, 2026-12-23)

The row `fields` is in a file of its own, `scripts/harness/site/fields.mjs` (`fieldsMark` runs in the page, `fieldsRow`
types): for each `input[type=number]` and each text field that asks for a number pad, it clicks the field, selects what
it shows, types a number of one digit more than it showed (from a 1, at most five digits) at a person's pace of 45 ms a
key, and reads the field. Tab then leaves it, it must show a number, and the value it had is typed back, so the page
ends as it opened. `PAGES_FIELDS_LIST=99` names every field of a page instead of the first six.

On the export from before the fix it failed on 5 pages: the colour picker (hue, opacity, a channel), the image editor
(8 of the 11 fields it shows as it opens: 185 over a hardness of 85 read 100), the timestamp converter (12026 typed
into the year read 1980: the card wrote the date back into its fields after every key), the number formats' Q-format
widths, and the hash tool's CRC width (116 read 11: a number outside 1 to 64 was thrown away with the key). 69 pages
pass since, 132 fields typed in (65 of them the EM simulation's, 12 each the FFT tool's and the stimulus generator's).

The fix moved 55 plain inputs onto the shared `NumberInput` (`components/UI/Fields.tsx`, which got `format`, `testId`,
`title`, `disabled` and a red mark that also shows on a page's own field style): the image editor (26), the timestamp
converter (8), the Boolean tool's delays (6), the colour picker (5), the serial monitor's capture steps and macro
repeat (5), the number formats (2), the Scratchpad's grid size (2) and the CRC width (1). **The row sees a page as it
opens and each workspace's first view:** the fields of dialogs (the image editor's 16), of the Boolean tool's timing
panel and of the serial monitor's capture builder and macro editor were found and moved by reading, and no check
typed into them until 2026-12-24 (below). Looked at and left, since they keep a text of their own while typed in: Lorem ipsum, the
simulation setup's digits, the PDF tools' page jumps, the settings' math size, Time & date's year, the base
converter's radix, the resistor drawing's width, the serial monitor's stale time and capture test value.

### Fields behind a dialog, a panel or a tab (BL745, 2026-12-24)

`scripts/harness/site/openers.mjs` has a short list of openers per page: a name and the presses a visitor makes. After
the workspaces the row runs them one after the other, types into the fields each brings out, and closes the dialog with
Escape. An opener that brings out no new number field fails, so does one none of whose fields can be typed in, and so
does a dialog that Escape does not close. A field that asks for decimals also gets 1.25. The openers were found by a crawler that
pressed every button and tab of the pages with number fields in their source; a new dialog with a number field gets a line.

- **Reached now** (323 fields typed in on 69 pages, from 132): the image editor's New, Resize, Scale Down, Canvas Size,
  Rotate / Flip, Color Styles, Adjustments, Export and the tools' own fields; the Boolean tool's timing panel; the colour
  wheel and OKLCH; Lorem ipsum's other four ways; the Scratchpad's grid; the resistor lookup's three other tabs; the Smith
  chart's exercise answer; the stimulus generator's PRBS, Ramp, levels, noise, jitter, clipping, CSV and WAV; the QR
  generator's style; the 3D viewer's positions; the PCB viewer's placement; the plotter's Inspector, cursors, export setup and FFT
  dialog; the FFT tool's trace settings, a tile's limit and the coherent setup; the EM simulation's Trace and Via; the
  serial monitor's macro repeat, capture step and four logger fields; the settings' math size; and 15 PDF tools with a file open.
- **Found by it:** four fields of the serial monitor's logger editor wrote their number back after every key (1.25 MB became
  125); on `NumberInput` since.
- **Not reached:** the serial monitor's port settings (they need a port) and its other capture steps, the image editor's Line (the size
  field of the brush), the plotter's align dialog and its fields of single chart kinds, the EM simulation's Trace tools and the Smith chart's
  target cards, the PDF form filler, and the choices that swap one field for another of the same kind.
- On the export of the old code the row fails on the serial monitor ("1.25 typed over it key by key reads 125"); an opener for
  the resistor lookup's Theory, which has no field of its own there, failed as it should and was taken out.
- The whole run on a fresh export (71 pages, 69 visited): **590 passed, 0 failed, 5 skipped in 233 s**; the EM simulation has the most
  fields, 112 with its Via tab open. At most 120 are typed into on one page (MOST).
- **Where the time goes** (BL764, 2026-12-24): the EM simulation's row took 84 s, of which the page worked about 7 and stood
  still for 67, with no task over 50 ms. It is the check that is slow: 336 texts typed with 45 ms between the keys, which the row needs
  (a field that rewrites its text a moment after a key is found only at a person's pace, BL706). So nothing is waited for less; more is
  done at once. A page that opens with 20 number fields or more is opened twice, and its openers' fields are typed in on the
  second page while the others are on the first; the page with the most fields goes first; and a PC with 16 threads has 8 pages open.
  The same 590 rows on the same export and a quiet PC: 145 s before, 107 after; the EM simulation's fields 83 s before, 48 after. A
  field of the Via tab that puts 10 in place of a single digit, made for the test, is named on the second page.

Exceptions, named and dated in `FIELDS_LEFT` of `fields.mjs`: the INL & DNL analyser and Instrument control (other
sessions'). Neither shows a number field as it opens; by reading, Instrument control's "entries" field of the debug
dialog (`components/Bench/DebugDialog.tsx`) brings each key's number inside its limits at once.
