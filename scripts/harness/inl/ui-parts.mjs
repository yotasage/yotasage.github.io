// Area `parts` of npm run ui (step V6d of docs/inl-dnl/milestones-2.md): the parts of the page loaded on first use
// (components/Inl/lazyPart.tsx). With `?inlSlowParts=1500` (each part's load delayed 1.5 s, no prefetch) on the
// example: a More ▾ chart (Runs) shows nothing in its place for the first 150 ms, then "Loading the chart…" there and
// on the status line (`inl-wait` with kind `part`), and the chart once the part is there, with neither wait left; the
// dock's tables and an Inspector stage section show their wait the same way and then their content. Without the delay
// the parts are fetched while the first files are read: opening Runs, the dock and the Steps section afterwards shows no
// wait at all. P2: the notes' part (`notes`, status line only) is asked for when Text is chosen from Notes ▾; a click
// while it loads places nothing, the tool stays chosen and the first click after it arrives places the text box. B-JS
// itself is area bjs (check-bjs.mjs, run by ui.mjs after its build). Called by ui.mjs with its helpers.
// P6c-1: the Export menu's items (part `exportMenu`) show their wait in the open menu, then take the focus; a look kept
// from an earlier visit (DNL's bars at 40 % opacity) is drawn in its colour alone while the part `lookDraw` loads, with
// "Loading the trace looks…" on the status line, and in its look once it is there.
// W5b: the Traces tab's rows (part `traces`) show their wait in the tab and on the status line, then the rows.
import { chartTab } from './ui-strip.mjs';
import { waitBox } from './ui-compare.mjs';
import { showInspector, toggleSel } from './ui-insp.mjs';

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

