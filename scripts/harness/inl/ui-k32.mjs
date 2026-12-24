// K32 of the backlog sweep (docs/inl-dnl/notes-K32.md) on the real page, run by the areas it touches (`--area k32`: all):
// - results, memory, report (`colours`, BL726): the third log's colour is not the first differential's, on the card, the
//   rail, the Logs chart and in the report; a colour chosen or held by a session stays, also one kept as a number.
// - memory (`own`): ui-k32-session.mjs. adc, settings, exports, report (`offer`, `unit`): ui-k32-adc.mjs.
// Saves k32-*.png, at most 1 000 px wide.
import { grab, grabData, SESSION, text } from './ui-exports.mjs';
import { showLogs, showResults } from './ui-insp.mjs';
import { chartTab } from './ui-strip.mjs';
import { idle, logId, undo } from './ui-k24b.mjs';
import { asFile, drop, logFiles } from './ui-k29-links.mjs';
import { own } from './ui-k32-session.mjs';
import { offer, unit } from './ui-k32-adc.mjs';

const hex = (rgb) => '#' + (rgb.match(/\d+/g) ?? []).slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join('');
/** The logs' colours on their cards and the sources' in the rail, by name. */
const colours = async (page) => {
  await showLogs(page);
  const cards = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=inl-log]')].map((l) => [l.dataset.name, getComputedStyle(l.querySelector('[data-testid=inl-log-swatch]')).backgroundColor])));
  await showResults(page);
  const rail = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=inl-summary-pair], [data-testid=inl-summary-log]')].map((g) => [g.dataset.name, getComputedStyle(g.querySelector('[aria-hidden=true]')).backgroundColor])));
  const of = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
  return { cards: of(cards), rail: of(rail) };
};
/** How many pixels of the chart are close to each colour. */
const pixels = (page, list) => page.evaluate((cs) => {
  const rgb = cs.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const n = cs.map(() => 0);
  const at = document.querySelector('[data-testid=inl-chart]');
  for (const c of at instanceof HTMLCanvasElement ? [at] : at.querySelectorAll('canvas')) {
    if (c.width < 5 || c.height < 5) continue;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250) rgb.forEach((q, k) => { if (Math.abs(d[i] - q[0]) + Math.abs(d[i + 1] - q[1]) + Math.abs(d[i + 2] - q[2]) < 12) n[k]++; });
  }
  return n;
}, list);

const THIRD = '#8878f8';
const GREEN = '#009e73';
async function coloursPart(h, browser, base) {
  const { ok, OUT, join } = h;
  const f = logFiles();
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const { page } = o;
  await drop(h, page, ['D', 'E', 'F', 'G'].map((n) => asFile(n, f[n])), 4);
  await showLogs(page);
  await page.locator('[data-testid=inl-pair-accept], [data-testid=inl-pair-make]').first().click();
  await page.waitForSelector('[data-testid=inl-summary-pair]', { timeout: 20000 });
  await idle(page);
  const c = await colours(page);
  const pair = Object.entries(c.rail).find(([k]) => k.includes('−'));
  ok(c.cards.F === THIRD && c.rail.F === THIRD && pair?.[1] === GREEN && c.cards.D === '#0072b2' && c.cards.E === '#d55e00' && c.cards.G === '#cc79a7', 'BL726: the third log has a colour of its own on its card and in the rail; the differential and the other logs keep theirs', JSON.stringify(c));
  await chartTab(page, 'logs');
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  // The made logs nearly lie on each other, so little of the third is seen (thin and anti-aliased).
  const px = await pixels(page, [THIRD, GREEN]);
  ok(px.every((n) => n > 5), 'BL726: the Logs chart draws both colours', px.join(' '));
  for (const th of ['light', 'dark', 'hc']) {
    await page.evaluate((v) => { document.documentElement.dataset.dsTheme = v; }, th);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, `k32-logs-${th}.png`), clip: { x: 440, y: 0, width: 1000, height: 900 } });
  }
  await page.evaluate(() => { document.documentElement.dataset.dsTheme = 'light'; });
  const html = text(await grabData(page, 'report-html', { ms: 120000 })).toLowerCase();
  ok(html.includes(THIRD), 'BL726: the report draws the third log in it');

  // A session holding a colour keeps it: chosen (hex), or an older one's number.
  const id = await logId(page, 'F');
  const ses = await grab(page, SESSION);
  const s = JSON.parse(text(ses));
  ok(s.edit.colours[id] === undefined, 'BL726: the session does not hold a colour nobody chose');
  for (const [v, want] of [[2, GREEN], ['#123456', '#123456']]) {
    s.edit.colours = { [id]: v };
    await page.setInputFiles('[data-testid=inl-session-input]', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(s)) });
    await page.waitForTimeout(600);
    await idle(page);
    const k = await colours(page);
    ok(k.cards.F === want && k.rail.F === want, `BL726: a colour the session holds stays (${v})`, `${k.cards.F} ${k.rail.F}`);
    await undo(page);
  }
  ok((await colours(page)).cards.F === THIRD, 'BL726: undo brings the page back to its own');
  ok(o.rec.errors.length === 0, 'K32 colours: no page error', o.rec.errors.join(' | '));
  await o.context.close();
}
Object.defineProperty(coloursPart, 'name', { value: 'colours' });

const PARTS = [
  [['results', 'memory', 'report'], coloursPart],
  [['memory'], own],
  [['adc', 'settings'], offer],
  [['adc', 'exports', 'report', 'memory'], unit],
];

export async function k32Areas(browser, base, flags, h, want, alone) {
  for (const [areas, part] of PARTS) {
    if (!alone && !areas.some((a) => want(a))) continue;
    console.log(`\n--- K32 ${part.name} (areas ${areas.join(', ')})`);
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K32 ${part.name}: ran to its end`, String(e.stack ?? e.message).slice(0, 600));
    }
  }
}
