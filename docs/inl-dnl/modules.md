# INL & DNL analyser: module map

One line per file: what it does and its main exports. Every step adds, changes or removes the lines of the files it
touches. Agents find their way here instead of reading the code.

## lib/inl/ (engine, framework-free)

- [types.ts](../../lib/inl/types.ts) (L1): `Part` (one file: Float64 values, `tAbsMs` ms since the epoch or null, `tRelS`, flag bits and `flagNames`, header, `stem`/`index`), `Log` (part ids in order, `GroupReason[]`, `LogClock`), `LogClock` (D19: `t + offsetMs + ratePpm·1e-6·(t − refMs)`), `GroupReason` (`first`, `continues`, `gap`, `overlap`, `no-time`, `edited`), `LogView`, `Gap`, `Selection`, `SampleMask`; `INL_SETTINGS_VERSION`, `MAX_FLAG_BITS`, `ALL_FLAGS`.
- [logs.ts](../../lib/inl/logs.ts) (L1): `readPart` (any file through `streamWaveform` with `precision: 'f64'`, D3), `partFromDataset` (channel choice, absolute times from `timeOrigin` in whole µs, flag channels → bits), `nameParts`, `stemName`, `medianStep`, `groupParts` (D5: stem + unit, time order, ≤ 1 day gap, overlap and gap split, no date end to end by number), `movePart`, `splitLog`, `joinLogs` (grouping edits), `joinLog` (one copy; a one-part log uses the part's arrays), `logGaps` (time gaps and part boundaries), `clockTime`, `alignedTimes` (D19, display and pairing only), `viewSummary`, `DEFAULT_CLOCK`.
- [selection.ts](../../lib/inl/selection.ts) (L1): `selectionMask(view, selection, times?)` → kept index ranges with the reasons for the rest (NaN, range, exclusion, flag; D11), `defaultSelection`, `normalizeSelection`, `mergeRanges`, `maskBits`, `maskHas`, `keptIn`, `intersectMasks`.
- [synth.ts](../../lib/inl/synth.ts) (L1): `rng` (sfc32), `normal`, `dacLevels` (bit weights with errors, random, tweaks), `linearityTruth` (end-point and least-squares INL/DNL, RMS DNL, non-monotonic codes), `synthLog` (steps `hold`, `code`, `mixed`, `run`; settling, transitional readings, drift, white + 1/f noise, outliers, flags, run level shifts, late logging start, split files; returns `SynthLogTruth` and HMC8012 files), `synthPair` (P/N with mirrored levels, shared common-mode noise, N's meter clock), `hmcText` (the owner's HMC8012 text byte for byte), `ownerPairSpec` (`synth-owner`), `fixtureSpec` (`nonmono`, `flags`, `1M`, `10M`).
- Tests: `logs.test.ts` (names, HMC text → part across midnight, grouping A0/A1/B0, out-of-order names, gap, overlap, no number, no date, three files across midnight streamed and joined sample for sample, edits, gaps, clocks), `selection.test.ts` (default, flag mask, range and exclusions, other times, intersect, normalize), `synth.test.ts` (random source, INL/DNL by hand, bit-weight DNL, truth consistency, `hmcText` exact text and read back, the owner-like pair, fixture shapes).

## lib/inl/worker/

(none yet)

## components/Inl/, pages/inl-dnl/, styles/

(none yet)

## scripts/harness/inl/

- `package.json` (no dependencies), `.gitignore` (`.build/`, `out/`).
- [check.mjs](../../scripts/harness/inl/check.mjs) (L1, `npm run check [-- --dir <folder>]`): compiles `lib/inl` with the repo's `tsc` into `.build/`; synth-owner written to `out/` as HMC8012 files, read back, grouped and joined sample for sample (also A split into three files), nonmono and flags read back; the owner's `A0.CSV`, `B0.CSV`, `A1.CSV`, … by exact name, a table (log, parts, readings, start, end, flagged) checked against test-files.md when only A0 and B0 exist.
