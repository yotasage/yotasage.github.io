// Step K19b of docs/inl-dnl/backlog-sweep.md: area exporttab, part 8.
//   BL490: a text note and an arrow placed by a click on the preview (the Notes section's buttons arm it; the hint
//   shows; Escape cancels), a text note dragged on the preview (its x and y fields follow, one undo entry, Undo puts it
//   back), a field typed moves it (the preview's drawing changes), the notes in the Python and TikZ views, and
//   screenshots in Light and Dark at 1440 and 390 px (out/k19b-notes-{1440,390}-{light,dark}.png).
//   BL494: Copy ▾ → "Link with these figures" (the clipboard read back: `#inl=…&inlx=…`, no log name in it, its
//   length), the link opened in a fresh page with the example: once the files are open the Export tab opens with the
//   same figures (kinds, names, views, notes and the look), one undo entry; a damaged figures part is named in the note.
// Called by ui-exporttab.mjs at its end.
import { acceptPair, openAdd, closeAdd, openExport } from './ui-exporttab.mjs';
import { waitDrawn } from './ui-exporttab-c.mjs';
import { join } from 'node:path';

async function addFigure(page, key, kind) {
  await openAdd(page, key);
  const btn = page.locator(`[data-testid=inl-xt-kind][data-kind="${kind}"]`);
  if (!(await btn.count()) || (await btn.getAttribute('data-available')) === 'false') {
    await closeAdd(page);
    return false;
  }
  await btn.click();
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind === k, kind, { timeout: 10000 }).catch(() => {});
  await waitDrawn(page, 90000);
  return true;
}

async function codeText(page, mode) {
  await page.click('[data-testid=inl-xt-mode]');
  await page.click(`[data-testid=inl-xt-mode-${mode}]`);
  await page.waitForFunction(() => ['text', 'plain', 'failed'].includes(document.querySelector('[data-testid=inl-xt-code]')?.dataset.state ?? ''), null, { timeout: 60000 }).catch(() => {});
  const t = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-code-text]')?.textContent ?? '');
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-figure]');
  await waitDrawn(page);
  return t;
}

const noteState = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    const num = (id) => [...document.querySelectorAll(`[data-testid=${id}]`)].map((e) => Number(e.value));
    return {
      n: Number(c?.dataset.notes ?? -1),
      placing: c?.dataset.placing ?? '',
      sig: c?.dataset.sig ?? '',
      hint: !!document.querySelector('[data-testid=inl-xt-place-hint]'),
      rows: [...document.querySelectorAll('div[data-testid=inl-xt-note]')].map((r) => r.dataset.kind),
      x: num('inl-xt-note-x'),
      y: num('inl-xt-note-y'),
      x2: num('inl-xt-note-x2'),
      undo: document.querySelector('[data-testid=inl-xt-undo]')?.dataset.label ?? '',
      state: document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state ?? '',
    };
  });

/** The canvas' box on screen. */
const box = (page) => page.locator('[data-testid=inl-xt-canvas]').boundingBox();

async function settle(page, sig) {
  await page.waitForFunction((s) => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    return c?.dataset.sig !== s && document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn';
  }, sig, { timeout: 15000, polling: 50 }).catch(() => {});
}

