// The FFT tool's screenshot matrix (`npm run shots [base URL] [-- --step=<name>]`, docs/fft/design.md §7). Every
// state of STATES × widths 390, 1024, 1440 × themes Light, Dark, High Contrast in English, plus every state in
// Norwegian at 1440 Light: full-page PNGs (the page's own size at device scale 1, so a page that scrolls is shot whole;
// a dialog state is shot at the viewport, as a fixed backdrop covers only the first screen of a full-page shot)
// into out/shots/<step>/<state>-<width>-<theme>[-nb].png (git-ignored), with index.html (a grid by state and size)
// and index.json (what each state is, every shot's time and what the page said). The step defaults to S2; later steps
// write their own set with --step=U1b and compare it with S2's.
//
// Without a base URL the site is built and served by ui-lib's `startSite` (`next start -p 3029`) and stopped at the
// end; with one (e.g. a dev server on 3030) nothing is built. Each shot gets a fresh context (storage empty but for
// site.theme and site.lang, set before navigation: notes-S0 found that setting them after load does nothing), so no
// state leaks into the next; the four lanes (three themes, Norwegian) run side by side. Clicks go through the DOM so a
// control works at every width without Playwright's wait for it to scroll into reach. Exit 1 when a shot is missing.
//
// States are design.md §7's, mapped to today's page; the ones that do not exist yet are listed in the index as
// "not built (step)" and come with that step's own set.

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE } from './lib.mjs';
import { idle, launchBrowser, ROUTE, SHELL, startSite } from './ui-lib.mjs';
import { BUILT, fixtures, frames, jsClick, LANES, NAMES, STATES, summary, THEMES, WIDTHS, WORDS } from './shots-states.mjs';

const args = process.argv.slice(2);
const step = args.find((a) => a.startsWith('--step='))?.slice(7) || 'S2';
const given = args.find((a) => /^https?:/.test(a));
const DIR = join(HERE, 'out', 'shots', step);

// --- capture ---------------------------------------------------------------------------------------------------------
const shots = []; // { file, state, width, theme, lang, ms, w, h, info?, error? }

async function shoot(browser, base, state, [width, height], theme, lang) {
  const file = `${state}-${width}-${theme}${lang === 'en' ? '' : `-${lang}`}.png`;
  const t0 = Date.now();
  const phone = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  try {
    await context.addInitScript(([t, l]) => { try { localStorage.setItem('site.theme', t); localStorage.setItem('site.lang', l); } catch { /* about:blank has no storage */ } }, [theme, lang]);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
    if (!(await idle(page, 30_000))) throw new Error('the first analysis did not end within 30 s');
    await page.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10_000 });
    const note = await STATES[state].run(page, WORDS[lang]);
    // U5a: on a phone a sheet opened to set a field is closed again, so the shot shows the plot (Compare keeps its own).
    const open = await page.evaluate((s) => document.querySelector(s)?.dataset.sheet, SHELL);
    if (open && state !== 'compare-3') {
      await jsClick(page, `[data-testid=fft-toggle-${open}]`);
      await page.waitForTimeout(300);
    }
    await page.evaluate(() => document.fonts.ready);
    await frames(page, 3);
    await page.waitForTimeout(250); // CSS transitions of dialogs and tabs
    await page.evaluate(() => window.scrollTo(0, 0));
    const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    writeFileSync(join(DIR, file), await page.screenshot({ fullPage: !STATES[state].viewport, scale: 'css' }));
    shots.push({ file, state, width, theme, lang, ms: Date.now() - t0, w: size[0], h: size[1], info: [note, await summary(page)].filter(Boolean).join('; ') });
  } catch (e) {
    shots.push({ file, state, width, theme, lang, ms: Date.now() - t0, error: String(e.message).split('\n')[0].slice(0, 200) });
    console.log(`  MISSING ${file}: ${shots.at(-1).error}`);
  } finally {
    await context.close().catch(() => {});
  }
}

