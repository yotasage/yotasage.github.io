# BL558: compression per file type

Built 2026-12-17 on `bench-ui-c7` (the owner's answer of that day), simulated instruments only. Module map:
[modules-files.md](modules-files.md), "Per file type"; for visitors: [howto.md](howto.md), Logging.

## Choices

- **Types** are the Files view's kinds (`FILE_KINDS`, a test keeps them equal): data files, events, combined, from a
  meter, debug logs. A mean log is a data file (its own format, same type).
- **Browser:** Plain / When finished / While written. While written only for data, events and debug logs (they grow
  while written); a combined file and a file from a meter are written in one go, so the choice is greyed with that
  reason. While written implies When finished (the rest is packed at the close, as L3 did).
- **Folder:** Plain / Compressed (.gz). Debug logs are never copied there ("Not copied").
- **The folder's live copy stays plain until the file is whole there**, then `<name>.gz` replaces it: the parts are
  what a crash leaves in the folder, rows readable by any program; a growing `.gz` cannot be read until it is closed
  and would hold the rows a crash loses. The plain file is deleted only after the `.gz` read back with the same
  byte count and hash (BL552's `writeChecked`, through `compressAs`); a clash with an existing `.gz` gets `-2`.
- **Defaults** = before (every type When finished, folder Plain). Older settings: `compressFinished` false → every
  type Plain; `compressLive` true → data, events, debug While written. A stored table rules; odd cells come from those.
- **Wire:** `compress { policy }`, `PROTOCOL` 18; `on`/`live` still sent (and used when no policy comes).
- One change of behaviour: with only the old "Compress while logging" on, a short data file that closed before its
  first batch was left plain; While written now compresses it at its close.

## Checked

Unit tests on Node 22: `lib/bench` 349 of 349 (`view/settings.test.ts` 2 new, `worker/compressPolicy.test.ts` 2 new);
typecheck and check:repo pass; the owner's dev server answers 200. No browser run.

## Browser checks to run

- `check-c9.mjs --c9` (fl14, `liveCheck`): updated, not run: it set the old switch `[data-set="compress-live"]` and
  read `bench-compress-live-line`; it now sets Data files, In the browser to While written through
  `select[data-col="browser"]` and resets with `[data-act="compress-reset"]`.
- fl13 (same file) relies on the default (data When finished): unchanged.
- Worth adding: the table at 390 px (one block per type, no sideways scroll), the folder `.gz` after Stop with a folder
  set (the Files line's target ends in `.gz`), and Reset to defaults.

## Checks added

`check-c9-gz.mjs` `tableChecks` (called by `check-c9.mjs` after fl14, with `--c9`; split off to keep `check-c9.mjs` under 40 kB), rows in `scripts/harness/bench/ui/checks-3.md`:

- **fl15:** the table at 1280 px and folded at 390 × 844 (no overflow, no sideways scroll, every choice 44 px),
  "While written (not for this type)" greyed for combined and stick only, the greyed reasons and the table's texts
  at contrast 5.39 (light) and 5.93 (dark).
- **fl16:** Data files Compressed (.gz) in an OPFS folder from a stand-in picker: plain parts
  (`<name>.parts/000001.csv`) while written and no `.gz`; after Stop `<name>.gz` only, its gunzipped bytes equal to
  the Download; the events file plain.
- **fl17:** six cells changed, Reset to defaults, stored and after a reload all defaults.

Two page fixes they found: Reset to defaults was an 18 px link at phone width (now 44 px below 760 px, as the other
controls), and Reset took its own button away so the focus fell to the page; it now goes to the words that stand in
its place ("The defaults: …", `tabIndex=-1`). Both are in `CompressTable.tsx` and `BenchCompress.module.css` (no unit
test: React and CSS; fl15 and fl17 are their checks). On Node 22 `--c9` passed 20 of 20 in six runs against the
static export (three after the split); `lib/bench` 349 of 349, typecheck and check:repo pass.
