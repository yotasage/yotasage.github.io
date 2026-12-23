// K29 of the backlog sweep (docs/inl-dnl/notes-K29.md) on the real page, run by the areas it touches (`--area k29`: all):
// - plotview (`fit`, BL727): `Y` with a code picked fits the values as it does with none, and Back takes it back.
import { chartTab } from './ui-strip.mjs';
import { idle } from './ui-k22.mjs';

const CHART = '[data-testid=inl-chart]';
const poll = async (page, get, pred, ms = 8000) => {
  const t0 = Date.now();
  let v;
  do {
    v = await get().catch(() => null);
    if (v && pred(v)) return { ...v, ok: true };
    await page.waitForTimeout(60);
  } while (Date.now() - t0 < ms);
  return { ...v, ok: false };
};
async function example(h, browser, base, ctx) {
  const o = await h.openPage(browser, base, ctx ?? {});
  await o.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(o.page, { logs: 2, chip: false, ms: 60000 });
  await o.page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
  await h.waitSummary(o.page, { pair: true, chip: false });
  await idle(o.page);
  return o;
}

async function fit(h, browser, base) {
  const { ok } = h;
  const { page, context, rec } = await example(h, browser, base);
  const st = () => page.evaluate((c) => {
    const d = document.querySelector(c).dataset;
    return { kind: d.kind, y0: +d.y0, y1: +d.y1, x0: +d.x0, x1: +d.x1, pick: d.pick ?? '' };
  }, CHART);
  // Y with no code picked and the pointer off the chart, then with a code picked and the pointer in the plot: the same.
  const seen = {};
  for (const picked of [false, true]) for (const kind of ['inl', 'dnl']) {
    await chartTab(page, kind);
    const full = await poll(page, st, (q) => q.kind === kind && q.x1 > q.x0);
    await page.click('[data-testid=inl-code-range]');
    await page.fill('[data-testid=inl-code-range-from]', '10');
    await page.fill('[data-testid=inl-code-range-to]', '20');
    await page.press('[data-testid=inl-code-range-to]', 'Enter');
    const near = await poll(page, st, (q) => q.x0 > 9 && q.x1 < 21 && (q.y0 !== full.y0 || q.y1 !== full.y1));
    const b = await page.locator(CHART).boundingBox();
    await page.locator(CHART).focus();
    await page.keyboard.press('-');
    const wide = await poll(page, st, (q) => q.y1 - q.y0 > (near.y1 - near.y0) * 1.05);
    if (picked) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    else await page.mouse.move(2, 2);
    await page.waitForTimeout(300);
    const before = await st();
    await page.locator(CHART).focus();
    await page.keyboard.press('y');
    const y = await poll(page, st, (q) => q.y0 !== before.y0 || q.y1 !== before.y1);
    await page.keyboard.press('b');
    const back = await poll(page, st, (q) => q.y0 === before.y0 && q.y1 === before.y1);
    if (!picked) seen[kind] = y;
    const u = seen[kind];
    const same = Math.abs(y.y0 - u.y0) + Math.abs(y.y1 - u.y1) < 1e-9;
    ok(near.ok && wide.ok && (before.pick !== '') === picked && y.ok && same && back.ok, `BL727: ${kind}: Y fits the values to the codes in view ${picked ? `with code ${before.pick} picked and the pointer in the plot as without` : 'with no code picked'}; B takes it back`, JSON.stringify({ near, wide, y, back: back.ok }));
    await page.keyboard.press('r');
  }
  ok(rec.errors.length === 0, 'K29 fit: no page error', rec.errors.join(' | '));
  await context.close();
}

const PARTS = [[['plotview'], fit]];

export async function k29Areas(browser, base, flags, h, want, alone) {
  for (const [areas, part] of PARTS) {
    if (!alone && !areas.some((a) => want(a))) continue;
    console.log(`\n--- K29 ${part.name} (areas ${areas.join(', ')})`);
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K29 ${part.name}: ran to its end`, String(e.stack ?? e.message).slice(0, 600));
    }
  }
}
