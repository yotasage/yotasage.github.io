# U1a notes: the plotter's tokens and the split of PlotterTool.tsx

Run: Claude (Claude Code, Opus), on the workstation (Windows 11), 2026-12-06; branch `plotter`. Started from
`0326375`. Browser: Edge 158 headless. U1 is split by the coordinator: U1a (this step) the tokens and the split, with
no visible change; U1b the studio shell of design.md §3 on top of it.

## Result

- **Tokens:** `styles/PlotterTokens.module.css` defines the plotter's `--pl-*` tokens on `.plotterRoot`, which
  `pages/plotter/main.tsx` sets on the page's root element (the one with `data-ds="v2"`; every plotter element and
  dialog is inside it, no portals). The three plotter style modules (`Plotter`, `PlotterStudio`, `PlotterLoad`) and
  the four inline styles in `DataSidebarPanel`, `DataTableDrawer`, `PlotterGuide` and `StyleExtrasSection` use only
  `var(--pl-*)`: 421 uses of `--ds-*` and 49 raw colour values replaced.
- **Check:** `scripts/harness/plotter/check-tokens.mjs` fails on a raw colour (hex, `rgb()`, `rgba()`, `hsl()`,
  `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, named colours) or a `--ds-*` in any
  `styles/Plotter*.module.css` except the token file. `check:repo` runs it (so `npm run verify` does), and the
  harness's `npm run check` reports it as section "Tokens". Tried by appending `color: white`, `rgb(1,2,3)`,
  `var(--ds-ink)` and `#abc` to a module: FAIL with file and line; PASS after removing them.
- **Split:** `PlotterTool.tsx` 37.5 kB → 2.2 kB (F37 closed for it); the largest new file is 14.4 kB.
- **No visible change:** `npm run shots U1a-before` (from `0326375`, the changes stashed) and `U1a-after`, 81 shots and 6 full pages each: 65 of 87 files are byte-identical. Of the rest, pixel-compared in Edge: the 9 export shots differ by at most 4 of 255 per channel (the modal's shadow is now `--pl-shadow-dialog`, .34 where it was .32), the error and full-page shots in under 0.02 % of pixels (text anti-aliasing), and the loading shots only in the progress card's byte count and bar (the file was further along). Looked at side by side for loading 1440 light: the same page. No visible change.
- **Budgets** (`npm run perf -- --only B-JS,B-START,B-PAN,B-LONG`, medians of 3 runs): B-JS **238.9 kB gzip** (774.1
  kB raw, 16 scripts; P5b left 237.9 kB, so +1.0 kB: hook return objects and region props keep their property names
  where locals were mangled before), B-START 640 ms, B-PAN work p95 3.5 ms / p99 3.9 ms, B-LONG 0 long tasks: all PASS.
- **Checks:** `npm run ui` (Edge, worker): 172 PASS, 0 FAIL, 1 XFAIL, 0 XPASS, 8 NOTE. Harness `npm run check` (machine quiet): 159 PASS, 0 FAIL, 7 SKIP, 14 NOTE, with the new section "Tokens". Site `npm run verify`: typecheck, 402 unit tests, `check:repo` 9 of 9 (the token rule the ninth) and the static export pass.

## Token list and mapping

Every token has the value the plotter's CSS had before, so the page looks the same; the studio's own values per
theme (design.md §2) are set by the U-steps that restyle panels and judged in the screenshot matrix.

| Token | Value in U1a | Was |
|---|---|---|
| `--pl-bg`, `--pl-panel`, `--pl-panel-raised`, `--pl-well`, `--pl-well-hover` | `--ds-bg`, `--ds-surface-solid`, `--ds-surface-elevated`, `--ds-well`, `--ds-well-hover` | the same `--ds-*` |
| `--pl-line`, `--pl-line-strong` | `--ds-border`, `--ds-border-strong` | |
| `--pl-ink`, `--pl-ink-2`, `--pl-ink-3` | `--ds-ink`, `--ds-ink-2`, `--ds-ink-3` | |
| `--pl-accent`, `--pl-accent-soft`, `--pl-accent-ink`, `--pl-focus` | `--ds-accent` (the page's green from `useDesignSystemPage`), `--ds-accent-soft`, `--ds-accent-ink`, `--ds-accent` | |
| `--pl-good(-soft)`, `--pl-warn(-soft)`, `--pl-bad(-soft)` | `--ds-good(-soft)`, `--ds-warn(-soft)`, `--ds-bad(-soft)` | the warning badge's raw fallbacks dropped (the `--ds-*` are always set) |
| `--pl-canvas`, `--pl-canvas-grid` | `--ds-surface-solid`, `--ds-border` (not used by CSS yet; the canvas is drawn by `lib/plotter`) | new |
| `--pl-radius-s`, `--pl-radius-ctrl`, `--pl-radius-pop` | `--ds-radius-sm`, `--ds-radius-ctrl`, `--ds-radius-card` | |
| `--pl-font`, `--pl-mono` | `--ds-font-ui`, `--ds-font-mono` | `var(--ds-font-sans, inherit)` was always `inherit` (no such token): now `inherit` |
| `--pl-shadow-card` | `--ds-shadow-card` | |
| `--pl-green`, `--pl-green-soft`, `--pl-green-line`, `--pl-green-wash`, `--pl-drop` | `#059669`, `rgba(16,185,129,.16/.45/.11)`, `rgba(5,150,105,.16)` | mask pass badge, minimap window, drop overlay |
| `--pl-danger`, `--pl-danger-soft`, `--pl-danger-line` | `#dc2626`, `rgba(220,38,38,.13)`, `rgba(220,38,38,.4)` | `.12`/`.14` and `.35`/`.45`: floating bar's delete hover, mask fail badge |
| `--pl-on-accent` | `#ffffff` | tool rail's active button (white on the accent also in High Contrast, as before: U6) |
| `--pl-glass`, `--pl-hud-bg`, `--pl-hud-ink`, `--pl-hud-line`, `--pl-toast-bg`, `--pl-toast-warn-bg` | as before | floating bar, hover HUD, toasts |
| `--pl-scrim`, `--pl-scrim-soft`, `--pl-minimap-shade` | `rgba(15,23,42,.56/.48/.22)` | modal and palette backdrops, minimap shade (F20) |
| `--pl-checker`, `--pl-swatch-line`, `--pl-swatch-cell-line` | as before | export preview checkerboard, swatches |
| `--pl-shadow-tab`, `-handle`, `-accent`, `-hud`, `-preview`, `-lift` | as before | one each |
| `--pl-shadow-float` | `0 6px 18px rgba(0,0,0,.18)` | 3 close shadows (`.16`, `.2`, `0 8px 22px .16`) |
| `--pl-shadow-pop` | `0 12px 30px rgba(0,0,0,.24)` | 4 popover and toast shadows (`.22`–`.28`) |
| `--pl-shadow-dialog` | `0 24px 60px rgba(0,0,0,.34)` | modal, palette, fullscreen stage (`.32`–`.35`) |
| `--pl-ctrl-h`, `--pl-space-1…4`, `--pl-text-s/-m/-head` (+ `-line`), `--pl-panel-head-h`, `--pl-toolbar-h`, `--pl-status-h`, `--pl-titlebar-h`, `--pl-icon`, `--pl-ease`, `--pl-dur-fast/-/-slow` | design.md §2 and §3 values | new, for U1b and the panels |

High Contrast follows the site's `--ds-*` values for that theme, as design.md §2 asks; when a U-step gives the
studio values of its own per theme, it adds `:global([data-ds-theme='dark']) .plotterRoot { … }` (and `hc`, and the
`prefers-color-scheme` fallback for no `data-ds-theme`, as `styles/design-system.css` does) in the token file only.

## The new file layout

| File | Size | What |
|---|---|---|
| `PlotterTool.tsx` | 2.2 kB | layout only: `usePlotterController`, the examples and guide workspaces, today's grid and the overlays |
| `usePlotterController.ts` | 2.4 kB | `PlotterController` `c`: `plotHost`, `sess`, `ui`, `data`, `edits`, `resolvedTraces`, `activeTrace`, `primaryXUnit`, `isSiteDark`, `t`, `mounted`, `selectTraceOnly` |
| `usePlotterUi.ts` | 3.5 kB | selection, panels, canvas tool and fullscreen, `itemTextInputRef`, busy and errors, toasts, dialogs |
| `usePlotterData.ts` | 13.6 kB | presets, files, paste, CSV mapping, workspaces, signals, formulas, slicing |
| `usePlotterEdits.ts` | 14.4 kB | trace and item edits, analysis actions, paper preview, PNG copy, FFT handoff, commands |
| `PlotterRegions.tsx` | 12.8 kB | `PlotterLeftRegion`, `PlotterToolbarRegion`, `PlotterStageRegion`, `PlotterFooterRegion`, `PlotterDockRegion`, `PlotterRightRegion`, `PlotterOverlays` |
| `PlotCanvasStage.tsx` | 34.8 → 32.1 kB | the tool, fullscreen and `itemTextInputRef` as props; `toolbar` and `footer` nodes mounted where the toolbar and footer were |

Nothing that loaded lazily before moved into the first load: the regions import the same panels and the same
`lazy.tsx` wrappers as `PlotterTool.tsx` did.

## For U1b

- Build the shell in `PlotterTool.tsx` (or a `PlotterShell.tsx` it renders): the regions take only `c`, so each goes
  into its shell slot as `<PlotterLeftRegion c={c} />` and so on. The tokens for heights, spacing and motion are ready.
- The toolbar region is passed into the stage card today (`toolbar={<PlotterToolbarRegion c={c} />}` in
  `PlotterStageRegion`). To put it in the shell's toolbar row, render it there and pass `toolbar={null}`; the same
  for the footer (the status line's place). `PlotCanvasStage`'s keyboard handler still sets the tool and fullscreen
  through `onToolChange` and `onFullscreenChange`, which are the page's state now, so a shell-level toolbar and
  fullscreen (design.md §3: fullscreen hides the title bar and the dock) can read `c.ui.tool` and `c.ui.isFullscreen`.
- The dock is `PlotterDockRegion` (today inside `studioCenter` below the stage); the left and right collapse state is
  `c.ui.leftCollapsed` / `c.ui.rightCollapsed` (persisted sizes go with the shell's own state, `ys.plotter.layout.v1`).
- The token class is on the page root in `pages/plotter/main.tsx`; a title bar that replaces `ToolHeader` lives inside
  it, so it gets the tokens too.
