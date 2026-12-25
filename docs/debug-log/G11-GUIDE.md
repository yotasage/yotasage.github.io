# G11: a run of several days with the new debug log (owner's guide)

For the owner, at the lab PC (NTNU09667), alone. The goal: a run of three to five days with the four HMC8012s, as
R4 ([../bench/notes-R4.md](../bench/notes-R4.md)), where every fault the debug log sees is kept in a **capture** (the
SCPI trace around it) or an **episode** (a long fault, with its start and its end), with what happened around it.
What each setting means is in [howto.md](howto.md); this page says what to pick and when.

## 1. Before

**The version.** The live site is `main`; the new debug log is on the branch `debug-log`, not merged yet. The run
waits until you tell Claude to merge `debug-log` into `main` and push. A few minutes after the push, open
https://yotasage.github.io/instruments/main and reload once. You have the new version when Settings → Debug log has
**The SCPI trace** with four choices (Off, Around faults only, Folded + around faults, Every exchange) and three caps.
(A local build would need a server running on this PC all run long, and the page would have its own storage and
its own port grants. Not worth it.)

**The instruments,** as in R4, all four on USB through the hub:

- 029970603 (A) and 029645241 (B) on DC V, as you have them. The tool only reads them; change nothing on them.
- 029677825 (socket) and 029781787 (room) on SENSOR, PT100, 2W, set as you like.
- The meters' own logs to the sticks are up to you (R4 had `A7.CSV`, `B7.CSV`); write down their names if you start them.

