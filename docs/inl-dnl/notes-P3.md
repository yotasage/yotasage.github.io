# Notes from step P3: Theory as a tab

Step P3 of [milestones-4.md](milestones-4.md) (D49 in [decisions-2.md](decisions-2.md), R18; the design and the FFT's U7
in [notes-P0.md](notes-P0.md) §1). The files are in [modules-page-theory.md](modules-page-theory.md); the check is area
`theory` of `npm run ui` ([modules-harness-ui.md](modules-harness-ui.md)).

## What changed

- **The tabs.** InlTitleBar.tsx is three grid columns: home, title and session name; the site's `PillTabs` (imported
  unchanged, `size="sm"`, `idPrefix="inl-ws"`) "Analyser · Theory" / "Analysator · Teori", centred; theme, EN/NB,
  search and settings. On a phone the same tabs (32 px high) sit in the top bar between the title and EN/NB and the
  bottom bar keeps Setup, Results and Dock; below 420 px the title reads "INL & DNL" ("INL og DNL"), the full name kept
  for screen readers. V1d's Theory button and the phone bar's Theory are gone.
- **The view.** TheoryTab.tsx draws, while Theory shows, a full-width view over the analyser's place under the title
  bar (`.below` in InlShell.module.css), scrolling on its own, holding the page's `main`: "← Back to the analyser", the
  title, then Theory.tsx (the part `theory`: never fetched on idle, so KaTeX loads only when the tab opens; its wait as
  every part's). Theory.tsx lays out a 200 px contents list, sticky on the left at 1024 px and up (the topic in view
  marked), and one text column of at most 760 px in 14 px type with the topics open and the references last; below
  1024 px the contents are chips under the title. Full width, ×, `.theoryPanel` and TheoryPanel.tsx are gone.
- **The analyser under it** (`.work`, `inl-analyser`) keeps its layout with `inert` and `visibility: hidden`, so its
  canvases keep their size; its key handlers (InlTool's window keys and paste, the view keys, the note keys, the
  headline meter's Escape) read `theoryShown()` and do nothing.
- **Ways in and out** (useTheoryTab.ts, from useTheoryPanel.ts): the tabs replace the hash (`#theory` or none) and keep
  the focus on the tab; a TermLink, an "i" or a "More on …" opens the tab at its topic with one pushed history entry
  and its heading (the topic's summary) focused; inside the view a contents entry replaces the hash. Escape (outside
  fields and dialogs), "← Back", the browser's Back and the Analyser tab return; after a link the focus goes back to
  the link (else to the Analyser tab). `#theory`, `#inl-theory` and `#inl-theory-<topic>` open the tab on load,
  `hashchange` and `popstate`, so a reload keeps it.
- **Session.** The session file's optional `workspace: "theory"` with `theoryTopic`, written only while the tab
  shows and read leniently (a bad value is left out, never refuses the file); a file opened with it opens the tab.
  The recent logs' session gets it too (useInlMemory's fourth argument), so Continue returns to the tab. Files saved on
  the analyser are as before, byte for byte.
- Words `inl.ws.*` (inlRail.ts, inlRailNb.ts) in place of `inl.theory.*`; `inl.part.theory`.

## Selectors

`inl-ws-tabs`, `inl-ws-analyser`, `inl-ws-theory` (ids `inl-ws-tab-analyser`, `inl-ws-tab-theory`), `inl-analyser`
(`#inl-ws-panel-analyser`, `[data-off]` while Theory shows), `inl-theory-view` (`#inl-ws-panel-theory`, `data-topic`,
`data-theory-body`), `inl-theory-back`, `inl-theory-toc` (links `aria-current="location"`), `inl-theory-column`,
`#inl-theory-title`, `#inl-theory-refs`. Gone: `inl-theory-panel`, `inl-theory-full`, `inl-theory-close`,
`inl-theory-open`, `inl-sheet-theory`, `inl-theory-body`, `inl-theory-loading`. The harness's `openTheory(page)` and
`closeTheory(page)` (ui-theory.mjs) open and leave the tab.

## Where it differs from D49 and the FFT's U7

- D49's points 2–5 of notes-P0.md §1 as planned: "Analyser", the analyser laid out under the view (`visibility:
  hidden`, `inert`) rather than `hidden`, the topic hashes `#inl-theory-<topic>`, the workspace written only on the
  tab, and Escape and "← Back to the analyser" (the FFT has both too).
- **History.** A link pushes one entry; the Analyser tab, Escape and "← Back" go back through it (`history.back()`)
  when it is the current entry, so they and the browser's Back are one path and no stale entry is left. Next.js'
  pages router would treat that Back as a route to the page and later replace the entry, which dropped an entry pushed
  right after it (found by area `theory`); `window.next.router.beforePopState` tells it to leave the theory's pops
  alone. `next/router` itself is not imported: that moved modules between chunks and cost 0.7 kB of B-JS.
- **The chosen tab has an accent border** (InlShell.module.css, D50 as the chart tabs): PillTabs' own chosen fill is
  1.12 and 1.17 to 1 on its well in Light and Dark, under area `contrast`'s 3:1 for a selected control. PillTabs itself
  is unchanged; the FFT may want the same.
- **The tabs alone keep the focus on the tab**; only a link's opener gets it back. Clicked tabs return the focus to the
  link when a link opened the tab.
- The first opening of the theory registers its words, which redraws the Sweep once and asks the worker for its
  columns once (as the panel did); after that, round trips ask the worker nothing (area `theory` counts it).

## B-JS

**115.1 kB** (113.0 before): PillTabs with the DesignSystem class map, TheoryTab.tsx and useTheoryTab.ts in; TheoryPanel,
useTheoryPanel and `next/dynamic` out (+2.1 kB; D56 planned +2.0). Theory.tsx keeps its own `toTab` check instead of
importing useTheoryTab.ts, which kept the bundler from splitting a shared chunk (+0.7 kB). 4.9 kB is left under 120 kB.

## For P4–P7

- A new document key handler on the page reads `theoryShown()` and does nothing while Theory shows.
- A new link into the theory is a plain `<a href="#inl-theory-<topic>">` (TermLink, theoryHref); useTheoryTab.ts
  catches it.
- docs/inl-dnl/modules-harness.md and modules-page.md were split in this step (modules-harness-ui.md,
  modules-page-dock.md); both are now well under 40 kB.

## Checks

Area `theory` (28 checks, rewritten for the tab), `inventory`, `a11y` (axe on the tab and the title bar: no serious or
critical; the Tab walk on each workspace), `studio`, `contrast` (the tabs' rows) and `bjs` (115.1 kB) pass;
`npm test` (1022, with the session's workspace round trip), `npm run typecheck` and `npm run check:repo` pass. The
whole `npm run ui`: **1338 PASS, 0 FAIL**. Shots (Dark, `#inl-theory-lines`): `scripts/harness/inl/out/theory-1440.png`
(994 px wide) and `theory-390.png`.
