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
  `core.ts` is 39 949 bytes on disk.
- Check: on synth-owner each paired visit's readings in the sweep (P's range, kept by both selections) are the pairs
  stage's own; unclipped, their mean equals `PairedVisit.diff` within 1e-12 relative. Clipped visits get the stage's
  5σ clip applied and must give the same count and mean within 1e-12, a stricter check than "within `diffSe`", which
  4 of 6 raw means miss (a clipped reading can be far out). On the owner's A0/B0 all 146 paired visits agree (the 65
  unclipped ones within 4.7e-15).
- B-SWEEP (`npm run check -- --perf`, 10 076 160 readings per side): first build 142 ms (budget 300 ms). Making the
  common mode too takes 152 ms, and the first overview of the sweep (its pyramid) 112 ms. One repeat took 451 ms
  (garbage collection, probably). The owner's pair: 4.7 ms, 140 073 of A's 141 046 readings paired.

## V2b: the page

- With an accepted pair whose analysis has answered, the Sweep tab's lanes are `sweepLanes` (overviewLanes.ts). A − B
  is the main lane: `pair:diff` with P's clock, P's visits and runs as bands, P's mask and picks through `LaneMeta.src`.
  P, N and (A + B)/2 are traces under **Traces** in the overview's bar, hidden at first. The last trace shown cannot be
  hidden. A suggested pair that is only being tried keeps a lane per log, as before, and so does a session without a
  pair.
- A range drag sets every log's range from any lane, so it is the same on A − B as on A (checked). A stretch left out
  on A − B or the common mode goes to both logs. Flags show from either side. The tip names the lane and gives the
  reading or min … max, then P's visit, code and level (BL424: the paired visit's own difference there).
- Accepting the pair, or Pair the first two, switches the stage once to the Sweep tab (D30). It is kept as the view
  preference like any tab choice, and the tab strip is the way back.
- Harness (`ui-sweep.mjs`, called by area overview), on the owner's A0/B0: zoomed until it draws readings, the drawn
  A − B equals the core's `pair:diff` (the core run in Node on the same files) for 971 of 971 readings. Its 3 runs and
  151 visits equal A's lane, and the range from A − B and from A is the same (43 159 and 43 160 readings used). Area studio now checks the switch, then clicks
  the INL tab, as areas studio-narrow, results, compare, noise, exports, report, memory and inventory do after
  accepting; `--og` waits for the one lane. The whole `npm run ui`: 503 checks pass.
- The owner's diff sweep: two long falling sawtooth runs from about +6.06 V to −6.06 V (P falls while N rises),
  after the warm-up and the fast trial run (A's 973 readings before B begins have no partner).
  The common mode sits near −3.03 V, with spikes at the run starts where one side steps a reading before the other.
