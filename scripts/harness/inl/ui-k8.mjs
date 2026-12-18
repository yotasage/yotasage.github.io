// Part of area `shell` of npm run ui (step K8 of docs/inl-dnl/backlog-sweep.md; BL410, BL416, BL417, BL437, BL261):
// the status note and the toolbar rows sit in a named landmark; the chart's note opens its whole text in a popover on
// screen (also at phone width, from its "i"), Escape closes it; a range dragged on the Sweep tab shows as a chip on
// the status line that opens the Sweep tab again; the focused minimap pans with ←/→ (Shift: a whole view), Home and
// End; the warnings are never cut at the status line's end (those that do not fit are counted on "+ n", at 1024 px),
// and on a phone the line has one "n warnings" chip that opens the dock's Notes, which lists every warning as a link.
import { showSweep } from './ui-overview.mjs';

const ovView = (page) => page.evaluate(() => {
  const o = document.querySelector('[data-testid=inl-overview]');
  return { from: +o?.dataset.from, to: +o?.dataset.to, plotX: +o?.dataset.plotX, plotW: +o?.dataset.plotW };
});

async function until(page, fn, arg, ms = 8000) {
  return page.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then((h) => h.jsonValue(), () => null);
}

/** The chart note's popover: opened by a press on the note, its whole text on screen, closed by Escape. */
async function notePop(page) {
  const btn = page.locator('[data-testid=inl-chart-note]');
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click();
  const open = await until(page, () => {
    const p = document.querySelector('[data-testid=inl-chart-note-full]');
    if (!p?.matches(':popover-open')) return null;
    const b = p.getBoundingClientRect();
    const note = document.querySelector('[data-testid=inl-chart-note]').textContent;
    return { same: p.textContent === note, len: note.length, inside: b.left >= -0.5 && b.right <= innerWidth + 0.5 && b.top >= 0 && b.bottom <= innerHeight + 0.5, cut: p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1, w: Math.round(b.width) };
  });
  await page.keyboard.press('Escape');
  const closed = await until(page, () => !document.querySelector('[data-testid=inl-chart-note-full]')?.matches(':popover-open') || null);
  return { ...open, closed: !!closed };
}