export async function exportK19bChecks(browser, base, h) {
  const { openPage, waitSummary, OUT } = h;
  const ok = (cond, what, detail = '') => {
    h.ok(cond, what, detail);
    return !!cond;
  };
  console.log('  -- K19b: notes placed and dragged on the preview, the figures in a link');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await acceptPair(page, waitSummary);
  await openExport(page);
  const added = await addFigure(page, 'dac:log:A', 'inl');
  await page.click('[data-testid=inl-xt-tab-figure]');

  // ── BL490: place a text note ──
  let s0 = await noteState(page);
  await page.click('[data-testid=inl-xt-note-place]');
  const armed = await noteState(page);
  ok(added && armed.placing === 'textbox' && armed.hint && armed.n === 0, 'K19b (BL490): "Place a text note" arms the preview, its hint shows', JSON.stringify({ placing: armed.placing, hint: armed.hint, n: armed.n }));
  await page.keyboard.press('Escape');
  const off = await noteState(page);
  ok(off.placing === '' && !off.hint && off.n === 0, 'K19b (BL490): Escape cancels the placing, no note added', JSON.stringify({ placing: off.placing, n: off.n }));
  await page.click('[data-testid=inl-xt-note-place]');
  let b = await box(page);
  const px = b.x + b.width * 0.35;
  const py = b.y + b.height * 0.4;
  await page.mouse.click(px, py);
  await settle(page, s0.sig);
  const placed = await noteState(page);
  ok(placed.n === 1 && placed.rows.join() === 'textbox' && placed.placing === '' && placed.x.length === 1 && Number.isFinite(placed.x[0]) && /note/i.test(placed.undo), 'K19b (BL490): a click on the plot places a text note there, its fields show its x and y, one undo entry', JSON.stringify({ n: placed.n, x: placed.x, y: placed.y, undo: placed.undo }));

  // ── drag it ──
  await page.mouse.move(px + 12, py);
  const cursor = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=inl-xt-canvas]')).cursor);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(px + 12 + i * 15, py + i * 6);
  await page.mouse.up();
  await settle(page, placed.sig);
  const dragged = await noteState(page);
  ok(cursor === 'move' && dragged.n === 1 && dragged.x[0] > placed.x[0] && dragged.y[0] < placed.y[0] && /move/i.test(dragged.undo), 'K19b (BL490): the note dragged right and down on the preview: x grows, y falls in its fields, "Move a note" to undo', JSON.stringify({ cursor, before: [placed.x[0], placed.y[0]], after: [dragged.x[0], dragged.y[0]], undo: dragged.undo }));
  await page.click('[data-testid=inl-xt-undo]');
  await settle(page, dragged.sig);
  const undone = await noteState(page);
  ok(Math.abs(undone.x[0] - placed.x[0]) < 1e-9 && Math.abs(undone.y[0] - placed.y[0]) < 1e-9, 'K19b (BL490): Undo puts the dragged note back where it was placed (the drag was one entry)', JSON.stringify({ x: undone.x, y: undone.y }));

  // ── the keyboard's way: a field typed ──
  const xf = page.locator('[data-testid=inl-xt-note-x]').first();
  await xf.fill(String(Math.round(placed.x[0] + 5)));
  await xf.press('Enter');
  await settle(page, undone.sig);
  const typed = await noteState(page);
  ok(typed.x[0] === Math.round(placed.x[0] + 5) && typed.sig !== undone.sig, 'K19b (BL490): x typed in the note\'s field moves it on the preview', JSON.stringify({ x: typed.x, sig: [undone.sig, typed.sig] }));

  // ── an arrow ──
  await page.click('[data-testid=inl-xt-note-place-arrow]');
  b = await box(page);
  await page.mouse.click(b.x + b.width * 0.6, b.y + b.height * 0.55);
  await settle(page, typed.sig);
  const arrow = await noteState(page);
  ok(arrow.n === 2 && arrow.rows.join() === 'textbox,arrow' && arrow.x2.length === 1, 'K19b (BL490): "Place an arrow" and a click give an arrow with tip and tail fields', JSON.stringify({ rows: arrow.rows, x: arrow.x, x2: arrow.x2 }));

  // ── in the files ──
  const pyText = await codeText(page, 'python');
  const tz = await codeText(page, 'tikz');
  ok(/annotate\(|\.text\(/.test(pyText) && (pyText.match(/Note|Merknad|Text|Tekst/g) ?? []).length > 0 && tz.includes('->'), 'K19b (BL490): the placed text and arrow reach the Python and TikZ files', `py ${pyText.length} chars, tikz ${tz.length} chars`);
  await page.screenshot({ path: join(OUT, 'k19b-notes-1440-light.png') });

  // ── BL494: the figures in a link ──
  await addFigure(page, 'dac:log:B', 'dnl');
  await addFigure(page, 'dac:pair', 'inl-dnl');
  const before = await page.evaluate(() => {
    const r = document.querySelector('[data-testid=inl-xt]');
    return { figures: Number(r?.dataset.figures), names: [...document.querySelectorAll('[data-testid=inl-xt-name]')].map((n) => n.textContent?.trim()), kinds: [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((n) => n.dataset.kind) };
  });
  await page.click('[data-testid=inl-xt-copy]');
  await page.click('[data-testid=inl-xt-copy-link]');
  await page.waitForFunction(() => /copied|failed|refused/.test(document.querySelector('[data-testid=inl-xt-out]')?.dataset.out ?? ''), null, { timeout: 20000 }).catch(() => {});
  const out = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-out]')?.dataset.out ?? '');
  const link = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  const hash = link.slice(link.indexOf('#'));
  const part = /[#&]inlx=([^&]*)/.exec(hash)?.[1] ?? '';
  ok(out === 'copied' && /#inl=[^&]+&inlx=z/.test(hash) && part.length > 0 && !/A\.csv|B\.csv/i.test(decodeURIComponent(link)), 'K19b (BL494): Copy ▾ → "Link with these figures" copies the settings link with the figures deflated after it, naming no log', `${out}; ${before.figures} figures; inlx ${part.length} chars; link ${link.length} chars`);
  await o.context.close();

  // The link opened afresh: the same figures once the example's files are open; the tab opens by itself.
  const r = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, hash);
  const p2 = r.page;
  await p2.click('[data-testid=inl-start-example]');
  await waitSummary(p2, { logs: 2 });
  // The tab opens by itself once the files are open; the pair's figure waits until the pair is accepted.
  await p2.waitForSelector('[data-testid=inl-export-view] [data-testid=inl-xt]', { timeout: 30000 }).catch(() => {});
  const early = await p2.evaluate(() => ({ tab: !!document.querySelector('[data-testid=inl-export-view]'), figures: Number(document.querySelector('[data-testid=inl-xt]')?.dataset.figures), note: document.querySelector('p[data-testid=inl-xt-note]')?.textContent ?? '' }));
  ok(early.tab && early.figures === before.figures - 1 && /link/.test(early.note), 'K19b (BL494): the link opened afresh with the example: the Export tab opens by itself with the logs\' figures, the pair\'s waiting', JSON.stringify(early));
  await acceptPair(p2, waitSummary);
  await openExport(p2);
  await p2.waitForFunction((n) => Number(document.querySelector('[data-testid=inl-xt]')?.dataset.figures) === n, before.figures, { timeout: 30000 }).catch(() => {});
  await waitDrawn(p2);
  const after = await p2.evaluate(() => {
    const root = document.querySelector('[data-testid=inl-xt]');
    return {
      figures: Number(root?.dataset.figures),
      names: [...document.querySelectorAll('[data-testid=inl-xt-name]')].map((n) => n.textContent?.trim()),
      kinds: [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((n) => n.dataset.kind),
      note: document.querySelector('p[data-testid=inl-xt-note]')?.textContent ?? '',
      undo: document.querySelector('[data-testid=inl-xt-undo]')?.dataset.label ?? '',
      tab: !!document.querySelector('[data-testid=inl-export-view]'),
    };
  });
  ok(after.tab && after.figures === before.figures && after.kinds.join() === before.kinds.join() && after.names.join('|') === before.names.join('|'), 'K19b (BL494): the pair accepted, its figure joins: the same figures as copied (kinds, names, order)', JSON.stringify({ before: before.kinds, after: after.kinds, names: after.names }));
  await p2.click('[data-testid=inl-xt-name] >> nth=0');
  await waitDrawn(p2);
  await p2.click('[data-testid=inl-xt-tab-figure]');
  const n2 = await noteState(p2);
  ok(n2.rows.join() === 'textbox,arrow' && Math.abs(n2.x[0] - typed.x[0]) < 1e-6 && /link/i.test(after.undo), 'K19b (BL494): the first figure keeps its notes where they were placed; one undo entry "Figures from the link"', JSON.stringify({ rows: n2.rows, x: n2.x, undo: after.undo }));
  await r.context.close();
  const bad = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '#inlx=zAAAA');
  await bad.page.click('[data-testid=inl-start-example]');
  await waitSummary(bad.page, { logs: 2 });
  await openExport(bad.page);
  await bad.page.waitForFunction(() => /link|lenk/i.test(document.querySelector('p[data-testid=inl-xt-note]')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
  const badNote = await bad.page.evaluate(() => document.querySelector('p[data-testid=inl-xt-note]')?.textContent ?? '');
  ok(/could not be read|kunne ikke leses/.test(badNote), 'K19b (BL494): a damaged figures part is named in the tab\'s note, nothing thrown', badNote.slice(0, 120));
  await bad.context.close();

  // ── screenshots: Light and Dark, 1440 and 390 px, a note armed and placed ──
  for (const [w, hgt] of [[1440, 900], [390, 844]]) {
    for (const scheme of ['light', 'dark']) {
      if (w === 1440 && scheme === 'light') continue;
      const phone = w < 600;
      const sh = await openPage(browser, base, { viewport: { width: w, height: hgt }, colorScheme: scheme, deviceScaleFactor: phone ? 1 : 0.7, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const q = sh.page;
      await q.click('[data-testid=inl-start-example]');
      await waitSummary(q, { logs: 2 });
      await openExport(q);
      await addFigure(q, 'dac:log:A', 'inl');
      await q.evaluate(() => document.querySelector('[data-testid=inl-xt-tab-figure]')?.click());
      await q.evaluate(() => document.querySelector('[data-testid=inl-xt-note-place]')?.click());
      const cb = await box(q);
      const st = await noteState(q);
      if (phone) await q.touchscreen.tap(cb.x + cb.width * 0.3, cb.y + cb.height * 0.4);
      else await q.mouse.click(cb.x + cb.width * 0.3, cb.y + cb.height * 0.4);
      await settle(q, st.sig);
      const ns = await noteState(q);
      ok(ns.n === 1, `K19b (BL490): at ${w} px (${scheme}) a note is placed by ${phone ? 'a tap' : 'a click'}`, `${ns.n} note`);
      await q.evaluate(() => document.querySelector('[data-testid=inl-xt-note-place-arrow]')?.click());
      await q.waitForTimeout(150);
      await q.screenshot({ path: join(OUT, `k19b-notes-${w}-${scheme}.png`) });
      await sh.context.close();
    }
  }
  console.log('  shots: out/k19b-notes-{1440,390}-{light,dark}.png');
}
