// Area `wrap` (S6d1, D310–D313): long lines. At 1440 (text 24 px, so the lab board's status line is wider than the
// terminal), 1024 and 390 px: the Wrap default by the width, the lab board's temperature in sight on a wrapped row,
// "Log this value" by a double click and by the menu on a wrapped part, a selection over the parts copying the stored
// line, find's highlight where the view counts the match's row, a bookmark, follow and the pill counting lines, the
// filter's "N lines hidden" bars in rows of their own (#11), and at 1024 the sideways scroll without wrap with the
// time column kept in place, the setting's undo and its way back to the default. Then at 390 px with wrap on, the
// fire hose: B-LATENCY and frames while following, and B-SCROLL by wheel and thumb through 1 M wrapped lines.

import { record } from './lib.mjs';
import { f1, mirrorOf, openArea, pct, shot, startFrames, stopFrames, waitFor } from './ui-lib.mjs';

const G = 'wrap';
const STATUS = /T1 (\d+\.\d\d) C$/;
const SEQ = /^(\d{10}) /;
const scrollOk = (fr) => pct(fr, 95) <= 16.7 || (pct(fr, 95) <= 17.5 && Math.max(...fr) <= 25);
const frameText = (fr) => `${fr.length} frames: p50 ${f1(pct(fr, 50))}, p95 ${f1(pct(fr, 95))}, max ${f1(Math.max(...fr))} ms`;

/**
 * The drawn rows wholly in sight matching `re` (source), each with its box, the text column's box, its text, time,
 * height in rows, and the boxes of the characters [a, b) of `sub` (the last occurrence) when given.
 */
function rowsWith(page, re, sub = null) {
  return page.evaluate(([s, u]) => {
    const rx = new RegExp(s);
    const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
    const rh = parseFloat(getComputedStyle(document.querySelector('[data-testid=serial-scroller]').parentElement).getPropertyValue('--se-rh')) || 18;
    const out = [];
    for (const r of document.querySelectorAll('[data-testid=serial-rows] > div')) {
      if (r.hidden) continue;
      const b = r.getBoundingClientRect(), x = r.children[2], text = x?.textContent ?? '';
      if (b.top < layer.top - 1 || b.bottom > layer.bottom + 1 || !rx.test(text)) continue;
      const o = { top: b.top, bottom: b.bottom, h: b.height, k: Math.round(b.height / rh), rh, text, time: r.children[0].textContent, xl: x.getBoundingClientRect().left, xt: x.getBoundingClientRect().top, cls: r.className, hid: r.dataset.hid ?? null };
      const want = u === '@value' ? (/T1 (\d+\.\d\d) C$/.exec(text)?.[1] ?? null) : u;
      if (want) {
        const at = text.lastIndexOf(want);
        if (at >= 0) {
          // the text node and offset of column c (spans cover the text in order)
          const pos = (c) => {
            let k = c;
            for (const sp of x.querySelectorAll('span')) {
              const tn = sp.firstChild, n = tn ? tn.length : 0;
              if (k <= n && tn) return [tn, k];
              k -= n;
            }
            return null;
          };
          const p0 = pos(at), p1 = pos(at + want.length);
          if (p0 && p1) {
            const rg = document.createRange();
            rg.setStart(...p0);
            rg.setEnd(...p1);
            const rr = rg.getBoundingClientRect();
            o.sub = { at, text: want, left: rr.left, right: rr.right, top: rr.top, bottom: rr.bottom, x: (rr.left + rr.right) / 2, y: (rr.top + rr.bottom) / 2 };
          }
        }
      }
      out.push(o);
    }
    return { rows: out, layer: { left: layer.left, right: layer.right, top: layer.top, bottom: layer.bottom } };
  }, [re.source, sub]);
}

/** The view's wrap geometry: the cell width and the cells a wrapped row holds. */
const geom = (page) => page.evaluate(() => {
  const vp = document.querySelector('[data-testid=serial-scroller]').parentElement;
  const ms = document.createElement('span');
  ms.textContent = 'M'.repeat(20);
  ms.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  document.querySelector('[data-testid=serial-layer]').appendChild(ms);
  const cw = ms.getBoundingClientRect().width / 20;
  ms.remove();
  const xw = parseFloat(getComputedStyle(vp).getPropertyValue('--se-xw')) || 0;
  return { cw, cols: Math.round((xw - 0.5) / cw), wrapping: window.__serial.view.wrapping };
});

