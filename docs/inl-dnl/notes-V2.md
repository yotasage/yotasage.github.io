# Notes from V2a and V2b: the differential sweep (R15, D34)

## V2a: the engine

- `lib/inl/pairSweep.ts` makes `pair:diff` (P − N) and `pair:cm` ((P + N)/2) as log views on P's times. The pairing is
  the pairs stage's own loop (`pairReadings`) run over every reading instead of one visit pair: N's times corrected by
  the pair's clock, the nearest N reading within `pairWithin` × the larger interval, one to one. Nothing is clipped
  and no selection applies; unpaired readings are NaN and flags are the union of both readings' flags.
- The overview serving moved out of `core.ts` into `worker/coreOverview.ts` (`OverviewServer`, `InlCore.ov`). A lane id
  `pair:diff:["<P>","<N>"]` asks for the sweep. It is made with the clock and `pairWithin` of the pair's last
  pairs-stage result and kept per pair while P's and N's parts, that clock and `pairWithin` stay; `cm` is added the
  first time it is asked for. Before the pair is analysed the request fails with `no-data`. The protocol is unchanged.
  `core.ts` is 39 949 bytes on disk (39 330 in git).
- Check against the pairs stage: on synth-owner each paired visit's readings in the sweep (P's range, kept by both
  selections) are exactly the stage's paired readings. Without clipping their mean equals `PairedVisit.diff` within
  1e-12 relative. Visits with clipping are checked more strictly than the milestone asked: the stage's 5σ clip on the
  sweep's readings leaves the same count and the same mean within 1e-12. The raw mean of a clipped visit can be off by
  more than `diffSe` (4 of 6 on synth-owner) because a clipped reading may be far out. On the owner's A0/B0 all 146
  paired visits agree, and the 65 unclipped visits agree within 4.7e-15.
- B-SWEEP (`npm run check -- --perf`, 10 076 160 readings per side): first build 142 ms (budget 300 ms). Making the
  common mode too takes 152 ms, and the first overview of the sweep (its pyramid) 112 ms. A repeat build once took
  451 ms, probably garbage collection of the previous 80 MB arrays. The owner's pair builds in 4.7 ms.
- The owner's A − B: 140 073 of A's 141 046 readings pair (973 NaN before B starts), from −6.0613 to +6.0630 V, with
  708 readings flagged on one side or both.
