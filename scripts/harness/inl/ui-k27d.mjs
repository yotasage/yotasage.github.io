// K27d (docs/inl-dnl/backlog-sweep.md; BL804), in the area compare or alone with `--area k27d`: the example pair with A's
// times typed × 1.002342: the clock fit finds the rate, the pair's INL and DNL are those of before and nothing warns; ×
// 1.05, beyond the search: the headline's and the rail's INL and DNL say "edges do not match", the rail's note says what
// that means, in English and Norwegian, in Light and Dark, at 1440 and 390 px; one Undo each takes it back.
// Saves k27d-*.png (≤ 1 000 px wide).
import { openSection } from './ui-insp.mjs';

const RAW = /\binl\.[a-zA-Z]+\.[a-zA-Z.]+/;

const state = (page) => page.evaluate(() => {
  const text = (e) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const pair = document.querySelector('[data-testid=inl-summary-pair]');
  const tile = (f) => text(document.querySelector(`[data-testid=inl-head-tile][data-fig=${f}] [data-testid=inl-head-sub]`));
  const row = (k) => pair?.querySelector(`[data-k=${k}]`);
  return {
    busy: document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false',
    inl: +(row('inl')?.dataset.value ?? NaN), dnl: +(row('dnl')?.dataset.value ?? NaN),
    rail: [text(row('inl')), text(row('dnl'))], head: [tile('inl'), tile('dnl')], note: text(pair?.querySelector('h3')),
    log: [...document.querySelectorAll('[data-testid=inl-summary-log] [data-k=inl]')].map(text).join(' '),
    clock: text(document.querySelector('[data-testid=inl-clock-chip]')), box: text(document.querySelector('[data-testid=inl-pair]')),
  };
});

async function until(page, pred, ms = 30000) {
  const t0 = Date.now();
  let s = await state(page);
  while (Date.now() - t0 < ms && !(!s.busy && pred(s))) {
    await page.waitForTimeout(80);
    s = await state(page);
  }
  return s;
}

async function factor(page, v) {
  const f = page.locator('[data-testid=inl-set-timeFactor]');
  await f.scrollIntoViewIfNeeded();
  await f.fill(v);
  await f.press('Enter');
  await f.blur();
}

export async function k27dClock(browser, base, h) {
  const { ok, openPage, waitSummary, OUT, join } = h;
  console.log('\n=== K27d: a pair whose clocks run at different rates (BL804)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  try {
    await page.click('[data-testid=inl-start-example]');
    await waitSummary(page, { logs: 2, chip: false });
    if (await page.locator('[data-testid=inl-pair-accept]').count()) {
      await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
      await waitSummary(page, { pair: true, chip: false });
    }
    const s0 = await until(page, (s) => Number.isFinite(s.inl) && s.head[0]);
    const WARN = /edges do not match/;
    ok(Math.abs(s0.inl) < 1 && !WARN.test(JSON.stringify(s0)), 'K27d: the example pair as opened: no warning', `INL ${s0.inl} LSB; ${s0.head[0]}`);
    await openSection(page, 'data');

    await factor(page, '1.002342');
    const s1 = await until(page, (s) => /ppm/.test(s.clock));
    const ppm = +(/([−+-]?[\d\s.,]+)\s*ppm/.exec(s1.clock)?.[1] ?? '').replace(/[\s,]/g, '').replace('−', '-');
    ok(Math.abs(Math.abs(ppm) - 2342) < 8, 'K27d (BL804): × 1.002342 on A alone: the clock is fitted, with the rate', s1.clock);
    ok(Math.abs(s1.inl - s0.inl) < 1e-3 && Math.abs(s1.dnl - s0.dnl) < 1e-3 && !WARN.test(JSON.stringify(s1)), 'K27d (BL804): the pair\'s max INL and DNL are those of before, without a warning', `INL ${s0.inl} → ${s1.inl}, DNL ${s0.dnl} → ${s1.dnl} LSB`);

    await factor(page, '1.05');
    const s2 = await until(page, (s) => WARN.test(s.head[0]));
    ok(s2.head.every((q) => WARN.test(q)) && s2.rail.every((q) => WARN.test(q)) && !WARN.test(s2.log), 'K27d (BL804): × 1.05, no rate matches: the headline\'s and the rail\'s INL and DNL of the pair say that the edges do not match, A\'s and B\'s own do not', JSON.stringify(s2.head));
    ok(/different codes may be set together/.test(s2.note), 'K27d (BL804): the rail\'s note says what it means', s2.note);
    await page.screenshot({ path: join(OUT, 'k27d-unmet-light.png'), scale: 'css', clip: { x: 440, y: 0, width: 1000, height: 700 } });
    await page.click('[data-testid=inl-lang]');
    const nb = await until(page, (s) => /flankene passer ikke/.test(s.head[0]));
    ok(nb.head.every((q) => /flankene passer ikke/.test(q)) && /ulike koder kan være satt sammen/.test(nb.note) && !RAW.test(await page.evaluate(() => document.body.innerText)), 'K27d (BL804): the same in Norwegian, no raw key', `${nb.head[0]} / ${nb.note}`);
    await page.click('[data-testid=inl-lang]');
    await page.evaluate(() => (document.documentElement.dataset.dsTheme = 'dark'));
    await page.screenshot({ path: join(OUT, 'k27d-unmet-dark.png'), scale: 'css', clip: { x: 440, y: 0, width: 1000, height: 700 } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(over <= 0, 'K27d: nothing overflows at 390 px', `${over} px`);
    await page.screenshot({ path: join(OUT, 'k27d-unmet-390.png'), scale: 'css' });
    await page.setViewportSize({ width: 1440, height: 1000 });

    await page.click('[data-testid=inl-undo]');
    const s3 = await until(page, (s) => !WARN.test(s.head[0]) && /ppm/.test(s.clock));
    await page.click('[data-testid=inl-undo]');
    const s4 = await until(page, (s) => s.inl === s0.inl && s.clock === s0.clock);
    ok(s3.inl === s1.inl && s4.inl === s0.inl && s4.clock === s0.clock, 'K27d (BL804): one Undo gives the fitted rate back, one more the example as opened', `${s3.inl}, ${s4.inl} LSB`);
    ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'K27d: no page error', [...o.rec.errors, ...o.rec.outside].slice(0, 3).join(' '));

  } catch (e) {
    ok(false, 'K27d ran to its end', String(e?.stack ?? e).slice(0, 600));
  }
  await o.context.close();
}
