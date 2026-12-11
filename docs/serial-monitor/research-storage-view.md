# Serial monitor: storage and terminal view research (S0b)

Step S0b of [milestones.md](milestones.md): durability (D7) and the terminal renderer (D14). Every fact is labelled
**Measured** (2026-12-09, the owner's workstation, Windows 11 Home 10.0.26300, Edge 158.0.4370.61 started by path and
driven by playwright-core 1.65.0 over CDP, headed; Firefox 162.0 headless over WebDriver BiDi; Node 26.12.1; browser
profiles on drive C:), **Web** (the URL, read 2026-12-09) or **General knowledge**. The probes (pages, workers, runners)
were in the session's scratchpad and are not part of the repo; their method is given with each result. One run per
configuration.

## Part 1: durability (D7)

### 1.1 The OPFS journal (`FileSystemSyncAccessHandle` in a dedicated worker)

Method: a dedicated worker opens one OPFS file with `createSyncAccessHandle()` and writes batches of 120-byte lines at
the end with `write(buf, { at })`, with and without `flush()` after each batch; times are `performance.now()` around
the calls (0.1 ms clock in Edge, 1 ms in Firefox, as S0a found).

**Measured, Edge 158**, cost per batch (400 batches each; 150 for 250 and 1000 lines):

| Lines per batch | `write` only: median / p95 / max (ms) | `write` + `flush`: median / p95 / max (ms) |
|---|---|---|
| 1 | 0.0 / 0.1 / 0.1 | 0.3 / 0.4 / 0.7 |
| 10 | 0.0 / 0.1 / 0.2 | 0.3 / 0.4 / 0.6 |
| 100 | 0.0 / 0.1 / 0.2 | 0.3 / 0.4 / 3.1 |
| 250 (one frame at 15 000/s) | 0.0 / 0.1 / 0.2 | 0.3 / 0.4 / 1.7 |
| 1000 | 0.0 / 0.1 / 0.3 | 0.3 / 0.4 / 5.2 |
| 1, after 200 ms idle | | 0.6 / 9.3 / 9.3 (10 batches) |

**Measured, Edge 158**, real-time streams (batches every 16 ms, or per line below 60 lines/s):

| Rate | Flush per batch | Batches | Per batch: median / p95 / max (ms) | Worker busy |
|---|---|---|---|---|
| 1 line/s, 10 s | yes | 10 | 0.7 / 9.7 / 9.7 | 0.2 % |
| 1000 lines/s, 5 s | yes | 313 | 0.4 / 0.5 / 2.9 | 2.4 % |
| 15 000 lines/s, 5 s | yes | 313 | 0.4 / 0.6 / 1.7 | 2.7 % |
| 15 000 lines/s, 5 s | no | 313 | 0.1 / 0.2 / 9.3 | 0.6 % |

- `flush()` costs about 0.3 ms whatever the batch size, so the cost is per call: one flush per line at 15 000 lines/s
  would be about 4.3 s of work per second. Flush per batch at the frame rate costs 2.7 % of the worker.
- **B-JOURNAL** (≤ 2 ms per flush at B-RATE) is met: p95 0.6 ms, longest 1.7 ms. After the file has been idle, a
  single flush sometimes takes about 10 ms. That is fine at 1 line/s, but a 10 ms stall must not block reading.