const inside = (r, L) => r && r.left >= L.left - 0.5 && r.right <= L.right + 0.5 && r.top >= L.top - 0.5 && r.bottom <= L.bottom + 0.5;
const logged = (page) => page.evaluate(() => window.__serial.view.logged);

/** Closes the logger editor "Log this value" opened, and on the phone the sheet it left open over the terminal. */
async function closeEditor(page) {
  if (await page.$('[data-testid=serial-logger-editor]')) {
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);
    await waitFor(page, async () => !(await page.$('[data-testid=serial-logger-editor]')), 3000);
  }
  for (const b of await page.$$('[data-testid^=serial-sheet-close-]')) if (await b.isVisible()) await b.click().catch(() => undefined);
  await page.waitForTimeout(200);
  await page.locator('[data-testid=serial-scroller]').focus();
}

/** The last status line in sight with its temperature's box (waits for one). */
async function statusRow(page, first = false) {
  const got = await waitFor(page, async () => {
    const s = await rowsWith(page, STATUS, '@value');
    const rows = s.rows.filter((r) => r.sub);
    return rows.length ? { row: first ? rows[0] : rows[rows.length - 1], layer: s.layer, n: rows.length } : null;
  }, 8000);
  return got || { row: null, layer: null, n: 0 };
}

async function perWidth(browser, base, bundle, vp, tag) {
  const font = vp.width === 1440 ? 24 : 13;
  const { context, page } = await openArea(browser, base, G, {
    viewport: vp, bundle,
    init: `try { if (!sessionStorage.getItem('wrapInit')) { sessionStorage.setItem('wrapInit', '1'); localStorage.setItem('serial.view', JSON.stringify({ fontSize: ${font} })); } } catch {}`,
  });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=lab-board]');
    await waitFor(page, async () => (await rowsWith(page, STATUS)).rows.length >= 3, 15000);
    await page.waitForTimeout(300);

    // The default: wrapped below 768 px, else not; the toggle shows it.
    const phone = vp.width < 768;
    const g0 = await geom(page);
    const btn = page.locator('[data-testid=serial-wrap]');
    const pressed = await btn.getAttribute('aria-pressed');
    const btnSeen = await btn.isVisible();
    record(G, `${tag}: Wrap is a default by the width, shown on its toggle`, g0.wrapping === phone && pressed === String(phone) && btnSeen,
      `wrapping ${g0.wrapping}, toggle aria-pressed ${pressed}${btnSeen ? '' : ' (not in sight)'}, stored ${await page.evaluate(() => JSON.parse(localStorage.getItem('serial.view') || '{}').wrap ?? 'none')}`);
    if (!g0.wrapping) {
      await btn.click();
      await waitFor(page, async () => (await geom(page)).wrapping, 2000);
      await page.waitForTimeout(200);
    }
    let g = await geom(page);

    // The status line wraps and its temperature is in sight, where the view counts its row.
    let { row, layer } = await statusRow(page);
    const vcell = row ? row.sub.at : 0, part = row ? Math.floor(vcell / g.cols) : 0;
    const wantTop = row ? row.xt + part * row.rh : 0, wantLeft = row ? row.xl + (vcell - part * g.cols) * g.cw : 0;
    // (a text box's top is its glyphs', a little below its line's)
    const placed = !!row && Math.abs(row.sub.top - wantTop) < row.rh / 2 && Math.abs(row.sub.left - wantLeft) < 2;
    record(G, `${tag}: the lab board's status line wraps and its temperature is in sight`, !!row && row.k >= 2 && inside(row.sub, layer) && placed,
      row ? `${row.text.length} characters in ${row.k} rows of ${g.cols} cells; "${row.sub.text}" at (${Math.round(row.sub.left - layer.left)}, ${Math.round(row.sub.top - layer.top)}) px, counted at (${Math.round(wantLeft - layer.left)}, ${Math.round(wantTop - layer.top)})` : 'no status line drawn');
    await shot(page, `wrap-${tag}-lab`);

    // "Log this value" by a double click on the wrapped temperature.
    ({ row, layer } = await statusRow(page));
    if (row) {
      await page.mouse.dblclick(row.sub.x, row.sub.y);
      const shown = await waitFor(page, () => page.$eval('[data-testid=serial-log-value]', (b) => (!b.closest('[hidden]') ? b.getBoundingClientRect().toJSON() : null)), 2000);
      if (shown) await page.click('[data-testid=serial-log-value]');
      const lg = await logged(page);
      const near = shown && (Math.abs(shown.top - (row.sub.bottom + 2)) < 6 || Math.abs(shown.bottom - (row.sub.top - 2)) < 6);
      record(G, `${tag}: "Log this value" by a double click on the wrapped temperature`, !!lg && lg.text === row.text && lg.text.slice(lg.start, lg.end) === row.sub.text && !!near,
        lg ? `"${lg.text.slice(lg.start, lg.end)}" of line ${lg.line}; button ${shown ? `${Math.round(shown.top - row.sub.bottom)} px under the value` : 'not shown'}` : 'nothing logged');
      await closeEditor(page);
    } else record(G, `${tag}: "Log this value" by a double click on the wrapped temperature`, false, 'no status line');

    // ... and by the menu: a right-click on another line's wrapped part selects the word there. (The view follows
    // again after a log, S6c1: it is paused where it is first, so no new line moves the row between the look and the
    // click.)
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__serial.view.scrollToLine(window.__serial.view.topLine(), 'start'));
    await page.waitForTimeout(200);
    ({ row, layer } = await statusRow(page, true));
    if (row) {
      await page.mouse.click(row.sub.x, row.sub.y, { button: 'right' });
      await page.waitForSelector('[data-testid=serial-term-menu]', { timeout: 3000 }).catch(() => undefined);
      await page.click('[data-testid=serial-menu-log-value]').catch(() => undefined);
      const lg = await logged(page);
      record(G, `${tag}: "Log this value" from the menu on a wrapped part`, !!lg && lg.text === row.text && lg.text.slice(lg.start, lg.end) === row.sub.text,
        lg ? `"${lg.text.slice(lg.start, lg.end)}" of line ${lg.line}` : 'nothing logged');
      await closeEditor(page);
    }

    // A selection from a line's first part to its last copies the stored line, with no line break added.
    await page.keyboard.press('End');
    await page.waitForTimeout(300);
    ({ row, layer } = await statusRow(page));
    g = await geom(page);
    if (row) {
      await page.mouse.click(row.xl + 0.25 * g.cw, row.top + row.rh / 2);
      await page.keyboard.down('Shift');
      await page.mouse.click(row.xl + g.cols * g.cw - 1, row.bottom - row.rh / 2);
      await page.keyboard.up('Shift');
      const rects = (await waitFor(page, () => page.evaluate(() => {
        const h = CSS.highlights?.get([...CSS.highlights.keys()].find((k) => k.endsWith('serial-sel')) ?? 'serial-sel');
        if (!h) return 0;
        const tops = new Set();
        for (const r of h.keys()) for (const b of r.getClientRects()) if (b.width > 0) tops.add(Math.round(b.top));
        return tops.size;
      }), 1500)) || 0;
      const before = await page.evaluate(() => window.__serialCopy?.count ?? 0);
      await page.keyboard.press('Control+c');
      await waitFor(page, async () => (await page.evaluate(() => window.__serialCopy?.count ?? 0)) > before, 3000);
      const clip = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
      const want = `${row.time} ${row.text}`;
      const sel = await page.evaluate(() => JSON.stringify(window.__serial.view.copySpec('none')?.range ?? null));
      record(G, `${tag}: a selection over the wrapped rows copies the stored line`, clip === want && rects >= Math.min(2, row.k),
        clip === want ? `${clip.length} characters, no line break, highlighted on ${rects} rows` : `got ${JSON.stringify(clip.slice(0, 120))}, want ${JSON.stringify(want.slice(0, 120))}; selection ${sel}; pressed at (${Math.round(row.xl + 0.25 * g.cw)}, ${Math.round(row.top + row.rh / 2)}) and (${Math.round(row.xl + g.cols * g.cw - 1)}, ${Math.round(row.bottom - row.rh / 2)}) on a row ${Math.round(row.top)}–${Math.round(row.bottom)}`);
      // A bookmark on the selected wrapped line: its mark and its height.
      await page.keyboard.press('Control+b');
      await page.waitForTimeout(200);
      const bm = (await rowsWith(page, new RegExp(row.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'))).rows[0];
      const line = await page.evaluate(() => window.__serial.view.cursorLine());
      const flag = await page.evaluate((n) => (window.__serial.client.mirrors.get('dev-lab-board').flags(n) & 1) === 1, line);
      record(G, `${tag}: a bookmark on a wrapped line`, flag && !!bm && /r_bm/.test(bm.cls) && bm.k === row.k, bm ? `line ${line}, ${bm.k} rows, class ${/r_bm/.test(bm.cls) ? 'marked' : 'unmarked'}` : 'row gone');
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Escape');
    }

    // Find: the match's highlight is on the row where the view counts it.
    await page.keyboard.press('End');
    await page.keyboard.press('Control+f');
    await page.waitForSelector('[data-testid=serial-find-field]');
    await page.fill('[data-testid=serial-find-field]', 'clock locked');
    await waitFor(page, () => page.evaluate(() => (CSS.highlights?.get([...CSS.highlights.keys()].find((k) => k.endsWith('serial-find')) ?? 'serial-find')?.size ?? 0) + (CSS.highlights?.get([...CSS.highlights.keys()].find((k) => k.endsWith('serial-cur')) ?? 'serial-cur')?.size ?? 0) > 0), 4000);
    g = await geom(page);
    const fh = await page.evaluate(([cw, cols]) => {
      const rh = parseFloat(getComputedStyle(document.querySelector('[data-testid=serial-scroller]').parentElement).getPropertyValue('--se-rh')) || 18;
      const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
      const out = [];
      for (const name of ['serial-find', 'serial-cur']) {
        for (const r of CSS.highlights?.get([...CSS.highlights.keys()].find((k) => k.endsWith(name)) ?? name) ?? []) {
          // (a match over a wrap point has a box on each row: its start is the first)
          const bb = r.getBoundingClientRect(), b = r.getClientRects()[0] ?? bb;
          if (bb.top < layer.top || bb.bottom > layer.bottom) continue;
          const row = r.startContainer.parentElement.closest('[data-testid=serial-rows] > div');
          const x = row.children[2], xb = x.getBoundingClientRect();
          // the match's column in the line: the spans' text before its node, plus its offset
          let c = r.startOffset;
          for (const sp of x.querySelectorAll('span')) {
            if (sp.firstChild === r.startContainer) break;
            c += sp.textContent.length;
          }
          const part = Math.floor(c / cols);
          out.push({ ok: Math.abs(b.top - (xb.top + part * rh)) < rh / 2 && Math.abs(b.left - (xb.left + (c - part * cols) * cw)) < 2 && r.toString() === 'clock locked', part, c });
        }
      }
      return out;
    }, [g.cw, g.cols]);
    record(G, `${tag}: find's highlight is on the match's visual row`, fh.length > 0 && fh.every((x) => x.ok) && fh.some((x) => x.part >= (phone ? 1 : 0)),
      `${fh.length} in sight, parts ${[...new Set(fh.map((x) => x.part))].join(', ')}${fh.every((x) => x.ok) ? '' : `; off: ${JSON.stringify(fh.filter((x) => !x.ok).slice(0, 2))}`}`);
    await page.press('[data-testid=serial-find-field]', 'Escape');
    await page.locator('[data-testid=serial-scroller]').focus();

    // Follow and the pill: a wheel up stops following; the pill counts lines (not wrapped rows); a click follows.
    // (after D216's grace: the find bar just closed, and a scroll within 300 ms of a resize keeps following)
    await page.keyboard.press('End');
    await page.waitForTimeout(600);
    const box = await page.locator('[data-testid=serial-layer]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -200);
    const m0 = await mirrorOf(page, 'dev-lab-board');
    await page.waitForTimeout(3300);
    const pill = await page.locator('[data-testid=serial-pill]').textContent().catch(() => '');
    const m1 = await mirrorOf(page, 'dev-lab-board');
    const n = Number(String(pill).replace(/[^\d]/g, '')) || 0;
    await page.click('[data-testid=serial-pill]').catch(() => undefined);
    await page.waitForTimeout(300);
    const last = (await rowsWith(page, /./)).rows.pop();
    const endText = await page.evaluate(() => {
      const m = window.__serial.client.mirrors.get('dev-lab-board');
      return m.partial ? m.partial.text : m.text(m.end - 1);
    });
    record(G, `${tag}: the pill counts new lines and a click follows again`, n >= 2 && n <= m1.end - m0.end + 1 && !!last && last.text === endText && (await page.evaluate(() => window.__serial.view.following)),
      `"${pill}" for ${m1.end - m0.end} lines; then the last row is ${last && last.text === endText ? 'the newest line' : JSON.stringify(last?.text?.slice(0, 40))}`);

    // The filter's bars: each in a row of its own over its line (never over text), one above the first line shown.
    await page.keyboard.press('Control+Shift+f');
    await page.waitForSelector('[data-testid=serial-filter-field]');
    await page.click('[data-testid=serial-filter-regex]');
    await page.fill('[data-testid=serial-filter-field]', '[02468] C$');
    await waitFor(page, async () => (await page.evaluate(() => window.__serialReading.filter('dev-lab-board')?.done)), 6000);
    await page.locator('[data-testid=serial-scroller]').focus();
    await page.keyboard.press('Home');
    await page.waitForTimeout(400);
    const bars = await page.evaluate(() => {
      const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
      const rh = parseFloat(getComputedStyle(document.querySelector('[data-testid=serial-scroller]').parentElement).getPropertyValue('--se-rh')) || 18;
      const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => !r.hidden && r.getBoundingClientRect().bottom > layer.top && r.getBoundingClientRect().top < layer.bottom);
      const texts = rows.map((r) => r.children[2].getBoundingClientRect());
      const out = [];
      rows.forEach((r) => {
        const b = r.querySelector('[data-hidbtn]');
        if (!b || !r.dataset.hid) return;
        const bb = b.getBoundingClientRect(), rb = r.getBoundingClientRect();
        const over = texts.some((t) => t.width > 0 && bb.bottom > t.top + 0.5 && bb.top < t.bottom - 0.5 && bb.right > t.left && bb.left < t.right);
        out.push({ label: b.textContent, first: r === rows[0], over, band: Math.round(r.children[2].getBoundingClientRect().top - rb.top), rh, how: `button ${Math.round(bb.top - rb.top)}–${Math.round(bb.bottom - rb.top)} px of the row, text from ${Math.round(r.children[2].getBoundingClientRect().top - rb.top)}; ${r.className} pt ${getComputedStyle(r).paddingTop} h ${r.style.height || 'css'} ${Math.round(rb.height)} px` });
      });
      return { out, first: rows[0] ? rows[0].dataset.hid ?? null : null };
    });
    const okBars = bars.out.length >= 2 && bars.out.every((b) => !b.over && Math.abs(b.band - b.rh) <= 1) && bars.first !== null;
    record(G, `${tag}: "N lines hidden" bars have rows of their own, one above the first line shown`, okBars,
      `${bars.out.length} bars in sight (${bars.out.slice(0, 3).map((b) => `"${b.label}"${b.over ? ' over text' : ''}`).join(', ')}), first row's bar ${JSON.stringify(bars.first)}${okBars ? '' : `; ${bars.out[0]?.how} band ${bars.out[0]?.band}`}`);
    await shot(page, `wrap-${tag}-filter`);
    await page.click('[data-testid=serial-filter-clear]');
    await page.locator('[data-testid=serial-scroller]').focus();
    await page.keyboard.press('End');

    if (vp.width === 1024) {
      // Without wrap the terminal scrolls sideways; the time column stays; the value can be logged there.
      const t0 = await page.evaluate(() => JSON.parse(localStorage.getItem('serial.view') || '{}').wrap);
      await btn.click();
      await waitFor(page, async () => !(await geom(page)).wrapping, 2000);
      await page.waitForTimeout(300);
      const off = await statusRow(page);
      const timeLeft0 = await page.evaluate(() => document.querySelector('[data-testid=serial-rows] > div:not([hidden]) > span').getBoundingClientRect().left);
      const sw = await page.evaluate(() => {
        const sc = document.querySelector('[data-testid=serial-scroller]');
        sc.scrollLeft = sc.scrollWidth;
        return { w: sc.scrollWidth, c: sc.clientWidth, l: sc.scrollLeft };
      });
      await page.waitForTimeout(300);
      ({ row, layer } = await statusRow(page));
      const timeLeft1 = await page.evaluate(() => document.querySelector('[data-testid=serial-rows] > div:not([hidden]) > span').getBoundingClientRect().left);
      record(G, `${tag}: without wrap the terminal scrolls sideways and the time column stays`, !!off.row && off.row.k === 1 && sw.w > sw.c && !!row && inside(row.sub, layer) && Math.abs(timeLeft1 - timeLeft0) < 0.5,
        `scroll width ${sw.w} of ${sw.c} px, at ${sw.l}; "${row?.sub?.text}" ${row && inside(row.sub, layer) ? 'in sight' : 'out of sight'}; time column ${f1(timeLeft0)} → ${f1(timeLeft1)} px`);
      if (row) {
        await page.mouse.dblclick(row.sub.x, row.sub.y);
        const shown = await waitFor(page, () => page.$eval('[data-testid=serial-log-value]', (b) => !b.closest('[hidden]')), 2000);
        if (shown) await page.click('[data-testid=serial-log-value]');
        const lg = await logged(page);
        record(G, `${tag}: "Log this value" on a line scrolled sideways`, !!lg && lg.text === row.text && lg.text.slice(lg.start, lg.end) === row.sub.text, lg ? `"${lg.text.slice(lg.start, lg.end)}"` : 'nothing logged');
        await closeEditor(page);
      }
      await shot(page, `wrap-${tag}-sideways`);
      // The setting: kept, undone by Ctrl+Z, and View ▾ "Wrap by width" goes back to the default.
      const t1 = await page.evaluate(() => JSON.parse(localStorage.getItem('serial.view') || '{}').wrap);
      await page.locator('[data-testid=serial-scroller]').focus();
      await page.keyboard.press('Control+z');
      const t2 = await waitFor(page, async () => {
        const w = await page.evaluate(() => JSON.parse(localStorage.getItem('serial.view') || '{}').wrap);
        return w !== t1 ? w : null;
      }, 2000);
      await page.click('[data-testid=serial-view-menu]');
      await page.click('[data-testid=serial-wrap-auto]');
      const t3 = await waitFor(page, async () => {
        const w = await page.evaluate(() => JSON.parse(localStorage.getItem('serial.view') || '{}').wrap);
        return w === 'auto' ? w : null;
      }, 2000);
      const after = await geom(page);
      record(G, `${tag}: Wrap is a view setting with undo and a way back to the default`, t0 === 'on' && t1 === 'off' && t2 === 'on' && t3 === 'auto' && !after.wrapping,
        `stored ${t0} → ${t1}, Ctrl+Z ${t2}, "Wrap by width" ${t3}, wrapping ${after.wrapping}`);
    }
  } finally {
    await context.close();
  }
}

/** At 390 px with wrap on: the fire hose's B-LATENCY and frames, then B-SCROLL through 1 M wrapped lines. */
async function hose(browser, base, bundle) {
  const tag = '390';
  const { context, page } = await openArea(browser, base, G, { viewport: { width: 390, height: 844 }, probe: true, bundle });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=fire-hose]');
    await waitFor(page, async () => ((await mirrorOf(page, 'dev-fire-hose'))?.size ?? 0) > 20000, 15000);
    const g = await geom(page);
    await page.evaluate(() => {
      window.__serialProbe.lat = [];
      window.__serialProbe.last = -1;
    });
    await startFrames(page);
    await page.waitForTimeout(8000);
    const fr = await stopFrames(page);
    const lat = await page.evaluate(() => window.__serialProbe.lat.slice());
    const k = (await rowsWith(page, SEQ)).rows.map((r) => r.k);
    record(G, `${tag}: B-LATENCY at B-RATE with wrap on (fire hose)`, g.wrapping && lat.length > 100 && pct(lat, 95) <= 20,
      `${lat.length} frames with new lines: p50 ${f1(pct(lat, 50))}, p95 ${f1(pct(lat, 95))}, max ${f1(Math.max(...lat))} ms (p95 ≤ 20); lines in ${Math.min(...k)}–${Math.max(...k)} rows of ${g.cols} cells`);
    record(G, `${tag}: frames while following at B-RATE with wrap on`, pct(fr, 95) <= 20, `${frameText(fr)} (p95 ≤ 20)`);
    const seqs = (rows) => rows.map((r) => SEQ.exec(r.text)).filter(Boolean).map((m) => Number(m[1]));
    const consecutive = (a) => a.length > 0 && a.every((x, i) => i === 0 || x === a[i - 1] + 1);

    const full = await waitFor(page, async () => ((await mirrorOf(page, 'dev-fire-hose'))?.end ?? 0) >= 1_000_000, 120000, 500);
    await page.evaluate(() => window.__serial.client.closeSource('dev-fire-hose'));
    await page.waitForTimeout(800);
    const mm = await mirrorOf(page, 'dev-fire-hose');
    const box = await page.locator('[data-testid=serial-layer]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await startFrames(page);
    for (let i = 0; i < 150; i++) await page.mouse.wheel(0, -240);
    await page.waitForTimeout(300);
    const frW = await stopFrames(page);
    const wr = seqs((await rowsWith(page, SEQ)).rows);
    record(G, `${tag}: B-SCROLL with wrap on: wheel through 1 M lines`, !!full && scrollOk(frW) && consecutive(wr), `${mm.size} lines; ${frameText(frW)}; rows ${wr[0]}…${wr[wr.length - 1]}`);
    const drag = await page.evaluate(() => new Promise((resolve) => {
      const sc = document.querySelector('[data-testid=serial-scroller]');
      const max = sc.scrollHeight - sc.clientHeight;
      const ts = [];
      let i = 0;
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const step = (t) => {
        ts.push(t);
        if (i < 180) sc.scrollTop = i < 120 ? (max * i) / 119 : max * rnd();
        if (++i <= 181) requestAnimationFrame(step);
        else resolve({ fr: ts.slice(1).map((x, j) => x - ts[j]), h: sc.scrollHeight });
      };
      requestAnimationFrame(step);
    }));
    await page.evaluate(() => {
      const sc = document.querySelector('[data-testid=serial-scroller]');
      sc.scrollTop = (sc.scrollHeight - sc.clientHeight) / 2;
    });
    await page.waitForTimeout(400);
    const mid = await waitFor(page, async () => {
      const q = seqs((await rowsWith(page, SEQ)).rows);
      return q.length > 3 && consecutive(q) ? q : null;
    }, 3000);
    record(G, `${tag}: B-SCROLL with wrap on: thumb drag through 1 M lines`, scrollOk(drag.fr) && !!mid, `${frameText(drag.fr)}; spacer ${(drag.h / 1e6).toFixed(2)} M px; middle shows ${mid ? `${mid[0]}…${mid[mid.length - 1]}` : 'no whole run'}`);
    await shot(page, 'wrap-390-hose');
  } finally {
    await context.close();
  }
}

export async function runWrap(browser, base, bundle) {
  const only = process.env.WRAP_WIDTHS ? process.env.WRAP_WIDTHS.split(',') : null;
  for (const [vp, tag] of [[{ width: 1440, height: 900 }, '1440'], [{ width: 1024, height: 768 }, '1024'], [{ width: 390, height: 844 }, '390']]) {
    if (only && !only.includes(tag)) continue;
    try {
      await perWidth(browser, base, bundle, vp, tag);
    } catch (e) {
      record(G, `${tag}: rows ran to the end`, false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '));
    }
  }
  if (process.env.WRAP_HOSE !== '0') await hose(browser, base, bundle);
}