export async function areaK8(browser, base, h) {
  const { ok, openPage, waitSummary } = h;
  console.log('\n--- shell K8: landmark, chart note, range chip, minimap keys, warnings');
  const o = await openPage(browser, base);
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await page.click('[data-testid=inl-pair-accept]');
  await waitSummary(page, { pair: true });

  // BL410: the note and the toolbar in a named section.
  const top = await page.evaluate(() => {
    const s = document.querySelector('[data-testid=inl-top]');
    return { tag: s?.tagName, name: s?.getAttribute('aria-label') ?? '', note: !!s?.querySelector('[data-testid=inl-status-note]'), bar: !!s?.querySelector('[data-testid=inl-toolbar]') };
  });
  ok(top.tag === 'SECTION' && top.name && top.note && top.bar, 'K8 (BL410): the status note and the toolbar are inside a named section (a region landmark)', JSON.stringify(top));

  // BL417: the chart's note in full.
  await page.click('[data-testid=inl-chart-tab-inl]');
  await page.locator('[data-testid=inl-chart-note]').waitFor({ timeout: 10000 });
  let np = await notePop(page);
  ok(np.same && np.inside && !np.cut && np.closed, 'K8 (BL417): a press on the chart note opens its whole text on screen, Escape closes it', JSON.stringify(np));

  // BL416: the range chip.
  const none = await page.locator('[data-testid=inl-range-chip]').count();
  await showSweep(page);
  await until(page, () => +document.querySelector('[data-testid=inl-overview]')?.dataset.plotW > 0 || null, null, 20000);
  const box = await page.locator('[data-testid=inl-overview-canvas]').boundingBox();
  let v = await ovView(page);
  const x0 = box.x + v.plotX + 0.3 * v.plotW;
  const x1 = box.x + v.plotX + 0.6 * v.plotW;
  await page.mouse.move(x0, box.y + 40);
  await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(x0 + ((x1 - x0) * k) / 6, box.y + 40);
  await page.mouse.up();
  const chip = await until(page, () => document.querySelector('[data-testid=inl-range-chip]')?.textContent ?? null);
  await page.click('[data-testid=inl-chart-tab-inl]');
  await page.click('[data-testid=inl-range-chip]');
  const back = await until(page, () => document.querySelector('[data-testid=inl-chart-tab-sweep]')?.getAttribute('aria-selected') === 'true' || null);
  ok(none === 0 && /^(range|område) /.test(chip ?? '') && !!back, 'K8 (BL416): a range dragged on the Sweep shows as a chip on the status line, which opens the Sweep tab', `before ${none}; "${chip}"; Sweep ${!!back}`);

  // BL416: the minimap's keys.
  await page.mouse.move(box.x + v.plotX + 0.5 * v.plotW, box.y + box.height / 2);
  await page.keyboard.down('Control');
  for (let k = 0; k < 4; k++) await page.mouse.wheel(0, -400);
  await page.keyboard.up('Control');
  const mini = await until(page, () => !!document.querySelector('[data-testid=inl-ov-minimap]') || null);
  const keys = { mini: !!mini };
  if (mini) {
    await page.focus('[data-testid=inl-ov-minimap]');
    await page.keyboard.press('Home');
    await page.waitForTimeout(150);
    const a = await ovView(page);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(150);
    const b = await ovView(page);
    await page.keyboard.press('Shift+ArrowRight');
    await page.waitForTimeout(150);
    const c = await ovView(page);
    await page.keyboard.press('End');
    await page.waitForTimeout(150);
    const d = await ovView(page);
    const w = a.to - a.from;
    const now = await page.evaluate(() => +document.querySelector('[data-testid=inl-ov-minimap]').getAttribute('aria-valuenow'));
    Object.assign(keys, { step: (b.from - a.from) / w, big: (c.from - b.from) / w, end: d.from > c.from, kept: Math.abs((d.to - d.from) / w - 1) < 1e-6, now });
  }
  ok(keys.mini && Math.abs(keys.step - 0.1) < 0.01 && Math.abs(keys.big - 1) < 0.01 && keys.end && keys.kept && keys.now > 50, 'K8 (BL416): the focused minimap pans a tenth of the view on → and a whole view on Shift+→, Home and End go to the ends, the width kept', JSON.stringify(keys));
  ok(o.rec.errors.length === 0, 'K8: no page error', o.rec.errors.join(' | '));
  await o.context.close();

  // BL437: at 1024 px no warning is cut; the rest are on "+ n".
  const m = await openPage(browser, base, { viewport: { width: 1024, height: 768 } });
  await m.page.click('[data-testid=inl-start-example]');
  await waitSummary(m.page, { logs: 2 });
  const fold = await m.page.evaluate(() => {
    const all = [...document.querySelectorAll('[data-testid=inl-warn]')];
    const box = document.querySelector('[data-testid=inl-warnings]')?.getBoundingClientRect();
    const seen = all.filter((b) => getComputedStyle(b).visibility !== 'hidden');
    const cut = seen.filter((b) => box && b.getBoundingClientRect().right > box.right + 0.5).length;
    const more = document.querySelector('[data-testid=inl-warn-more]');
    const mb = more?.getBoundingClientRect();
    return { n: all.length, seen: seen.length, cut, more: more ? +more.dataset.n : 0, text: more?.textContent ?? '', moreIn: !mb || mb.right <= innerWidth + 0.5 };
  });
  ok(fold.n > 0 && fold.cut === 0 && fold.seen + fold.more === fold.n && fold.moreIn, 'K8 (BL437): at 1024×768 no warning is cut at the status line\'s end; the rest are counted on "+ n"', JSON.stringify(fold));
  await m.context.close();

  // BL261, BL417 at phone width.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  await ph.page.locator('[data-testid=inl-chart-note]').waitFor({ timeout: 10000 }).catch(() => {});
  np = await notePop(ph.page).catch((e) => ({ error: String(e.message).slice(0, 120) }));
  ok(np.same && np.inside && !np.cut && np.closed, 'K8 (BL417): at 390×844 the chart note\'s "i" opens its whole text on screen', JSON.stringify(np));
  const pw = await ph.page.evaluate(() => {
    const more = document.querySelector('[data-testid=inl-warn-more]');
    const b = more?.getBoundingClientRect();
    return { n: document.querySelectorAll('[data-testid=inl-warn]').length, boxShown: !!document.querySelector('[data-testid=inl-warnings]')?.getClientRects().length, more: more ? +more.dataset.n : 0, text: more?.textContent ?? '', inside: !!b && b.right <= innerWidth + 0.5 };
  });
  await ph.page.click('[data-testid=inl-warn-more]').catch(() => {});
  const listed = await until(ph.page, (n) => {
    const l = document.querySelectorAll('[data-testid=inl-note-warn]');
    return l.length === n && l[0].getClientRects().length ? l.length : null;
  }, pw.n);
  ok(pw.n > 0 && !pw.boxShown && pw.more === pw.n && /warning|advarsel/.test(pw.text) && pw.inside && listed === pw.n, 'K8 (BL261): on a phone the status line has one "n warnings" chip, which opens the dock\'s Notes with every warning as a link', JSON.stringify({ ...pw, listed }));
  ok(ph.rec.errors.length === 0, 'K8 phone: no page error', ph.rec.errors.join(' | '));
  await ph.context.close();
}
