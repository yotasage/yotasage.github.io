// Area `parts` of npm run ui (step V6d of docs/inl-dnl/milestones-2.md): the parts of the page loaded on first use
// (components/Inl/lazyPart.tsx). With `?inlSlowParts=1500` (each part's load delayed 1.5 s, no prefetch) on the
// example: a More ▾ chart (Runs) shows nothing in its place for the first 150 ms, then "Loading the chart…" there and
// on the status line (`inl-wait` with kind `part`), and the chart once the part is there, with neither wait left; the
// dock's tables and an Inspector stage section show their wait the same way and then their content. Without the delay
// the parts are fetched while the first files are read: opening Runs, the dock and the Steps section afterwards shows no
// wait at all. P2: the notes' part (`notes`, status line only) is asked for when Text is chosen from Notes ▾; a click
// while it loads places nothing, the tool stays chosen and the first click after it arrives places the text box. B-JS
// itself is area bjs (check-bjs.mjs, run by ui.mjs after its build). Called by ui.mjs with its helpers.
import { chartTab } from './ui-strip.mjs';
import { waitBox } from './ui-compare.mjs';

const loading = (page, part) =>
  page.evaluate((part) => {
    const el = document.querySelector(`[data-testid=inl-part-loading][data-part=${part}]`);
    const w = document.querySelector('[data-testid=inl-wait]');
    return {
      there: !!el,
      text: el?.textContent ?? '',
      status: w && w.dataset.kind === 'part' && w.dataset.shown === 'true' ? w.textContent ?? '' : '',
    };
  }, part);

/** Polls `loading` for `ms` and gives every reading with its time (ms after the start). */
async function watch(page, part, ms) {
  const seen = [];
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const at = Date.now() - t0;
    seen.push({ at, ...(await loading(page, part)) });
    await page.waitForTimeout(25);
  }
  return seen;
}

