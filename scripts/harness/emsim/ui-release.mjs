// The EM simulation tool's release (step M2.5) in the installed Edge: the main page has a card that links to
// /em-sim/main, in the group "Electronics & RF" after the Smith chart, with its badge, its icon drawn (the plane, the
// dielectric, the trace and two equipotentials, in the card's colour of each theme), a description and tags; following
// the card opens the page. The page's status note (since the redesign one line with a "Details" button, BL711) shows
// its lead while closed; opened it has the texts of components/EmSim/statusText.ts (the page takes them from
// lib/ui/i18n/emCore.ts: this script holds the two alike), names its box for a screen reader, and its "Assumptions &
// limitations" opens the rest. Neither / at 320, 390 and 1440 px nor the page at 320 and 390 px with the note open
// reaches past the screen (the kit's screenFit), in both themes; screenshots `emsim-release-home-*` of the Electronics cards (390 and
// 1440 px) and `emsim-release-status-390-*` of the note, light and dark.
//   tsx ui-release.mjs [screenshot folder | -] [base URL]      (part of npm run ui)

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright-core';
import { screenFit } from '../kit/index.mjs';
import { launchEdge } from './edge.mjs';
import { finish } from './rows.mjs';

import * as importedStatus from '../../../components/EmSim/statusText.ts';

const d = (m) => m.default ?? m;
const ST = d(importedStatus);

const shots = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null;
const base = process.argv[3] ?? 'http://localhost:3022';
const HREF = '/em-sim/main';

const ROWS = 39; // rows the script must reach (rows.mjs)
let pass = 0;
const fails = [];
const check = (ok, what) => { if (ok) pass++; else { fails.push(what); console.log(`FAIL ${what}`); } };
const norm = (t) => t.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

