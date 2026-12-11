// Area `select` of the serial monitor's `npm run ui` (S5c1): the terminal's selection model over the store (D14,
// D140–D144). On the lab board: "Log this value" on a double-clicked temperature (the floating button and the menu),
// the selection's colours in Light, Dark and High Contrast, a drag, Shift+click, a triple click and the keyboard, each
// copy compared with the rows as drawn (with their times). On the fire hose: a selection across 10 000 lines copied
// exactly with and without times while the page holds only 2 blocks (the rest fetched from the worker), compared
// with the fire hose's own lines and with the worker's store decoded here; the selection kept while lines arrive and
// the view follows; a long copy's wait; a drop by the scrollback limit shortening it; a drag past the bottom edge;
// Shift+PgUp from the caret line; a filtered view's copy and a "N lines hidden" bar opened in place.
import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const G = 'select';
const ID = 'dev-fire-hose';

// The fire hose's line `seq` (lib/serial/devices/fireHose.ts, written again here).
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const RING = ALPHABET + ALPHABET;
const hoseLine = (seq) => `${String(seq).padStart(10, '0')} ${RING.slice(seq % 62, (seq % 62) + 55)}`;
const TIME = /^\d\d:\d\d:\d\d\.\d{3}$/;

/** The drawn rows wholly in sight whose text matches `src` (a regex), with a point at column `col` of the last one
 * (or the first: `first`), its text, its time, and the character width. */
function locate(page, src, col = 0, first = false) {
  return page.evaluate(([s, c, f]) => {
    const re = new RegExp(s);
    const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
    const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => {
      if (r.hidden) return false;
      const b = r.getBoundingClientRect();
      return b.top >= layer.top - 1 && b.bottom <= layer.bottom + 1 && re.test(r.children[2]?.textContent ?? '');
    });
    const r = f ? rows[0] : rows[rows.length - 1];
    if (!r) return null;
    const x = r.children[2], b = r.getBoundingClientRect();
    const tn = x.querySelector('span')?.firstChild;
    const rg = document.createRange();
    rg.setStart(tn, 0);
    rg.setEnd(tn, 1);
    const cw = rg.getBoundingClientRect().width;
    const text = x.textContent;
    const cc = c === 'end' ? text.length + 3 : c;
    return { x: x.getBoundingClientRect().left + (cc + 0.25) * cw, y: (b.top + b.bottom) / 2, text, time: r.children[0].textContent, cw, n: rows.length };
  }, [src, col, first]);
}

/** Rows drawn wholly in sight, top to bottom: { text, time }. */
const rowsInSight = (page) => page.evaluate(() => {
  const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
  return [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => {
    if (r.hidden) return false;
    const b = r.getBoundingClientRect();
    return b.top >= layer.top - 1 && b.bottom <= layer.bottom + 1;
  }).map((r) => ({ text: r.children[2]?.textContent ?? '', time: r.children[0].textContent }));
});

/** A point at column `col` (or past the end: 'end') of the row at index `i` of rowsInSight. */
const pt = (page, i, col) => page.evaluate(([k, c]) => {
  const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
  const r = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((x) => {
    if (x.hidden) return false;
    const b = x.getBoundingClientRect();
    return b.top >= layer.top - 1 && b.bottom <= layer.bottom + 1;
  })[k];
  const x = r.children[2], b = r.getBoundingClientRect();
  const tn = x.querySelector('span').firstChild;
  const rg = document.createRange();
  rg.setStart(tn, 0);
  rg.setEnd(tn, 1);
  const cw = rg.getBoundingClientRect().width;
  const cc = c === 'end' ? x.textContent.length + 3 : c;
  return { x: x.getBoundingClientRect().left + (cc + 0.25) * cw, y: (b.top + b.bottom) / 2 };
}, [i, col]);

const copies = (page) => page.evaluate(() => window.__serialCopy?.count ?? 0);

