# BL546: an exact typecheck (2026-12-17, `bench-ui-c7`)

**Cause, reproduced.** TypeScript 7.0.2 (the native port) with `"incremental": true` in `tsconfig.json`: when a
global declaration changes (`declare global { interface Window … }` in a module, or a script `.d.ts` with
`declare const`), the files that use it are not checked again, and `tsc --noEmit` passes while
`tsc --noEmit --incremental false` reports the error. Later runs keep passing until `tsconfig.tsbuildinfo` is deleted.
Not affected: a changed export seen by its importers, a deleted import, an edit that keeps the file's mtime, and an
ambient `declare module` (that one rechecks everything). `tsconfig.strict.json` already had `"incremental": false`.

**CI was not affected**: a fresh checkout has no `tsconfig.tsbuildinfo` and the workflow caches only `.next/cache`.
`next build`'s own type check, though, keeps `.next/cache/.tsbuildinfo` when `incremental` is on, and CI restores that
cache, so it could have missed such an error; the `npm run typecheck` step before it could not.

**Fix.** `tsconfig.json` sets `"incremental": false` (explicit, as Next.js adds `true` when the key is missing; it then
does not write `.next/cache/.tsbuildinfo` either); the typecheck script passes `--incremental false` to both `tsc`
calls; `check:repo`'s "Exact typecheck" check fails if either config turns `incremental` or `composite` on, leaves out
`"incremental": false`, or a typecheck `tsc` call lacks `--incremental false` or uses `--build`. With a passing cache
written and then a global declaration changed to cause an error, the old call passed and `npm run typecheck` failed.

**Timings** (this PC, Node 26): `npm run typecheck` 18.9 s and 20.0 s (no cache, so the same every run). Before: the
`tsconfig.json` call 11.6 s without a cache and 2.5 s with a warm one, the strict call 6–9 s, so about 18–20 s cold
and 9–11 s warm. The exact check costs about 9 s on a warm run.
