// The row `themes` of routes.mjs: the header's theme buttons turn the page dark and light, and its text keeps a
// readable contrast against what is painted behind it in both, as the page opens and with each of the header's
// workspaces open in turn (WCAG 2's formula, measured in the page by pagechecks.mjs).

import { click, waitFor } from '../kit/index.mjs';
import { measureContrast } from './pagechecks.mjs';

/**
 * What a text needs against its background, WCAG AA: 4.5:1 of small text, 3:1 of large text (from 24 px, or from
 * 18.66 px when bold). Small text was held to 3:1 until the tools' accents got a shade of their own for text (BL736,
 * 2026-12-24). PAGES_SMALL=7 asks more of small text (WCAG AAA); less than 4.5 is not taken.
 */
const READABLE = { small: Number(process.env.PAGES_SMALL ?? 4.5), large: 3 };
if (!(READABLE.small >= 4.5)) throw new Error(`PAGES_SMALL is "${process.env.PAGES_SMALL}": give the contrast small text needs, 4.5 to 21`);
/** The most weak texts a row names (PAGES_WEAK_LIST=99 names them all). */
const LIST = Number(process.env.PAGES_WEAK_LIST) || 3;

const lit = (page, theme) => page.evaluate((t) => document.documentElement.dataset.dsTheme === t, theme);

/** `group` and `buttons` ({ dark, light }): the aria labels of the header's theme buttons. `left`: { since, why } of a page left to its own session. */
export async function themesRow(page, notes, { group, buttons, left } = {}) {
  // Colours are read as they come to rest. A page whose frames stall (four pages share one browser) keeps a colour
  // at the start of its transition for longer than two looks are apart, and was then measured half changed (the
  // dark theme's ink on the light theme's cards): transitions are switched off for this row.
  const still = await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation-duration:0s!important}' });
  try { return await themesStill(page, notes, { group, buttons, left }); } finally { await still.evaluate((e) => e.remove()).catch(() => {}); }
}

async function themesStill(page, notes, { group, buttons, left }) {
  const bad = [];
  const weak = [];
  const seen = {};
  const tabs = page.locator('header [role="tablist"] [role="tab"]:not([disabled])');
  let opened = 0;
  let measured = 0;
  for (const theme of ['dark', 'light']) {
    await click(page, `[role="group"][aria-label="${group}"] button[aria-label="${buttons[theme]}"]`);
    await waitFor(`the ${theme} theme`, () => lit(page, theme), { timeout: 5000, every: 60 });
    const look = async (where) => {
      // Colours may still settle: measured once two looks in a row agree.
      let last = null;
      const m = await waitFor(`the ${theme} colours to come to rest${where}`, async () => { const now = await page.evaluate(measureContrast, { ...READABLE, list: LIST, limit: 3000 }); const same = last && last.page === now.page && last.lowest === now.lowest && last.measured === now.measured; last = now; return same ? now : null; }, { timeout: 8000, every: 200 });
      measured += m.measured;
      if (m.weak) weak.push(`${theme}${where}: ${m.weak} of ${m.measured} texts are under what they need against their background (${READABLE.small}:1, large text ${READABLE.large}:1): ${m.weakest.map((w) => `"${w.text}" ${w.ratio}:1 (${w.fg} on ${w.bg}, ${w.size} px, ${w.el})`).join('; ')}`);
      return m;
    };
    seen[theme] = await look('');
    if (seen[theme].measured < 3) bad.push(`${theme}: only ${seen[theme].measured} texts could be measured`);
    const count = await tabs.count();
    for (let i = 1; i <= count; i++) {
      const tab = tabs.nth(i % count); // the first one last, so the page ends as it opened
      if (count === 1 || !(await tab.isVisible())) continue;
      const label = ((await tab.innerText()) ?? '').trim().replace(/\s+/g, ' ');
      await click(page, tab, { timeout: 20_000 });
      await waitFor(`the workspace "${label}" open`, async () => (await tab.getAttribute('aria-selected')) === 'true', { timeout: 20_000, every: 60 });
      if (i === count) continue; // measured as the page opened
      await look(` with "${label}" open`);
      opened++;
    }
  }
  if (!(seen.dark.page < 0.2 && seen.light.page > 0.4)) bad.push(`the page's background does not turn dark and light: luminance ${seen.dark.page} in dark, ${seen.light.page} in light`);
  notes.push(`lowest contrast ${seen.light.lowest}:1 light, ${seen.dark.lowest}:1 dark, ${measured} texts measured${opened ? `, ${opened / 2} more workspaces` : ''}`);
  if (left) {
    notes.push(weak.length ? `LEFT since ${left.since} (${left.why}): ${weak.join(' | ').slice(0, 600)}` : 'CONTRAST_LEFT still names this page, whose texts are right now: take it out');
    return bad;
  }
  return [...bad, ...weak];
}
