// Area `terminal` (S5a1): the lab board in Light, Dark and High Contrast at 1440×900 (and 1024×768), B-LATENCY at
// 1 line/s and at B-RATE with the fire hose, frames while following at B-RATE, freeze, the "N new lines" pill, copy of
// a selection, the text size keys, then B-SCROLL: wheel and thumb drags through 1 M lines (D71's capped spacer).

import { record } from './lib.mjs';
import { drawnRows, f1, mirrorOf, openArea, pct, shot, startFrames, stopFrames, waitFor } from './ui-lib.mjs';

const G = 'terminal';
const SEQ = /^(\d{10}) /;
const seqs = (rows) => rows.map((r) => SEQ.exec(r.text)).filter(Boolean).map((m) => Number(m[1]));
const consecutive = (a) => a.length > 0 && a.every((x, i) => i === 0 || x === a[i - 1] + 1);
/** B-SCROLL: p95 ≤ 16 ms, or the 60 Hz vsync interval (≤ 17.5) when no frame was missed (none over 25 ms). */
const scrollOk = (fr) => pct(fr, 95) <= 16.7 || (pct(fr, 95) <= 17.5 && Math.max(...fr) <= 25);
const frameText = (fr) => `${fr.length} frames: p50 ${f1(pct(fr, 50))}, p95 ${f1(pct(fr, 95))}, max ${f1(Math.max(...fr))} ms`;

async function resetProbe(page) {
  await page.evaluate(() => {
    window.__serialProbe.lat = [];
    window.__serialProbe.last = -1;
  });
}

const latency = (page) => page.evaluate(() => window.__serialProbe.lat.slice());

