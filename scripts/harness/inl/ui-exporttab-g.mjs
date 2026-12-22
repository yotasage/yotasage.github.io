// Area `exporttab` part 7 (step K19a of docs/inl-dnl/backlog-sweep.md):
// - BL488, INL over DNL: on the example with the pair accepted, Add figure ▾ offers "INL over DNL" for log A and the
//   pair; the preview draws it taller than a chart (its own 760 × 640 units), the Figure tab has the letters and the
//   shared code axis on and both panels (inl, dnl) in Axes; its Python file shares x and titles (a) and (b), its TikZ
//   file has both titles, its CSV both panels; saved in every format (one ZIP) the PDF and PNG keep its aspect, the
//   Python script runs and saves its own PDF and PNG; the letters off leave them out of the Python file, Undo puts
//   them back; the pair's draws too.
// - BL495, the contact sheet: Sheet in the toolbar shows every figure as a thumbnail (as many as the list), all drawn
//   within 60 s, the chosen figure marked and focused; → and End move the focus, Enter shows that figure in the
//   preview (the sheet closes, the focus back on Sheet), Escape closes without choosing; at 390 px the grid fits the
//   width and the thumbnails far from the view (it opens at the chosen one) wait until scrolled to; the wait line shows
//   while thumbnails are drawn past 150 ms.
//   Screenshots: out/exporttab-sheet-{1440,390}-{light,dark}.png and out/k19a-stack.{pdf,png} (the saved figure).
// Called by ui-exporttab.mjs at its end.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { acceptPair, closeAdd, openAdd, openExport } from './ui-exporttab.mjs';
import { download, mediaBox, pngInfo, setFormats, waitDrawn } from './ui-exporttab-c.mjs';
import { findPython, runPy } from './py-util.mjs';

const FORMATS = ['pdf', 'svg', 'png', 'jpg', 'python', 'tikz', 'csv'];

/** The chosen figure's file in a code view (`python`, `tikz`, `csv`). */
async function codeText(page, mode) {
  await page.click('[data-testid=inl-xt-mode]');
  await page.click(`[data-testid=inl-xt-mode-${mode}]`);
  await page.waitForFunction(() => ['text', 'plain', 'failed'].includes(document.querySelector('[data-testid=inl-xt-code]')?.dataset.state ?? ''), null, { timeout: 60000 }).catch(() => {});
  const t = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-code-text]')?.textContent ?? '');
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-figure]');
  return t;
}

const canvasInfo = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    return { kind: c?.dataset.kind ?? '', source: c?.dataset.source ?? '', w: Number(c?.dataset.widthPt), h: Number(c?.dataset.heightPt), sig: c?.dataset.sig ?? '' };
  });

/** Adds a figure of `kind` for the source `key` and waits for its preview. */
async function addFigure(page, key, kind) {
  await openAdd(page, key);
  const btn = page.locator(`[data-testid=inl-xt-kind][data-kind="${kind}"]`);
  const there = (await btn.count()) > 0 && (await btn.getAttribute('data-available')) !== 'false';
  if (!there) {
    await closeAdd(page);
    return false;
  }
  await btn.click();
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind === k, kind, { timeout: 10000 }).catch(() => {});
  await waitDrawn(page, 90000);
  return true;
}

const sheetState = (page) =>
  page.evaluate(() => {
    const ts = [...document.querySelectorAll('[data-testid=inl-xt-thumb]')];
    const a = document.activeElement;
    return {
      open: !!document.querySelector('[data-testid=inl-xt-sheet-view]'),
      n: ts.length,
      states: ts.map((t) => t.dataset.state),
      current: ts.findIndex((t) => t.getAttribute('aria-current') === 'true'),
      focus: ts.indexOf(a),
      focusId: a?.dataset?.testid ?? '',
      ids: ts.map((t) => t.dataset.id),
      kinds: ts.map((t) => t.dataset.kind),
      tabStops: ts.filter((t) => t.tabIndex === 0).length,
      figures: Number(document.querySelector('[data-testid=inl-xt]')?.dataset.figures),
    };
  });

/** Waits until no thumbnail in view waits (or `ms`); returns ms taken and whether the wait line showed. */
async function sheetDrawn(page, ms = 60000) {
  const t0 = Date.now();
  let line = false;
  let status = false;
  for (;;) {
    const s = await page.evaluate(() => {
      const room = document.querySelector('[data-sheet-room]');
      const r = room?.getBoundingClientRect();
      const inView = [...document.querySelectorAll('[data-testid=inl-xt-thumb]')].filter((t) => {
        const b = t.getBoundingClientRect();
        return r && b.bottom > r.top && b.top < r.bottom;
      });
      const w = document.querySelector('[data-testid=inl-wait]');
      return { waiting: inView.filter((t) => t.dataset.state === 'waiting').length, line: !!document.querySelector('[data-testid=inl-xt-sheet-wait] progress'), status: w?.dataset.kind === 'sheet' };
    });
    line ||= s.line;
    status ||= s.status;
    if (!s.waiting || Date.now() - t0 > ms) return { ms: Date.now() - t0, line, status, waiting: s.waiting };
    await page.waitForTimeout(40);
  }
}