// --- the index -------------------------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function indexHtml(meta) {
  const cols = [...WIDTHS.flatMap(([w]) => THEMES.map(([t, label]) => ({ w, t, lang: 'en', head: `${w} · ${label}` }))), { w: 1440, t: 'light', lang: 'nb', head: '1440 · Light · NB' }];
  const cell = (state, c) => {
    const s = shots.find((x) => x.state === state && x.width === c.w && x.theme === c.t && x.lang === c.lang);
    if (!s) return '<td></td>';
    if (s.error) return `<td class="miss">missing<br><small>${esc(s.error)}</small></td>`;
    return `<td><a href="${s.file}" title="${esc(`${s.file}: ${s.w}×${s.h} px, ${s.ms} ms; ${s.info ?? ''}`)}"><img loading="lazy" src="${s.file}" alt="${esc(s.file)}"></a><small>${s.w}×${s.h}</small></td>`;
  };
  const rows = NAMES.map((state) => {
    const st = STATES[state];
    const label = `<th><b>${esc(state)}</b><small>${esc(st.how)}</small></th>`;
    if (st.later) return `<tr class="later">${label}<td colspan="${cols.length}">not built (${st.later})</td></tr>`;
    return `<tr>${label}${cols.map((c) => cell(state, c)).join('')}</tr>`;
  }).join('\n');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>FFT shots ${esc(step)}</title><style>
body{margin:0;padding:12px;background:#666;color:#fff;font:13px/1.35 system-ui,sans-serif}
h1{font-size:18px;margin:0 0 4px}p{margin:0 0 10px}table{border-collapse:separate;border-spacing:6px}
th,td{vertical-align:top;background:#4a4a4a;padding:4px}thead th{position:sticky;top:0;background:#333;z-index:1}
tbody th{width:170px;text-align:left;font-weight:normal}tbody th small{display:block;color:#ccc;margin-top:4px}
td{width:150px}td img{width:150px;height:260px;object-fit:cover;object-position:top;display:block;background:#555}
td small{color:#ccc}tr.later td{color:#ffd27a;font-style:italic;width:auto}td.miss{color:#ff9a9a}
</style></head><body><h1>FFT &amp; Spectrum Analyzer · screenshots ${esc(step)}</h1>
<p>${esc(meta)}. Full-page PNGs at device scale 1; each cell shows the top of the page; click for the whole picture.</p>
<table><thead><tr><th>state</th>${cols.map((c) => `<th>${esc(c.head)}</th>`).join('')}</tr></thead><tbody>
${rows}
</tbody></table></body></html>
`;
}

// --- run -------------------------------------------------------------------------------------------------------------
const t0 = performance.now();
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
fixtures();
const site = await startSite(given);
const ts = performance.now();
const { browser, name, version } = await launchBrowser();
const total = LANES.reduce((a, l) => a + l.widths.length * BUILT.length, 0);
console.log(`=== ${name} ${version} against ${site.base}${ROUTE}: ${BUILT.length} states (${NAMES.length - BUILT.length} not built), ${total} shots into ${DIR}`);
try {
  await Promise.all(LANES.map(async ({ theme, lang, widths }) => {
    for (const s of BUILT) for (const w of widths) await shoot(browser, site.base, s, w, theme, lang);
  }));
} finally {
  await browser.close().catch(() => {});
  site.stop();
}
const order = (x) => NAMES.indexOf(x.state) * 1000 + WIDTHS.findIndex(([w]) => w === x.width) * 100 + THEMES.findIndex(([t]) => t === x.theme) * 10 + (x.lang === 'en' ? 0 : 1);
shots.sort((a, b) => order(a) - order(b));
const meta = `${name} ${version}, ${site.base}${ROUTE}, ${new Date().toISOString()}`;
writeFileSync(join(DIR, 'index.json'), JSON.stringify({ step, browser: `${name} ${version}`, at: new Date().toISOString(),
  states: Object.fromEntries(NAMES.map((s) => [s, STATES[s].later ? `not built (${STATES[s].later}): ${STATES[s].how}` : STATES[s].how])), shots }, null, 2) + '\n');
writeFileSync(join(DIR, 'index.html'), indexHtml(meta));

const ok = shots.filter((s) => !s.error && existsSync(join(DIR, s.file)));
const missing = shots.filter((s) => s.error);
console.log(`=== ${ok.length} of ${shots.length} shots; ${BUILT.map((s) => `${s} ${ok.filter((x) => x.state === s).length}`).join(', ')}`);
console.log(`    not built: ${NAMES.filter((s) => STATES[s].later).map((s) => `${s} (${STATES[s].later})`).join(', ')}`);
for (const m of missing) console.log(`    missing ${m.file}: ${m.error}`);
console.log(`=== shots in ${((performance.now() - ts) / 1000).toFixed(0)} s, ${((performance.now() - t0) / 1000).toFixed(0)} s in all; ${join(DIR, 'index.html')}`);
process.exit(missing.length ? 1 : 0);
