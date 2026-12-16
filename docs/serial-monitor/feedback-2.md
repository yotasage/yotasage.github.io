# Serial monitor: the owner's second feedback (2026-12-11): captures, values, tiles and what a logger writes

The owner used the tool after U4b and asked for the changes below (R23–R29). The coordinator proposed a design on
2026-12-11; the owner answered Q13–Q16 the same day and asked for all of it to be built (steps V0–V6), before phase 2.
This file is the contract for those steps. Decisions are D500 on, in [decisions-build-6.md](decisions-build-6.md) and, from D580, [decisions-build-7.md](decisions-build-7.md).
It replaces BL616.

## What the owner asked

| ID | The owner asked |
|---|---|
| R23 | The button that hides and shows the right sidebar lives in the toolbar, at its right end, not in the Inspector's head |
| R24 | Making a capture must not need regex knowledge: a builder ("an N digit number named NAME", "the text between, named NAME1", …) as steps ("first this, then this, then the result"); custom regex stays possible |
| R25 | Modifiers that make matching easier (for example all letters lower or upper case) |
| R26 | Examples that give ideas |
| R27 | A built capture reaches the logger without copying it by hand |
| R28 | A clear guide with figures and examples of how it all works, and how tiles connect to captures |
| R29 | A clear way to build what the logger writes: the logged line made from the captures |
| R30 | (Q13) Tiles are made on their own and choose the port they listen to, before or after that port opens, as loggers do (R14, R15) |
| R31 | (Q14) Both places for the builder, to try: a tab in the right sidebar and a view of its own in the title bar |
| R32 | (Q15) The text template is one choice among the others (the whole line, CSV, JSON, raw), not the only way |

The owner's own example of the problem: `T1 (?<temp>-?\d+(?:\.\d+)?) C` (the lab board's capture) needed the site's
regex tool to understand, and could not have been written by hand.

## Owner answers (2026-12-11)

| Q | Question | Answer |
|---|---|---|
| Q13 | Values belong to the port, or captures stay in each logger | "What about making tiles and choosing which port they listen to?" → captures are the tool's own list; tiles and loggers each choose a port and which values (D500) |
| Q14 | Builder in an Inspector tab or a view of its own | Build both to try (D503) |
| Q15 | Text logs from a template | Yes, as one choice among the others (D504) |
| Q16 | Before phase 2 | Yes; phase 2 does not start in these steps |

## What was wrong (read in the code, 2026-12-11)

1. A tile could only show a logger's column (`ValueTileSpec` = logger + column); a tile without a file needed a hidden
   "watch" logger and "Show them as tiles" started a CSV logger. The Guide had to explain tile → logger → capture →
   regex group.
2. The capture was a raw regex in a narrow field; "Log this value" wrote a good one (`suggest.ts`), but it could only
   be read or changed as regex.
3. What a logger wrote was fixed by its format; `LoggerSpec.columns` was not in the editor.

## The model

```
             captures (the tool's list: steps, a regex, or label=value pairs) ──▶ named values
                                    │
   port ──lines──┬──▶ tile    (a port + one value)      shows the latest
                 └──▶ logger  (a port + values + row)   writes a row to its file
```

- **Captures** (D500) are one list for the whole tool (`serial.captures` in the settings hub, every change one undo
  entry, in sessions and links). A capture gives one value (steps), one per named group (a regex), or one per label
  (pairs, names listed). **Value names are unique** in the list; renaming one carries its tiles and loggers along.
- **A tile** is a port and a value. Its Port field is the logger editor's (open ports, kept profiles, examples); a
  tile whose port is not open waits ("Waits for <port>") and starts showing when it opens. Changing its port is one
  undo entry. A **counter tile** (lines/s) keeps its port as today.
- **A logger** is a port, the values it picks, and its row (below). Include and exclude steps stay for which lines
  it takes.
- **Used by:** each capture and value lists the tiles and loggers that use it; each tile names its port, value and
  capture; each logger its values. Every name is a link to the place it is edited.
- **Engine (D501):** a capture compiles to today's `CaptureSpec` (a regex with named groups, or a values capture) with
  per-column modifiers; a logger's picked values become its inline captures when the plan is made; the tiles of one
  port are fed by one hidden watch (`save: false`) per port that holds only the captures its tiles need. The worker,
  the journal and the file formats keep their code paths.
