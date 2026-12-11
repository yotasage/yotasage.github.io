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
