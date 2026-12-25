# INL & DNL backlog sweep: the owner's answers of 2026-12-24, and steps K31 and K32

The questions are in [backlog-sweep.md](backlog-sweep.md), "Questions for the owner". Part of the answers came on 2026-12-24.

| question | answer |
|---|---|
| BL887: the `shared` rule for DNL bars with few runs | yes (K31) |
| The ADC levels' correlated uncertainties on by default | yes (K31) |
| The drift model's "Change per run" Automatic by default | yes, once BL834 is fixed (K31) |
| BL813: may stepped ADC levels move for bars that hold | no, the levels stay as they are |
| The ½ crossing in the Inspector outside Advanced | no, it stays under Advanced |
| A file with an input and a code column tested as ADC stepped by itself | no: offer it with a button (K32) |
| A unit other than volts for a histogram's typed input | yes (K32) |
| A likely code log linked by itself | no, the button stays |
| BL826: the third log and the first differential are both green | change the third log's colour (K32) |
| A log chosen in place of a missing one takes over its Steps and Levels settings too | yes (K32) |
| BL485 (EPS), BL492 (XLSX) | not for now |
| BL491: a caption in the figure | left out |
| BL476, BL409: more interaction and live numbers in the theory | wait until the owner has used it |

Not answered yet, and they can wait: what a log shows that its reference does not cover (asked again in plainer words), the
zoom of exported and reported ADC figures, one or two report pages for a pair with an ADC test, BL888, BL890, BL517, BL408,
and merging `main` into the branch. Until then these stay as they are.

## Steps

- **K31 Defaults and bars** (E; **done 2026-12-24**, [notes-K31.md](notes-K31.md)): BL834 first (a drift that bends at the runs' starts taken for changes per run), then
  "Change per run" Automatic by default; BL887's `shared` rule (interval in `linearityTable.ts`, the numpy reference and the
  drift path); correlated ADC level uncertainties by default. Read notes-K24a.md, notes-K27d.md (section 3), notes-K21.md,
  notes-K30.md (section 2). Bar: `npm run check` with the owner's folder, both `a3` pairs, `ui -- --area drift`, `adc`, `results`.
- **K32 Page answers** (P; **done 2026-12-24**, [notes-K32.md](notes-K32.md)): BL826; the replaced log's Steps and Levels settings; the button for a file with an input and a
  code column; the unit of a histogram's typed input. Read notes-K22.md, notes-K24c.md, notes-K29.md. Bar: `ui -- --area adc`,
  `memory`, `settings`, `results`, `report`, `exports`, `a11y`, `bjs`.
