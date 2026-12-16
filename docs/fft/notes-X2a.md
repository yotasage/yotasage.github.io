# X2a notes: the engine for keys, the settings link v3 and automatic choices

Step X2a of the FFT & Spectrum Analyzer (research [notes-X2-research.md](notes-X2-research.md) §7). Framework-free code
with unit tests; no page changes. Written 2026-12-10 on `fft`.

## 0. In short

- `lib/fft/keys.ts`: the rows a key press runs (one string read once), the matcher and the guard; `lib/fft/keySheet.ts`
  (lazy): the listed-only rows, the sheet's groups and the palette's rows; words in `lib/ui/i18n/fftKeys.ts` (EN/NB).
- `lib/fft/autoChoices.ts` (lazy): 13 automatic choices, each with what was picked and why in word keys, Keep and Back to
  Auto as one store action `auto` (one undo entry each); words in `lib/ui/i18n/fftAuto.ts` (EN/NB).
- `lib/fft/data/fingerprint.ts`: a fingerprint of 1 024 samples a column, set with the file's size on the worker's read
  result and kept as `DatasetMeta.bytes?`/`fp?`.
- Link v3: `data.bytes`, `data.fp`, `data.fix`, `owned`, `strip`; `linkMatches(link, meta)`; v1 and v2 still read.
- Counts: npm test 1182 pass, 0 fail (1158 before, 24 new); typecheck clean; FFT check 488 PASS, 0 FAIL, 1 XFAIL (the new
  SEC row "hostile v2/v3 links", 22 links); B-JS 250.8 kB (250.7 before; nothing of the new modules is on the first load,
  the +0.1 is `DatasetMeta`'s two fields in doc.ts, the `auto` case in store.ts and one word).

## 1. The key table as built (lib/fft/keys.ts, lib/fft/keySheet.ts)

Rows a press runs (`keyRows()`; `!` = `at: 'plot'`, off under the meter view; `~` = `repeat`, a held key repeats):

| id | keys | | id | keys |
|---|---|---|---|---|
| file.open | Mod+O | | tab.spectrum … tab.intnoise | 1 2 3 4 5 ⚠ |
| file.export | Mod+E | | strip.meter | 6 ⚠ |
| edit.undo ~ | Mod+Z | | cursor.a ! | C ⚠ |
| edit.redo ~ | Mod+Shift+Z, Mod+Y | | cursor.b ! | Shift+C |
| edit.delete ! | Delete, Backspace | | peak.top ! | P |
| tool.pointer / pan / zoom / arrow ! | V / H / Z / A | | peak.lower !~ / peak.higher !~ | N / Shift+N |
| view.fit ! | R | | marker.pin ! | M ⚠, Shift+M |
| view.back !~ / forward !~ | B / Shift+B | | help.shortcuts | ? |
| view.tone ! / view.band ! | T ⚠ / Shift+T | | | |
| view.fitY ! | Y | | | |
| view.zoomIn !~ / zoomOut !~ | + / - | | | |

Listed only (`keySheet.ts` `LISTED`, `match: false`): file.paste Mod+V, edit.escape Esc, tool.spacePan Space,
help.palette Mod+K, note.edit Enter/F2, canvas.step ←/→ and Shift+←/→, canvas.notes Shift+Enter, and the mouse rows
(middle drag, right drag, Mod+wheel, Mod+Shift+wheel, Shift+wheel, Alt+wheel, double click).

**Exceptions to "the plotter's key means the same"** (keys.test.ts `EXCEPTIONS`, each checked as needed):
1–6 (the plotter's alternates of its tool letters; here the five views and the meter view, owner default 1), T (the
plotter's Text tool; here Zoom to tone, owner default 2; the FFT's Text tool has no key), C (the plotter's cursors on/off;
here cursor A), M (the plotter's Marker tool; here pin a marker; Shift+M, the plotter's "marker at the pointer", pins in
both, owner default 2), and ← → on the focused plot (the plotter pans; here the active cursor moves one bin, as since U3).
Every other key the two tables share has the same action (the test maps FFT ids to plotter ids: tool.pointer =
tool.cursors, view.fitY = view.fitYSel, marker.pin = marker.atPointer for Shift+M, note.edit = canvas.inspect), and every
plotter key of a shared action is bound here too unless it is one of the exceptions. Free on purpose: F, G, S, Q, X,
Mod+S, Mod+Shift+C, `[` `]`, Shift+V, Shift+H.

**The guard** `keyMay(e, row, ctx)`, in order: `defaultPrevented`; `ctx.away` (the Theory tab); `typesInto(target)`
(text-like inputs, TEXTAREA, SELECT, contenteditable; a checkbox, range or button input leaves keys to the page); a held
key on a row without `repeat`; a plot row with `ctx.meter`; and a plain key (no Mod or Alt) inside `OWN_KEYS` (dialog,
alertdialog, menu, listbox, open combobox, `[data-sheet]`). `routeKey(e, ctx)` = `matchKey` then `keyMay`.

**Mod**: `keyName` writes `Mod+` for `ctrlKey || metaKey` (so Ctrl+Z and ⌘Z both undo on a Mac, as the plotter's); it
equals the plotter's `keyName` with Mod for Ctrl on 23 events (test). `keyText(key, mac)` gives "Ctrl+Shift+Z" or
"⇧⌘Z"; `isMacPlatform(navigator.platform)`; `keyHint(id, mac?)` joins a row's keys with " / ".

**Size**: keys.ts alone is about 1.0 kB gzip (esbuild minified, `routeKey` and its helpers; the table string 0.3 kB),
above the research's 0.5 kB guess: the guard, `keyName` and the selector are the rest. It is not imported by the page
yet; X2b-1 pays it back by deleting the page's seven handlers.

## 2. The settings link v3 (lib/fft/state/link.ts, linkEncode.ts)

`LINK_VERSION` 3. A file's `data` = `{name, rows, bytes?, fp?, fix?}`: `bytes` (File.size, a safe integer ≥ 0), `fp`
(base36, 1–16 characters), `fix` (the `ReadFix` the page passes to `encodeLink(doc, view, fix)`, checked by
`checkReadFix(fix, bytes ?? 0)`, so raw settings need `bytes`). Top level: `owned` (always written; only known Setup keys
read back) and `strip` (written when not `defaultStrip()`, the first thing left out over 4 KiB, `dropped` "strip", word
`fft.link.part.strip`). A bad field is dropped and named (`data.bytes`, `data.fp`, `data.fix`, `owned`, `strip`,
`strip.tiles` …); a v2 link never reads the new fields. `docFromLink` now returns `owned` and `strip` when the link has
them; the page's `linkDoc` (components/Fft/session.ts) still overrides `owned` with `chosenKeys` until X2c, and applies a
v3 link's strip from now on (part of the link's one entry).

`linkMatches(link, meta)` → `{kind, differs}`: a preset by id and `source`; a file by name (or by the start of a name of
8+ characters the link had to shorten, `differs: ['name']`), then `rows`, `bytes` and `fp` where both sides have them;
`kind` 'same' (only `name` may differ), 'name' (rows, size or fingerprint differ), 'other'.

Fingerprint (`data/fingerprint.ts`): two FNV-1a 32 lanes over the rows, the column count and 1 024 evenly spaced samples
(first and last included) of each of the first 16 columns, NaNs made one; 8–14 base36 characters. 0.07 ms on 10 M
samples (test bound 5 ms). The worker sets `ds.bytes = file.size` and `ds.fp` before posting the read (dspWorker.ts);
`metaOf` copies both. Read on the page (no worker) and pasted text have neither: X2c can compute the fingerprint there
by `await import` (the module is 0.5 kB) or match by name and rows.

## 3. Automatic choices (lib/fft/autoChoices.ts)

`autoChoices(doc, meta, result)` lists, most telling first, each choice whose fields are not owned (the window while
'auto', f₀ while no hint, the CZT span while an end is empty), as `{id, fields, value, reason, keep, chip}`:

| id | fields | value / reason (fft.auto.*) | chip |
|---|---|---|---|
| window | window | `v.kaiser` {beta} or `v.rectangular`; `why.kaiser` {sidelobe} / `why.coherent` {leakage, margin}; before a result `v.windowWait`, keep null | yes |
| estimator | estimator, welchSegments | `v.welch` {segments} / `v.dft`; `why.welchLong` {rows, limit} / `why.dftShort` | long records |
| fs | fs | `v.hz` {hz}; `why.fsAssumed` {hz: 1 MHz} or where it came from | when assumed |
| n, start | n / start | `v.count`; `why.nRows` {rows} / `why.start` | no |
| fullScale, bits | same | `v.number` / `v.none`; `why.file` / `why.example` / `why.received` / `why.notGiven` | no |
| band | band | `v.band` {from, to} (the result's band when none is set); `why.bandFull` or its source | no |
| twoTone, channels | twoToneMode / interleaveChannels | `v.on`/`v.off`, `v.count`; source | no |
| f0 | f0Hint | `v.hz` (the result's tone), `why.f0`; keep `{f0Hint}` | no |
| czt | cztF1, cztF2 | `v.band` (the result's `cztView`), `why.czt` | no |
| signal | — | `v.column` {a} / `v.pair` {a, b} (1-based), `why.signal` / `why.pair`; keep null | no |

Numbers come raw: X2d formats {hz}, {from}, {to} as frequencies (`fmtSi`) and counts with `fmtNumber` before `t()`.
Keep for the window is `{window: 'kaiser', windowParams: {…, kaiserBeta: β}}` or `{window: 'rectangular'}`: on
`non-coherent` and `adc-12bit` the kept window gives `spectrum.power` equal to Auto's bit for bit (test).

The store's DocAction `auto` {`to`: 'own' | 'auto', `fields`, `edit`, `label`} is run as `edit` is (its change built off
the first load): `keepAction(choice)` → `keepDoc` (the pick set, its keys owned, an entry also when no value changes;
none when already kept), `autoAction(choice)` → `autoDoc` (the fields set to `defaultSetupFor(active)`, no longer owned,
fs/N chips settled). Labels: `fft.undo.what` with `what` `fft.auto.keep` / `fft.auto.back` and the change ("Back to
Auto: Estimator DFT → Welch"), or `fft.auto.keep.<id>` / `fft.auto.back.<id>` when no value changed. The words load
with lib/ui/i18nRegister/fftAuto.ts, so whatever dispatches the action must import it (X2d).

## 4. What the next steps need

- **X2b-1** (router): one window `keydown` listener calling `routeKey(e, {away: keysAway, meter: strip.meter})`, then the
  action registered for `row.id`; `preventDefault` unless the action returns false. Space stays the plotter's held-key
  handling (`OWN_SPACE`). `keysOff`'s `away` flag in fftStore.tsx is the `away` input; its `isTextEntry` can go (the
  guard's `typesInto` covers SELECT too). Tooltips: `keyHint(id, isMacPlatform(navigator.platform))`; for
  `aria-keyshortcuts` write "Control+…"/"Meta+…" from the row's keys (ARIA's names, not `keyText`'s). New page
  functions: Fit Y in the X range shown, zoom ± about the centre, Mod+E opening `fft-export-menu`, digits picking the
  tabs, 6 the meter view. The B-JS cost of keys.ts (≈ 1.0 kB alone) must be paid back by deleting the seven handlers.
- **X2b-2** (sheet, palette): `allRows()`, `KEY_GROUPS`, `rowsOf`, `paletteRows`, `keyLabel`; import
  `lib/ui/i18nRegister/fftKeys` in the sheet's and the palette's chunks. ux.md §8 already lists the table as built.
- **X2c** (link): pass the active file's `ReadFix` (recent.ts keeps it per stored file) as `encodeLink`'s third
  argument; hold a decoded link whose `linkMatches(link, activeMeta).kind !== 'same'` as pending; apply `owned` from
  `link.owned` when present (else `chosenKeys`) in `linkDoc`; say `differs` in the note.
- **X2d** (chips): `autoChoices(doc, activeMeta, shownResult)`, chips for `chip: true` (at most three, in list order),
  `keepAction`/`autoAction` dispatched as they are, Setup marks per `fields`, words from `lib/ui/i18nRegister/fftAuto`.

## 5. Checks

New tests: lib/fft/keys.test.ts (7), lib/fft/autoChoices.test.ts (7), lib/fft/data/fingerprint.test.ts (3),
lib/fft/state/link.test.ts "settings link v3" (7; the v2 suite's version and v4-refusal lines updated). Harness:
scripts/harness/fft/check-misc.mjs SEC "hostile v2/v3 links" (oversize v2 and v3, not JSON, v4, hostile setups,
`__proto__` in `data`, `fix` and `owned`, `bytes` −1/1e300/NaN/string, `fp` too long or not base36, `owned` with unknown
keys, `fix` with an unknown sample type, past the file or an unknown delimiter, a hostile and a malformed strip, v3
fields in a v2 link).