**The browser.** Edge, your usual profile, the same one all run (the debug log lives in that profile's storage). Not
InPrivate. Close every other tab of Instrument control. Don't clear browsing data during the run.

**The PC.** If you can: Windows sleep set to Never while plugged in (the screen may turn off), and updates paused for
the run. Write down whether Edge's Sleeping tabs is on (`edge://settings/system`); leave it as it is.

**Free space.** The debug log's caps together are 1.7 GB (events 1 GB, trace 200 MB, captures 500 MB). If the
browser's free space is low, the tool holds them lower, within a quarter of what is free. Have **at least 15 GB free
on C:** so they are never held lower. The folder copy (below) adds about 50 MB a day.

## 2. Settings (Settings → Debug log)

1. Ticks: leave the default ticks on, and tick also:
   - **SCPI trace** (needed for captures, episodes and Mark now);
   - **Idle**, and allow it when Edge asks (it tells whether the screen was locked when something went wrong).
2. **The SCPI trace:** **Folded + around faults** (the default).
3. **Caps:** leave them at events 1024 MB, trace 200 MB, captures 500 MB. The trace's cap holds about five days of
   four meters.
4. **Advanced:** leave it closed, at its defaults. If it shows "Changed", press **Reset to defaults**.
5. **The folder copy** (Settings → Logging, the compression table, the **In the folder** cell of debug logs):
   choose **Compressed (.gz)**, and pick a folder in Files if none is set (the same one as the measurement logs is
   fine). It keeps the trace's older parts after the browser's cap removes them, so a run longer than five days loses
   nothing. For a run of three days or less, **Not copied** is fine too.
6. Leave **Reconnect after a reload** on (Settings, beside Connect on load).

**Window or background tab.** Pick one and write it down:

- **A window of its own** (recommended): Instrument control alone in an Edge window, other work in another window.
- **A background tab** (as R3): the tool's tab in a window where another tab is in front.

Step G4 wants one night of each. If you want both in this run: the first night as a background tab, then in the
morning drag the tab out into a window of its own (Edge keeps the page running), check the chip still says **Debug
log on**, and write down the time.

## 3. Start

1. Press **Start the debug log** first, so the connects are in it.
2. Connect the four meters (**Connect all**, or **Add instrument** as in R4), check each panel shows a value that
   moves.
3. **Start all.** Each meter's panel says "Logging" with its file name.
4. Optional, a known fault to check the log against (on day 1, if you agree): press **Mark now**, pull the room
   meter's (029781787) USB cable for about 15 minutes, put it back. The tool reconnects by itself. Write down both
   times. That gives an episode with its opening, its minute lines and its end.

## 4. During the run

**The chip** at the top reads like `Debug log on · 41 MB · 12 captures`. Press it to see:

- what is kept: `events: whole run · trace: last 9 d · 12 captures (3 dropped)`;
- an open episode: `A fault going since 02:14: link-timeout M2 ×5 200`;
- if the free space is low: "The browser's free space is low, so the caps are held lower for now: …";
- **Mark now**, Open its settings, Stop.

**When you see something odd** (a value that jumps, a panel that says Lost, the page slow to answer): press **Mark
now** at once. It says "Writing the last 5 min…", then "Written: capture-0012-mark." It keeps the last 5 minutes of
the SCPI trace as a capture of its own and writes a `mark` line in the events. Mark now has no text field, so also
type what you saw into **Note for the events file** and press **Add note** (it goes into the measurement events file
with the time), or write the time on paper.

**Is it still recording?** Look twice a few minutes apart: the chip's size grows. The card's caps say "Holds about …
at the current rate". Each meter's panel says "Logging" and "Rows a second" near 5.

**Please don't:**

- close the tab, the window or Edge, or log out of Windows;
- reload the tab unless the page is frozen (see section 7);
- open Instrument control in another tab;
- unplug an instrument at the end before you have pressed **Stop all** and stopped the debug log. A cable pulled
  during the run is fine (it becomes a fault in the log): write down the time.

## 5. After

1. **Stop all** (the measurement logs). Stop the meters' own logs at their panels if you started them.
2. Stop the debug log: **Stop** in the chip's panel (or on the card).
3. Open **Files**. A debug session is two rows:
   - **Debug log: events** (`InstrumentControl_debug_<date>_<time>.txt`): **Download** gives one text file: a
     contents block, then the events file whole, then each capture whole.
   - **Debug log: SCPI trace**: **Download** gives `…_trace.txt.gz`. (Not **Plain**: it is large.)
   - Also download each meter's file and the events file of the measurement log, as in R4.
4. Edge saves them to `C:\Users\jonathse\Downloads`. Move them all, names unchanged, into one new folder, for example
   `C:\Users\jonathse\Downloads\LOGS\Long\G11`. Keep the events download and its `_trace.txt.gz` side by side: the
   scripts find the trace by its exact name. If Edge added " (1)" to a name, tell Claude rather than renaming.
5. With the folder copy on, the session's folder inside the folder you picked holds every part and capture as `.gz`.
   Leave it where it is.

**Analysis** (`scripts/harness/bench/analysis/`, its [README](../../scripts/harness/bench/analysis/README.md)). Easiest:
ask Claude to run it. By hand, in PowerShell, once `debug-log` is merged and `C:\repos\yotasage.github.io` is on
`main` (`git pull`):

```powershell
$node = "C:\Users\jonathse\AppData\Local\Author Software\nvm\installs\v22.24.0\node.exe"
$a = "C:\repos\yotasage.github.io\scripts\harness\bench\analysis"
$run = "C:\Users\jonathse\Downloads\LOGS\Long\G11"
$ev = "$run\InstrumentControl_debug_<date>_<time>.txt"
& $node "$a\lat.mjs" $ev | Out-File -Encoding utf8 "$run\lat.txt"
& $node "$a\split.mjs" $ev "$run\split"
```

`lat.mjs` lists each meter's replies of 60 ms or more and each capture on its own; `split.mjs` writes the events
without the trace to `split\rest.txt` and prints what the caps dropped and each capture's begin and end.

**What to send Claude** (in the chat, as text): the folder's exact path; the session folder of the folder copy; the
meters' own log names; the window or background tab, Sleeping tabs on or off, the Edge version
(`edge://settings/help`); the times of each Mark now, pulled cable, reload or anything odd. Never upload the files
(not to an issue, not to a chat): Claude reads them where they are on this PC.

## 6. What counts as done

G11 is done when **each fault of the run is in a capture or an episode, with its context**. Claude checks it from
the files; to see it yourself, open the events download in VS Code (Notepad struggles with large files):

- The **contents block** at the top: `contents: captures kept=…; dropped=…; limited=…`, then one
  `contents: capture capture-nnnn-…` line each, with `reason=`, `source=`, `severity=` and `reasons=` (every fault
  the capture holds). `dropped=0` and `limited=0` is the clean case; a dropped one is a less serious capture the
  500 MB cap pushed out (the first of each kind and source always stays).
- **Episodes** in the events: search for `episode-begin` and `episode-end`. Each `episode-end` has `faults=` (each
  kind, source and count) and `captures=`. `still_going=yes` means the fault was still going at Stop.
  `episode-part-end` is one instrument's fault ending while another goes on; its own recovery is a capture.
- After a crash an episode ends `cut=yes; still_going=unknown`: written at the next load, with the last time the log
  reached the disk.
- Your **Mark now** presses are `capture-nnnn-mark`, and the pulled cable (if you did it) is one episode from the
  pull to 60 s after you put it back.

## 7. If something goes wrong

**The page is frozen** (nothing moves for a minute or more). Wait two minutes; Edge's Task Manager (Shift+Esc)
shows whether the tab is busy. Press Mark now if the page answers. Still frozen: reload the tab (F5) and write down
the time. The debug log stays on in that tab and starts a new file (the chip says "Kept on across a reload of this
tab"); the instruments reconnect by themselves. Check each panel says "Logging"; if not, press **Start all**.

**The disk is full.** The debug log gives way before your measurement files: the trace's oldest parts go first, then
the least serious captures, never the events. Each step is a `quota` line in the events (`action=caps` when the caps
are held lower, `action=dropped-trace`, `action=dropped-captures`, `action=full`), and the chip's panel says the
caps are held lower. Free some space on C: as soon as you can; the caps go back up by themselves. The measurement
logs are not protected beyond that, so don't let C: fill.

**A crash** (the tab shows "Aw, Snap", Edge closed, Windows restarted). Open
https://yotasage.github.io/instruments/main again in the same profile. If the same tab came back, the debug log is
on again; in a new tab it is off: press **Start the debug log** (your settings are kept), connect and **Start all**.
In Files, the crashed session's rows are marked "recovered": nothing that reached the disk is lost, and an episode
it left open is closed `cut=yes` by this load. With the folder copy, Files may ask for the folder again after Edge
restarts: allow it. Download both sessions at the end and tell Claude the crash's time.
