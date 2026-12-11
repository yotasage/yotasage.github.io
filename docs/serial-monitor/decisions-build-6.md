# Serial monitor: decisions made while building (6: D500 on)

D346–D490 are in [decisions-build-5.md](decisions-build-5.md); earlier ones in the files it names. This part holds the
steps V0–V6, built from the owner's second feedback ([feedback-2.md](feedback-2.md)). Each step adds its own rows,
**Chosen** unless the owner said otherwise; numbers are never reused. Step agents take numbers from the block their
brief gives them.

| ID | Decision | Status | Reason |
|---|---|---|---|
| D500 | **Captures are the tool's own list** (`serial.captures`), not a logger's or a port's; tiles (a port + one value) and loggers (a port + values + row) each choose their port with the logger editor's Port field, before or after it opens; value names are unique in the list | Approved 2026-12-11 (owner, Q13) | R30; one recipe serves every port, a tile or logger moves between ports with nothing to copy |
| D501 | **The engine is reused:** a capture compiles to today's `CaptureSpec` with per-column modifiers; loggers get their picked values as inline captures in the plan; tiles are fed by one hidden watch per port holding only the captures its tiles need | Chosen 2026-12-11 (coordinator) | The worker, journal and file formats keep their tested paths; B-RATE is measured again in V1b and V6 |
| D502 | **Steps compile to one regex with one named group**, exactly equal to the steps done one by one as text operations (tested by an interpreter on generated lines); modifiers run after the match | Chosen 2026-12-11 (coordinator) | "As a regular expression" shows the real thing; one regex per capture keeps the per-line cost |
| D503 | **The builder in two places to try:** Inspector › Capture and the title-bar view Captures (Monitor · Captures · Logs · Guide), one component over one list | Approved 2026-12-11 (owner, Q14) | R31; the owner chooses later (BL618) |
| D504 | **Text logs:** the whole line (default) or a template with `{value}` chips; CSV and JSON columns as chips; raw unchanged | Approved 2026-12-11 (owner, Q15) | R29, R32 |
| D505 | **When a row is written:** any of its values (default), all of them, or at most every N s with the latest values (throttle `every` + keep last) | Chosen 2026-12-11 (coordinator) | Devices that print values on different lines get a clear choice |
| D506 | **Old setups read the same:** each logger's captures join the list (a taken name with another recipe gets the logger's name in front), pins become tiles of port + value, watches become captures with tiles; old loggers write the same bytes | Chosen 2026-12-11 (coordinator) | Sessions, links and kept setups from before must open unchanged |
| D507 | **Phase 2 waits:** V0–V6 only | Approved 2026-12-11 (owner, Q16) | |
| D508 | **Upper and lower case:** "ignore upper/lower case" on matching steps; lower and upper case as value modifiers | Chosen 2026-12-11 (coordinator) | Changing the line before matching would change what is logged |
| D509 | **The values strip's offer makes tiles only** (a pairs capture and a tile per value), no logger; logging them is the logger editor's choice | Chosen 2026-12-11 (coordinator) | Seeing a value no longer starts a file |

Number blocks for the steps: V0 D510–D519, V1a D520–D539, V1b D540–D559, V2 D560–D579, V3 D580–D599, V4 D600–D619,
V5 D620–D629, V6 D630–D649. Backlog: BL618 (choose where the builder stays) is the coordinator's; steps take BL619 on
in order and bump the counter in docs/BACKLOG.md.
