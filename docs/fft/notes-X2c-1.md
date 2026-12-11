# X2c-1 notes: the settings link reproduces the analysis (the pending link)

Research: [notes-X2-research.md](notes-X2-research.md) §3.2, §3.3, §6. Engine: [notes-X2a.md](notes-X2a.md) §2.

## 1. The sender

Copy settings link (components/Fft/useSavedSetups.ts) passes the active file's `ReadFix` as `encodeLink`'s third
argument: session.ts `useKeptFiles().fixOf(id)` gives the fix this page read it with (kept in `remember`), else the kept
recent file's (`loadRecentFile`, after a reload), else none. `encodeLink` now also writes `data.src` 'pasted' (a
`paste-…` dataset) or 'received' (a send); link.ts reads only those two values (`data.src` in `problems` otherwise).

## 2. The pending link's life

- **Where:** useFftSession's `pendingRef` (`{link, hash, m}`; `m` = link.ts and lib/fft/state/linkPending.ts loaded as
  one chunk, off the first load), the state `pendingLink` (the link's `data`, for X2c-2) and `localStorage`
  `ys.fft.link.v1` (= `FFT_STORAGE_KEYS.link`), the link's `#s=` text. On start, a kept text is read back only as
  `#s=` + base64url (≤ 4 100 characters) and goes through `decodeLink` again.
- **When a link is read** (address or kept): a link without a file (none, or an example) applies as before. A link
  naming a file: if the session holds the dataset `linkMatches` calls 'same', it is selected and every part applied (one
  entry `fft.undo.link`, note `fft.link.selected`); otherwise, for a link from the address, setup (without fs, N,
  Start) and plot apply at once (`linkNowDoc`, one entry `fft.undo.link`), and the link waits (note `fft.link.file`,
  or `fft.link.noFile` with the "anyway" button for `src` links). A kept link is not applied again: its setup and plot
  are in the restored session. A new link without a file in the address forgets a kept one.
- **When a file opens** (useFftOpen's `openDatasets`, the one path of Open, drop, Ctrl+O, paste and a recent file):
  `linkOpen(a, list)` runs first. Pages-held datasets without `fp` get one (`await import` of data/fingerprint.ts) when
  the link has one. `findLinkMatch`: 'same' → the open (with that dataset first) and `linkFullDoc` as one `apply`
  entry `fft.undo.linkOpen` "Open X with the link's settings", the link's fs, N, Start winning (`followed: {}`), `owned`
  = `link.owned` (v3) else D18's rule (`linkOwned`); the pending link is cleared (note `fft.link.opened`). 'name' →
  the open as usual, the note `fft.link.differs` names what differs (rows, size, data) and offers "Use the link's
  settings anyway" (`linkAnyway`, one entry `fft.undo.linkAnyway`; a signal naming columns the file lacks is left out).
  'other' → nothing; the link keeps waiting. Received data never matches.
- **Read options:** `readUnits` reads a file the waiting link names (name, and size when the link has it) with the
  link's `fix` unless a fix was given (`linkFix`), so a raw-samples read is reproduced with no read card.
- `linkDoc` (session.ts) takes `owned` = `linkOwned`, so a v3 link's own list replaces the `chosenKeys` override.

## 3. Checks

- linkPending.test.ts (8 tests): waits, the at-once parts, every part with the open, the signal that does not fit,
  `chosenKeys`, the match order, storage, `src`.
- Area `link` (scripts/harness/fft/ui-link.mjs, 12 checks; modules-harness-ui-2.md): the done-when rows (a) and (b)
  compare the Results list, the headline strip and the Cursors tab as text: equal to the last character.
- Counts: npm test 1190 pass, 0 fail (2 skipped; 1182 before); FFT check 488 PASS, 0 FAIL, 1 XFAIL; FFT ui (whole) 603 PASS,
  1 FAIL (a11y's start-recent axe scan at 1440-light-nb waited over 10 s for the recent card's thumbnail; the area
  rerun alone: 68 PASS, 0 FAIL), 12 of the rows area `link`'s; B-JS 249.2 kB of 251.475 (247.6 before; link.ts's matching code and linkPending.ts are in
  the link's chunk; the cost is useFftSession's page code and the words).

## 4. What X2c-2 needs

- **The start card:** `useFftSession(...).pendingLink` is the waiting link's `data` (`name`, `rows`, `bytes`, `fp`,
  `fix`, `src`) or null; pass it to the start screen. `linkOffer` says the note offers "anyway"; `linkAnyway()` applies
  it to the active dataset. A dismiss of the card should forget the link: add a `forgetLink()` that calls `hold(null)`.
- **Open from recent files:** a recent entry matches when its name equals `pendingLink.name` and its `size` equals
  `bytes` (when given); open it through `useFftOpen().onOpenRecent` as now: `openDatasets` → `linkOpen` applies the link
  with the open (one entry), and the entry's kept `fix` is used (a recent file's fix is given, so `linkFix` is not).
- Case (d) of research §6 and NB/390 px of the card are X2c-2's rows in area `link`.
