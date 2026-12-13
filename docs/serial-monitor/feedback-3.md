# Serial monitor: the owner's third feedback (2026-12-11, after V0–V6 went live)

The owner tried the second feedback's work (feedback-2.md, live at 04024c50) and asked for the changes below
(R33–R44). Nothing here is planned or built yet; the session that takes the work over plans it in steps as
feedback-2.md did (decisions from D650 in decisions-build-7.md, or a new decisions-build-8.md when it passes 36 kB;
backlog from BL635). The owner's verdicts on earlier work are recorded too.

## Verdicts on the second feedback

| | The owner said |
|---|---|
| Capture this value | Select the wanted text, right-click, Capture this value: very good, keep it as it is |
| BL618 (where the builder lives) | Keep both places (Inspector › Capture and the Captures view) for now; the owner will test more before choosing |
| D589 (selection and find colours fixed) | Better, but the selection is still barely visible in the terminal in Dark and Light; High Contrast is fine (R33) |

## Requirements

| ID | The owner asked | Notes for the planner (coordinator, 2026-12-11) |
|---|---|---|
| R33 | The terminal's selection (and find) highlight must be clearly visible in Light and Dark | High Contrast is fine; compare with the plotter's and the site's selection colours; check contrast in both themes (D589 made the colours apply at all in the built page) |
| R34 | A tile whose value is long (the lab board's first number, `25000000`) overflows: the tile grows sideways to fit its value | Values strip layout (ValuesStrip.tsx, styles); keep the strip's row behaviour at 390 px |
| R35 | The Captures section on the Monitor (left column) is compact: one line per capture with only its name (`temp`, `sample`), no description, no values list | The Captures view in the title bar keeps its full list as it is (V3b) |
| R36 | Units are written in square brackets: `temp [°C]`, never `temp (°C)` | Everywhere a name and a unit are shown together: logger columns (LoggerCaptures.tsx), the Tile Inspector's value picker, the Captures section and view, the builder, the Guide and its figures, howto.md. CSV headers too, if they carry units (check what the engine writes) |
| R37 | Simulated devices get port names like real ones, e.g. `SCOM7` (simulated COM 7), so a logger's template can use `{port}` with them as with a real port | Choose the numbering rule (fixed per device, or the next free number per open); show the name in the Ports list, status line, Logs and `{port}`; old sessions and links keep working |
| R38 | A logger may name a value differently from the capture (a CSV header `temperature` for the capture `temp`), so a capture keeps a short name for use everywhere | V4 reports an editable header per value chip (`LoggerEntry.headers`, D60x): check it works for CSV and JSON and the text template, and make it easy to find, since the owner did not find it |
| R39 | Tiles have a display name independent of the capture name; with none given, the capture's name | Inspector › Tile already has a Label field (S5c3): check it, make it easy to find, and make sure a tile with no label follows a rename of its value |
| R40 | The owner asked whether a capture is tied to a device, port, log file or tile | No: captures are one list for the whole tool (D500); tiles and loggers pick values by name and choose their own port. The Guide says so; the planner may make it plainer where the owner looks first (the builder, the Captures view) |
| R41 | Tiles can be shown in a **meter view**, as in the FFT tool and the INL & DNL analyser | Studio tools look and work as one (CLAUDE.md): reuse their meter look (FFT's HeadlineStrip and the INL & DNL analyser's Headline*: read their module maps first) rather than a new design; a per-tile or per-strip choice, undoable, kept in the session |
| R42 | Remove the **Start** button from the title bar (hard to understand); instead the terminal view can be closed (an ×), which shows the start page | The start screen holds Connect, the examples and Open a saved log (D354). Think through: what closing the terminal means while ports are open (the ports and loggers keep running; only the view changes), how to get the terminal back, phone layout, keys; R13's decision (D354) is replaced |
| R43 | The Logs view's file browser lets several logs be selected at once, so several can be deleted together | Shift/Ctrl-click and checkboxes (phone), one delete question naming the count, one action; logs being written are left out or asked about as today |

## Handover

The coordinator of V0–V6 handed this work to another session on 2026-12-11 at the owner's request. Start from
plan.md ("State after the second feedback"), feedback-2.md, decisions-build-6.md and -7.md, modules-page-2.md and
docs/agent-workflow.md. Branch `serial-monitor` in the worktree `E:\repos\yotasage-serial` (equal to `main` at
04024c50 plus this file), harness `next start` on 3050, dev 3051. The owner's standing orders from 2026-12-11: do not
stop for small questions (decide, record, list for the owner), commit after each step, merge to `main` and push when
done. The FFT and INL & DNL sessions were closed on 2026-12-11 and no longer work on `main` (owner), so no merge
order needs agreeing.

## Steps (planned by the new coordinator, 2026-12-11)

Decisions from D650 in a new [decisions-build-8.md](decisions-build-8.md) (decisions-build-7.md keeps D580–D641);
each step has its own range. Backlog from BL635 (W1's BL635 renumbered BL665 in W7, D710, as `main` used BL635). Notes in `notes-W<n>.md`.

| Step | What | Done when | Decisions | Status |
|---|---|---|---|---|
| W1 | R33 selection and find colours, R34 tiles grow to fit, R35 the compact Captures section, R36 units in square brackets everywhere (CSV headers too) | Selection contrast measured ≥ 3:1 against the terminal's background in Light and Dark; a `25000000` tile fits at 1440 and 390 px; the Monitor's section lists names only, the Captures view unchanged; no `name (unit)` left (grep), new CSV headers `temp [°C]` | D650–D659 | Done 2026-12-11 ([notes-W1.md](notes-W1.md)) |
| W2 | R37 simulated ports named like real ones (`SCOM7`), in the Ports list, status line, Logs and `{port}` | A logger template with `{port}` on the lab board writes its SCOM name; old sessions and links open as before | D660–D669 | Done 2026-12-11 ([notes-W2.md](notes-W2.md)) |
| W3 | R43 several logs selected and deleted at once | Shift/Ctrl-click and checkboxes select; one question names the count; logs being written are left out as today; one action | D670–D679 | Done 2026-12-11 ([notes-W3.md](notes-W3.md)) |
| W4r | Research for R41: the FFT and INL & DNL meter look (module maps, the parts to import), a design for tiles as meters | notes-W4r.md under ~10k tokens | — | Done 2026-12-11 ([notes-W4r.md](notes-W4r.md)) |
| W5 | R38 a logger's own header per value, R39 a tile's own name that follows a rename when empty, R40 "a capture belongs to no port" said where the owner looks | Both found from the place the owner looks first (screens checked); CSV, JSON and template use the header | D690–D699 | Done 2026-12-11 ([notes-W5.md](notes-W5.md)) |
| W6 | R42 the Start button gone; the terminal view closes (×) to the start page; how it comes back; phone; keys | Closing keeps ports and loggers running; the terminal returns from the start page and the Monitor tab; 390 px | D700–D709 | Done 2026-12-11 ([notes-W6.md](notes-W6.md)) |
| W4 | R41 the meter view for tiles, from W4r | A per-strip choice with undo, kept in the session; Light, Dark, HC, 390 px | D680–D689 | Done 2026-12-11 ([notes-W4.md](notes-W4.md)) |
| W7 | The Guide, howto.md, the status note for W1–W6; the whole harness (verify, check, ui, perf, Node 22); "State after the third feedback"; merge to main and push | All pass as after V6b | D710–D719 | Done 2026-12-11 ([notes-W7.md](notes-W7.md)); the merge and push are the coordinator's |

Order: W1, W2 and W3 side by side (different files; W1 owns the shared docs while they run, W2 and W3 leave their
decision rows and module-map lines under "For the coordinator to merge" in their notes); then W5 and W6 side by side
with W4r reading; then W4; then W7.

## What the owner should look at (W7, 2026-12-11)

The state is in plan.md, "State after the third feedback"; the decisions the step agents made on their own, shortest first:

1. **A tile keeps the width of its widest value** (D651) while it stays, so the strip never jumps; one long text keeps it wide until a reload (BL665).
2. **The compact Captures section keeps ×** (D652, R35 asked for the name only): every row of the left column has one; the pin is gone there and stays in the Captures view and the logger editor.
3. **Fixed SCOM numbers** (D661): SCOM1 the lab board … SCOM7 the fire hose, the same in every visit, link and log.
4. **`{port}` writes the shown name** (D660): SCOM1 for an example, a real port's name as the page shows it (such as "Raspberry Pi Pico 2 (RP2350)"), and follows a rename; before it wrote an internal id.
5. **Ticks on hover, always on a phone** (D671, D672): the Logs view's checkboxes show on a hover, while several are selected and always on a phone, where a tap then adds or takes away a log.
6. **A template may use either name** (D692): `{temp}` (the capture's) or `{temperature}` (the logger's own name in the file).
7. **"Name on the tile" is the Tile tab's first field** (D693), before Comes from; a double-click or F2 on a tile opens it.
8. **The terminal's head shows with one port too** (D701), so the × always has a place; it costs 31 px of the terminal (BL650).
9. **FFT's meter layout helpers moved to `lib/studio/meterLayout.ts`** (D684), unchanged, re-exported by the FFT tool; and **57 words moved from the first load to the lazy parts** (D688) to keep B-JS under 120 kB.