**Measured, Firefox 162** (the same probe): `write` + `flush` mean 0.41 to 0.50 ms per batch at 1 to 1000 lines,
`write` alone mean 0.08 to 0.13 ms; 15 000 lines/s with flush per batch: median 1 ms (the clock's step), longest 2 ms,
worker busy 3.9 %. `createSyncAccessHandle()` works in a Firefox worker.

**What survives killing the renderer** (Measured, Edge 158). The worker writes a journal at 15 000 lines/s and posts
the last sequence number of each batch to the page. Edge was started with `--remote-debugging-port`. The renderer
processes listed by CDP `SystemInfo.getProcessInfo` (type `renderer`) were killed with `process.kill(pid)`, which is
TerminateProcess on Windows. Then a new tab read the journal back through `getFile()`:

| Journal | When killed | Last sequence written (known) | Last kept | File |
|---|---|---|---|---|
| no flush | worker parked in a busy loop after line 29 999 | 29 999 | 29 999 | complete, 3 600 000 B |
| flush per batch | the same | 29 999 | 29 999 | complete |
| no flush | mid-stream at 2 s | ≥ 29 999 (last message that arrived) | 30 239 | complete, whole lines |
| flush per batch | mid-stream at 2 s | ≥ 29 999 | 30 239 | complete, whole lines |

- Every line that `write()` had returned was kept, with or without `flush()`. The mid-stream runs kept more lines than
  the page had heard of, because the last messages were lost with the renderer. The sync handle writes straight to the
  file, and process death does not drop the OS cache.
- `flush()` therefore guards only against an OS crash or a power loss. It does nothing for a crashed tab (**General
  knowledge**: Chromium's `flush()` maps to `FlushFileBuffers` on Windows; MDN: "persists any changes … to disk",
  https://developer.mozilla.org/en-US/docs/Web/API/FileSystemSyncAccessHandle/flush).
- **For S3:** write every batch and flush at most every 100 ms (at most 10 flushes a second, about 0.4 % of the
  worker). Then B-JOURNAL's "a killed tab loses at most the last batch" holds even for a power loss. The flush belongs
  after the batch's write, never per line.

### 1.2 The disk copy methods (architecture §3)

**The real folder could not be used.** The brief allows test folders only under the scratchpad
(`%LOCALAPPDATA%\Temp\…`). Edge refuses every folder there. **Measured**: after "Select Folder" in the native dialog,
Edge shows "Can't open this folder" with "http://127.0.0.1:3050 can't open this folder because it contains system
files" and the buttons "Choose a different folder" and "Cancel"; Cancel rejects `showDirectoryPicker()` with
`AbortError`. Chromium blocks AppData, Local AppData, Program Files, Windows and the profile directory (**General
knowledge**, Chromium's sensitive-paths list). So the timings below come from OPFS through the same
`FileSystemWritableFileStream` API. That is the closest measurement possible here. Local files add two steps on
`close()`: the rename of the `.crswap` file and Chromium's after-write checks. (a) to (d) were repeated on a real
folder outside AppData on 2026-12-09: "Measured on a real folder" below.

**Picker automation, measured working:** Playwright clicks the page's button (the user activation); the native dialog
("Select where this site can save changes", class `#32770`, in Edge's `chrome.mojom.UtilWin` utility process) is filled
by Win32 `WM_SETTEXT` on its `Edit` id 1152 and `BM_CLICK` on button id 1 ("Select Folder"). UI Automation did not see
the dialog's bottom bar, but presses Edge's own sheets by button name. S6 can pick a folder without the owner.

**(a) Reopen with `createWritable({ keepExistingData: true })`, seek to the end, write 1 MB, close.** Measured, Edge
158, OPFS, three appends per size, then one 120-byte append:

| Existing size | `createWritable` (the copy) (ms) | write 1 MB (ms) | `close` (ms) | Total (ms) | 120-byte append, total (ms) |
|---|---|---|---|---|---|
| 1 MB (+0 to 2 MB) | 5.5, 7.6, 10.0 | 1.7 to 2.0 | 1.1 to 1.4 | 8.3, 10.8, 13.2 | 18.2 |
| 10 MB | 32.0, 31.4, 32.5 | 1.7 to 2.6 | 1.6 | 34.7 to 36.2 | 36.6 |
| 100 MB | 333, 405, 287 | 1.7 to 5.4 | 6.7 to 7.4 | 296 to 417 | 331 |

- This confirms the general knowledge: opening with `keepExistingData` copies the whole file, at about 3 to 4 ms per
  MB, whatever is appended. MDN: "the existing file is first copied to the temporary file … only replacing the file
  … when the writable file stream is closed" (**Web**,
  https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable).
- The copy runs in the browser process (the worker only awaits it), so what grows is the delay and the disk writes:
  at 100 MB, 10 MB/s (about 860 GB a day); a 1 GB file about 3.5 s per copy (extrapolated); a 1 line/s log of about
  10 MB a day still writes about 43 GB a day. **(a) fails B-COPY above about 15 MB** and wears the SSD at any size.

**(b) One part file per copy, joined at the end.** Measured, Edge 158, OPFS: 100 parts of 1 MB, each created, written
and closed: **median 3.8 ms, p95 5.3 ms, longest 13.5 ms**, independent of how much was written before. Joining the 100
parts into one 100 MB file (one `createWritable()`, `write(part.getFile())` for each part, `close()`) took **278 ms**.
Removing the 100 parts took 54 ms.

**(c) One writable kept open, closed only at rotation.** Measured, Edge 158, OPFS: with 5 MB written to an open
writable, `getFile().size` was 0; **after the renderer was killed with it open, the file was 0 bytes**; a normal
`close()` took 0.8 ms and gave the 5 MB. So the disk shows nothing new during a run, and a crash loses everything since
the last close; only the journal has it.

**(d) Other options.** `createSyncAccessHandle()` throws `InvalidStateError` outside OPFS (**Web**,
https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createSyncAccessHandle). `move()` from OPFS into
the visitor's folder works only within one file system in Chromium (**General knowledge**). `createWritable({ mode:
'exclusive' })` locks the file but still copies (**Web**, MDN above). The first two were not measured on OPFS (no
folder); see the real folder below.

**Measured on a real folder, 2026-12-09** (S0's closing agent; the same probe pages and worker, Edge 158 started by
path with a fresh profile, folder `E:\repos\yotasage-serial\.local\serial-disk-test\` on the workstation's NTFS drive
E:, picked by the Win32 messages above; Edge then showed a second sheet with "Allow" and "Don't Allow", pressed
"Allow" through UI Automation; one run, files and folder deleted afterwards):

| Method | Result on E: | On OPFS (above) |
|---|---|---|
| (a) at 1 MB: `createWritable` / write 1 MB / `close` / total (ms) | 2.8–5.2 / 1.3–1.4 / 58.4–63.8 / 63.6, 67.4, 68.0; a 120-byte append 68.0 | 8.3 to 13.2 total |
| (a) at 10 MB | 10.9–12.5 / 1.2–1.3 / 80.2–98.8 / 92.3, 98.6, 112.6; 120 B: 102.2 | 34.7 to 36.6 |
| (a) at 100 MB | 91–125 / 1.2–1.8 / 376–455 / 468, 564, 578; 120 B: 545 | 296 to 417 |
| (b) 100 parts of 1 MB, each created, written, closed | **median 64.5 ms, p95 73.6, longest 74.4** | 3.8 / 5.3 / 13.5 |
| (b) join of the 100 parts into 100 MB / removing the parts | **744 ms** / 40.6 ms | 278 / 54 |
| (c) 10 MB written to an open writable | the file 0 bytes; the data sits in `c-open.log.crswap` (10 MB) beside it; `close()` 91 ms, then 10 MB | 0 bytes, close 0.8 ms |
| (c) 5 more MB written, renderer killed | the `.crswap` vanished, the file kept its old 10 MB: **the 5 MB were lost** | the same |
| (d) `createSyncAccessHandle()` on a picked file | `InvalidStateError`: "Access Handles may only be created on temporary file systems" | |
| (d) `move()` of an OPFS file into the picked folder | `InvalidModificationError` | |
| (d) `createWritable({ mode: 'exclusive' })` | accepted | |

- On a real disk every `close()` costs about **60 ms** even for 120 bytes, plus about 3.5 ms per MB of the whole file
  (the swap-file rename and Chromium's after-write checks; the cause is **General knowledge**, the cost is measured).
  Opening with `keepExistingData` copies at about 1 ms per MB. So (a) grows to about 0.5 s per copy at 100 MB and
  stays far outside B-COPY; (b) costs a constant 65 ms whatever the log's size. Both run in the browser process: the
  worker only awaits them and keeps reading.
- The ranking of OPFS holds; only the constant changed (65 ms instead of 4 ms per part). A 10 s part at 1 MB/s is
  about 10 MB: about 60 + 35 = 95 ms per copy (estimated from the rows above).

**Recommendation for D7: method (b), one part file per copy, joined at stop and at rotation.** Each copy costs a
constant 65 ms median on a real disk (74 ms longest; 4 ms on OPFS) at any log size; every byte is written once more,
plus once at the join (about 7.4 ms per MB on E:, 0.74 s for 100 MB, shown as a wait). Parts go in
`<logger>-<YYYY-MM-DD>-<HHmmss>.parts/` as `000001.<ext>`, line-aligned, and are joined into the D10 name and removed at
stop or rotation. A crashed tab leaves the disk at most one interval (10 s) behind while the journal holds every line;
the next visit's "save what was kept" joins the parts and adds the rest from the journal. The cost: during a run the
folder holds parts, not one growing file (8640 a day at 10 s; a daily rotation bounds it). Rejected: (a), 300 to 400 ms
and about 10 MB/s of disk writes at 100 MB (0.5 s per copy on E:); (c), nothing on disk until close and all of it
lost on a crash. Confirmed on a real folder (E:, above).

### 1.3 Persistent folder permissions

- **Chrome (Web**, https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api): since
  Chrome 122 the prompt offers "Allow this time", "Allow on every visit", "Don't allow" when the app kept the handle in
  IndexedDB and calls `requestPermission()` on the next visit (not after a plain reload: "all tabs need to be closed");
  it stops after more than three denials; installed apps keep the permission without it.
- **Edge 158 (Measured)** has `queryPermission`, `requestPermission`, both pickers and
  `DataTransferItem.getAsFileSystemHandle`.
- **Edge 158 on a real folder (Measured 2026-12-09**, the folder on E: of §1.2, the handle kept in IndexedDB,
  `http://127.0.0.1:3050`, a fresh profile, not an installed app; one run each):

| When | `queryPermission` (read, readwrite) |
|---|---|
| Right after the pick and "Allow" | granted, granted |
| In a new tab after the renderer was killed | granted, granted |
| After `reload()` | granted, granted |
| After closing Edge and starting it again with the same profile | **prompt, prompt** |
| `requestPermission()` on a click: the sheet offers only **"Allow" and "Don't Allow"** (no "Allow on every visit"); after "Allow" | granted, granted |
| After another restart | **prompt, prompt** again |

  So Edge 158 keeps a folder permission for the browser session only (reloads and crashed tabs included) and asks
  again after every restart; the handle itself survives in IndexedDB. The page must handle both `granted` on load and
  `prompt`, which needs one click ("Reconnect folder"; `requestPermission()` needs a gesture, **General knowledge**)
  while the journal keeps everything. Chrome's "Allow on every visit" was not measured (Chrome is not installed).

### 1.4 Firefox

- **Measured, Firefox 162:** `showDirectoryPicker`, `showSaveFilePicker`, `showOpenFilePicker` and
  `FileSystemHandle.prototype.queryPermission` are all `undefined`. Firefox does have OPFS (`navigator.storage.getDirectory`,
  `createWritable`), sync access handles in a worker, the CSS Custom Highlight API, `<a download>`, and
  `navigator.serial` in a worker.
- **Web:** Mozilla's standards position on the File System Access API is "negative" (label added 2024-09-13). Martin
  Thomson's assessment: "the protections described in the spec are inadequate"
  (https://github.com/mozilla/standards-positions/issues/154). MDN marks both pickers "Limited availability",
  https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker. So no folder picker is coming in
  Firefox.
- **What the page offers there:** the same OPFS journal (survives a crash, offered back on the next visit), and each
  finished file as a **download** at rotation, at stop or from the Logs panel; "Saves to" offers "this browser" and
  "this browser + downloads", no folder. **Words:** "Firefox cannot write to a folder you choose. Logs are kept in this
  browser and downloaded when a file is finished or when you press Download."
- **Not measured:** whether Firefox asks before each automatic download (it depends on the visitor's "Always ask where
  to save files" setting, **General knowledge**); S3 tries a download at rotation. Chromium asks once before a site
  downloads several files without a gesture (**General knowledge**).

## Part 2: the terminal renderer (D14)

### 2.1 Prototypes and method

Two pages, no dependencies, sharing one core:
- **Feed and store.** A worker posts a batch every 16 ms at 15 000 lines/s: about 100-character lines with six style
  runs each (tag, bold value, coloured status, dim text), already parsed into a packed `Uint32Array`. The page's store
  holds JS strings, times (`Float64Array`) and runs (`Uint32Array`). Each page starts with 700 000 lines and gets
  300 000 more in 20 s: **1 000 000 lines** at the end.
- **Scrolling.** A native scroller over a spacer capped at 8 M px, with a `position: sticky` viewport. Above the cap the
  scroll position maps to a line proportionally, and wheel steps move by lines. A scroll up pauses following (measured:
  still paused after the scroll tests) and End resumes it.
- **(a) DOM rows:** 52 recycled, absolutely positioned rows (`contain: strict`) with a time `span` and one `span` per
  run, text by `textContent`, colours by class, rewritten only when the row's line changes, one `translateY`.
- **(b) Canvas 2D:** one `alpha: false` canvas at the device pixel ratio, one `fillText` per run at column × character
  width, font and colour state cached, baselines snapped to device pixels.

Measured in Edge 158, headed, 1440×900, 60 Hz display. Timeline: 10 s following, one wheel of −600 px, a 3 s burst of
150 wheels, 60 random scroll-thumb jumps at 16 ms (a drag), 0.5 s paused, then End and follow to 20 s. Recorded: rAF
frame times; main-thread time per frame (rAF callback to a `MessageChannel` task that runs after the frame's style,
layout and paint); CDP `Performance.getMetrics` deltas; JS heap after `HeapProfiler.collectGarbage`; wheel latency
(event `timeStamp` to the end of the next frame's main-thread work).

### 2.2 Results

| Edge 158, 1440×900 | DOM rows, DPR 1 | Canvas, DPR 1 | DOM rows, DPR 2 | Canvas, DPR 2 |
|---|---|---|---|---|
| Following at 15 000 lines/s: frame median / p95 / longest (ms) | 16.7 / 16.9 / 19.5 | 16.7 / 17.0 / 17.2 | 16.7 / 17.0 / 18.0 | 16.7 / 16.9 / 17.2 |
| Frames over 25 ms, missed vsyncs (60 Hz), whole run | 0, 0 | 0, 0 | 0, 0 | 0, 0 |
| Main thread per frame while following: median / p95 (ms) | 2.5 / 2.9 | 1.1 / 1.5 | 2.6 / 3.0 | 1.1 / 1.4 |
| of which the renderer's JS: median (ms) | 0.3 | 0.7 | 0.3 | 0.7 |
| CDP over the run: task / layout / style (ms) | 2401 / 1031 / 118 | 1231 / 0 / 0 | 1365 / 607 / 73 (8 s) | 614 / 0 / 0 (8 s) |
| Task time per frame (CDP) | 1.92 ms | 0.98 ms | 2.58 ms | 1.16 ms |
| Wheel burst and thumb drag: frame p95 / longest (ms) | 17.0 / 17.2 | 17.0 / 17.3 | not run | not run |
| Wheel latency: median / p95 / longest (ms) | 28.4 / 35.6 / 37.2 | 27.2 / 33.9 / 35.7 | | |
| JS heap: empty page → 1 M lines (MB) | 1.2 → 112.5 | 1.2 → 112.4 | (820 k lines) 91.6 | 91.6 |
| DOM nodes (CDP `Nodes`, before GC) | 28 139 | 17 | 26 671 | 17 |
| Accessibility tree: nodes / text nodes | 807 / 350 | 6 / 0 | 807 / 350 | 6 / 0 |
| Renderer code, gzip (core 2.3 kB shared) | 723 B JS + about 0.3 kB CSS | 784 B | | |

**With the CPU slowed 4× (Measured**, CDP `Emulation.setCPUThrottlingRate` 4, 300 k lines, 8 s following, then a
100-wheel burst):

| | DOM rows | Canvas |
|---|---|---|
| Main thread per frame while following: median / p95 / longest (ms) | 13.1 / 18.1 / 25.0 | 6.0 / 7.7 / 19.8 |
| Frames over 25 ms in 8 s | 4 | 0 |
| Wheel latency median / p95 (ms) | 39.4 / 47.4 | 31.3 / 38.2 |

What the numbers say:
- Both meet **B-RATE** (frames ≤ 20 ms at p95), **B-SCROLL** (≤ 16 ms p95 while scrolling 1 M lines; p95 16.9 to 17.3
  ms is the 60 Hz vsync interval, with no missed frames) and **B-LATENCY**, with wide margins on the workstation.
- Canvas costs about half the main-thread time. DOM rows spend theirs in layout and style: at 15 000 lines/s every
  visible row changes every frame.
- The heap is the store's, not the renderer's: about 110 MB for 1 M lines as JS strings. In the planned design the
  store lives in the worker as typed arrays.
- **Maximum element height** (Measured): Edge clamps at **33 554 428 px** (1.86 M rows of 18 px); Firefox 162 accepts
  16 M px but **drops** an 18 M px height altogether (scroll height fell to the container's 500 px; limit about 17.9 M
  px, 2^30 / 60, **General knowledge**; 0.99 M rows). So the spacer is capped with the proportional mapping; the wheel
  and drag runs above were in that scaled mode.

### 2.3 Judgement beyond frame times

- **Selection and copy.** DOM rows select natively within the visible rows (measured: a drag over three rows), but
  `toString()` joined the rows without line breaks with the time column glued on, and cannot reach rows not in the
  DOM. Canvas has none (measured empty). So either renderer needs a **selection model of its own** ((line, column)
  anchor and focus in the store, painted by the view, Ctrl+C built from the store with or without times as ux.md asks);
  canvas also needs the hit test column = x ÷ character width.
- **Find highlights.** Canvas: a `fillRect` behind the match. DOM rows: the **CSS Custom Highlight API**, no DOM changes
  (measured present in Edge 158 and Firefox 162; **Web**, MDN browser-compat-data: Chrome 105, Firefox 140). Both cheap.
- **Accessibility.** DOM rows put the visible text in the accessibility tree (measured: 350 text nodes such as "[net]",
  " ch6 = ", "0.4050 V"), so a screen reader's virtual cursor reads the screen. Canvas exposes nothing (measured: 6
  nodes, no text) and would need an off-screen mirror, which is DOM rows again. In both, live announcements must be
  throttled summaries ("312 new lines"), never `aria-live` per line. Not tried with a real screen reader (none installed).
- **Crispness** (measured, share of ink pixels with colour fringes in the grey time column): the `alpha: false` canvas
  got LCD text (83 % at DPR 1, 58 % at DPR 2); the DOM rows got grayscale (0 %) because they sit in a transformed layer
  without an opaque background, which an opaque row layer should fix (**General knowledge**; S5 checks). Both sharp by
  eye at DPR 1 and 2; canvas glyphs slightly heavier at DPR 1.
- **Beyond ASCII, themes, zoom.** DOM rows shape any script, emoji and CJK and follow `forced-colors` (Windows High
  Contrast, which design.md asks for) and zoom by themselves. Canvas assumes one width per character (`measureText` per
  non-ASCII run otherwise), must read `forced-colors` and `resolution` media queries and redraw, and must wait for the
  font before measuring.
- **Code size.** Today about 0.7 to 0.8 kB gzip each. Canvas grows more (selection, hit tests, links, wide characters,
  forced colours); DOM rows only by the selection model.
- **Prior art (Web).** xterm.js 6.0.0: "Remove the canvas renderer … we recommend using either the DOM renderer or
  WebGL" (https://github.com/xtermjs/xterm.js/releases). VS Code's terminal uses WebGL with a DOM fallback
  (https://code.visualstudio.com/docs/terminal/appearance).

### 2.4 Recommendation for D14

**DOM rows** (a recycled pool of row elements with spans per style run, text only through `textContent`), with:
- a selection model of its own over the store,
- find and selection painted with the CSS Custom Highlight API,
- the capped spacer with proportional mapping,
- the renderer behind a small interface (`resize`, `render(topLine)`, `hitTest`), so a canvas renderer can replace it
  without touching the store or the scroll logic.

Reasons: it meets B-RATE, B-SCROLL and B-LATENCY with no missed frames at 2.5 ms of main thread per frame at DPR 1 and
2; it alone gives screen readers the text, Windows High Contrast and any Unicode without extra code; canvas would save
about 1.4 ms per frame, which no budget needs on the workstation. The risk is a slow PC (4× slow-down: 13 ms median,
18 ms p95). Mitigation in S5's view: while following, when more than one screen of new lines arrives per frame, paint
at most every second frame (nobody reads 250 lines per frame); S6 measures B-RATE again at 4×.

## 3. Findings that change later steps

- **S3 and S6:** Edge refuses every folder under AppData, the scratchpad and `%TEMP%` included (§1.2). Real-folder
  timings, `close()`'s after-write checks, the persistent-permission prompt (§1.3) and `createSyncAccessHandle()` on a
  picked file need a test folder outside AppData, for example under `E:\`: **the owner's choice**. The harness can pick
  it without a click (Win32 messages, §1.2). *Done 2026-12-09 by S0's closing agent* in
  `E:\repos\yotasage-serial\.local\serial-disk-test\` (git-ignored, deleted afterwards): §1.2 and §1.3 have the
  results; S3 and S6 use the same folder.
- **S3:** handle the "Can't open this folder" sheet (Cancel gives `AbortError`) and say system folders cannot be chosen;
  disk copy by part files joined at stop and rotation; the journal writes every batch and flushes at most every 100 ms;
  Firefox gets downloads with the words of §1.4.
- **performance.md, B-COPY:** the copy runs in the browser process, not the worker. Suggested wording: "≤ 50 ms wall
  time per copy at any log size, and no more disk writes than the data plus one join" (method (b): about 4 ms). The
  coordinator decides. *On a real disk (b) costs 65 ms median, 74 ms longest (§1.2), so the bound became ≤ 150 ms of
  wall time per copy in performance.md.*
- **S5:** DOM rows; the spacer capped (Firefox drops element heights over about 17.9 M px); selection as a model; an
  opaque row layer for LCD text; paint at most every second frame while following above one screen per frame.
- **S6:** run B-RATE with a 4× CPU slow-down as well.
