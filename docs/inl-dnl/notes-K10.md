# Step K10: Inspector fields for K2–K5 (BL582, BL257 + BL240, BL241, BL299, BL400, BL258, BL463)

Done 2026-12-19 on `inl-dnl-3`, beside K6b (engine). Page halves of what notes-K2.md to notes-K5.md left.

## What the visitor gets

- **Steps (BL582).** With visits of two lengths or more (the owner's A0/B0: fast and slow runs) a list "Trims by visit
  length": each band's typical length, its number of visits and its trims (`inl-steps-bands`), with a note that Used is
  the band with the most readings. Fixed trims say they apply to visits of every length.
- **Levels and codes (BL257 + BL240).** "Codes the source has" (`inl-set-expectedCodes`; automatic: the levels found,
  shown as "found 64"), and under it what the levels stage made of a typed count in words (`inl-codes-expected`): all
  codes found, more found than typed, or "The runs show 63 of 66 codes. 1 counted inside wide steps. 2 past the last
  code named not measured." The old note that a typed count would come with the code log is gone.
- **Levels and codes (BL241).** "Noisy visits fill run holes" (`inl-set-useNoisy`), off by default.
- **Linearity (BL400).** "Ideal line: From the data or typed (default) / None" (`inl-set-idealUse`). None sends
  `assume: false`, hides the ideal fields and says why (`inl-ideal-none`); the typed values stay in the draft and come
  back with Default.
- **Linearity, a pair (BL299).** "N has its own ideal values" (`inl-set-nOwn`) shows N's bits, full scale, output at
  code 0 and divisor ("As P" by default), each empty one the shared value (shown as "uses 6.25"). They go to the core as
  the N log's own `typed`, over the shared values.
- **Linearity, a pair (BL258).** "Use the sides' line" (`inl-ideal-use-sides`) by the P − N fields fills both from
  `diffIdealSuggested` (one undo entry); its tooltip gives the values, and it is greyed while they are already typed.
- **Words (BL299).** `inl.fs.anchor.mid` (a bipolar DAC anchored at its mid-scale code) and `inl.fs.div.span` (2ⁿ − 1
  guessed) in English and Norwegian in inlSettings.ts (the tiles' tooltips use them on first load). A scan of every
  `inl.*` key the page and engine name against the word files found no other missing key.
- **Data tab (BL463).** "Removed files hold N readings (about X MB) so Undo can bring them back; …" (`inl-data-held`,
  about 25 bytes a reading). When a remove leaves the 100-step undo history, the page closes its parts in the core and
  drops the remove from every state still reachable (lib/inl/removed.ts `finalRemoves`, `dropClosed`).

Every field is one undo entry with a way back (Automatic, Default, the tick), kept in `inl.settings.v1` and the settings
link with the other stage settings (they are part of `stages`, already read by K5's session reader).

## For the owner to look at

- `k10-codes-light.png`, `k10-codes-dark.png`, `k10-linearity-light.png`, `k10-linearity-dark.png` in
  `scripts/harness/inl/out/` (the Levels and codes section with a typed count of 66 on the example; the Linearity section
  of the example's pair with N's fields shown).
- **Design choices built in the simplest form:** N's own values sit behind a tick rather than always shown (four more
  fields otherwise in every pair's Linearity section); "Ideal line: None" is a choice above the ideal fields that hides
  them; the held-memory line is words only (no "free now" button: freeing early would make Undo of that remove
  impossible).
- **BL463 is conservative:** while any state the undo history reaches holds a join, split or move, removed parts stay
  held until Close all, as before. Such an edit names logs and parts by id, and the core refuses a whole edit list naming
  what is no longer open; working out which ids survive needs the core's automatic grouping, which the page does not have.

## Checks

- Unit tests `lib/inl/k10.test.ts` (new): the settings sent (count, toggle, `assume: false` with the typed values
  kept back, N's own values merged over the shared ones on the N log, nothing for the tick alone, defaults unchanged),
  kept settings and links round-trip the new fields, kept settings and links written before K10 read as before and send
  what they sent, a fractional count refused; `finalRemoves` and `dropClosed`. With session.test.ts and removed.test.ts:
  pass on Node 22. `npm run typecheck`: passes.
- `npm run ui -- --area settings,traceinsp,memory,a11y,bjs --dir "…\MEAS"`: every check passes (172), B-JS
  **116.4 kB** (115.3 after K14; the session's free on a full history, the ideal draft's new fields in `applyStages` and
  the two reason words the tiles' tooltips need), axe 0 serious. `npm run check:repo` passes (9 checks). New checks in
  `scripts/harness/inl/ui-k10.mjs` (run by area settings; `areaMemoryK10` by area memory): count and its words,
  Automatic, the toggle and Undo, None and Default (gain tiles gone and back to the same values), the sides' button and
  Undo, N's full scale changing N's gain error only, no raw key in the open sections, the bands on A0 (2 bands, 1/0
  each) and the fixed-trims note, the held note and its free after 100 undo steps (and Undo working on), the kept
  settings read back on the next visit.

## For the coordinator to merge

- modules-page.md, InspectorStages.tsx: "K10: `CodesSection` the code count (`inl-set-expectedCodes`, `expectedText`
  of `LevelsResult.expected`, `inl-codes-expected`) and the noisy toggle (`inl-set-useNoisy`); `LinearitySection` the
  ideal line None (`inl-set-idealUse`, `inl-ideal-none`), "Use the sides' line" (`inl-ideal-use-sides`) and `NFields`
  (`inl-set-nOwn`, `nBits`, `nFullScale`, `nZero`, `nDivisor`)". InspectorSteps.tsx: "K10 (BL582): the bands' trims
  (`inl-steps-bands`, `data-from/lead/trail`) and the fixed-trims note `inl-steps-fixed-all`". stageEdit.ts: "K10:
  `IdealDraft` extends `IdealDraftMore`; `nTypedOf`; `applyStages` sends `assume: false` for `none` and N's own values
  as `logs[N].typed`". assumedWords.ts: "K10: `divisorFrom: 'span'` and `anchor: 'mid'` in words". LogCards.tsx:
  "K10 (BL463): `HeldNote` (`inl-data-held`)". useInlSession.ts: "K10 (BL463): once the history is full, `finalRemoves`
  → `close`, `dropClosed` on every state". lib/inl/removed.ts: "K10: `finalRemoves`, `dropClosed`; test k10.test.ts".
- modules-harness-ui*.md: "ui-k10.mjs (K10): `areaSettingsK10` (area settings), `areaMemoryK10` (area memory); saves
  k10-codes-/k10-linearity-<light|dark>.png".
- Words: inlLater3.ts / inlLater3Nb.ts (K10 block), inlSettings.ts / Nb (`inl.fs.anchor.mid`, `inl.fs.div.span`);
  `inl.codes.expected` removed from inlLater.ts / Nb.
- Backlog: BL582, BL257, BL240 and BL241 to done (K10). BL299 and BL258 done (engine K5, page K10). BL400 done but for
  the headline's `% FS` unit, which still says "% FS" without naming the measured span (a new row, or BL400 narrowed).
  BL463 done but narrowed: "removed parts stay held while a join, split or move is within undo reach (notes-K10.md)".
  BL245's page part (the Runs overlay of `pooledRuns`, N on P's codes' ideal columns) was not in K10's scope: still open.
