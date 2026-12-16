# Instrument control, step K3: console, nicknames, Stop the stream, Connect on load (page)

Phase B1b, decisions D64–D67 (docs/bench/notes-B1b-B2-R0.md). Built on the simulated bench only; nothing was sent to
a real instrument.

## What was built

- **Console** (`components/Bench/Console.tsx`, D64) at the end of a card's back and of the bench view's details: one
  query per line, **Ask** or Enter, Up/Down through the last 50 lines sent (page memory, per instrument, kept while
  the page lives so a card turned over or the details opened again find them), the answers newest last with the time
  to the ms and the round trip, the reply selectable in full (the worker caps it at 4 096 characters), a timeout with
  the error queue as K1 reads it, **Clear the answers**. A refused line is shown in words with the line kept for
  editing. The wait is K1's `console` busy line, which the card and the front already show.
- **The page's gate** (`lib/bench/view/console.ts`, `pageRefusal`): the policy's own `consoleRefusal` with every
  query allowed, so `;`, line breaks, non-queries and MEAS/READ/DATA/HCOP/LOG are refused before anything is posted
  (the harness reads that from the posted messages). Whether a query is on the instrument's list is the worker's to
  say (the drivers stay out of the page's bundle); its refusal is shown in words too.
- **Reasons in words** (`whyOf`): every English reason of the gate, the nickname check and the worker's console,
  nickname and Stop the stream is a word key with values (`bench.con.why.*`, `bench.nick.why.*`,
  `bench.stream.why.*`), EN and NB; a reason not known is shown as the worker wrote it. A unit test feeds it every
  reason the gate and the name check give (from their own functions) and K1's worker texts.
- **Nicknames** (`components/Bench/Nickname.tsx`, D65): the field on the back and in the details, checked with the
  worker's own `cleanNickname`/`nicknameRefusal`; the name shown after the model on cards and fronts (`Ident`, which
  replaced the serial and badge markup there, so FrontPanel.tsx shrank by 99 bytes), in the tab's small line, the
  labels (`instName`, "Left meter (HMC8012 SIM0001)") and the diagnostics view's instrument list. Copy debug and the
  events file have it from K1.
- **Stop the stream** (D67) on a port line whose status is `streaming`: a `Confirm` that always asks, saying the
  exact line, with the focus on **Leave it streaming**; **Send DATA:STREAM 0** calls `streamStop(port)`; the wait is
  a page busy line; the port's text no longer says that the tool does not stop a stream.
- **Connect on load** (D66): `connectOnLoad` in `lib/bench/view/settings.ts` (default false, `setConnectOnLoad`, a
  unit test), a checkbox in the settings; when on, the page calls `connect()` once after `start()` (recovery) and the
  hash's `simulate`, and the Instruments card says "Connected on load (setting)." with **Change**, which opens the
  settings with the box focused.
- **The simulated bench's test forms** (the brief's "start-streaming switch"): `simulate` takes an optional `test`
  (`'stream'`: `SimBenchOptions.streaming` starts the second meter streaming as a dead tab leaves it; `'idle'`: added
  but neither armed nor scanned). The page sends them for `#sim-stream` and `#sim-idle`; `#sim` is unchanged. Not
  linked from anywhere a visitor sees.
- The honest note: `bench.note.b1b` says the console, names, Stop the stream and Connect on load are checked on
  simulated instruments only. K2's missing `bench.busy.copy` word (its copy wait would have shown the key) is added.

## Choices made (proposed, for the owner to confirm)

1. **Simulated instruments' names survive a reload** through the tab's `sessionStorage` (`bench.simNames`), given to
   the worker again when the simulated bench comes back; a new tab starts without them. K1 keeps them for the
   worker's life only, and the brief asks for a name kept after a reload. Real instruments' names are the worker's
   (`instruments.json`), unchanged.
2. **The page refuses what the gate refuses for every instrument** before posting; the instrument's own list stays in
   the worker (no driver code in the page).
3. A worker error after a query was sent (link lost, not a timeout) reads "No answer. …"; every known refusal reads
   "Not sent. …".
4. The tab's small line shows the nickname in place of the serial's last digits (the tab is narrow); its label has
   both. The front and card show nickname, then serial.
5. The answers kept per instrument are the last 20; **Clear the answers** clears them for that instrument only.
6. Stop the stream's `Confirm` always asks (the other `Confirm`s ask only on a long run).
7. The per-instrument **Connect** was already on every disconnected card and front (G1); a tab shows its front under
   it, so no Connect was added to the tab itself.
8. The console's answers show the time on this computer's clock to the ms, not the instrument's.

## Checks and results

- Unit: bench tests 166 of 166 on Node 26 (162 before; new: `lib/bench/view/console.test.ts` 3, the settings test 1).
- `npm run typecheck` and `npm run check:repo` (9 of 9) pass; `npm run build:export` passes (71 routes).
- Browser (`scripts/harness/bench/ui/check-k3.mjs`, q1–q6, wired into `check.mjs` after the bench view's checks and
  alone with `--k3`): the full run on the static export served on 3061 passes 128 of 128 (122 before, q1–q6 new),
  `--deck` 55 of 55, `--k3` 9 of 9. s1 (check-late.mjs) now reads the new words of a streaming port's line (nothing is
  sent unless the visitor presses Stop the stream), as `bench.port.streaming` no longer says the tool does not stop a
  stream. Screenshots at 390 px of the console on a card's back and of the Stop the stream question were looked at.
- FrontPanel.tsx 36 909 → 36 810 bytes, BenchDeck.module.css unchanged; core.ts 31 387 → 31 531 (the `test` switch).

## For K4

- The folder's words: `bench.busy.copy` exists in benchB1b.ts; the folder's own words go there too.
- `Console` and `NicknameField` are self-contained (inst, client); the details and the back end with them, so K4's
  folder controls belong in the Files list or the settings, not there.
- BL516: show the console's list of queries (needs the list from the worker), and K3's parts in Bokmål and dark by
  contrast in the harness.
