// Area `statusnote` of `npm run ui` (R1a, after the serial monitor's status note): the status note. It is in the served
// HTML (the title bar's server render), so it shows before the page's script runs: the HTML from the server holds it
// with its English line, and with JavaScript off it shows at 1440 px in the title bar's row (no row of its own, D39)
// and at 1024 px in a slim row under the title bar. With the script, its "What is checked" opens a popover (a chunk
// loaded at the first press, its words with it) at 1440 and 1024 px in English and Norwegian: named, over the page so
// nothing moves, closed by Escape (focus back on the toggle), by a press outside and by the toggle again. Its one home is
// `onehome`'s, its axe and keyboard rows `a11y`'s (state `status-note`), its fit `layout`'s, the phone's `phone`'s and
// the start screen's `start`'s.
import { check, closeArea, openArea, ROUTE, stored } from './ui-lib.mjs';

const A = 'statusnote';
const NOTE = '[data-testid=fft-status-note]';
const MORE = '[data-testid=fft-status-note-more]';
const DETAIL = '[data-testid=fft-status-note-detail]';

/** In the page: the note's box against the title bar's and the toolbar row's, its line's height and state. */
function measure([note, more, detail]) {
  const r = (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, h: b.height, w: b.width, l: b.left, r: b.right }; };
  const line = document.querySelector(`${note} p`);
  const d = document.querySelector(detail);
  const wide = innerWidth >= 1360;
  return {
    wide,
    note: r(note), title: r('[data-testid=fft-title-bar]'), bar: r('[data-testid=fft-toolbar-row]'), pop: r(detail), stage: r('[data-testid=fft-stage]'),
    focus: document.activeElement === document.querySelector(more), label: document.querySelector(detail)?.getAttribute('aria-label') ?? '',
    lineH: line ? Math.round(line.getBoundingClientRect().height) : 0, lh: line ? parseFloat(getComputedStyle(line).lineHeight) : 0,
    text: line?.textContent ?? '', button: document.querySelector(more)?.textContent ?? '', open: document.querySelector(more)?.getAttribute('aria-expanded') ?? null,
    detail: d && d.getClientRects().length ? d.textContent : '',
  };
}

/** Where the note belongs: in the title bar's row from 1360 px, else in its own row right under it and above the toolbar. */
const placed = (m) => !!m.note && !!m.title && !!m.bar && (m.wide ? m.note.t >= m.title.t - 0.5 && m.note.b <= m.title.b + 0.5 : m.note.t >= m.title.b - 1 && m.note.b <= m.bar.t + 1);

async function served(browser, base) {
  // The HTML as the server sends it, before any script.
  const html = await (await fetch(base + ROUTE)).text();
  const i = html.indexOf('data-testid="fft-status-note"');
  const part = i >= 0 ? html.slice(i, i + 1500).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : '';
  check(A, 'the served HTML holds the status note with its English line and its "What is checked" (rendered on the server)',
    i >= 0 && /New\. Spectra and the SNR/.test(part) && /What is checked/.test(part) && /no file is uploaded/.test(part), part.slice(0, 140) || 'not in the HTML');
  // A page with JavaScript off: the note is there, one line, in the title bar at 1440 px and under it at 1024 px.
  for (const width of [1440, 1024]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60_000 });
      const m = await page.evaluate(measure, [NOTE, MORE, DETAIL]);
      check(A, `with JavaScript off (before the page's script runs) at ${width} px the status note shows: one line ${width >= 1360 ? 'in the title bar\'s row' : 'in its row under the title bar'}, closed`,
        placed(m) && m.lineH <= Math.ceil(m.lh) + 1 && m.open === 'false' && !m.pop && /^New\./.test(m.text),
        m.note ? `note ${Math.round(m.note.t)}–${Math.round(m.note.b)} px, title bar ${Math.round(m.title?.t)}–${Math.round(m.title?.b)}, toolbar from ${Math.round(m.bar?.t)}; line ${m.lineH}/${m.lh} px, "${m.text.slice(0, 40)}…"` : 'no note shown');
    } finally {
      await context.close().catch(() => {});
    }
  }
}

async function toggle(browser, base, lang, width) {
  const area = `${A}-${lang}-${width}`;
  const { context, page } = await openArea(browser, base, area, { viewport: { width, height: 900 }, init: [stored('site.lang', lang)] });
  try {
    await page.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10_000 });
    const M = () => page.evaluate(measure, [NOTE, MORE, DETAIL]);
    const a = await M();
    await page.locator(MORE).click();
    await page.waitForSelector(DETAIL, { state: 'visible', timeout: 10_000 }).catch(() => {});
    const b = await M();
    await page.keyboard.press('Escape');
    await page.waitForSelector(DETAIL, { state: 'detached', timeout: 3000 }).catch(() => {});
    const c = await M();
    await page.locator(MORE).click();
    await page.waitForSelector(DETAIL, { state: 'visible', timeout: 5000 }).catch(() => {});
    await page.locator('[data-testid=fft-title-bar] h1').click();
    await page.waitForSelector(DETAIL, { state: 'detached', timeout: 3000 }).catch(() => {});
    const d = await M();
    await page.locator(MORE).click();
    await page.waitForSelector(DETAIL, { state: 'visible', timeout: 5000 }).catch(() => {});
    await page.locator(MORE).click();
    await page.waitForSelector(DETAIL, { state: 'detached', timeout: 3000 }).catch(() => {});
    const e = await M();
    const W = lang === 'nb'
      ? { line: /^Nytt\. .*nettleseren/, more: 'Hva som er kontrollert', checked: /numpy, scipy og MATLAB/, later: /Kommer senere/ }
      : { line: /^New\. .*browser/, more: 'What is checked', checked: /numpy, scipy and MATLAB/, later: /Still to come/ };
    const one = (m) => m.note && m.lineH <= Math.ceil(m.lh) + 1;
    const still = (x) => Math.abs(x.bar.t - a.bar.t) <= 0.5 && Math.abs(x.stage.t - a.stage.t) <= 0.5 && Math.abs(x.note.h - a.note.h) <= 0.5;
    check(A, `${lang.toUpperCase()} at ${width} px: the status note is one line ${width >= 1360 ? 'in the title bar\'s row' : 'in its row under the title bar'}; "${W.more}" opens a named popover (how it is checked, what is not done yet) inside the window that moves nothing; Escape closes it with the focus back, a press outside and the toggle close it`,
      one(a) && placed(a) && W.line.test(a.text) && a.button === W.more && a.open === 'false' && !a.pop &&
        b.open === 'true' && b.button === W.more && W.checked.test(b.detail) && W.later.test(b.detail) && b.label === W.more && b.pop.r <= width && b.pop.l >= 0 && b.pop.t >= b.note.b - 1 && still(b) &&
        c.open === 'false' && !c.pop && c.focus && d.open === 'false' && !d.pop && e.open === 'false' && !e.pop && still(e),
      `closed ${Math.round(a.note?.t)}–${Math.round(a.note?.b)} px, "${a.button}"; popover ${b.pop ? `${Math.round(b.pop.l)}–${Math.round(b.pop.r)} × ${Math.round(b.pop.t)}–${Math.round(b.pop.b)}` : 'none'}, "${b.button}", ${b.detail.length} characters, moved ${b.bar && a.bar ? (b.bar.t - a.bar.t).toFixed(1) : '?'} px; Escape ${c.open} focus ${c.focus}; outside ${d.open}; toggle ${e.open}`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runStatusNote(browser, base) {
  await served(browser, base);
  for (const lang of ['en', 'nb']) for (const width of [1440, 1024]) await toggle(browser, base, lang, width);
}