/** W4b-2: the page's scripts fetched so far (their count) and those whose text holds `needle`. */
const scriptsWith = (page, needle) =>
  page.evaluate(async (needle) => {
    const urls = [...new Set(performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /\.js(\?|$)/.test(u)))];
    const hits = [];
    for (const u of urls) if ((await (await fetch(u)).text()).includes(needle)) hits.push(u.split('/').pop());
    return { n: urls.length, hits };
  }, needle);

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

    // W4b-2 (D64): the part `inspector`. Not loaded with the page (no script it fetched holds the Inspector's code), nor
    // while Results shows; a press on a log's name asks for it at once: the Inspector tab shows its wait in its place
    // (nothing under 150 ms, then "Loading the Inspector…" there and on the status line), then the log's Inspector.
    const NEEDLE = 'inl-inspector-dot';
    const pre = await scriptsWith(page, NEEDLE);
    const preDom = await page.evaluate(() => ({ tab: document.querySelector('[data-testid=inl-results]')?.dataset.tab ?? null, insp: !!document.querySelector('[data-testid=inl-inspector]') }));
    ok(pre.n > 0 && pre.hits.length === 0 && preDom.tab === 'results' && !preDom.insp, "parts: the Inspector's code is not in the first load (none of the page's scripts holds it while Results shows)", JSON.stringify({ ...pre, ...preDom }));
    const t0 = Date.now();
    await page.locator('[data-testid=inl-log-name]').first().click();
    const insp = await watch(page, 'inspector', 700);
    const iEarly = insp.filter((s) => s.at < 120);
    const iLater = insp.filter((s) => s.at >= 350);
    const inTab = await page.evaluate(() => !!document.querySelector('#inl-right-panel-inspector:not([hidden]) [data-testid=inl-part-loading][data-part=inspector]'));
    ok(iEarly.length > 0 && iEarly.every((s) => s.there && s.text === '' && s.status === ''), "parts: a row's press shows the Inspector tab with nothing in its place under 150 ms", JSON.stringify(iEarly.slice(0, 2)));
    ok(inTab && iLater.length > 0 && iLater.every((s) => s.text === 'Loading the Inspector…' && /^Loading the Inspector…/.test(s.status)), 'parts: then "Loading the Inspector…" in the Inspector tab and on the status line', JSON.stringify({ inTab, last: iLater.slice(-1) }));
    const came = await page.waitForFunction(() => document.querySelector('[data-testid=inl-inspector]')?.dataset.target === 'log', null, { timeout: 6000 }).then(() => Date.now() - t0, () => null);
    const iGone = await loading(page, 'inspector');
    const post = await scriptsWith(page, NEEDLE);
    ok(came !== null && came < 1500 + 1500 && !iGone.there && post.hits.length > 0, "parts: the part was asked for at once on the press: the log's Inspector within the slowed load (1.5 s) and its wait gone", JSON.stringify({ ms: came, iGone, hits: post.hits }));

    // An Inspector stage section (Steps), opened.
    await showInspector(page);
    await page.click(toggleSel('steps'));
    const setup = await watch(page, 'setup', 500);
    ok(setup.some((s) => s.at >= 300 && s.text === 'Loading the settings…'), 'parts: the Steps section says "Loading the settings…" while it loads', JSON.stringify(setup.slice(-1)));
    const fields = await page.waitForFunction(() => !document.querySelector('[data-testid=inl-part-loading][data-part=setup]') && document.querySelector('[data-testid=inl-inspector] [data-testid=inl-inspector-section-steps] :is(input, select)'), null, { timeout: 6000 }).then(() => true, () => false);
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

    // P6c-1: the Export menu's items, loaded when the menu first opens; their wait in the menu, then the first item focused.
    // The new note's popover asks for the colours (part colour) first: its wait goes before the menu opens.
    await page.waitForTimeout(300);
    await page.waitForFunction(() => { const w = document.querySelector('[data-testid=inl-wait]'); return !(w && w.dataset.kind === 'part' && w.dataset.shown === 'true'); }, null, { timeout: 6000, polling: 50 }).catch(() => {});
    await page.click('[data-testid=inl-export-menu]');
    const ex = await watch(page, 'exportMenu', 600);
    const exEarly = ex.filter((s) => s.at < 120);
    const exLater = ex.filter((s) => s.at >= 350);
    ok(exEarly.length > 0 && exEarly.every((s) => s.there && s.text === '' && s.status === ''), 'parts: the Export menu shows nothing in its items\' place under 150 ms', JSON.stringify(exEarly.slice(0, 2)));
    ok(exLater.length > 0 && exLater.every((s) => s.text === 'Loading the export menu…' && /Loading the export menu…/.test(s.status)), 'parts: then "Loading the export menu…" in the menu and on the status line', JSON.stringify(exLater.slice(-1)));
    const items = await page.locator('[data-testid=inl-exp-codes-csv]').waitFor({ timeout: 6000 }).then(() => true, () => false);
    const exAfter = await page.evaluate(() => {
      const pop = document.querySelector('[data-testid=inl-export-menu-pop]');
      const r = pop?.getBoundingClientRect();
      return { focus: document.activeElement?.dataset?.testid ?? '', inside: !!r && r.left >= 0 && r.right <= window.innerWidth, n: pop?.querySelectorAll('[role=menuitem]').length ?? 0 };
    });
    const exGone = await loading(page, 'exportMenu');
    ok(items && !exGone.there && exGone.status === '' && exAfter.n >= 10 && /^inl-exp-/.test(exAfter.focus) && exAfter.inside, 'parts: then the items, the first one focused, the menu inside the window and the wait gone', JSON.stringify({ ...exAfter, exGone }));
    await page.keyboard.press('Escape');

    // P6c-2: the dialog "Figure for publication…" (part figExport): its wait on the status line only, then the dialog.
    await page.click('[data-testid=inl-chart-export]');
    await page.click('[data-testid=inl-chart-export-pub]');
    const fx = await watch(page, 'figExport', 600);
    const fxEarly = fx.filter((s) => s.at < 120);
    const fxLater = fx.filter((s) => s.at >= 350);
    ok(fxEarly.length > 0 && fxEarly.every((s) => s.status === ''), 'parts: the figure dialog shows no wait under 150 ms', JSON.stringify(fxEarly.slice(0, 2)));
    ok(fxLater.length > 0 && fxLater.every((s) => /Loading the figure dialog…/.test(s.status)), 'parts: then "Loading the figure dialog…" on the status line', JSON.stringify(fxLater.slice(-1)));
    const dlg = await page.locator('[data-testid=inl-fig]').waitFor({ timeout: 6000 }).then(() => true, () => false);
    await page.waitForFunction(() => document.querySelector('[data-testid=inl-fig]')?.contains(document.activeElement), null, { timeout: 3000 }).catch(() => {});
    const fxAfter = await page.evaluate(() => document.querySelector('[data-testid=inl-fig]')?.contains(document.activeElement) ?? false);
    const fxGone = await loading(page, 'figExport');
    ok(dlg && fxAfter && fxGone.status === '', 'parts: then the dialog with the focus inside and the wait gone', JSON.stringify({ dlg, fxAfter, fxGone }));
    await page.keyboard.press('Escape');

    // W5b (D60): the Traces tab's rows (part traces), asked for when the toolbar's Traces button opens the tab: nothing
    // in the tab under 150 ms, then "Loading the traces…" there and on the status line, then the rows, the wait gone.
    await page.click('[data-testid=inl-chart-traces]');
    const tw = await watch(page, 'traces', 600);
    const twEarly = tw.filter((s) => s.at < 120);
    const twLater = tw.filter((s) => s.at >= 350);
    ok(twEarly.length > 0 && twEarly.every((s) => s.there && s.text === '' && s.status === ''), 'parts: the Traces tab shows nothing in its rows’ place under 150 ms', JSON.stringify(twEarly.slice(0, 2)));
    ok(twLater.length > 0 && twLater.every((s) => s.text === 'Loading the traces…' && /Loading the traces…/.test(s.status)), 'parts: then "Loading the traces…" in the tab and on the status line', JSON.stringify(twLater.slice(-1)));
    const twRows = await page.locator('[data-testid=inl-left-panel-traces] [data-testid=inl-trace-row]').first().waitFor({ timeout: 6000 }).then(() => true, () => false);
    const twGone = await loading(page, 'traces');
    ok(twRows && !twGone.there && twGone.status === '', 'parts: then the trace rows, the wait gone', JSON.stringify(twGone));
    ok(o.rec.errors.length === 0, 'parts: no page errors (slowed)', o.rec.errors.join(' | '));
    await o.context.close();
  }

  // ── P6c-1: a kept look drawn once the part lookDraw is there ──
  {
    const MAGENTA = '#ff00ff';
    const o = await openPage(browser, base);
    const { page } = o;
    await page.click('[data-testid=inl-start-example]');
    await waitSummary(page, { logs: 2, chip: false });
    ok(await chartTab(page, 'dnl'), 'parts: DNL is offered');
    await page.click('[data-testid=inl-chart-traces]');
    await page.click('[data-testid=inl-trace-props-dnl]');
    const sec = '[data-testid=inl-trace-inspector]';
    await page.locator(`${sec} [data-testid=inl-look-colour]`).click({ timeout: 8000 });
    const hex = page.locator(`${sec} [role=dialog] input[type=text]`);
    await hex.waitFor({ timeout: 4000 });
    await hex.fill(MAGENTA);
    await page.keyboard.press('Escape');
    await page.fill('[data-testid=inl-look-opacity]', '40');
    await page.press('[data-testid=inl-look-opacity]', 'Tab');
    const kept = await page.waitForFunction(() => /"opacity":0\.4/.test(localStorage.getItem('inl.plots.v1') ?? ''), null, { timeout: 6000 }).then(() => true, () => false);
    ok(kept, 'parts: DNL\'s bars in #ff00ff at 40 % are kept (inl.plots.v1)');
    await chartTab(page, 'inl');
    await page.goto(page.url().split('?')[0].split('#')[0] + '?inlSlowParts=1500', { waitUntil: 'load' });
    await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
    await page.click('[data-testid=inl-start-example]');
    await waitSummary(page, { logs: 2, chip: false });
    await chartTab(page, 'dnl');
    const ink = () =>
      page.evaluate((hex) => {
        const box = document.querySelector('[data-testid=inl-chart]');
        const c = box?.querySelector('canvas');
        if (!c || !c.width) return -1;
        const L = box.dataset.legend ? JSON.parse(box.dataset.legend) : null;
        const sc = c.width / c.clientWidth;
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        let n = 0;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
          const i = (y * c.width + x) * 4;
          if (Math.abs(d[i] - want[0]) + Math.abs(d[i + 1] - want[1]) + Math.abs(d[i + 2] - want[2]) > 60) continue;
          const px = x / sc, py = y / sc;
          if (!(L && px >= L.x - 1 && px <= L.x + L.w + 1 && py >= L.y - 1 && py <= L.y + L.h + 1)) n++;
        }
        return n;
      }, MAGENTA);
    const seen = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 8000) {
      const l = await loading(page, 'lookDraw');
      seen.push({ at: Date.now() - t0, status: l.status, ink: await ink() });
      if (seen.some((s) => /Loading the trace looks…/.test(s.status)) && l.status === '') break;
      await page.waitForTimeout(60);
    }
    const during = seen.filter((s) => /Loading the trace looks…/.test(s.status));
    ok(during.length > 0 && during.every((s) => s.ink > 50), 'parts: while the looks\' drawing loads, "Loading the trace looks…" on the status line and DNL\'s bars in their kept colour', JSON.stringify(during.slice(-1)));
    let after = -1;
    for (let i = 0; i < 40; i++) {
      after = await ink();
      if (after >= 0 && after < 20) break;
      await page.waitForTimeout(100);
    }
    const gone = await loading(page, 'lookDraw');
    ok(gone.status === '' && after >= 0 && after < 20 && during.length > 0 && after < during[0].ink / 4, 'parts: then the bars at 40 % (no plain #ff00ff left) and the wait gone', JSON.stringify({ after, before: during[0]?.ink, gone }));
    ok(o.rec.errors.length === 0, 'parts: no page errors (kept look)', o.rec.errors.join(' | '));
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
    // W4b-2: the part `inspector` was fetched at idle too: the Inspector tab shows it with no wait.
    await showInspector(page);
    const iw = await watch(page, 'inspector', 300);
    const ihere = await page.locator('[data-testid=inl-inspector]').count();
    ok(ihere > 0 && iw.every((s) => !s.there && s.status === ''), 'parts: the Inspector tab shows the Inspector at once (its part fetched while the files were read)', JSON.stringify(iw.slice(0, 2)));
    ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'parts: no page errors and no requests elsewhere', [...o.rec.errors, ...o.rec.outside].join(' | '));
    await o.context.close();
  }
}