- **Old setups (D506):** sessions, links and kept setups from before are read the same. Each logger's captures join
  the list (a name already taken by a different capture gets the logger's name in front: `temperature temp`), the
  logger picks those values, its pinned columns become tiles of its port and value, and watches become captures with
  tiles. Old loggers write the same files byte for byte.

## The builder: a capture as a list of steps (R24, R25)

A capture is a short list of steps, read top to bottom, each showing what it leaves of the sample line:

```
 Sample   Internal, 25000000 samples/s, …, T1 ⟦31.25⟧ C     ◂ 3 of 58 ▸
 1  Lines that contain     [T1        ]                      58 of 200 lines
 2  Text between           [T1 ] and [ C]                    → 31.25
 3  Read it as             [a number ▾]                      → 31.25
 +  Add a step
 Value  name [temp]  unit [°C]   modifiers: + Add            = 31.25 °C
 Used by  tile T1 (Lab board) · logger temperature
 ▸ As a regular expression    T1 (?<temp>-?\d+(?:\.\d+)?) C    [Explain] [Edit]
```

| Kind | Steps |
|---|---|
| Which lines | contain …; start with …; do not contain … (each with "ignore upper/lower case") |
| Narrow it down | text after …; text before …; text between … and …; field N, split by `,` `;` tab, space or `\|`; the word after …; the Nth number on the line; the Nth word |
| Read it as | a number (sign, decimals, exponent); a whole number; a whole number of exactly N digits; a hex number; a binary number; text; a time `h:mm:ss` (the device's clock, D8) |
| Modifiers (on the value) | lower case; upper case; trim; replace … with …; × scale and + offset; words to numbers (`ON`→1, `OFF`→0); decimals |
| Many values at once (its own kind) | every `label=value` pair (today's values capture); a hand-written regex, each named group a value |

- **Steps compile to one regex with one named group (D502)**, exact: the compiled regex finds the same value as doing
  the steps one by one as text operations (tested on many lines). The worker runs today's regex capture; "As a
  regular expression" shows the real regex. Modifiers run after the match, in the worker, so files and tiles get the
  changed value.
- **Lower and upper case (D508):** "ignore upper/lower case" on the matching steps finds `T1` and `t1` without
  changing what is logged; lower and upper case are modifiers on the value.
- **Edit** turns the steps into a hand-written regex (Undo brings the steps back); a hand-written regex stays one.
  **Explain** describes any regex in words, piece by piece, in English and Norwegian (the site's regex tool's parser,
  `lib/regex/parser.ts`, for the pieces; the words are the serial monitor's).
- **Starting one:** click a value in a terminal line (right-click › "Capture this value", or select it): the steps are
  proposed from it (`suggest.ts` learns to write steps); the values strip's offer makes a pairs capture with tiles
  (no logger, D509); an example (below); "+ Capture" for empty steps; with no port, a pasted sample line.
- **While a capture is edited**, the terminal marks its value in every line it matches, and the sample steps through
  the port's recent matching lines.

### Where it lives (D503, R31: both, to try)

1. **Inspector › Capture**, a right-sidebar tab beside Port, Logger, Tile, Colours and Macro, next to the live
   terminal.
2. **Captures**, a title-bar view (Monitor · Captures · Logs · Guide): the capture list on the left, the builder in
   the middle with room for several sample lines, the "used by" and the examples on the right.

Both show the same component over the same list; an edit in one is seen in the other. The owner chooses later which
to keep (BL618).

## Examples (R26)

A list in the builder when a capture is new (and always in the Captures view), each with its own sample line, so it
works without a board; **Use** fills the steps, then the sample switches to the port's own lines:

| Example | Sample line | Steps it shows |
|---|---|---|
| A number with a unit | `T1 31.25 C` | between, number, unit |
| Label and value | `Vbat: 3.71 V` | word after, number |
| `label=value` pairs | `temp=21.4,hum=48.2,press=1013.2` | every pair |
| CSV fields | `1024,3.30,OK` | field N |
| An NMEA field | `$GPGGA,123519,4807.038,N,…` | contains, field N |
| A hex register | `REG 0x1A3F` | after, hex |
| A whole number of N digits | `ID 004521` | N digits |
| A state as a number | `relay ON` | word after, words to numbers |
| A device clock | `uptime 4:56:40` | after, time |
| A scaled reading | `adc=2048` | number, × 3.3/4096 |
| Text in brackets | `[WARN] low battery` | between `[` and `]`, upper case |

The simulated devices open with their captures made of steps, not regex (examples.md is updated).

## What a logger writes (R29, R32, D504, D505)

The logger editor's Captures section becomes **Values and row**: the values it picks (from the list, or "New
capture…", which opens the builder), then what one row holds, with the file's next lines under it as written:

- **CSV and JSON lines:** the columns as chips in order (time, device time, port, the whole line, any picked value),
  each with its header name; added, removed and moved.
- **Text:** a choice of **the whole line** (today's text log, the default) or **a template** typed with chips
  inserted by `+`: `{time}  T1 = {temp} °C` writes `2026-12-11 10:02:03.512  T1 = 31.25 °C`.
- **Raw:** unchanged (the bytes as they came; no values).
- **When a row is written:** for each line that gives any of its values (default, today's); only when the line gives
  all of them; at most every N seconds with the latest values (throttle `every` with "Keep the last value", in words).
  "Only when changed" stays.

## The Guide and figures (R28)

The Guide's "Tiles and their loggers" and the captures paragraph become one chapter, **Captures, tiles and logs**:

| Figure | Shows |
|---|---|
| F1 | The flow: a port, a line, a capture, the value, a tile and a logger's file row |
| F2 | The lab board's line with the value marked, and the three steps under it, each with what it leaves |
| F3 | One value used by a tile and two loggers (CSV and a text template), with the files' lines |
| F4 | A device that prints two values on different lines, and "at most every N seconds with the latest values" |
| F5 | The owner's regex read piece by piece: `T1 ` the text, `(?<temp>…)` the value named temp, `-?` an optional minus, `\d+` digits, `(?:\.\d+)?` an optional decimal part, ` C` the text |

The figures are drawn by the page's own code from the real engine (the steps run on the figure's line), so they
cannot drift from the tool; the harness checks their text. Each builder step's `?` opens its place in the Guide.
howto.md is updated the same way.

## The right sidebar's toggle (R23)

As in the plotter and the INL & DNL analyser: a toggle with the panel-right icon at the right end of the toolbar,
pressed while the sidebar shows, with the same tooltip and look; the hide button in each Inspector head and the
closed rail go away; the phone keeps its Inspector sheet. The left toggle uses the panel-left icon of the same set.

## Steps

| Step | What | Done when | Status |
|---|---|---|---|
| V0 | R23: the right sidebar toggle in the toolbar | The toggle shows and hides the sidebar from every tab, kept in `serial.layout` as before; no hide button in the Inspector heads, no rail; areas start, connect, loggers, values and phone pass || Done 2026-12-11 ([notes-V0.md](notes-V0.md)) |
| V1a | Engine: the step model, its exact compile to one regex, modifiers (applied in the capture, so in the worker), the step interpreter used to test the compile, `suggestSteps` from a clicked value, Explain (regex → pieces with word keys) | Unit tests: every step and modifier on known lines; compiled regex = interpreter on generated lines; the lab board's steps compile to the owner's regex; Explain gives F5's pieces | Done 2026-12-11 ([notes-V1a.md](notes-V1a.md)) |
| V1b | Engine and page logic: `serial.captures` (list, checks, undo), tiles as port + value, loggers picking values, the row (columns, text whole line or template, "all of them"), the hidden watch per port, reading old sessions, links and kept setups (D506) | Unit tests: old specs give byte-identical files; every old session fixture reads to the new form and back; B-RATE on the fire hose with ten values loses no line | Done 2026-12-11 ([notes-V1b.md](notes-V1b.md)) |
| V2 | Page: the capture list (left column, foldable), tiles as port + value with the Port field and waiting, Tile Inspector, "used by" both ways | A tile for temp on the lab board made before the board opens shows the value once it opens; deleting a logger leaves its tile live; each change undoes | V2a done 2026-12-11 ([notes-V2a.md](notes-V2a.md)); V2b done 2026-12-11 ([notes-V2b.md](notes-V2b.md)) |
| V3 | Page: the builder (steps, sample, marks in the terminal, Explain, Edit) in Inspector › Capture and in the Captures view; "Capture this value"; the strip's offer | The lab board's temperature made by clicking 31.25 and naming it, with no regex typed, in each place; 390 px works | V3a done 2026-12-11 ([notes-V3a.md](notes-V3a.md)); V3b done 2026-12-11 ([notes-V3b.md](notes-V3b.md)) |
| V4 | Page: the logger's Values and row: chips, the text choice, when a row is written | One value in a CSV logger and in a text logger with a template; two values from different lines at most every 5 s | Done 2026-12-11 ([notes-V4.md](notes-V4.md)) |
| V5 | The examples in the builder; the simulated devices open with captures made of steps | Every example's sample gives its stated value; each device's tiles and logs as before || Done 2026-12-11: V5a ([notes-V5a.md](notes-V5a.md)); the examples in the builder by V3a, the devices opening with step captures by V2b |
| V6 | The Guide's chapter with F1–F5 in English and Norwegian, howto.md, the status note; the whole harness, budgets (B-RATE, B-JS); "State after the second feedback" | `npm run verify`, the harness's check, ui and perf pass | Done 2026-12-11: V6a ([notes-V6a.md](notes-V6a.md)); V6b, the whole harness and the state ([notes-V6b.md](notes-V6b.md)) |

V0 and V1a run side by side (page and engine); V1b after V1a; V2–V4 after V1b, one at a time (they share
SerialTool.tsx); V5 and V6 last.

**What the owner should look at** (after V6b; the state is in plan.md, "State after the second feedback"):

- **Try first:** open the lab board, right-click a T1 value (31.25 or what it reads) and choose **Capture this value**:
  the steps are written, name it, **Add to the list**. Then **+ Tile** (also before the board opens: it waits for
  it), a **New logger** that ticks temp under **Values and row** with **Each row is** a template, and the **Captures**
  tab in the title bar. The Guide's chapter "Captures, tiles and logs" says it all with figures.
- **BL618, the builder's home:** Inspector › Capture (beside the live terminal, narrow) or the Captures view (wide,
  several sample lines, the examples beside), or both. Both edit one draft; the choice decides what stays.
- **Decisions that went beyond the brief:** D622, the brackets example's sample is `[warn] low battery` in lower case,
  so the upper-case modifier visibly changes it; D589, the terminal's highlight names carry the style sheet's prefix,
  which fixed the selection and find colours missing in the built page; D602 (V4), "When a row is written" is one
  choice in words, so the old "Keep the last value" box and "At most one line every (s)" field are gone (older loggers
  show their own setting and write as before); D632 (V6a), the Guide's figures F2, F3, F4's file and F5 are worked out
  by the page's own engine each time, so they cannot drift from what it does.
- **Also worth a look:** D509 and D569, the strip's "Show them as tiles" makes tiles and no logger; D563, Log this
  value makes a capture, a CSV logger and a tile, while Capture this value makes only the capture; D574 and D575,
  deleting a capture asks first and removes its tiles and unpicks it from loggers as one undo entry; D513, no toolbar
  toggle for the Inspector below 768 px (the bottom bar's Inspector does it); D601, "New capture…" in the logger editor
  replaced the typed capture rows; D640, a capture in words ends each step's sentence with a full stop.

**Split by the coordinator (2026-12-11):** V2 into **V2a** (the page on the new model: the settings hub's `serial.captures`,
`migrate` on load, sessions and links, loggers placed through `planCaptures`, tiles as port + value with the Port field
and waiting in Inspector › Tile, the logger editor picking values; decisions D560–D569) and **V2b** (the Captures section
in the left column, "used by" both ways, Log this value and the strip's offer through the list; D570–D579). V5 into
**V5a** (done 2026-12-11, [notes-V5a.md](notes-V5a.md); library: the examples catalogue with sample lines and steps, and the simulated devices' presets as step
captures, checked by tests; D620–D624; runs beside V2a) and **V5b** (the examples in the builder; D625–D629). V3 into **V3a** (done 2026-12-11, [notes-V3a.md](notes-V3a.md): the builder as one component in Inspector › Capture,
`openCapture`, "Capture this value", the terminal's marks, Explain and Edit; D580–D589; it also put the examples in the
builder with Use, which was V5b's: what is left of V5b is the simulated devices opening with step captures, done by V2b's
`exampleModel`) and **V3b** (done 2026-12-11, [notes-V3b.md](notes-V3b.md): the title-bar view Captures with the same builder, wide, and several sample lines; D590–D594).