const browser = await launchEdge(chromium);
try {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const shrink = async (buf) => {
    const p = await ctx.newPage();
    const b64 = await p.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const w = Math.min(1000, img.width), h = Math.round((img.height * w) / img.width);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/png').split(',')[1];
    }, `data:image/png;base64,${buf.toString('base64')}`);
    await p.close();
    return Buffer.from(b64, 'base64');
  };

  // ---- the card ----
  const home = await ctx.newPage();
  home.on('pageerror', (e) => errors.push(String(e)));
  await home.goto(`${base}/`);
  const links = home.locator(`a[href="${HREF}"]`);
  check(await links.count() === 1, `one link to ${HREF} on the main page (${await links.count()})`);
  await home.waitForSelector(`li h3 a[href="${HREF}"]`, { timeout: 30000 });
  const card = home.locator('li', { has: home.locator(`h3 a[href="${HREF}"]`) }).last();
  const cardInfo = () => card.evaluate((li) => {
    const svg = li.querySelector('svg');
    const box = svg?.getBoundingClientRect();
    const shapes = svg ? [...svg.querySelectorAll('path, rect, circle')] : [];
    return {
      title: li.querySelector('h3 a span')?.textContent ?? '',
      group: li.closest('section')?.querySelector('h2')?.textContent ?? '',
      badge: li.querySelector('[class*="category"]')?.textContent ?? '',
      chip: (() => { const b = svg?.parentElement?.getBoundingClientRect(); return b ? { w: b.width, h: b.height } : null; })(),
      text: li.querySelector('p')?.textContent ?? '',
      tags: [...li.querySelectorAll('ul li')].map((t) => t.textContent),
      svg: box ? { w: box.width, h: box.height } : null,
      shapes: shapes.length,
      drawn: shapes.filter((s) => { const b = s.getBBox(); return b.width > 0 || b.height > 0; }).length,
      stroke: svg ? getComputedStyle(svg).color : '',
    };
  });
  const info = await cardInfo();
  check(info.title === 'EM simulation', `the card's title is "EM simulation" (${info.title})`);
  check(info.group === 'Electronics & RF' && info.badge === 'RF & Signal Integrity', `the card is in the group Electronics & RF with the badge RF & Signal Integrity (${info.group}; ${info.badge})`);
  check(/impedance/.test(info.text) && /field solver/.test(info.text) && /JLCPCB/.test(info.text) && /KiCad/.test(info.text) && /via/.test(info.text) && info.tags.includes('Field plots'),
    `the description names the impedance, the field solver, JLCPCB, KiCad and vias, and a tag the field plots (${info.text}; ${info.tags.join(', ')})`);
  check(info.tags.length >= 5, `the card has its tags (${info.tags.length})`);
  check(info.svg && info.svg.w >= 28 && info.svg.h >= 28 && info.chip && info.chip.w >= 42 && info.chip.h >= 42, `the icon is drawn at its size, 28 px in a chip of 42 px or more (${JSON.stringify(info.svg)} in ${JSON.stringify(info.chip)})`);
  check(info.shapes >= 5 && info.drawn === info.shapes, `every shape of the icon has a size (${info.drawn} of ${info.shapes})`);
  // The card's colour: its accent of the light theme, #0d9488, and of the dark, #2fb3a0 (lib/ui/toolCatalog.ts).
  check(info.stroke === 'rgb(13, 148, 136)', `the icon has the card's colour of the light theme (${info.stroke})`);
  await home.emulateMedia({ colorScheme: 'dark' });
  const darkStroke = await home.waitForFunction((h) => { const c = getComputedStyle(document.querySelector(`li h3 a[href="${h}"]`).closest('li').querySelector('svg')).color; return c === 'rgb(47, 179, 160)' ? c : false; }, HREF, { timeout: 5000 }).then((v) => v.jsonValue(), async () => (await cardInfo()).stroke);
  check(darkStroke === 'rgb(47, 179, 160)', `the icon has the card's colour of the dark theme (${darkStroke})`);
  await home.emulateMedia({ colorScheme: 'light' });
  const order = await home.$$eval('li h3 a', (as) => as.map((a) => a.getAttribute('href')));
  check(order.indexOf(HREF) > order.indexOf('/smith-chart/main') && order.indexOf('/smith-chart/main') >= 0, 'the card comes after the Smith chart');

  // The main page's footer is fixed to the bottom of the window: hidden so it does not cover the cards in the screenshots.
  await home.addStyleTag({ content: 'footer { visibility: hidden !important; }' });
  for (const scheme of ['light', 'dark']) {
    await home.emulateMedia({ colorScheme: scheme });
    for (const width of [320, 390, 1440]) {
      await home.setViewportSize({ width, height: 900 });
      await home.waitForFunction((w) => window.innerWidth === w, width, { timeout: 5000 });
      const fit = await screenFit(home, { screen: width });
      check(fit.fits, `/ fits its screen at ${width} px, ${scheme} (${fit.problems ?? ''})`);
      const cw = await card.evaluate((li) => li.getBoundingClientRect().right);
      check(cw <= width, `the card fits at ${width} px, ${scheme} (right edge ${cw.toFixed(1)})`);
      if (shots && width !== 320) {
        // The Electronics cards: from the first to the last of them.
        const box = await home.evaluate(() => {
          const lis = [...document.querySelectorAll('section[aria-labelledby="group-electronics"] li')].filter((li) => li.querySelector('h3'));
          lis[0].scrollIntoView({ block: 'start' });
          const rs = lis.map((li) => li.getBoundingClientRect());
          const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
          return { x: x - 8 + window.scrollX, y: y - 8 + window.scrollY, width: Math.max(...rs.map((r) => r.right)) - x + 16, height: Math.max(...rs.map((r) => r.bottom)) - y + 16 };
        });
        await home.waitForTimeout(200);
        writeFileSync(join(shots, `emsim-release-home-${width}-${scheme}.png`), await shrink(await home.screenshot({ clip: box, fullPage: true })));
      }
    }
  }
  await home.emulateMedia({ colorScheme: 'light' });
  await home.setViewportSize({ width: 1440, height: 1000 });
  await card.locator('h3 a').click();
  await home.waitForURL(`**${HREF}`, { timeout: 30000 });
  await home.waitForSelector('[data-ready="true"]', { timeout: 30000 });
  check(true, 'the card opens the page');

  // ---- the status note: one line and a button; opened, the texts ----
  const note = home.locator('aside[data-status]');
  check(await note.count() === 1, `one status note on the page (${await note.count()})`);
  const toggle = note.locator('button[aria-expanded]');
  check(await toggle.getAttribute('aria-expanded') === 'false' && norm(await note.locator('strong').textContent()) === norm(ST.STATUS_LEAD) && await note.locator('p').count() === 0,
    `closed at first, the note shows its lead and a button (${norm(await note.textContent())})`);
  check(await toggle.getAttribute('aria-controls') === null, 'closed, the button names no box (there is none in the page)');
  await toggle.click();
  await note.locator('p').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  check(await toggle.getAttribute('aria-expanded') === 'true' && norm(await note.locator('p').first().textContent()) === norm(ST.STATUS_NOW), 'opened, the note\'s first paragraph says what statusText.ts says the tool does');
  check(norm(await note.locator('p').nth(1).textContent()) === norm(ST.STATUS_CHECKED), 'the note says how it is checked');
  const names = await toggle.evaluate((b) => { const id = b.getAttribute('aria-controls'); const box = id ? document.getElementById(id) : null; return !!box && box.contains(b.closest('aside').querySelector('p')); });
  check(names, 'opened, the button names the box that holds the texts (aria-controls)');
  check(await note.locator('details').evaluate((e) => !e.open), '"Assumptions & limitations" is closed at first');
  check(!(await note.getByText(ST.STATUS_COMING).isVisible()), 'what is not here is behind "Assumptions & limitations"');
  await note.locator('summary').click();
  check(await note.getByText(ST.STATUS_ASSUMES).isVisible() && await note.getByText(ST.STATUS_COMING).isVisible(), '"Assumptions & limitations" shows what it assumes and what is not here');
  check(await note.evaluate((e) => e.getAttribute('aria-label')) === 'Status and release notes for this tool', 'the note is labelled for screen readers');
  const top = await home.evaluate(() => {
    const n = document.querySelector('aside[data-status]').getBoundingClientRect().top + window.scrollY;
    const el = document.querySelector('#stackup');
    return { n, s: el && el.checkVisibility() ? el.getBoundingClientRect().top + window.scrollY : NaN };
  });
  check(top.n < top.s, `the note is above the Stackup section, which is shown (${top.n.toFixed(0)} < ${top.s.toFixed(0)})`);
  let hid = false;
  for (const scheme of ['light', 'dark']) {
    await home.emulateMedia({ colorScheme: scheme });
    for (const width of [320, 390]) {
      await home.setViewportSize({ width, height: 900 });
      await home.waitForFunction((w) => window.innerWidth === w, width, { timeout: 5000 });
      const fit = await screenFit(home, { screen: width });
      check(fit.fits && await note.getByText(ST.STATUS_COMING).isVisible(), `the page fits its screen at ${width} px with the note open, ${scheme} (${fit.problems ?? ''})`);
      if (shots && width === 390) {
        if (!hid) { hid = true; await home.addStyleTag({ content: 'header { visibility: hidden !important; }' }); } // the sticky header would lie over the picture
        await note.scrollIntoViewIfNeeded();
        await home.waitForTimeout(200);
        writeFileSync(join(shots, `emsim-release-status-${width}-${scheme}.png`), await shrink(await note.screenshot()));
      }
    }
  }
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
} finally {
  await browser.close();
}
finish('ui-release', { pass, fails, declared: ROWS, note: shots ? `; screenshots in ${shots}` : '' });
