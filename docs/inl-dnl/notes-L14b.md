# INL & DNL analyser: notes of step L14b (Accessibility, High Contrast, keys and phone)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules-page.md](modules-page.md) and
[modules-harness.md](modules-harness.md).

## The check

Area `a11y` of `npm run ui` (`ui-a11y.mjs`, `ui-a11y-keys.mjs`). axe-core is loaded by path from
`scripts/harness/plotter/node_modules/axe-core` (the plotter harness's own dependency, MPL-2.0, never served), as
playwright-core already is: the repo's root `node_modules` has no axe-core, and nothing was installed. Each theme is set
in `localStorage` (`site.theme`) and the page reloaded. 69 scans per run: in each of Light, Dark and High Contrast the
shell with the owner's A0/B0 and every Inspector section open, the five dock tabs, the 12 chart tabs, the Export menu,
the key map, the opened theory, and the ADC box's histogram and transition charts on `?inlFixture=adc`.

## axe counts (serious or critical violations, counted per rule and state)

| theme | before | after | moderate after |
|---|---|---|---|
| Light | 7 | 0 | `region` ×2 nodes on 3 states |
| Dark | 7 | 0 | the same |
| High Contrast | 7 | 0 | the same |

Before, the same four rules in every theme (Dark and High Contrast had one more node):

- `definition-list` (serious): the tiles' note (`tileSub`) was a `span` inside the `dt`/`dd` group of the summary and
  ADC tiles. It is now a second `dd` (margin 0); every harness reads the first `dd`, so nothing else changed.
- `color-contrast` (serious): the overview's pressed mode button had `--pl-accent-ink` (the ink *on* the accent) on
  `--pl-accent-soft`, 1.2–1.3:1. It is now `--pl-accent`. The Logs panel's primary button ("Pair them"), the pair's role
  badge and the table's selected row had the fixed white `--pl-on-accent` on the accent: 2.5:1 on Dark's light
  magenta, 1.3:1 on High Contrast's yellow. They now take `--pl-accent-ink` (white, dark or black per theme).
- `link-in-text-block` (serious): the theory's citation links differed from the text only by colour, 2.8:1 (Light),
  2.4:1 (Dark) and 1.3:1 (High Contrast, yellow beside white): this is why they were hard to see in L14a. They are now
  underlined and semibold in every theme; on their background they are 5.9:1, 8.1:1 and 16.6:1.
- `heading-order` (moderate, fixed as trivial): the Steps section's sub-headings were `h4` under the Inspector's `h2`;
  they are `h3` with the same look. The key map's groups are `role=group`, not named sections, so they make no extra
  landmarks (`landmark-unique`).

Left (moderate): `region` on the status note and the toolbar row, which sit outside a landmark between the title bar's
`header` and `main` (BL410).

## High Contrast

- The chart tokens against `--pl-canvas`, read in each theme: ink ≥ 17:1, ink-2 ≥ 7.2:1, accent, axis, bad and focus
  ≥ 4.8:1 (High Contrast: ink 21, accent 16.6, bad 7.6). Marks, bands and the pick take these tokens, the log colours
  are Okabe–Ito (≥ 4:1 on white and on black).
- Every chart canvas is painted in `--pl-canvas` in each theme. A theme switch **without** a reload did not repaint
  them (the pixel stayed white after Light → High Contrast): the charts read the tokens only when their data changed,
  and the overview watched `data-theme`, an attribute the site never sets. `useDsTheme()` (the `data-ds-theme`
  attribute through `useSyncExternalStore`) is now in every chart's draw deps, and the overview watches `data-ds-theme`.
- Screenshot: `scripts/harness/inl/out/a11y-hc.png` (the owner's logs in High Contrast).

## Keys

- `KeyMap.tsx`: 24 keys in five groups (page, overview strip, charts, tables, panels and fields), opened from the
  toolbar's Keys button (left of the panel toggles, also on the phone) and from `?` when the focus is not in a field.
  Focus moves in, Tab stays inside, Esc closes it and the focus goes back (`useDialogFocus` from the plotter, unchanged).
  The page's Esc handler skips an Esc the dialog already took, so closing the map does not also clear the pick.
- Tab walk from the top with the example, the Inspector and the dock open: 134 stops through title bar, toolbar (Export
  menu, Keys), overview, charts (tabs and the chart), Inspector, dock (table), status line and theory, ending in the
  footer: no trap. Every stop has an outline or ring ≥ 3:1 on its background in all three themes. The ring check takes
  any box-shadow, so a stricter check is BL411.

## Phone 390×844

No sideways overflow on the shell, the Logs, Inspector (all sections open) and dock sheets, the five dock tabs, the 12
chart tabs, the Export menu, the key map (a bottom sheet under 560 px), the opened theory and the ADC box.

## Checks run

`npm run ui -- --area a11y` (34 checks), `--area shell` and `--area theory` pass against `next build` + `next start`;
`npm run verify` and `npm run check` pass. Iteration ran on a dev server on port 3000 started for this step and stopped
before the builds.
