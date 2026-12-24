# BL709: the TikZ read-back with other random streams

Done 2026-12-24. The LaTeX export was right; the check read it wrong. `scripts/harness/smith/tikz-read.mjs` (new: the
reader and the read-back, moved out of `check-tikz.mjs`, which was over 40 kB).

Of 60 random streams, seven had a failing set, from two causes:

- **Circles through one point (six).** An arc of a radius over 500 mm is written as its pieces inside the visible disc.
  The read-back took every following path in the same style that starts on the circle as one more piece of it. The two
  construction circles of a two-part solution often pass through the same point (Γ = -1 or 1), and there the second
  circle's path was read as a piece of the first: "end off the circle", "a piece ends inside the visible disc", or
  everything after it one place off.
- **Nothing to clip (one).** A figure with the grid and the circuit's curves off has no `\clip`, which the check called
  "clip radius null".

Now `visibleParts` works out from where the two circles cross how many pieces an arc has and what angle they cover, and
the read-back takes that many. It is also stricter: before, a piece that was missing passed. Tried on a figure with one
piece taken out and with one cut short: both fail.

The seven streams are read back in `npm run check` beside its own (`MORE_STREAMS`, 140 sets, no compile). All of 100
streams (4,700 sets) pass.
