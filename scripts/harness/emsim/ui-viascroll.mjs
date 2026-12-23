// The Via section's handle drag while the page scrolls, in the installed Edge (BL175): a return via's handle in the
// top view is dragged with the mouse, the page is scrolled 30 px under the still pointer, and after one more move the
// handle lies under the pointer (it once kept the place the view had on screen at the press, so it lay 30 px off);
// the return via's place in the link is the pointer's in the drawing (px/mm); one undo returns the drag; the same
// with the scroll after the last move, before the release; a drag without a scroll still ends under the pointer and
// reads the view's place on screen once, at the press (counted: `getBoundingClientRect` on the view), a drag with a
// scroll once more (the drag's frame budget: no layout read per move); no page errors.
//   tsx ui-viascroll.mjs [screenshot folder | -] [base URL]      (part of npm run ui)

import { chromium } from 'playwright-core';
import { EDGE_ARGS } from './edge.mjs';

import * as importedLink from '../../../lib/emsim/link.ts';

const LK = importedLink.default ?? importedLink;
const base = process.argv[3] ?? 'http://localhost:3022';
const URL0 = `${base}/em-sim/main`;
const SCROLL = 30; // px
const TOL = 3; // px: the handle's own steps (the drawing's px/mm and the value's rounding)

let pass = 0;
const fails = [];
const check = (ok, what) => { if (ok) { pass++; console.log(`ok   ${what}`); } else { fails.push(what); console.log(`FAIL ${what}`); } };
const H = (key) => `[data-via-handle="${key}"]`;

const browser = await chromium.launch({ channel: 'msedge', args: EDGE_ARGS });
try {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  const settled = async () => {
    await page.waitForTimeout(60);
    await page.waitForSelector('[data-via-solves][data-dragging="false"][data-quick="false"] [data-via-results]:not([data-stale="true"])', { timeout: 60000, state: 'attached' });
  };
  await page.goto(`${URL0}#via`);
  await page.waitForSelector('[data-ready="true"]', { timeout: 30000 });
  await page.waitForSelector('[data-via-results]', { timeout: 30000, state: 'attached' });
  await settled();
  const linked = async () => { await page.waitForTimeout(150); return LK.decodeLink(new URL(page.url()).search.slice(1)).setup; };
  const centre = async (key) => { const b = await page.locator(`${H(key)} circle`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const k = async () => Number(await page.locator('[data-via-top]').getAttribute('data-px-per-mm'));
  const scrollY = () => page.evaluate(() => window.scrollY);
  // the layout reads of the top view's place: every getBoundingClientRect on the controller's box
  await page.evaluate(() => {
    const own = Element.prototype.getBoundingClientRect;
    window.__reads = 0;
    Element.prototype.getBoundingClientRect = function count() { if (this instanceof Element && this.matches('[data-via-view="top"]')) window.__reads++; return own.call(this); };
  });
  const reads = {};

  // One drag of return via 2's handle by (dx, 0) px with the page scrolled by `by` px when `when` says so.
  async function drag(what, dx, by, when) {
    // the handle at the middle of the window: room to scroll both ways with it in view
    await page.locator(`${H('ret:1')} circle`).first().scrollIntoViewIfNeeded();
    const [, yy] = await centre('ret:1');
    await page.evaluate((dy) => window.scrollBy(0, dy), Math.round(yy - 500));
    await page.waitForTimeout(150);
    const s0 = await linked(), r0 = s0.via.returns[1], pxmm = await k();
    const [x, y] = await centre('ret:1');
    const y0 = await scrollY();
    await page.mouse.move(x, y);
    await page.evaluate(() => { window.__reads = 0; });
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) { await page.mouse.move(x + (dx * i) / 6, y); await page.waitForTimeout(20); }
    if (when === 'mid') { await page.evaluate((n) => window.scrollBy(0, n), by); await page.waitForTimeout(120); await page.mouse.move(x + dx + 1, y); await page.waitForTimeout(40); }
    if (when === 'end') { await page.evaluate((n) => window.scrollBy(0, n), by); await page.waitForTimeout(120); }
    await page.mouse.up();
    reads[when] = await page.evaluate(() => window.__reads);
    const moved = (await scrollY()) - y0;
    await settled();
    const [hx, hy] = await centre('ret:1');
    const px = x + dx + (when === 'mid' ? 1 : 0);
    check(moved === (when === 'none' ? 0 : by), `${what}: the page scrolled ${moved} px during the drag`);
    check(Math.abs(hx - px) <= TOL && Math.abs(hy - y) <= TOL, `${what}: the handle ends under the pointer (${(hx - px).toFixed(1)}, ${(hy - y).toFixed(1)} px off; ${TOL} allowed)`);
    // the top view draws the board's (x, −y): the pointer is `moved` px lower in the drawing than at the press
    const r1 = (await linked()).via.returns[1];
    const want = [r0.x.v + (px - x) / pxmm, r0.y.v - moved / pxmm];
    check(Math.abs(r1.x.v - want[0]) <= TOL / pxmm && Math.abs(r1.y.v - want[1]) <= TOL / pxmm, `${what}: return via 2 at (${r1.x.v.toFixed(3)}, ${r1.y.v.toFixed(3)}) mm, the pointer's place (${want[0].toFixed(3)}, ${want[1].toFixed(3)}) at ${pxmm.toFixed(1)} px/mm`);
    await page.click('[data-undo]'); await settled();
    const rb = (await linked()).via.returns[1];
    check(rb.x.v === r0.x.v && rb.y.v === r0.y.v, `${what}: one undo returns the drag`);
  }
  await drag('no scroll', 20, 0, 'none');
  await drag(`scrolled ${SCROLL} px mid-drag`, 20, SCROLL, 'mid');
  await drag(`scrolled ${-SCROLL} px mid-drag`, -60, -SCROLL, 'mid'); // further aside: straight up it would meet the signal via's pad
  await drag(`scrolled ${SCROLL} px before the release`, 20, SCROLL, 'end');
  check(reads.none === 1, `a drag of 7 moves without a scroll reads the view's place once, at the press (${reads.none})`);
  check(reads.mid === reads.none + 1 && reads.end === reads.none + 1, `a drag with a scroll reads it once more (mid-drag ${reads.mid}, before the release ${reads.end})`);
  check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`);
} finally {
  await browser.close();
}
console.log(fails.length ? `\nFAILED ${fails.length} of ${pass + fails.length}:\n${fails.map((x) => `  ${x}`).join('\n')}` : `\nui-viascroll: all ${pass} checks passed`);
process.exitCode = fails.length ? 1 : 0;