/** Waits for a copy after `before` and reads the clipboard (CRLF as LF: Windows writes every line break as CRLF). */
async function clip(page, before, ms = 20000) {
  const done = await waitFor(page, async () => (await copies(page)) > before, ms, 30);
  if (!done) return null;
  return (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
}

async function ctrlC(page, ms) {
  const before = await copies(page);
  await page.keyboard.press('Control+c');
  return clip(page, before, ms);
}

async function menuCopy(page, at, item, ms) {
  const before = await copies(page);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.waitForSelector('[data-testid=serial-term-menu]', { timeout: 3000 });
  await page.click(`[data-testid=${item}]`);
  return clip(page, before, ms);
}

const range = (page) => page.evaluate(() => window.__serial.view.copySpec('none')?.range ?? null);
const short = (s) => JSON.stringify(String(s).slice(0, 100));

export async function runSelect(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=lab-board]');
    const STATUS = 'T1 \\d+\\.\\d\\d C$';
    await waitFor(page, async () => (await rowsInSight(page)).filter((r) => /T1 \d+\.\d\d C$/.test(r.text)).length >= 5, 15000);

    // "Log this value": a double click on the temperature, then the floating button.
    let row = await locate(page, STATUS);
    const value = /T1 (\d+\.\d\d) C$/.exec(row.text)[1];
    const at = row.text.lastIndexOf(value);
    const p = await locate(page, STATUS, at + 1);
    await page.mouse.dblclick(p.x, p.y);
    const shown = await waitFor(page, () => page.$eval('[data-testid=serial-log-value]', (b) => !b.closest('[hidden]')), 2000);
    const bb = await page.$eval('[data-testid=serial-log-value]', (b) => {
      const r = b.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
    await page.click('[data-testid=serial-log-value]');
    const logged = await page.evaluate(() => window.__serial.view.logged);
    const storeText = logged ? await page.evaluate(([id, n]) => window.__serial.client.mirrors.get(id).text(n), [logged.source, logged.line]) : null;
    const okLog = !!logged && logged.source === 'dev-lab-board' && logged.text === p.text && storeText === p.text && logged.start === at &&
      logged.end === at + value.length && logged.text.slice(logged.start, logged.end) === value;
    record(G, `"Log this value" on a double-clicked ${value} (floating button)`, !!shown && okLog && Math.abs(bb.y - (p.y + 9)) < 40,
      logged ? `line ${logged.line} [${logged.start}, ${logged.end}) "${logged.text.slice(logged.start, logged.end)}" of ${short(logged.text)}; button at y ${Math.round(bb.y)} by the row at ${Math.round(p.y)}` : 'nothing logged');

    // The menu: a right-click on another row's value (outside the selection) selects it; Log this value.
    await page.keyboard.press('Escape');
    const rows0 = (await rowsInSight(page)).filter((r) => /T1 \d+\.\d\d C$/.test(r.text));
    const other = await locate(page, STATUS, at + 2, true);
    await page.mouse.click(other.x, other.y, { button: 'right' });
    await page.waitForSelector('[data-testid=serial-term-menu]', { timeout: 3000 });
    const enabled = await page.$eval('[data-testid=serial-menu-log-value]', (b) => !b.disabled);
    await page.click('[data-testid=serial-menu-log-value]');
    const logged2 = await page.evaluate(() => window.__serial.view.logged);
    const v2 = /T1 (\d+\.\d\d) C$/.exec(other.text)[1];
    record(G, '"Log this value" from the menu (right-click selects the word)', enabled && logged2 && logged2.text === other.text && logged2.text.slice(logged2.start, logged2.end) === v2 && rows0.length >= 2,
      logged2 ? `line ${logged2.line} "${logged2.text.slice(logged2.start, logged2.end)}"` : 'nothing logged');

    // Selection colours in the three themes (and a screenshot of each with the button).
    await page.mouse.dblclick(p.x, p.y);
    const looks = [];
    for (const th of ['light', 'dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await waitFor(page, async () => (await page.evaluate(() => document.documentElement.dataset.dsTheme)) === th, 3000);
      await page.waitForTimeout(200);
      looks.push(await page.evaluate(() => {
        const sc = document.querySelector('[data-testid=serial-scroller]');
        const cs = getComputedStyle(sc);
        const probe = document.createElement('div');
        probe.style.background = 'var(--se-sel)';
        sc.appendChild(probe);
        const sel = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return { bg: cs.backgroundColor, sel, n: CSS.highlights?.get([...CSS.highlights.keys()].find((k) => k.endsWith('serial-sel')) ?? 'serial-sel')?.size ?? 0 };
      }));
      await shot(page, `select-1440-${th}`);
    }
    record(G, 'selection colour in Light, Dark and High Contrast', looks.every((l) => l.sel !== l.bg && l.n > 0) && new Set(looks.map((l) => l.sel)).size === 3,
      looks.map((l, i) => `${['light', 'dark', 'hc'][i]}: ${l.sel} on ${l.bg}`).join('; '));
    await page.click('[data-testid=serial-theme-light]');
    await page.keyboard.press('Escape');

    // A drag across three rows (characters within the first and last); Ctrl+C copies them with the times shown.
    const all = await rowsInSight(page);
    // (the open line, a prompt without a time, is not a stored line: the drag ends on the last stored one)
    const ib = all.length - 1 - (all[all.length - 1].time === '' ? 1 : 0), ia = ib - 2;
    const pa = await pt(page, ia, 5), pb = await pt(page, ib, 20);
    await page.mouse.move(pa.x, pa.y);
    await page.mouse.down();
    await page.mouse.move((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, { steps: 4 });
    await page.mouse.move(pb.x, pb.y, { steps: 4 });
    await page.mouse.up();
    const want = [all[ia], all[ia + 1], all[ib]].map((r, k) => `${r.time} ${k === 0 ? r.text.slice(5) : k === 2 ? r.text.slice(0, 20) : r.text}`).join('\n');
    const got = await ctrlC(page);
    record(G, 'drag across rows; Ctrl+C copies with the times shown', got === want,
      got === want ? `3 lines, ${got.length} characters` : `got ${short(got)}, want ${short(want)}`);

    // Shift+click extends; a triple click selects a line; the menu's copy without times.
    const pc = await pt(page, ib - 3, 3);
    await page.mouse.click(pc.x, pc.y);
    await page.keyboard.down('Shift');
    await page.mouse.click(pb.x, pb.y);
    await page.keyboard.up('Shift');
    const want2 = all.slice(ib - 3, ib + 1).map((r, k) => (k === 0 ? r.text.slice(3) : k === 3 ? r.text.slice(0, 20) : r.text)).join('\n');
    // (a right-click inside the selection keeps it; its end column is outside)
    const got2 = await menuCopy(page, await pt(page, ib - 1, 10), 'serial-menu-copy-times');
    await page.mouse.click(pb.x, pb.y, { clickCount: 3 });
    const got3 = await ctrlC(page);
    const want3 = `${all[ib].time} ${all[ib].text}`;
    record(G, 'Shift+click extends (menu: Copy without times); triple click selects the line', got2 === want2 && got3 === want3,
      `${got2 === want2 ? 'shift+click ok' : `got ${short(got2)}, want ${short(want2)}`}; ${got3 === want3 ? 'line ok' : `got ${short(got3)}, want ${short(want3)}`}`);

    // Keyboard from the caret line: nothing selected, Shift+↑ three times and Shift+Home: the last four lines whole.
    await page.keyboard.press('Escape');
    await page.focus('[data-testid=serial-scroller]');
    const b4 = await page.evaluate(() => {
      const v = window.__serial.view, m = window.__serial.client.mirrors.get('dev-lab-board'), b = v.bottomLine();
      return { b, texts: [b - 3, b - 2, b - 1, b].map((n) => m.text(n)) };
    });
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('Shift+Home');
    const got4 = ((await ctrlC(page)) ?? '').split('\n');
    const ok4 = got4.length === 4 && got4.every((l, k) => TIME.test(l.slice(0, 12)) && l.slice(13) === b4.texts[k]);
    await page.keyboard.press('Control+a');
    const r5 = await range(page);
    const m5 = await mirrorOf(page, 'dev-lab-board');
    record(G, 'keyboard: Shift+↑ and Shift+Home from the caret line; Ctrl+A', ok4 && r5 && r5.sLine === m5.first && r5.eLine >= m5.end - 1,
      `${ok4 ? `lines ${b4.b - 3}…${b4.b}` : `got ${short(got4.join('|'))}, want ${short(b4.texts.join('|'))}`}; Ctrl+A ${r5?.sLine}…${r5?.eLine} of ${m5.first}…${m5.end - 1}`);
    await page.keyboard.press('Escape');

    // The fire hose: a selection across 10 000 lines while the page holds only 2 row blocks.
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-dev-fire-hose]');
    await waitFor(page, async () => ((await mirrorOf(page, ID))?.end ?? 0) > 90000, 20000, 200);
    const m0 = await mirrorOf(page, ID);
    const X = m0.first + 20000, Y = X + 9999;
    const SEQ = (n) => `^${String(n).padStart(10, '0')} `;
    await page.evaluate((n) => window.__serial.view.scrollToLine(n, 'start'), X);
    const r1 = await waitFor(page, () => locate(page, SEQ(X), 0), 3000);
    if (!r1) throw new Error(`line ${X} not drawn: ${await page.evaluate(() => `top ${window.__serial.view.topLine()}, following ${window.__serial.view.following}`)}; rows ${JSON.stringify((await rowsInSight(page)).slice(0, 2))}`);
    await page.mouse.click(r1.x, r1.y);
    await page.evaluate((n) => window.__serial.view.scrollToLine(n, 'end'), Y);
    const r2 = await waitFor(page, () => locate(page, SEQ(Y), 'end'), 3000);
    await page.keyboard.down('Shift');
    await page.mouse.click(r2.x, r2.y);
    await page.keyboard.up('Shift');
    await page.evaluate((id) => { window.__serial.client.mirrors.get(id).maxBlocks = 2; }, ID);
    await waitFor(page, () => page.evaluate((id) => window.__serial.client.mirrors.get(id).cachedBlocks <= 3, ID), 3000);
    const timed = await ctrlC(page, 30000);
    const c1 = await page.evaluate(() => ({ ...window.__serialCopy }));
    const tl = (timed ?? '').split('\n');
    let okT = tl.length === 10000, prevT = '';
    for (let i = 0; okT && i < tl.length; i++) {
      const t = tl[i].slice(0, 12);
      okT = TIME.test(t) && tl[i].slice(13) === hoseLine(X + i) && t >= prevT;
      prevT = t;
    }
    record(G, '10 000 lines copied exactly with the times shown (Ctrl+C), most fetched from the worker', okT && c1.fetched >= 2 && c1.missing === 0,
      `${tl.length} lines ${X}…${Y}, ${c1.fetched} blocks fetched, ${c1.ms.toFixed(0)} ms; first ${short(tl[0])}`);
    // the mirror holds 2 blocks here, so a batch of the fire hose may have dropped the block in sight: its rows are
    // placeholders until the worker's reply (one round trip) draws them again (S6a, D272)
    const inside = await waitFor(page, () => locate(page, SEQ(Y - 5), 4), 3000);
    const plain = await menuCopy(page, inside, 'serial-menu-copy-times', 30000);
    const c2 = await page.evaluate(() => ({ ...window.__serialCopy }));
    // The worker's store, read here with its own decoding (rowsFor's raw rows).
    const store = await page.evaluate(async ([id, from, to]) => {
      const c = window.__serial.client, dec = new TextDecoder();
      const out = [];
      for (let a = from; a < to; a += 4096) {
        const r = await c.rowsFor(id, a, Math.min(to, a + 4096));
        for (let i = 0; i < r.count; i++) out.push(dec.decode(r.text.subarray(r.start[i], r.start[i + 1] - 1)));
      }
      return out.join('\n');
    }, [ID, X, Y + 1]);
    const pl = (plain ?? '').split('\n');
    const okP = pl.length === 10000 && pl.every((l, i) => l === hoseLine(X + i)) && plain === store;
    record(G, '10 000 lines copied exactly without times (menu), equal to the worker\'s store', okP && c2.mode === 'none',
      `${pl.length} lines, ${(plain ?? '').length} characters; store ${store.length} characters; ${c2.fetched} blocks fetched, ${c2.ms.toFixed(0)} ms`);
    await page.evaluate((id) => { window.__serial.client.mirrors.get(id).maxBlocks = 64; }, ID);

    // The selection stays while lines arrive and the view follows (End), anchored to its line numbers.
    const s0 = await range(page);
    await page.focus('[data-testid=serial-scroller]');
    await page.keyboard.press('End');
    const e0 = (await mirrorOf(page, ID)).end;
    await page.waitForTimeout(1500);
    const s1 = await range(page);
    const e1 = (await mirrorOf(page, ID)).end;
    const following = await page.evaluate(() => window.__serial.view.following);
    const again = await ctrlC(page, 30000);
    record(G, 'selection kept while lines arrive and the view follows', following && e1 > e0 + 5000 && JSON.stringify(s0) === JSON.stringify(s1) && again === timed,
      `following ${following}; ${e1 - e0} lines arrived; range ${s1?.sLine}…${s1?.eLine}; the copy again ${again === timed ? 'the same' : 'differs'}`);

    // A long copy (from the oldest line to the newest: Ctrl+Shift+Home from the caret) shows its wait.
    await page.keyboard.press('Escape');
    await page.evaluate((id) => { window.__serial.client.mirrors.get(id).maxBlocks = 2; }, ID);
    await page.keyboard.press('Control+Shift+Home');
    const before6 = await copies(page);
    // (a 4× slower CPU, so the copy surely passes 150 ms; the rate of a slow laptop)
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.keyboard.press('Control+c');
    const sawWait = await waitFor(page, () => page.$('[data-testid=serial-status-wait][data-kind=copy]'), 5000, 20);
    const big = await clip(page, before6, 60000);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const c6 = await page.evaluate(() => ({ ...window.__serialCopy }));
    await page.evaluate((id) => { window.__serial.client.mirrors.get(id).maxBlocks = 64; }, ID);
    const bl = big ? big.split('\n') : [];
    const hose = bl.filter((l) => /^\S{12} \d{10} /.test(l));
    const q0 = hose.length ? Number(hose[0].slice(13, 23)) : -1;
    const okBig = bl.length === c6.lines && hose.length > 50000 && hose.length >= bl.length - 2 && c6.missing === 0 &&
      hose.every((l, i) => TIME.test(l.slice(0, 12)) && l.slice(13) === hoseLine(q0 + i));
    record(G, 'a long copy shows its wait (over 150 ms, 4× slower CPU) and is exact', okBig && (c6.ms < 150 || !!sawWait),
      `${bl.length} lines in ${c6.ms.toFixed(0)} ms, ${c6.fetched} blocks fetched, wait ${sawWait ? 'shown' : 'not shown'}, lost ${c6.lost}`);

    // A drop by the scrollback limit shortens the selection: 10 000 lines kept cut its start.
    await page.keyboard.press('Escape');
    await page.keyboard.press('End');
    const mA = await mirrorOf(page, ID);
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('Control+Shift+Home');
    const sA = await range(page);
    await page.evaluate(() => window.__serial.hub.set('view', { scrollback: 10000 }, 'scrollback'));
    await waitFor(page, async () => ((await mirrorOf(page, ID))?.size ?? 1e9) <= 10500, 5000);
    await page.waitForTimeout(100);
    // (read together: the stream keeps dropping lines; the selection follows at the next frame, ~250 lines behind)
    const { sB, mB } = await page.evaluate((id) => ({ sB: window.__serial.view.copySpec('none')?.range ?? null, mB: { first: window.__serial.client.mirrors.get(id).first } }), ID);
    record(G, 'a drop by the scrollback limit shortens the selection', sA && sB && sA.sLine === mA.first && sB.sLine <= mB.first && sB.sLine >= mB.first - 2000 && sB.sLine > sA.sLine && sB.eLine === sA.eLine,
      `before ${sA?.sLine}…${sA?.eLine}, after ${sB?.sLine}…${sB?.eLine} (oldest kept ${mB.first})`);
    await page.evaluate(() => window.__serial.hub.set('view', { scrollback: 1000000 }, 'scrollback'));

    // A drag past the bottom edge scrolls and extends the selection.
    await page.keyboard.press('Escape');
    const m7 = await mirrorOf(page, ID);
    await page.evaluate((n) => window.__serial.view.scrollToLine(n, 'start'), m7.first + 3000);
    const d0 = await waitFor(page, () => locate(page, SEQ(m7.first + 3000), 2), 3000);
    const box = await page.locator('[data-testid=serial-layer]').boundingBox();
    await page.mouse.move(d0.x, d0.y);
    await page.mouse.down();
    await page.mouse.move(d0.x, box.y + box.height + 80, { steps: 5 });
    await page.waitForTimeout(1000);
    await page.mouse.up();
    const s7 = await range(page);
    const screen = Math.floor(box.height / 18);
    record(G, 'a drag past the bottom edge scrolls and extends', s7 && s7.sLine === m7.first + 3000 && s7.eLine - s7.sLine > 2 * screen,
      `${s7?.sLine}…${s7?.eLine} (${s7 ? s7.eLine - s7.sLine + 1 : 0} lines; ${screen} rows in sight)`);

    // Shift+PgUp from the caret line: a page of whole lines ending at the bottom line in sight.
    await page.keyboard.press('Escape');
    await page.focus('[data-testid=serial-scroller]');
    await page.waitForTimeout(150);
    const sight = await rowsInSight(page);
    const caretLine = await page.evaluate(() => window.__serial.view.bottomLine());
    const geo = await page.evaluate(() => `window ${window.__serial.view.src.win.viewport} px, scroller ${document.querySelector('[data-testid=serial-scroller]').clientHeight} px, layer ${Math.round(document.querySelector('[data-testid=serial-layer]').getBoundingClientRect().height)} px`);
    await page.keyboard.press('Shift+PageUp');
    await page.keyboard.press('Shift+Home');
    const pg = (await ctrlC(page)) ?? '';
    const pgl = pg.split('\n');
    const lastSeq = Number(sight[sight.length - 1].text.slice(0, 10));
    const endSeq = Number(pgl[pgl.length - 1].slice(13, 23));
    record(G, 'Shift+PgUp from the caret line', pgl.length >= sight.length - 2 && pgl.length <= sight.length + 1 && (endSeq === lastSeq || endSeq === lastSeq + 1) && pgl[pgl.length - 1].slice(13) === hoseLine(endSeq),
      `${pgl.length} lines (${sight.length} in sight, ${sight[0].text.slice(0, 10)}…${lastSeq}; caret line ${caretLine}; ${geo}), last ${short(pgl[pgl.length - 1])}`);

    // A filtered view (show only lines ending in 7): the copy holds only the lines it shows.
    await page.keyboard.press('Escape');
    await page.keyboard.press('End');
    await page.keyboard.press('Control+Shift+f');
    await page.waitForSelector('[data-testid=serial-filter-field]');
    await page.click('[data-testid=serial-filter-regex]');
    await page.fill('[data-testid=serial-filter-field]', '^\\d{9}7 ');
    await waitFor(page, async () => (await page.evaluate(() => window.__serialReading.filter('dev-fire-hose')?.done)), 8000);
    const m8 = await mirrorOf(page, ID);
    const F0 = m8.first + 5007 - ((m8.first + 5007) % 10) + 7, F1 = F0 + 1000;
    await page.evaluate((n) => window.__serial.view.scrollToLine(n, 'start'), F0);
    const f0 = await waitFor(page, () => locate(page, SEQ(F0), 0), 3000);
    await page.mouse.click(f0.x, f0.y);
    await page.evaluate((n) => window.__serial.view.scrollToLine(n, 'end'), F1);
    const f1 = await waitFor(page, () => locate(page, SEQ(F1), 'end'), 3000);
    await page.keyboard.down('Shift');
    await page.mouse.click(f1.x, f1.y);
    await page.keyboard.up('Shift');
    const fl = ((await menuCopy(page, await locate(page, SEQ(F1), 4), 'serial-menu-copy-times')) ?? '').split('\n');
    const okF = fl.length === 101 && fl.every((l, i) => l === hoseLine(F0 + 10 * i));
    record(G, 'selection over a filtered view copies only the lines shown', okF, `${fl.length} lines ${short(fl[0])} … ${short(fl[fl.length - 1])}`);

    // A "9 lines hidden" bar opens in place: the nine lines appear between its rows.
    await page.keyboard.press('Escape');
    // (S6a, D269) The bar is clicked as a visitor would: where it stands once it has stood still for two frames and is
    // the element under that point (not Playwright's element click, whose scroll-into-view scrolls the scroller for a
    // button in the sticky layer), not at a point read before the page settled after Escape.
    await page.waitForFunction(() => !window.__serial.view.hasSelection, null, { timeout: 2000 }).catch(() => undefined);
    const barEl = await page.evaluateHandle(() => {
      const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
      return [...document.querySelectorAll('[data-testid=serial-rows] > div > [data-hidbtn]:not([disabled])')].find((x) => {
        const r = x.getBoundingClientRect();
        return r.top > layer.top + 40 && r.bottom < layer.top + 300;
      }) ?? null;
    });
    const bar = await barEl.evaluate((b) => (b ? { line: Number(b.parentElement.children[2].textContent.slice(0, 10)), label: b.textContent } : null));
    let okX = false, detail = 'no bar in sight';
    if (bar) {
      // a trace of what happens around the click (kept in the row's detail when it fails)
      await page.evaluate(() => {
        const tr = (window.__barTrace = []), sc = document.querySelector('[data-testid=serial-scroller]');
        const at = () => `${window.__serial.view.topLine()}`;
        tr.push(`start top ${at()} st ${Math.round(sc.scrollTop)}`);
        sc.addEventListener('scroll', () => tr.push(`scroll st ${Math.round(sc.scrollTop)} top ${at()}`));
        for (const k of ['mousedown', 'mouseup', 'click', 'focusin']) document.addEventListener(k, (e) => {
          const b = e.target?.closest?.('[data-hidbtn]');
          tr.push(`${k} ${e.target?.tagName}${b ? ` bar@${b.parentElement.children[2].textContent.slice(4, 10)}` : ''} top ${at()}`);
        }, true);
      });
      const pt = await barEl.evaluate((b) => new Promise((resolve) => {
        let prev = '', n = 0;
        const tick = () => {
          const r = b.getBoundingClientRect(), k = `${r.left},${r.top}`;
          if (k === prev && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b) return resolve({ x: r.left + r.width / 2, y: r.top + r.height / 2, line: Number(b.parentElement.children[2].textContent.slice(0, 10)) });
          prev = k;
          if (++n > 60) return resolve(null);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }));
      if (pt) {
        if (pt.line !== bar.line) bar.moved = `(its row moved from ${bar.line} before the click) `;
        bar.line = pt.line;
        await page.mouse.click(pt.x, pt.y);
      }
      let last = '';
      const seen = await waitFor(page, async () => {
        const t = (await rowsInSight(page)).map((r) => r.text);
        const i = t.findIndex((x) => x.startsWith(String(bar.line).padStart(10, '0')));
        last = `${t.length} rows in sight, ${String(bar.line)} at ${i}: ${t.slice(0, 16).map((x) => x.slice(4, 10)).join(' ')}`;
        return i >= 10 ? t.slice(i - 10, i + 1) : null;
      }, 2000);
      okX = !!seen && seen.slice(1).every((x, k) => x === hoseLine(bar.line - 9 + k));
      detail = `${bar.moved ?? ''}${pt ? '' : '(never stood still) '}"${bar.label}" above ${bar.line}: ${seen ? `${seen[1].slice(0, 10)}…${seen[10].slice(0, 10)} shown` : 'not opened'}`;
      if (!okX) {
        // what the view showed, for the next one who sees this fail
        const at = await page.evaluate(() => ({
          following: window.__serial.view.following, top: window.__serial.view.topLine(), bottom: window.__serial.view.bottomLine(),
          rows: [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => !r.hidden).slice(0, 16).map((r) => (r.children[2]?.textContent ?? '').slice(4, 10) + (r.dataset.hid ? `[${r.dataset.hid}]` : '')).join(' '),
        }));
        detail += `; last poll ${last}; view ${JSON.stringify(at)}; trace ${(await page.evaluate(() => window.__barTrace)).slice(0, 30).join(' | ')}`;
      }
      await shot(page, 'select-expanded-light');
    }
    record(G, 'a "N lines hidden" bar opens those lines in place', okX, detail);
    await page.click('[data-testid=serial-filter-clear]');
  } finally {
    await context.close();
  }
}