export async function areaParts(browser, base, flags, h) {
  const { ok, openPage, waitSummary } = h;
  console.log('\n=== area parts');

  // ── Slowed: the waits show ──
  {
    const o = await openPage(browser, base, {}, '?inlSlowParts=1500');
    const { page } = o;
    await page.click('[data-testid=inl-start-example]');
    await waitSummary(page, { logs: 2, chip: false });
    // H2a: the headline strip's own part (slowed too) is there first, so its wait is not on the status line.
    await page.waitForFunction(() => document.querySelector('[data-testid=inl-headline]'), null, { timeout: 20000 }).catch(() => {});
    ok(await chartTab(page, 'runs'), 'parts: Runs is offered on the example');
    const seen = await watch(page, 'more', 700);
    const early = seen.filter((s) => s.at < 120);
    const later = seen.filter((s) => s.at >= 350);
    ok(early.length > 0 && early.every((s) => s.there && s.text === '' && s.status === ''), 'parts: under 150 ms the chart\'s place shows nothing and the status line no wait', JSON.stringify(early.slice(0, 3)));
    ok(later.length > 0 && later.every((s) => s.text === 'Loading the chart…' && /^Loading the chart…/.test(s.status)), 'parts: then "Loading the chart…" in its place and on the status line', JSON.stringify(later.slice(0, 2)));
    const r = await waitBox(page, (c) => c.kind === 'runs' && c.ink > 0, 6000);
    const after = await loading(page, 'more');
    ok(r.ok && !after.there && after.status === '', 'parts: the Runs chart is drawn once its part is there, and both waits are gone', JSON.stringify({ kind: r.c?.kind, after }));

    // The dock's tables.
    await page.click('[data-testid=inl-toggle-dock]');
    const dock = await watch(page, 'dock', 500);
    ok(dock.some((s) => s.at >= 300 && s.text === 'Loading the tables…'), 'parts: the dock says "Loading the tables…" while they load', JSON.stringify(dock.slice(-1)));
    ok(dock.every((s) => s.at >= 120 || s.text === ''), 'parts: and nothing in the dock under 150 ms', JSON.stringify(dock.slice(0, 2)));
    const tabs = await page.locator('[data-testid=inl-dock] [role=tab]').first().waitFor({ timeout: 6000 }).then(() => true, () => false);
    ok(tabs && !(await loading(page, 'dock')).there, 'parts: then the dock shows its tables');

    // An Inspector stage section (Steps), opened.
    await page.click('[data-testid=inl-inspector] details[data-section=steps] > summary');
    const setup = await watch(page, 'setup', 500);
    ok(setup.some((s) => s.at >= 300 && s.text === 'Loading the settings…'), 'parts: the Steps section says "Loading the settings…" while it loads', JSON.stringify(setup.slice(-1)));
    const fields = await page.waitForFunction(() => !document.querySelector('[data-testid=inl-part-loading][data-part=setup]') && document.querySelector('[data-testid=inl-inspector] details[data-section=steps] input, [data-testid=inl-inspector] details[data-section=steps] select'), null, { timeout: 6000 }).then(() => true, () => false);
    ok(fields, 'parts: then the Steps section shows its fields');

    // P2 (D56): the notes. The INL chart draws no notes and has no `data-notes` until a note tool is chosen; Text from
    // Notes ▾ asks for the part, the status line says "Loading the notes…" after 150 ms (nothing in the chart's place),
    // a click meanwhile places nothing and the tool stays chosen; once the part is there a click places the text box.
    ok(await chartTab(page, 'inl'), 'parts: back to the INL chart');
    const chart = page.locator('[data-testid=inl-chart]');
    await chart.waitFor({ timeout: 6000 }).catch(() => {});
    const before = await chart.getAttribute('data-notes');
    await page.click('[data-testid=inl-tool-notes]');
    await page.click('[data-testid=inl-tool-t]');
    const notes = await watch(page, 'notes', 500);
    const nEarly = notes.filter((s) => s.at < 120);
    ok(before === null && nEarly.length > 0 && nEarly.every((s) => !s.there && s.status === ''), 'parts: no note code before a note tool is chosen, and no wait under 150 ms', JSON.stringify({ before, early: nEarly.slice(0, 2) }));
    ok(notes.some((s) => s.at >= 300 && /^Loading the notes…/.test(s.status)) && notes.every((s) => !s.there), 'parts: then "Loading the notes…" on the status line (none in the chart box)', JSON.stringify(notes.slice(-1)));
    const box = await chart.boundingBox();
    const pt = box ? { x: box.x + box.width * 0.4, y: box.y + box.height * 0.35 } : null;
    if (pt) await page.mouse.click(pt.x, pt.y);
    const held = { editor: await page.locator('[data-testid=inl-ann-input]').count(), tool: await page.locator('[data-testid=inl-view-tools]').getAttribute('data-tool') };
    ok(!!pt && held.editor === 0 && held.tool === 'text', 'parts: a click while the notes load places nothing and the Text tool stays chosen', JSON.stringify(held));
    const drawn = await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.notes !== undefined, null, { timeout: 6000 }).then(() => true, () => false);
    const gone = await loading(page, 'notes');
    ok(drawn && gone.status === '', 'parts: once the notes are there the chart carries data-notes and the wait is gone', JSON.stringify(gone));
    if (pt) await page.mouse.click(pt.x, pt.y);
    const input = page.locator('[data-testid=inl-ann-input]');
    const placed = await input.waitFor({ timeout: 3000 }).then(() => true, () => false);
    if (placed) {
      await input.fill('slow note');
      await input.press('Enter');
    }
    const kept = await page.waitForFunction(() => {
      const d = document.querySelector('[data-testid=inl-chart]')?.dataset.notes;
      return !!d && JSON.parse(d).notes.some((n) => n.text === 'slow note');
    }, null, { timeout: 3000 }).then(() => true, () => false);
    ok(placed && kept, 'parts: the first click after the part arrives places the text box with the tool still chosen');
    ok(o.rec.errors.length === 0, 'parts: no page errors (slowed)', o.rec.errors.join(' | '));
    await o.context.close();
  }

  // ── Not slowed: fetched while the files are read, so a first opening waits for nothing ──
  {
    const o = await openPage(browser, base);
    const { page } = o;
    await page.click('[data-testid=inl-start-example]');
    await waitSummary(page, { logs: 2, chip: false });
    // The parts are fetched when the page is idle after the files are opened (at most 3 s).
    await page.waitForTimeout(800);
    ok(await chartTab(page, 'runs'), 'parts: Runs is offered (not slowed)');
    const seen = await watch(page, 'more', 400);
    const r = await waitBox(page, (c) => c.kind === 'runs' && c.ink > 0, 6000);
    ok(r.ok && seen.every((s) => s.text === '' && s.status === ''), 'parts: Runs opens with no wait shown (its part was fetched while the files were read)', JSON.stringify(seen.slice(0, 3)));
    await page.click('[data-testid=inl-toggle-dock]');
    const dock = await watch(page, 'dock', 300);
    ok(dock.every((s) => !s.there), 'parts: the dock opens with its tables at once', JSON.stringify(dock.slice(0, 2)));
    ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'parts: no page errors and no requests elsewhere', [...o.rec.errors, ...o.rec.outside].join(' | '));
    await o.context.close();
  }
}
