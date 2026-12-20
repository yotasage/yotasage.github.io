// Area `exporttab` part 5 (step K18b of docs/inl-dnl/backlog-sweep.md): on the example with the pair accepted,
// - BL497: a Sweep figure's From and To fields (seconds from the start of its span) reach the preview and the Python
//   file: its x range is the 10–40 s asked for, inside the whole span it had before;
// - BL455: the Sweep's Python file draws the visits' colour band and the run bars (`axvspan(…, ymin=…)` at the foot);
// - BL498: a figure of log B, after log B is removed in the Analyser, is marked in the Figures list ("B (closed)",
//   `data-gone`), its Source field names the closed log, and its preview says the source is gone.
// Called by ui-exporttab.mjs at its end.
import { acceptPair, openAdd, openExport } from './ui-exporttab.mjs';
import { waitDrawn } from './ui-exporttab-c.mjs';

const sig = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? '');

/** The chosen figure's Python file in the code view. */
async function python(page) {
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-python]');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-code]')?.dataset.state === 'text', null, { timeout: 60000 }).catch(() => {});
  const text = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-code-text]')?.textContent ?? '');
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-figure]');
  return text;
}
const xlim = (text) => /set_xlim\(([^,]+), ([^)]+)\)/.exec(text)?.slice(1).map(Number) ?? null;

async function commit(page, testId, v) {
  await page.click('[data-testid=inl-xt-tab-figure]');
  const f = page.locator(`input[data-testid=${testId}]`);
  await f.fill(String(v));
  await f.press('Enter');
}

export async function exportK18bChecks(browser, base, h) {
  const { ok, openPage, waitSummary } = h;
  console.log('  -- K18b: the Sweep\'s range and band, a closed source');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await acceptPair(page, waitSummary);
  await openExport(page);

  // ── BL497 / BL455: the Sweep figure ──
  await page.click('[data-testid=inl-xt-add]');
  await page.click('[data-testid=inl-xt-add-source]');
  const keys = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-add-source-list] [role=option]')].map((e) => e.dataset.value));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const sweepKey = keys.find((k) => k.startsWith('sweep:'));
  ok(!!sweepKey, 'K18b: a Sweep source is in Add figure ▾', keys.join(', '));
  if (sweepKey) {
    await openAdd(page, sweepKey);
    await page.click('[data-testid=inl-xt-kind][data-kind=sweep]');
    await waitDrawn(page, 90000);
    const t0 = await python(page);
    const before = xlim(t0);
    const band = (t0.match(/axvspan\(a, b, ymin=0, ymax=0\.045/g) ?? []).length;
    const bars = (t0.match(/axvspan\(a, b, ymin=0\.05, ymax=0\.075/g) ?? []).length;
    ok(band >= 2 && bars >= 1, 'K18b (BL455): the Sweep\'s Python file draws the visits\' colour band and the run bars at the foot of its lanes', `${band} band colours, ${bars} run bar colours`);
    const s0 = await sig(page);
    await commit(page, 'inl-xt-f-sweep-from', 10);
    await page.waitForFunction((s) => { const c = document.querySelector('[data-testid=inl-xt-canvas]'); return c?.dataset.sig && c.dataset.sig !== s; }, s0, { timeout: 20000 }).catch(() => {});
    await waitDrawn(page, 90000);
    const s1 = await sig(page);
    await commit(page, 'inl-xt-f-sweep-to', 40);
    await page.waitForFunction((s) => { const c = document.querySelector('[data-testid=inl-xt-canvas]'); return c?.dataset.sig && c.dataset.sig !== s; }, s1, { timeout: 20000 }).catch(() => {});
    await waitDrawn(page, 90000);
    const after = xlim(await python(page));
    const fields = await page.evaluate(() => [document.querySelector('input[data-testid=inl-xt-f-sweep-from]')?.value, document.querySelector('input[data-testid=inl-xt-f-sweep-to]')?.value]);
    const span = before ? before[1] - before[0] : NaN;
    ok(!!before && !!after && Math.abs(after[0] - (before[0] + 10000)) < 1 && Math.abs(after[1] - Math.min(before[1], before[0] + 40000)) < 1 && fields.join() === '10,40',
      'K18b (BL497): the Sweep\'s From 10 s and To 40 s set its range in the preview and the Python file (inside the span it had)',
      `x ${JSON.stringify(before)} (${(span / 1000).toFixed(1)} s) → ${JSON.stringify(after)}; fields ${fields}`);
  }

  // ── BL498: a figure of log B, then log B removed ──
  const idB = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-log]')][1]?.dataset.logId ?? null);
  const nameB = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-log]')][1]?.dataset.name ?? 'B');
  await openAdd(page, `dac:${idB}`);
  await page.click('[data-testid=inl-xt-kind][data-kind=inl]');
  await waitDrawn(page);
  const figId = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-row][data-selected=true]')?.dataset.id ?? null);
  const before = await page.evaluate((id) => document.querySelector(`[data-testid=inl-xt-row][data-id="${id}"]`)?.dataset.gone ?? 'no', figId);
  await page.click('[data-testid=inl-ws-analyser]');
  await page.waitForFunction(() => !document.querySelector('[data-testid=inl-export-view]'), null, { timeout: 10000 });
  await page.click(`[data-testid=inl-log][data-log-id="${idB}"] [data-testid=inl-log-remove]`);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 1, null, { timeout: 15000 }).catch(() => {});
  await openExport(page);
  await page.click(`[data-testid=inl-xt-row][data-id="${figId}"] [data-testid=inl-xt-name]`);
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'miss', null, { timeout: 15000 }).catch(() => {});
  const g = await page.evaluate((id) => {
    const row = document.querySelector(`[data-testid=inl-xt-row][data-id="${id}"]`);
    return {
      gone: row?.dataset.gone ?? null,
      src: row?.querySelector('[data-testid=inl-xt-row-source]')?.textContent ?? '',
      field: document.querySelector('[data-testid=inl-xt-f-source]')?.textContent ?? '',
      preview: document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state ?? '',
      others: [...document.querySelectorAll('[data-testid=inl-xt-row]')].filter((r) => r.dataset.id !== id && r.dataset.source !== 'pair' && r.dataset.gone).length,
    };
  }, figId);
  ok(before === 'no' && g.gone === 'true' && g.src.includes(nameB) && /closed|lukket/.test(g.src) && g.field.includes(nameB) && /closed|lukket/.test(g.field) && g.preview === 'miss' && g.others === 0,
    'K18b (BL498): after log B is removed, its figure\'s row is marked "B (closed)", its Source field names the closed log, and the preview says it is gone; the Sweep\'s row is not marked',
    JSON.stringify({ before, ...g }));
  ok(o.rec.errors.length === 0 && o.rec.console.length === 0 && o.rec.outside.length === 0, 'K18b: no page or console error, no request outside the site', JSON.stringify({ e: o.rec.errors.slice(0, 2), c: o.rec.console.slice(0, 2) }));
  await o.context.close();
}
