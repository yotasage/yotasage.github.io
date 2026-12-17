# Backlog batch 1: BL523, BL525, BL527, BL542 (2026-12-17, `bench-ui-c7`)

Simulated instruments only; nothing was sent to a real port. Choices, with why:

- **BL523.** `LIST_TIMEOUT_MS` = 5000 ms (as `OPEN_TIMEOUT_MS`; `GONE_LIST_MS`' 1 s is for a list asked while a link
  ends, too short for a busy browser's first list). The scan and `note()` race the list; a late one is one
  `problems` line (`LIST_LATE`), the existing place for "the ports could not be listed". No new field, no event line.
- **BL525.** A new events kind `folder` (source `session`), not `note`, so a reader can filter it. Lines: set
  (`; before=` when another folder replaced one), reconnected, cleared, refused / failed (`; error=`) / copying (back)
  on a change of state only, and `save` (file, target, `session` for a recovered file). Per-file joins of the live
  copy write no line: the `set` line says where every file of the run goes, and a join at shutdown would come after
  the events file closed. A line while no events file is open is kept for the next one (G1). Delete is refused in
  the core's `remove` through `FolderCopy.deleteRefusal`; the page shows the reason in its words.
- **BL527.** `BusyView.session` is set on `copy` waits only; `PROTOCOL` 9 → 10 (additive, as BL547's bump).
  `FolderBar` finds the file by session and id, and falls back to a unique id for an older worker.
- **BL542.** The cheap version: `lib/bench/view/whyrules.test.ts` collects the sentences (literals, `?:`
  branches, capital constants such as `STUCK`; `${…}` becomes `7`, or a `?:` branch's words, or the constant's
  text; literals compared with `===` or passed to a call are skipped). 33 rules were added to `whyOf`. Excluded
  (listed in the test, each with its reason): the client's "The worker sent no …" checks, commands and values the
  page never sends that way, and two prefixes on reasons from outside `lib/bench/worker/` (plans, the session's own
  errors). The test also fails when an excluded sentence leaves the worker. Words: `lib/ui/i18n/benchWhy.ts`
  (registered in `i18nRegister/bench.ts` and `translations.ts`); the three `comb.why` ones in `benchB2.ts`, where
  clocks.test.ts looks for them.
- `docs/backlog/done.md` was at 39.6 kB: closures now go to `done-2.md`.

## Checks

- Every bench unit test (`find lib/bench -name '*.test.ts'`, 43 files; `git ls-files 'lib/bench/**/*.test.ts'`
  leaves out `lib/bench/links.test.ts`): 286 of 286 on Node 22.24.0. `npm run typecheck`, `npm run check:repo` pass.
- `npm run build:export`, then `check.mjs --k4`: 11 of 11 three times; one more run stopped early in p3 with
  `NotFoundError` while the harness walked the folder in OPFS (a `.parts` folder removed by a join during the walk:
  a race in the harness's walk, not in the page). `--c9`: 15 of 15 (before the words were registered; the Files
  view's code did not change after it).