export async function exportK19aChecks(browser, base, h) {
  const { openPage, waitSummary, OUT } = h;
  const ok = (cond, what, detail = '') => {
    h.ok(cond, what, detail);
    return !!cond;
  };
  console.log('  -- K19a: INL over DNL as one figure, the contact sheet');
  const python = findPython();
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await acceptPair(page, waitSummary);
  await openExport(page);

  // ── BL488 ──
  await openAdd(page, 'dac:log:A');
  const offered = await page.evaluate(() => {
    const b = document.querySelector('[data-testid=inl-xt-kind][data-kind="inl-dnl"]');
    return b ? { text: b.textContent?.trim() ?? '', available: b.dataset.available } : null;
  });
  await closeAdd(page);
  ok(offered?.available === 'true' && /INL over DNL/.test(offered.text), 'K19a (BL488): Add figure ▾ offers "INL over DNL" for log A', JSON.stringify(offered));
  const added = await addFigure(page, 'dac:log:A', 'inl-dnl');
  const c = await canvasInfo(page);
  const state = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state ?? '');
  ok(added && state === 'drawn' && c.kind === 'inl-dnl' && c.h / c.w > 0.75, 'K19a (BL488): the preview draws INL over DNL, taller than one chart', `${state} ${c.kind} ${c.w} × ${c.h} pt`);
  await page.click('[data-testid=inl-xt-tab-figure]');
  const fields = await page.evaluate(() => ({
    letters: document.querySelector('[data-testid=inl-xt-f-letters]')?.checked ?? null,
    sharex: document.querySelector('[data-testid=inl-xt-f-sharex]')?.checked ?? null,
    panels: [...document.querySelectorAll('[data-testid=inl-xt-f-panel]')].map((p) => p.dataset.panel),
  }));
  ok(fields.letters === true && fields.sharex === true && fields.panels.join() === 'inl,dnl', 'K19a (BL488): the Figure tab has the letters and the shared code axis on, and the panels inl and dnl', JSON.stringify(fields));
  const py = await codeText(page, 'python');
  ok(/sharex=True/.test(py) && /set_title\("\(a\)"/.test(py) && /set_title\("\(b\)"/.test(py), 'K19a (BL488): the Python file shares x and titles (a) and (b)', `${py.length} chars; sharex ${/sharex=True/.test(py)}`);
  const tz = await codeText(page, 'tikz');
  ok(tz.includes('title={(a)}') && tz.includes('title={(b)}'), 'K19a (BL488): the TikZ file has the titles (a) and (b)', `${tz.length} chars`);
  const csv = await codeText(page, 'csv');
  const csvPanels = [...new Set(csv.split(/\r?\n/).slice(1).map((l) => l.split(',').pop()).filter(Boolean))];
  ok(csvPanels.some((p) => /INL/.test(p)) && csvPanels.some((p) => /DNL/.test(p)), 'K19a (BL488): the CSV holds both panels\' data (long form, a panel column)', `${csv.split('\n')[0]}; panels ${csvPanels.join(' | ')}`);

  // Saved in every format: one ZIP.
  await setFormats(page, FORMATS);
  const z = await download(page, () => page.click('[data-testid=inl-xt-save]'));
  let names = [];
  let files = {};
  if (z) {
    try {
      files = unzipSync(new Uint8Array(z.bytes));
      names = Object.keys(files);
    } catch {
      /* reported below */
    }
  }
  const find = (re) => names.find((n) => re.test(n));
  const want = [/\.pdf$/, /\.svg$/, /\.png$/, /\.jpg$/, /_matplotlib\.py$/, /\.tex$/, /\.csv$/];
  ok(want.every((re) => find(re)), 'K19a (BL488): Save gives the figure in every format (PDF, SVG, PNG, JPG, Python, TikZ, CSV)', names.join(', '));
  const pdf = find(/\.pdf$/);
  const png = find(/\.png$/);
  if (pdf && png) {
    const mb = mediaBox(Buffer.from(files[pdf]));
    const pi = pngInfo(Buffer.from(files[png]));
    writeFileSync(join(OUT, 'k19a-stack.pdf'), files[pdf]);
    writeFileSync(join(OUT, 'k19a-stack.png'), files[png]);
    const ra = mb ? mb.h / mb.w : NaN;
    ok(Math.abs(mb?.w - c.w) < 0.5 && Math.abs(ra - c.h / c.w) < 0.01 && pi && Math.abs(pi.h / pi.w - ra) < 0.01, 'K19a (BL488): the PDF and PNG keep the preview\'s page', `PDF ${mb?.w} × ${mb?.h} pt, PNG ${pi?.w} × ${pi?.h}, preview ${c.w} × ${c.h}`);
  }
  const pyName = find(/_matplotlib\.py$/);
  if (python && pyName) {
    const dir = join(OUT, 'k19a-py');
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const n of names) if (/_matplotlib(\.py|_data\.csv)$/.test(n)) writeFileSync(join(dir, n.split('/').pop()), files[n]);
    const stem = pyName.split('/').pop().replace(/\.py$/, '');
    const r = await runPy(python, join(dir, `${stem}.py`), dir, { INL_PY_CHECK: '1' }, 120000);
    ok(r.code === 0 && existsSync(join(dir, `${stem}.pdf`)) && existsSync(join(dir, `${stem}.png`)), 'K19a (BL488): the saved Python script runs and saves its PDF and PNG', `${r.code} ${r.err.trim().split('\n').slice(-2).join(' | ')}`);
  }
  await setFormats(page, ['pdf']);
  // The letters off: none in the Python file; Undo puts them back.
  await page.click('[data-testid=inl-xt-tab-figure]');
  await page.click('[data-testid=inl-xt-f-letters]');
  const noLetters = await codeText(page, 'python');
  await page.click('[data-testid=inl-xt-undo]');
  const back = await codeText(page, 'python');
  ok(!/set_title\("\(a\)"/.test(noLetters) && /set_title\("\(a\)"/.test(back), 'K19a (BL488): the letters off leave (a) and (b) out of the Python file, Undo puts them back', `${/\(a\)/.test(noLetters)} → ${/\(a\)/.test(back)}`);
  const pairAdded = await addFigure(page, 'dac:pair', 'inl-dnl');
  // (The same kind as the figure before it, whose drawing stays until the new one is ready.)
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.source === 'pair', null, { timeout: 30000 }).catch(() => {});
  const pc = await canvasInfo(page);
  ok(pairAdded && pc.kind === 'inl-dnl' && pc.source === 'pair', 'K19a (BL488): the pair\'s INL over DNL draws too', JSON.stringify(pc));

  // ── BL495 ──
  await addFigure(page, 'dac:log:B', 'dnl');
  await addFigure(page, 'sweep:sweep', 'sweep');
  await addFigure(page, 'dac:log:A', 'runs');
  const before = await page.evaluate(() => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind ?? '');
  // The CPU 20 times slower, so the thumbnails take longer than 150 ms: the sheet's line and the status line show it.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
  await page.click('[data-testid=inl-xt-sheet]');
  await page.waitForSelector('[data-testid=inl-xt-sheet-view]', { timeout: 10000 }).catch(() => {});
  const drawn = await sheetDrawn(page, 120000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const gone = await page.waitForFunction(() => !document.querySelector('[data-testid=inl-xt-sheet-wait]') && document.querySelector('[data-testid=inl-wait]')?.dataset.kind !== 'sheet', null, { timeout: 10000 }).then(() => true, () => false);
  ok(drawn.line && drawn.status && gone, 'K19a (BL495): drawing the thumbnails past 150 ms shows "Drawing the thumbnails: n of m" with a bar and the status line\'s wait, both gone when done', JSON.stringify({ ...drawn, gone }));
  let s = await sheetState(page);
  ok(s.open && s.n === s.figures && s.n >= 5 && s.states.every((x) => x === 'drawn'), 'K19a (BL495): Sheet shows every figure of the list as a thumbnail, all drawn', `${s.n} of ${s.figures}: ${s.states.join(' ')} in ${drawn.ms} ms at a 20 times slower CPU`);
  ok(s.current === s.n - 1 && s.focus === s.current && s.tabStops === 1, 'K19a (BL495): the chosen figure is marked and focused, the grid one Tab stop', JSON.stringify({ current: s.current, focus: s.focus, stops: s.tabStops }));
  const preview = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-preview]')?.hidden ?? null);
  ok(preview === true, 'K19a (BL495): the sheet stands in the preview\'s place');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  s = await sheetState(page);
  const target = s.focus;
  ok(target === 1, 'K19a (BL495): Home and → move the focus', `focus ${s.focus}`);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('[data-testid=inl-xt-sheet-view]'), null, { timeout: 5000 }).catch(() => {});
  await waitDrawn(page, 60000);
  const after = await page.evaluate(() => ({ kind: document.querySelector('[data-testid=inl-xt]')?.dataset.selKind ?? '', focus: document.activeElement?.dataset?.testid ?? '', pressed: document.querySelector('[data-testid=inl-xt-sheet]')?.getAttribute('aria-pressed') }));
  ok(after.kind === s.kinds[1] && after.focus === 'inl-xt-sheet' && after.pressed === 'false', 'K19a (BL495): Enter shows that figure in the preview, the focus back on Sheet', `${before} → ${after.kind} (${s.kinds[1]}), focus ${after.focus}`);
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid=inl-xt-sheet-view]', { timeout: 5000 }).catch(() => {});
  await page.keyboard.press('End');
  await page.keyboard.press('Escape');
  const esc = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=inl-xt-sheet-view]'), kind: document.querySelector('[data-testid=inl-xt]')?.dataset.selKind ?? '' }));
  ok(!esc.open && esc.kind === after.kind, 'K19a (BL495): Escape closes the sheet without choosing', JSON.stringify(esc));
  ok(o.rec.errors.length === 0, 'K19a: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // Phone and the two schemes: the sheet's screenshots; at 390 px the grid fits and the lower thumbnails wait.
  for (const [w, hgt] of [[1440, 900], [390, 844]]) {
    for (const scheme of ['light', 'dark']) {
      const phone = w < 768;
      const sh = await openPage(browser, base, { viewport: { width: w, height: hgt }, colorScheme: scheme, deviceScaleFactor: phone ? 1 : 0.7, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const p = sh.page;
      await p.click('[data-testid=inl-start-example]').catch(async () => {
        await p.click('[data-testid=inl-file-menu]');
        await p.click('[data-testid=inl-menu-example]');
      });
      await waitSummary(p, { logs: 2 });
      await acceptPair(p, waitSummary);
      await openExport(p);
      // On the phone many figures (two columns, the lower ones far below the sheet's view), at 1440 px a few.
      const list = [['dac:log:A', 'inl-dnl'], ['dac:log:A', 'inl'], ['dac:log:A', 'dnl'], ['dac:log:B', 'inl'], ['dac:pair', 'inl-dnl'], ['dac:pair', 'pair'], ['dac:log:A', 'runs'], ['dac:log:B', 'hist']];
      if (phone) for (const src of ['dac:log:A', 'dac:log:B', 'dac:pair']) for (const kind of ['transfer', 'inl', 'dnl', 'hist', 'inl-dnl', 'runs', 'updown', 'noise']) if (!list.some(([a, b]) => a === src && b === kind)) list.push([src, kind]);
      for (const [key, kind] of list) await addFigure(p, key, kind);
      await p.click('[data-testid=inl-xt-sheet]');
      await p.waitForSelector('[data-testid=inl-xt-sheet-view]', { timeout: 10000 }).catch(() => {});
      const d = await sheetDrawn(p);
      if (phone) {
        const lay = await p.evaluate(() => {
          const ts = [...document.querySelectorAll('[data-testid=inl-xt-thumb]')];
          const room = document.querySelector('[data-sheet-room]').getBoundingClientRect();
          // Far from the sheet's view (it opens scrolled to the chosen, last, figure): more than the 200 px margin.
          const far = ts.filter((t) => {
            const b = t.getBoundingClientRect();
            return b.top > room.bottom + 260 || b.bottom < room.top - 260;
          });
          return { sw: document.documentElement.scrollWidth, w: window.innerWidth, waiting: ts.filter((t) => t.dataset.state === 'waiting').length, far: far.length, farWaiting: far.filter((t) => t.dataset.state === 'waiting').length, n: ts.length };
        });
        ok(lay.sw <= lay.w && lay.far > 0 && lay.farWaiting === lay.far, `K19a (BL495): at 390 px (${scheme}) the sheet fits the width and the thumbnails far from its view wait to be drawn`, JSON.stringify(lay));
        await p.screenshot({ path: join(OUT, `exporttab-sheet-${w}-${scheme}.png`), fullPage: true });
        await p.evaluate(() => {
          const r = document.querySelector('[data-sheet-room]');
          r.scrollTop = 0;
        });
        const d2 = await sheetDrawn(p);
        const all = await sheetState(p);
        ok(d2.waiting === 0 && all.states[0] !== 'waiting', `K19a (BL495): at 390 px (${scheme}) scrolled to the top, those thumbnails are drawn`, `${all.states.map((x) => x[0]).join('')} in ${d2.ms} ms (the wait line ${d2.line ? 'shown' : 'not needed'})`);
      } else {
        ok(d.waiting === 0, `K19a (BL495): at 1440 px (${scheme}) the thumbnails in view are drawn`, `${d.ms} ms`);
        await p.screenshot({ path: join(OUT, `exporttab-sheet-${w}-${scheme}.png`) });
      }
      await sh.context.close();
    }
  }
  console.log('  shots: out/exporttab-sheet-{1440,390}-{light,dark}.png, out/k19a-stack.{pdf,png}');
}

