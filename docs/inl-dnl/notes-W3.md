# Notes from step W3: remove a log or a file, the engine (R26, D59)

Step W3 of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10. Engine only: no page file changed.

## The edit

- **Shape.** `GroupEdit` (lib/inl/worker/protocol.ts) has a fourth kind, `{ kind: 'remove'; parts: string[] }`: one
  part id or more, at most `PROTOCOL_LIMITS.files` (256), strings, no other field. The `group` request's edit check
  now dispatches on `kind`, so a malformed edit is told its own wrong field (it used to get the `move` check's words).
- **Applied last.** logs.ts `applyEdits(logs, edits, parts)` applies moves, splits and joins in their order, then
  every remove (`removeParts`), whatever the remove's place in the list. A log whose parts all go is gone; a log keeping
  some keeps its id, name and clock, its view is joined again from the rest (the group key is made from its parts), and
  a part that continued a removed one gets the reason `edited`. A remove naming a part that is not held fails the
  request with `unknown-part` (a session naming parts that did not open is refused as before).
- **Held until Close all.** The removed parts stay in the core's `parts` (and in `LogsPayload.parts`); only `close`
  frees them. Undo is the page sending the edit list without the remove: the reply is the earlier `LogsPayload` byte
  for byte (core.test.ts checks `JSON.stringify` equality, with a fixed clock for `stats`). A removed log's cached
  stage results are dropped as any vanished log's are, so its analysis runs again after Undo (the readings are held,
  so nothing is read again).
- **`LogsPayload.removed`** (always present, `[]` when nothing is removed): the ids of the logs that remove edits took
  out whole, as named by the grouping before the removes. A part in `parts` that is in no log is a removed one.
- **Session.** session.ts reads and writes the edit (`move, split, join or remove expected` for another kind);
  `remapEdit` renames its parts onto the opened ones like a move's; a file without removes reads as before.

## For W5a: what to call

- `withoutRemoved(edit, payload.removed)` in [lib/inl/removed.ts](../../lib/inl/removed.ts): the edit as the page
  shows and analyses it while the remove holds. It leaves out an accepted pair with a removed side, its typed clock
  (`p|n` keys), the removed logs' selections, visit edits, typed ADC tests and links, any link field naming a removed
  log, and the headline's `reference` when it names a removed log, a pair lane of one, or `'pair'` (the pair's A − B,
  `PAIR_SOURCE_ID`, equal to resultSources.ts `PAIR_SOURCE`) when an accepted pair lost a side or no pair is accepted
  (the suggested pair may change). Names, colours, stages, looks and dismissed keys stay. With nothing removed it
  returns `edit` itself, so Undo gives everything back and memos keep their identity.
- Pass the view, not the stored edit, to `settingsFor(view, payload.logs, adcIds)`: the payload's logs no longer hold
  the removed log, so it is neither paired nor suggested (removed.test.ts checks it).
- **HeadlineStrip's H2c effect** drops a reference whose source goes away, with a note and an undo entry. W5a must
  feed the strip the view (`doc` from `withoutRemoved`), and keep that effect from treating a removed log's source as
  gone, or Undo of the remove would not bring the reference back. The same holds for any page effect that cleans the
  edit when a log disappears.
- The remove is one undo entry ("Remove log A" = all of A's parts; "Remove file A1.CSV" = one part), committed as
  `{ ...edit, edits: [...edit.edits, { kind: 'remove', parts }] }` like the join in LogsPanel.tsx.
- A chart's trace is hidden, never removed (D59); only logs and files are.

## Sizes

- lib/inl/worker/core.ts: **38 300 B** (was 39 949): the edit loop and `editProblem` moved to logs.ts (`applyEdits`),
  so core.ts calls one function. logs.ts 22 359 B, protocol.ts 30 657 B, removed.ts 3 615 B.

## Tests added (6 new tests, 2 extended, in 5 files)

- logs.test.ts: one part, a whole log, a joined log's middle part, removes after the other edits, a bad remove.
- worker/core.test.ts: the same through the core, parts held, undo byte for byte, a pair with a removed side refused
  until left out, analysed alone, paired again after Undo, `unknown-part`, Close all frees them.
- worker/protocol.test.ts: a well-formed remove, and six malformed ones refused with the reason.
- export/session.test.ts: round trip, remap, a part that did not open refused, malformed, an older file.
- removed.test.ts (new): the view leaves out pair, clocks, links, selections, visit edits, ADC tests and headline
  references and gives them back when undone; `settingsFor` neither pairs nor suggests the removed log.
