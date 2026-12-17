# Step C7d: the top bar

The owner's answer (2026-12-16; [ui-combine-answers.md](ui-combine-answers.md), "The top bar"). Plan: [ui-combine.md](ui-combine.md).

## What changed

- **Theme and language are in the top bar again** (`AppBar.tsx`), before search, share and settings as in every other
  tool: ToolHeader's own three-way switch (light, dark, high contrast) and EN/NB button with its flags.
  `components/UI/ToolHeader.tsx` now exports them as `ThemeSwitch` and `LanguageButton` (the same markup, classes and
  hooks, `useTheme` and `useI18n`, moved out of `ToolHeader` unchanged) and uses them itself, so every other page renders as
  before. Both are hidden at ≤ 640 px (`hideOnMobile`, ToolHeader's rule; they stay in the site's settings).
- **The settings button is the site's gear** (`GearIcon`, exported from ToolHeader). The page's own `gear`, `sun`, `moon`
  and `contrast` icons left `frame/icons.tsx` (nothing else used them).
- **The rail's foot** holds only the fold button. Gone: `.themes`, `.footRow`, `.lang` (and their folded rules) in
  `BenchRail.module.css`, `.seg[data-icons]` and `.lang` in `BenchFrame.module.css`. No bench words were theirs.
- Measured (dev server, `#sim`): at 1366 px the bar holds theme 111×34, language 104×32, search, share, settings,
  nothing overflows at 1366, 1100, 800, 700 and 390 px; at 390 px home, title, note, search and settings as before.
  Light, dark and high contrast match `/time-date/main`'s header at a glance; the folded and open rail are unchanged above their foot.

## Harness

- No selector changed: `THEME_GROUP` and `LANGUAGE` in `dom.mjs` find a control by structure, and now find the top bar's.
- Ran: `npm run typecheck`, `npm run check:repo`; bench and `lib/trend` unit tests on Node 22.24.0: **252 of 252**;
  `check.mjs --m2` against 3065: a1, a2, t1–t3 pass, then it stopped early in t4's 60 s wait: the page had reloaded.
  On this dev server the HMR socket at `127.0.0.1` fails (`ERR_INVALID_HTTP_RESPONSE`) and Next reloads the page after
  12 reconnects (about 45 s), inside t4's wait; not this step's (the language button was pressed before it, and a CDP look
  showed the session kept after EN→NB with no reload). Run `--m2` against `next start` (or `localhost`) to see t4–t5.
- Own CDP look: the controls in the header, the rail's foot only `rail-fold`, the gear's 24-unit SVG, screenshots.
- Skipped by the rule: the full `check.mjs`, `--serial`, other parts, build:export.
