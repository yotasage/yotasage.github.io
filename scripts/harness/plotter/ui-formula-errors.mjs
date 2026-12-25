// BL760, in the areas "sweep" and "sweepnb": what the Calculator says of a formula it cannot work out, in the page's
// language: a formula that stops early, a name that is not there, a missing argument and a number where a signal is
// needed, each against the sentence typed here (every sentence, both languages: lib/plotter/formulaError.test.ts).
import { separateRaws } from './fixtures/sweeps.mjs';
import { expect } from './lib.mjs';
import { closeArea, openArea, openFiles, waitFor, whenIdle } from './ui-lib.mjs';

const SAYS = {
  en: [
    ['v(out) +', 'Unexpected token "end of expression"'],
    ['2 * nope', 'Unknown signal "nope". Click a signal chip below to insert an exact name.'],
    ['atan2(1)', 'atan2(y, x) requires 2 arguments.'],
    ['xcorr(1, 2)', 'xcorr(a, b) needs two signals.'],
  ],
  nb: [
    ['v(out) +', 'Formelen slutter for tidlig: noe mangler til slutt'],
    ['2 * nope', 'Ukjent signal «nope». Klikk på en signalbrikke nedenfor for å sette inn det nøyaktige navnet.'],
    ['atan2(1)', 'atan2(y, x) trenger 2 argumenter.'],
    ['xcorr(1, 2)', 'xcorr(a, b) trenger to signaler.'],
  ],
};

export async function formulaErrors(browser, base, lang) {
  const area = lang === 'nb' ? 'sweepnb' : 'sweep';
  const { context, page } = await openArea(browser, base, `${area}-formula`, { start: 'keep', prepare: lang === 'nb' ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
  try {
    const f = separateRaws([1000])[0];
    const r = await openFiles(page, [{ name: f.name, mimeType: 'application/octet-stream', buffer: Buffer.from(f.bytes) }], 30000);
    if (!r.done?.ok) throw new Error(`the file did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
    // The dock is closed on a fresh page: its tab is on the status line then.
    await page.locator('[data-testid=plotter-tab-calc]:visible, [data-testid=plotter-status-tab-calc]:visible').first().click({ timeout: 8000 });
    const expr = page.locator('[data-testid=plotter-calc-expr]');
    const bad = [];
    for (const [text, want] of SAYS[lang]) {
      await expr.fill(text);
      await expr.press('Enter');
      const said = async () => (await page.locator('[data-testid=plotter-calc-error]').innerText({ timeout: 500 }).catch(() => '')).trim();
      if (!(await waitFor(page, async () => (await said()) === want, 6000, 100))) bad.push(`${text}: "${await said()}" for "${want}"`);
    }
    expect(`${area}: the Calculator says what is wrong with a formula in the page's language (BL760)`, bad, `${SAYS[lang].length} formulas, the last: ${SAYS[lang].at(-1)[1]}`);
  } finally {
    await closeArea(`${area}-formula`, context, page);
  }
}