export async function runTerminal(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { probe: true, bundle });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=lab-board]');
    await waitFor(page, async () => (await drawnRows(page)).filter((r) => /T1 \d/.test(r.text)).length >= 2, 10000);

    // B-LATENCY at 1 line/s: every status line from its chunk to the frame that showed it.
    await resetProbe(page);
    await page.waitForTimeout(6500);
    const lat1 = await latency(page);
    record(G, 'B-LATENCY at 1 line/s', lat1.length >= 4 && Math.max(...lat1) <= 20, `${lat1.length} lines: p50 ${f1(pct(lat1, 50))}, max ${f1(Math.max(...lat1))} ms (≤ 20)`);

    // Three themes: the terminal's background and ink follow the theme; screenshots.
    const looks = [];
    for (const th of ['light', 'dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await waitFor(page, async () => (await page.evaluate(() => document.documentElement.dataset.dsTheme)) === th, 3000);
      await page.waitForTimeout(250);
      const look = await page.evaluate(() => {
        const sc = getComputedStyle(document.querySelector('[data-testid=serial-scroller]'));
        const row = [...document.querySelectorAll('[data-testid=serial-rows] > div')].find((r) => !r.hidden && /T1 /.test(r.textContent));
        const t = row ? getComputedStyle(row.children[0]).color : '';
        return { bg: sc.backgroundColor, ink: sc.color, time: t };
      });
      looks.push(`${th}: bg ${look.bg}, ink ${look.ink}`);
      looks[th] = look;
      await shot(page, `terminal-1440-${th}`);
    }
    const distinct = new Set(['light', 'dark', 'hc'].map((th) => looks[th].bg)).size === 3;
    record(G, 'lab board in Light, Dark and High Contrast', distinct, looks.slice(0, 3).join('; '));
    await page.click('[data-testid=serial-theme-light]');

    // Copy: a triple click selects a line, Shift+click extends to the next one, Ctrl+C copies both.
    const rows = (await drawnRows(page)).filter((r) => /T1 /.test(r.text));
    if (rows.length >= 2) {
      const box = await page.locator('[data-testid=serial-layer]').boundingBox();
      const a = rows[rows.length - 2], b = rows[rows.length - 1];
      await page.mouse.click(box.x + 300, box.y + a.top + a.h / 2, { clickCount: 3 });
      await page.keyboard.down('Shift');
      await page.mouse.click(box.x + 300, box.y + b.top + b.h / 2);
      await page.keyboard.up('Shift');
      // (two rows: wait for both ranges, not the triple click's one)
      const hl = await waitFor(page, () => page.evaluate(() => ((CSS.highlights?.get([...CSS.highlights.keys()].find((k) => k.endsWith('serial-sel')) ?? 'serial-sel')?.size ?? 0) >= 2 ? CSS.highlights.get([...CSS.highlights.keys()].find((k) => k.endsWith('serial-sel')) ?? 'serial-sel').size : 0)), 2000);
      await page.keyboard.press('Control+c');
      const clip = await waitFor(page, async () => {
        // Windows' clipboard writes CRLF for every line break.
        const c = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
        return c.includes('T1') ? c : null;
      }, 3000);
      // S5c1 (D141): Ctrl+C copies the times the column shows in front of each line.
      const want = `${a.time} ${a.text}\n${b.time} ${b.text}`;
      record(G, 'copy of a selection (Ctrl+C)', clip === want && hl >= 2, clip === want ? `2 lines, ${clip.length} characters, ${hl} highlight ranges` : `got ${JSON.stringify(String(clip).slice(0, 120))}, want ${JSON.stringify(want.slice(0, 120))}`);
      await page.keyboard.press('Escape');
    } else record(G, 'copy of a selection (Ctrl+C)', false, 'fewer than two status lines drawn');

    // Text size: Ctrl+= and Ctrl+− (D30), the row height follows.
    await page.focus('[data-testid=serial-scroller]');
    const h0 = (await drawnRows(page))[0]?.h;
    await page.keyboard.press('Control+Equal');
    const h1 = await waitFor(page, async () => {
      const h = (await drawnRows(page))[0]?.h;
      return h !== h0 ? h : null;
    }, 2000);
    await page.keyboard.press('Control+Minus');
    const h2 = await waitFor(page, async () => {
      const h = (await drawnRows(page))[0]?.h;
      return h === h0 ? h : null;
    }, 2000);
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('serial.view') || '{}').fontSize);
    record(G, 'text size Ctrl+= and Ctrl+−', h0 === 18 && h1 === 20 && h2 === 18 && kept === 13, `rows ${h0} → ${h1} → ${h2} px, kept ${kept} px`);

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(400);
    await shot(page, 'terminal-1024-light');
    await page.setViewportSize({ width: 1440, height: 900 });

    // The fire hose (B-RATE): latency and frames while following.
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-dev-fire-hose]');
    await waitFor(page, async () => ((await mirrorOf(page, 'dev-fire-hose'))?.size ?? 0) > 20000, 10000);
    await resetProbe(page);
    await startFrames(page);
    await page.waitForTimeout(10000);
    const frRate = await stopFrames(page);
    const latR = await latency(page);
    record(G, 'B-LATENCY at B-RATE (fire hose)', latR.length > 100 && pct(latR, 95) <= 20, `${latR.length} frames with new lines: p50 ${f1(pct(latR, 50))}, p95 ${f1(pct(latR, 95))}, max ${f1(Math.max(...latR))} ms (p95 ≤ 20)`);
    record(G, 'frames while following at B-RATE', pct(frRate, 95) <= 20, `${frameText(frRate)} (p95 ≤ 20)`);
    const live = seqs(await drawnRows(page));
    const mEnd = (await mirrorOf(page, 'dev-fire-hose')).end;
    record(G, 'fire hose rows in order and near the end', consecutive(live) && mEnd - live[live.length - 1] < 2000, `seq ${live[0]}…${live[live.length - 1]}, store end ${mEnd}`);

    // Freeze (Space): the view holds still while lines arrive; Space again follows.
    await page.focus('[data-testid=serial-scroller]');
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    const fz0 = seqs(await drawnRows(page))[0];
    await page.waitForTimeout(700);
    const fz1 = seqs(await drawnRows(page))[0];
    const badge = await page.locator('[data-testid=serial-frozen]').isVisible();
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    const after = seqs(await drawnRows(page));
    const endNow = (await mirrorOf(page, 'dev-fire-hose')).end;
    record(G, 'freeze holds the view; Space follows again', badge && fz0 === fz1 && endNow - after[after.length - 1] < 3000, `frozen at ${fz0} (${fz1} after 0.7 s), then ${after[after.length - 1]} of ${endNow}`);

    // The pill: a wheel up stops following; "N new lines ↓" counts; a click follows again.
    const box = await page.locator('[data-testid=serial-layer]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -900);
    const pill = await waitFor(page, async () => {
      const p = page.locator('[data-testid=serial-pill]');
      return (await p.isVisible()) ? await p.textContent() : null;
    }, 3000);
    const n = pill ? Number(pill.replace(/[^\d]/g, '')) : 0;
    if (pill) await page.click('[data-testid=serial-pill]');
    const hidden = await waitFor(page, async () => !(await page.locator('[data-testid=serial-pill]').isVisible()), 2000);
    const back = seqs(await drawnRows(page));
    const end2 = (await mirrorOf(page, 'dev-fire-hose')).end;
    record(G, 'new-lines pill counts and follows on a click', !!pill && n > 0 && !!hidden && end2 - back[back.length - 1] < 3000, `"${pill}" then following at ${back[back.length - 1]} of ${end2}`);

    // B-SCROLL: 1 M lines, the stream stopped, scrolled by wheel and dragged by the thumb.
    const full = await waitFor(page, async () => ((await mirrorOf(page, 'dev-fire-hose'))?.end ?? 0) >= 1_000_000, 110000, 500);
    await page.evaluate(() => window.__serial.client.closeSource('dev-fire-hose'));
    await page.waitForTimeout(500);
    const mm = await mirrorOf(page, 'dev-fire-hose');
    record(G, '1 M lines in the store', !!full && mm.size >= 999_000, `${mm.size} lines kept (${mm.first}…${mm.end - 1})`);

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await startFrames(page);
    for (let i = 0; i < 150; i++) await page.mouse.wheel(0, -240);
    await page.waitForTimeout(300);
    const frWheel = await stopFrames(page);
    const wheelRows = seqs(await drawnRows(page));
    record(G, 'B-SCROLL: wheel through 1 M lines', scrollOk(frWheel) && consecutive(wheelRows), `${frameText(frWheel)}; rows ${wheelRows[0]}…${wheelRows[wheelRows.length - 1]}`);

    // A thumb drag: one absolute scroll position a frame, from the top to the bottom, then 60 jumps.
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
        else resolve({ fr: ts.slice(1).map((x, k) => x - ts[k]), max, h: sc.scrollHeight });
      };
      requestAnimationFrame(step);
    }));
    // Where it stopped, the rows arrive from the worker (want) and are in order.
    await page.evaluate(() => {
      const sc = document.querySelector('[data-testid=serial-scroller]');
      sc.scrollTop = (sc.scrollHeight - sc.clientHeight) / 2;
    });
    const half = mm.first + (mm.end - mm.first) / 2;
    const mid = await waitFor(page, async () => {
      const r = await drawnRows(page);
      const q = seqs(r);
      return r.length > 10 && q.length === r.length && Math.abs(q[0] - half) < 1000 ? r : null;
    }, 3000);
    const midSeq = mid ? seqs(mid) : seqs(await drawnRows(page));
    record(G, 'B-SCROLL: thumb drag through 1 M lines', scrollOk(drag.fr), `${frameText(drag.fr)}; spacer ${(drag.h / 1e6).toFixed(2)} M px`);
    record(G, 'rows far from the end arrive and are in order', !!mid && consecutive(midSeq) && Math.abs(midSeq[0] - half) < 1000, `middle shows ${midSeq[0]}…${midSeq[midSeq.length - 1]} (half is ${Math.round(half)})${mid ? '' : ' after 3 s'}`);
  } finally {
    await context.close();
  }
}
