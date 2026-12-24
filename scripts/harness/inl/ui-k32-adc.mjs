// K32 on the real page (called by ui-k32.mjs): the ADC test's answers of 2026-12-24.
// - `offer` (adc, settings): a file with an input and a code column is offered the stepped test with a button, and stays as
//   it was until it is pressed; undo and Default go back; phone width, Norwegian.
import { openSection } from './ui-insp.mjs';
import { idle, selectLog, sweepCsv, undo, untilTiles } from './ui-k22.mjs';

const RAW = /\binl\.[a-zA-Z]+\.[a-zA-Z.]+/;
const modeOf = (page) => page.evaluate(() => ({ reason: document.querySelector('[data-testid=inl-adc-reason]')?.dataset.mode ?? '', set: document.querySelector('[data-testid=inl-set-adc-mode]')?.dataset.value ?? '' }));
const undoTitle = (page) => page.getAttribute('[data-testid=inl-undo]', 'title');

export async function offer(h, browser, base) {
  const { ok, OUT, join } = h;
  const b64 = Buffer.from(sweepCsv()).toString('base64');
  for (const phone of [false, true]) {
    const o = await h.openPage(browser, base, { viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 1000 } });
    const { page } = o;
    if (phone) {
      await page.evaluate(() => { document.documentElement.dataset.dsTheme = 'dark'; });
      await page.click('[data-testid=inl-lang]');
      await page.waitForTimeout(500);
    }
    await h.dropFiles(page, [{ name: 'sweep.csv', b64 }]);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 1, null, { timeout: 60000 });
    await idle(page);
    await selectLog(page, 'sweep');
    await openSection(page, 'test');
    const m0 = await modeOf(page);
    const btn = page.locator('[data-testid=inl-adc-use-columns]');
    await btn.scrollIntoViewIfNeeded();
    const box = await btn.boundingBox();
    const words = await page.evaluate(() => document.querySelector('[data-testid=inl-adc-test]').textContent);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(m0.set === 'auto' && m0.reason !== 'adc-stepped' && !!box && box.x + box.width <= (phone ? 390 : 1440) && wide <= (phone ? 391 : 1441) && !RAW.test(words), `K32: a file with Vin and Code is offered the stepped test and not tested by itself${phone ? ' (phone, Norwegian)' : ''}`, `${m0.reason}; ${await btn.textContent()}`);
    await page.screenshot({ path: join(OUT, `k32-offer${phone ? '-phone' : ''}.png`), ...(phone ? {} : { clip: { x: 440, y: 0, width: 1000, height: 1000 } }) });
    await btn.click();
    await page.waitForTimeout(200);
    await idle(page);
    const t = await untilTiles(page, (q) => !!q.steps?.value, phone ? 3000 : 30000);
    const m1 = await modeOf(page);
    ok(m1.set === 'adc-stepped' && (phone || t.ok) && !(await btn.count()) && /ADC/.test(await undoTitle(page) ?? ''), 'K32: the button runs the stepped test and goes away; one undo entry', `${await undoTitle(page)}; ${t.lsb?.text}`);
    if (!phone) {
      await undo(page);
      ok((await modeOf(page)).set === 'auto' && (await btn.count()) === 1, 'K32: undo goes back, the button with it');
      await btn.click();
      await untilTiles(page, (q) => !!q.steps?.value);
      await idle(page);
      await page.click('[data-testid=inl-set-adc-mode-reset]');
      await btn.waitFor({ timeout: 20000 }).catch(() => {});
      await idle(page);
      ok((await modeOf(page)).set === 'auto' && (await btn.count()) === 1, "K32: the field's own reset goes back too");
    }
    ok(o.rec.errors.length === 0, 'K32 offer: no page error', o.rec.errors.join(' | '));
    await o.context.close();
  }
}
