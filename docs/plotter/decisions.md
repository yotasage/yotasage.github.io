# Plotter: decisions

The decisions of [plan.md](plan.md) (D1–D42 and later), moved here on 2026-12-06 when plan.md reached 40 kB. New decisions are added here.

| ID | Decision | Status | Why |
|---|---|---|---|
| D1 | **Feature freeze** until U6 is done; new features come in phases 6–7 | Approved | The current problems come from adding without consolidating |
| D2 | Plan, module map, harness and baseline numbers first (S0–S2), before code changes | Approved | Every other large tool has them; the plotter has none (F36) |
| D3 | **Pan and zoom are not in undo.** View changes go to the zoom history (back and forward). Undo covers edits. A drag stores the state at pointer-down and commits one entry at pointer-up. Cursor moves are not undoable | Approved | Design programs keep the view out of undo; removes most of the drag-undo bug (F2, F3) |
| D4 | Undo entries carry a label ("Move marker M1"), shown in the Undo and Redo tooltips | Approved | |
| D5 | Gain, offset, X offset and waterfall offset are applied **when drawing**, never copied into new arrays | Approved | Copies are made on every pan frame today and rebuild the pyramid each time (F6) |
| D6 | Autosave stores arrays **natively** in IndexedDB, datasets only when they change; figure and view state are saved separately as small JSON | Approved | Today every pause serialises all data on the main thread (F4) |
| D7 | **One data worker** holds the arrays, builds the pyramids, draws the base layer on an `OffscreenCanvas`, runs analysis and decoders, and saves datasets. The page keeps only metadata. Without `OffscreenCanvas`, the same renderer runs on the main thread | Approved | Smooth panning even while React re-renders |
| D8 | Evenly sampled time axes are stored as start and step | Approved | 40 MB less per 5M points; finding a time becomes arithmetic |
| D9 | **Sample precision setting**: Auto (default: 64-bit below 20M samples per channel, 32-bit above), Always 64-bit, Always 32-bit; each dataset shows its precision | Approved (Q4) | Halves memory for large files; the owner keeps control |
| D10 | Large files load as a stream, with progress, Cancel, and the overview drawn as soon as its summary is ready | Approved | A 500 MB CSV is read as one string today |
| D11 | WebGL2 only for the density ("phosphor") view and eye persistence; Canvas 2D stays for normal lines | Approved | Lines are already reduced to about the canvas width |
| D12 | Exporters, decoders, curve fitting, the formula engine and the new readers load on first use; the page's first-load JavaScript has a budget | Approved | Faster first visit |
| D13 | Performance budgets are checks in the harness and fail the step when missed | Approved | Measured, not felt |
| D14 | **The plotter has its own design language** ("studio"), with its own tokens for colour, surfaces, type, density and motion ([design.md](design.md)). It follows the site's theme choice but not Design System v2's look | Approved (Q5) | R8 |
| D15 | **Full-height studio shell** with resizable side panels and a collapsible bottom dock; **one Inspector** on the right; a single-row toolbar; one status line | Approved | Removes the duplicated panels and about 140 px of chrome (F16, F22–F25) |
| D16 | A screenshot matrix in the harness (states × 390/1024/1440 px × Light/Dark/High Contrast) | Approved | The owner looks at pictures, not code |
| D17 | Axes like measurement software: SI prefix in the axis label, short tick labels, minor ticks, no overlapping labels, pixel-aligned grid lines, timestamps when the data has them | Approved | |
| D18 | Readouts: value badges on the axes for the crosshair, a row of measurement chips along the bottom, numbers in tabular figures | Approved | |
| D19 | Short animations (about 150 ms) for view jumps and panels; none with "reduce motion" | Approved | |
| D20 | The app theme and the figure theme are separate; export style is shown as a live preview | Approved | |
| D21 | Tooltips show the shortcut ("Pan · H"); each tool has its own pointer | Approved | |
| D22 | A **start screen**: drop zone, recent files (re-opened from IndexedDB), the built-in examples as thumbnail cards, a "paste from Excel" hint | Approved | The first ten seconds decide |
| D23 | **Installable app** (manifest, service worker scoped to `/plotter/`, file handling): built later, when the owner says go (X2). Until then every step follows the install-ready rules of [architecture.md](architecture.md) §11 | Deferred (owner, 2026-12-04) | Not quick to do well: a careless service worker serves stale files after deploys |
| D24 | Good defaults: separate axes or lanes by unit, Bode layout for complex AC data, a colour-blind-safe palette, line width by point density | Approved | Presentable with zero clicks |
| D25 | Export presets for publications (IEEE single and double column, thesis page, 16:9 slide), sizes in points | Approved | A reason to choose this over matplotlib |
| D26 | **One shared figure description** that canvas, SVG, PDF and the code exporters all draw from; then full export parity, checked by a feature × format test | Approved | Patching four exporters keeps them drifting apart (F19) |
| D27 | Plotter commands join the site's command palette (`lib/ui/commandPalette.tsx`, Ctrl+K); the plotter stops claiming Ctrl+K itself | Approved | One palette per site (F21) |
| D28 | The key map of [ux.md](ux.md) §3: a key does the same thing wherever the pointer is; Shift+letter places at the pointer; Space held pans | Approved (Q6) | F29 |
| D29 | Helpful import errors: line and column, what looks wrong, a one-click fix where possible | Approved | |
| D30 | Touch: two fingers pan and zoom, one finger uses the active tool (Cursor by default), long-press for a cursor; panels as bottom sheets on phones; plot first | Approved (changed by R7: one finger no longer pans by default) | F26, R7 |
| D31 | Accessibility: visible focus, every action by keyboard, `?` for shortcuts, readouts announced to screen readers, contrast checked in all themes | Approved | |
| D32 | Aim for the qualities of large-company tools, not their look; no copying another product's visual style or branding | Approved | |
| D33 | Workspace files and every loaded file are untrusted: schema validation on load, every string escaped in every export, size caps on archives ([security.md](security.md)) | Approved | F30–F34 |
| D34 | Progressive disclosure through the site's experience modes: **Quick** shows data, plot, cursors and export; **Standard** everything; **Teaching** adds short "why" notes | Approved | |
| D35 | Compare captures: align two captures on a trigger edge or by cross-correlation and show their difference | Approved (N4) | |
| D36 | **Benchmark run by the coordinator** (Q3): the plotter's side by harness scripts; matplotlib, Python and MATLAB by scripts run on the owner's PC; Excel and LTspice's viewer by counted steps, labelled as not timed ([research.md](research.md) §6) | Approved | The owner will not run benchmarks |
| D37 | Undo feedback: **no toasts** for Undo and Redo. The status line says "Undone: Move marker M1" for 2 s and the item flashes its selection outline once | Approved (Q8; the owner dropped the toast) | Toasts on every Ctrl+Z pile up when undoing many steps |
| D38 | **Every wheel action needs a modifier** (R7): Ctrl+wheel zooms (X over the plot, that axis over an axis), Shift+wheel pans X, Alt+wheel pans Y. Plain wheel over the plot does nothing but show the hint in the status line. A touchpad pinch (sent as Ctrl+wheel) zooms | Approved (Q6) | No accidental pan or zoom |
| D39 | Test files are generated by the harness, plus real files made by LTspice, MATLAB and Python on the owner's PC when present (ngspice when installed) | Approved (Q2) | The owner has no test files |
| D40 | Fonts for the LaTeX look in exports are SIL OFL fonts (CMU Serif for Computer Modern, STIX Two for a Times look as in IEEE papers), not GUST-licensed Latin Modern | Approved (Q9) | OFL is already approved in CLAUDE.md and allows embedding in documents; see the answer on GUST in research.md §7 |
| D41 | State is kept per figure (document, view, cursors, history keyed by a figure id) from B2 on, so multi-figure tabs (N15) drop in without another rewrite | Approved | Q7: tabs will be built |
| D42 | Phases 6–7 order: data and formats, then analysis, then editing, then workspace tabs (milestones-2.md) | Proposed | Each step builds on the one before; the largest structural change comes last |
