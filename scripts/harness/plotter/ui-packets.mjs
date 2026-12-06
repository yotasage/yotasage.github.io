// N10 (docs/plotter/milestones-2.md): the protocol packet table in the Analysis dock. Area "packets" (and
// "packetsnb", the same in Norwegian): a CSV of UART, SPI, I2C and CAN lines made by fixtures/protocols.mjs (frames
// known from its own encoders) gets four decoders set in the Inspector; the Packets tab lists every frame with its
// time, protocol, address/ID, data, ASCII and flags; a row click zooms the plot to that frame (roughly centred); a
// click on a frame of the decoder ribbon on the plot selects its row (also when the filter hid it: the filter is
// cleared); the search and protocol buttons filter; arrows, Home/End and Enter work on the list. Area "packetsbig":
// a VCD of 100 000 UART frames: the count, first and last frame, only the visible rows in the DOM, and a fast scroll
// over 15 000 rows timed by a Chromium trace (main-thread work per frame p95 ≤ 16 ms, no task over 50 ms).
import { expect, note, section } from './lib.mjs';
import { q, traced } from './perf-lib.mjs';
import { CANVAS, choose, closeArea, frames, openArea, openFiles, optionsOf, showFigure, waitFor, whenIdle } from './ui-lib.mjs';
import { protocolCapture, uartFlood } from './fixtures/protocols.mjs';

const TABLE = '[data-testid=plotter-packets]';
const LIST = '[data-testid=plotter-packets-list]';
const LABEL = { uart: 'UART', spi: 'SPI', i2c: 'I2C', can: 'CAN' };

async function addDecoders(page, specs) {
  await showFigure(page);
  for (let k = 0; k < specs.length; k++) {
    await page.click('[data-testid=plotter-add-decoder]');
    const block = page.locator('[data-testid=plotter-decoder]').nth(k);
    await block.waitFor({ timeout: 5000 });
    await choose(block.locator('[role=combobox]').nth(0), specs[k].protocol);
    const opts = await optionsOf(block.locator('[role=combobox]').nth(1));
    const id = (name) => opts.find((o) => o.label.includes(name))?.value;
    if (specs[k].rx) await choose(block.locator('[role=combobox]').nth(1), id(specs[k].rx));
    if (specs[k].clk) await choose(block.locator('[role=combobox]').nth(2), id(specs[k].clk));
    // A decoder starts at 115200 Bd whatever its protocol (FigureMode.tsx): CAN's 500 kBd is typed in.
    if (specs[k].baud) {
      const baud = block.locator('input').first();
      await baud.fill(String(specs[k].baud));
      await baud.press('Enter');
    }
  }
}

async function openPackets(page) {
  if (await page.locator('[data-testid=plotter-tab-packets]').isVisible().catch(() => false)) await page.click('[data-testid=plotter-tab-packets]');
  else await page.click('[data-testid=plotter-status-tab-packets]');
  await page.waitForSelector(TABLE, { timeout: 10000 });
}

const count = (page) => page.locator('[data-testid=plotter-packets-count]').innerText().catch(() => '');

/** The rows in the DOM: position, table number, times and cell texts. */
const rowsNow = (page) =>
  page.locator(`${LIST} [role=row][data-row]`).evaluateAll((els) =>
    els.map((e) => ({
      row: Number(e.dataset.row),
      n: e.dataset.n === undefined ? null : Number(e.dataset.n),
      t0: Number(e.dataset.t0),
      t1: Number(e.dataset.t1),
      sel: e.hasAttribute('data-selected'),
      cells: [...e.querySelectorAll('[role=gridcell]')].map((c) => c.textContent),
    }))
  );

const selected = async (page) => (await rowsNow(page)).find((r) => r.sel) ?? null;

function rowProblems(r, f, tag) {
  if (!r) return [`${tag}: no row`];
  const [, , proto, addr, hex, ascii, flags] = r.cells;
  const p = [];
  if (proto !== LABEL[f.protocol]) p.push(`${tag}: protocol ${proto}, not ${LABEL[f.protocol]}`);
  if (addr !== f.addr) p.push(`${tag}: address "${addr}", not "${f.addr}"`);
  if (hex !== f.hex) p.push(`${tag}: data "${hex}", not "${f.hex}"`);
  if (ascii !== f.ascii) p.push(`${tag}: ASCII "${ascii}", not "${f.ascii}"`);
  if (flags !== f.flags) p.push(`${tag}: flags "${flags}", not "${f.flags}"`);
  if (!(Math.abs(r.t0 - f.t0) <= 2e-9)) p.push(`${tag}: starts at ${r.t0}, not ${f.t0}`);
  return p;
}

const domains = (page) => page.evaluate(() => window.__plotter?.domains() ?? null);

/** Waits until the plot's X range holds [t0, t1]; returns the range and how far the frame's middle is off centre. */
async function viewOn(page, t0, t1) {
  let d = null;
  await waitFor(page, async () => {
    await whenIdle(page);
    d = await domains(page);
    return d && d.x[0] <= t0 && d.x[1] >= t1 && d.x[1] - d.x[0] < 100 * (t1 - t0 + 1e-12);
  }, 4000);
  if (!d) return { ok: false, off: NaN, d };
  const span = d.x[1] - d.x[0];
  const off = Math.abs((d.x[0] + d.x[1]) / 2 - (t0 + t1) / 2) / span;
  return { ok: d.x[0] <= t0 && d.x[1] >= t1, off, d };
}

/** Clicks the decoder ribbon's row `k` at time `t` on the plot (render/extras.ts: pills 18 px high from 6 px, 22 px apart). */
async function clickRibbon(page, k, t) {
  const d = await domains(page);
  const box = await page.locator(CANVAS).boundingBox();
  const [x, y, w] = d.boxes[0];
  const px = x + ((t - d.x[0]) / (d.x[1] - d.x[0])) * w;
  await page.mouse.click(box.x + px, box.y + y + 6 + k * 22 + 9);
}

async function flow(browser, base, lang) {
  const nb = lang === 'nb';
  const tag = nb ? ' (nb)' : '';
  const area = nb ? 'packetsnb' : 'packets';
  const cap = protocolCapture();
  const frames0 = cap.frames;
  const { context, page } = await openArea(browser, base, area, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const r = await openFiles(page, [{ name: cap.name, mimeType: 'text/csv', buffer: Buffer.from(cap.text) }], 30000);
    if (!r.done?.ok) throw new Error(`the capture did not open: ${JSON.stringify(r.done)}`);
    await addDecoders(page, [
      { protocol: 'uart', rx: 'uart_tx' },
      { protocol: 'spi', rx: 'spi_mosi', clk: 'spi_sclk' },
      { protocol: 'i2c', rx: 'i2c_sda', clk: 'i2c_scl' },
      { protocol: 'can', rx: 'can_rx', baud: 500000 },
    ]);
    await openPackets(page);
    const all = frames0.length;
    const want = nb ? `${all} av ${all}` : `${all} of ${all}`;
    await waitFor(page, async () => (await count(page)).includes(want), 8000);
    await waitFor(page, async () => (await rowsNow(page)).filter((x) => x.n !== null).length >= all, 4000);
    const rows = (await rowsNow(page)).sort((a, b) => a.row - b.row);
    const tabText = await page.locator('[data-testid=plotter-tab-packets]').innerText().catch(() => '');
    const head = await page.locator(`${LIST} [role=columnheader]`).allInnerTexts();
    const p = [];
    if (!(await count(page)).includes(want)) p.push(`count "${await count(page)}", not "${want}"`);
    frames0.forEach((f, i) => p.push(...rowProblems(rows[i], f, `row ${i + 1}`)));
    if (rows.length > all) p.push(`${rows.length} rows in the DOM for ${all} frames`);
    if (nb && (!/Pakker/.test(tabText) || head[1] !== 'Tid')) p.push(`tab "${tabText}", headers ${head.join(' | ')}`);
    expect(`packets${tag}: the four decoders' ${all} frames are listed in time order with protocol, address/ID, data, ASCII and flags (fixture encoders)`, p.slice(0, 6),
      `${all} frames; first ${rows[0]?.cells.slice(2).join(' ')}; last ${rows[all - 1]?.cells.slice(2).join(' ')}`);

    // A row click zooms to its frame (the first SPI byte), roughly centred.
    const spiAt = frames0.findIndex((f) => f.protocol === 'spi');
    await page.locator(`${LIST} [role=row][data-row="${spiAt}"]`).click();
    const target = rows[spiAt];
    const v = await viewOn(page, target.t0, target.t1);
    const sel1 = await selected(page);
    expect(`packets${tag}: a row click selects it and zooms the plot to its frame, centred`, [
      v.ok ? '' : `view ${JSON.stringify(v.d?.x)} does not hold ${target.t0}–${target.t1}`,
      v.off < 0.1 ? '' : `the frame's middle is ${(v.off * 100).toFixed(0)} % of the view off centre`,
      sel1?.row === spiAt ? '' : `selected row ${sel1?.row}`,
    ], `view ${v.d?.x.map((x) => x.toExponential(4)).join('–')}, off centre ${(v.off * 100).toFixed(1)} %`);

    // A click on the second SPI frame on the plot's ribbon (decoder row 1) selects its row.
    const second = rows[spiAt + 1];
    await page.locator(LIST).focus();
    await page.keyboard.press('Home');
    await clickRibbon(page, 1, (second.t0 + second.t1) / 2);
    await waitFor(page, async () => (await selected(page))?.row === spiAt + 1, 4000);
    const sel2 = await selected(page);
    const inView = await page.locator(`${LIST} [data-selected]`).evaluate((e) => {
      const l = e.closest('[role=grid]').getBoundingClientRect();
      const b = e.getBoundingClientRect();
      return b.top >= l.top && b.bottom <= l.bottom + 1;
    }).catch(() => false);
    expect(`packets${tag}: a click on a frame on the plot selects its row and scrolls it into view`, [
      sel2?.row === spiAt + 1 ? '' : `selected row ${sel2?.row}, not ${spiAt + 1}`,
      inView ? '' : 'the row is not in view',
    ], `row ${sel2?.row + 1} (${sel2?.cells.slice(2, 5).join(' ')})`);

    // Search and protocol filters.
    const search = page.locator('[data-testid=plotter-packets-search]');
    const shown = async (n) => { await waitFor(page, async () => (await count(page)).startsWith(`${n} `), 3000); return count(page); };
    await search.fill('ack');
    const cAck = await shown(3);
    const ackRows = (await rowsNow(page)).filter((x) => x.n !== null);
    await search.fill('');
    await page.locator(`${TABLE} button[data-protocol=can]`).click();
    const cCan = await shown(2);
    await search.fill('ext');
    const cExt = await shown(1);
    const extRow = (await rowsNow(page)).find((x) => x.n !== null);
    // A frame the filter hides, clicked on the plot: the filter is cleared and its row selected.
    await clickRibbon(page, 1, (second.t0 + second.t1) / 2);
    await waitFor(page, async () => (await count(page)).startsWith(`${all} `) && (await selected(page))?.row === spiAt + 1, 4000);
    const cleared = await count(page);
    const sel3 = await selected(page);
    const pressed = await page.locator(`${TABLE} button[aria-pressed=true]`).count();
    expect(`packets${tag}: the search and the protocol buttons filter; a hidden frame clicked on the plot clears the filter`, [
      cAck.startsWith('3 ') && ackRows.every((x) => x.cells[6] === 'ACK' && x.cells[2] === 'I2C') ? '' : `"ack": ${cAck}, rows ${ackRows.map((x) => x.cells[6]).join(',')}`,
      cCan.startsWith('2 ') ? '' : `CAN only: ${cCan}`,
      cExt.startsWith('1 ') && extRow?.cells[3] === '0x18DAF110' ? '' : `CAN + "ext": ${cExt}, ${extRow?.cells.join(' ')}`,
      cleared.startsWith(`${all} `) && sel3?.row === spiAt + 1 && pressed === 0 && (await search.inputValue()) === '' ? '' : `after the click: ${cleared}, row ${sel3?.row}, ${pressed} buttons pressed`,
    ], `ack ${cAck} · CAN ${cCan} · CAN+ext ${cExt} · cleared ${cleared}`);

    // Keyboard: Home, arrows, End, Enter (zoom), PageUp.
    await page.locator(LIST).focus();
    const keys = [];
    for (const [k, want2] of [['Home', 0], ['ArrowDown', 1], ['ArrowDown', 2], ['ArrowUp', 1], ['End', all - 1]]) {
      await page.keyboard.press(k);
      await waitFor(page, async () => (await selected(page))?.row === want2, 1500);
      const s = await selected(page);
      if (s?.row !== want2) keys.push(`${k}: row ${s?.row}, not ${want2}`);
    }
    const lastRow = await selected(page);
    await page.keyboard.press('Enter');
    const v2 = await viewOn(page, lastRow.t0, lastRow.t1);
    await page.keyboard.press('PageUp');
    const up = await selected(page);
    const active = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    const desc = await page.locator(LIST).getAttribute('aria-activedescendant');
    expect(`packets${tag}: arrows, Home/End and Page Up move the selection; Enter zooms to the frame; the list keeps the focus`, [
      ...keys,
      v2.ok && v2.off < 0.1 ? '' : `Enter: view ${JSON.stringify(v2.d?.x)} for ${lastRow.t0}–${lastRow.t1}`,
      up && up.row < all - 1 ? '' : `PageUp: row ${up?.row}`,
      active === 'plotter-packets-list' ? '' : `focus on ${active}`,
      desc === `plotter-packet-${up?.row}` ? '' : `aria-activedescendant ${desc}`,
    ], `End → row ${all}, Enter zoomed, PageUp → row ${up?.row + 1}`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runPackets(browser, base) {
  section('packets');
  await flow(browser, base, 'en');
}

export async function runPacketsNb(browser, base) {
  section('packets nb');
  await flow(browser, base, 'nb');
}

export async function runPacketsBig(browser, base) {
  section('packets big');
  const fl = uartFlood(100_000);
  const { context, page } = await openArea(browser, base, 'packetsbig', { start: 'keep' });
  try {
    const r = await openFiles(page, [{ name: fl.name, mimeType: 'text/plain', buffer: Buffer.from(fl.text) }], 90000);
    if (!r.done?.ok) throw new Error(`the flood did not open: ${JSON.stringify(r.done)}`);
    await addDecoders(page, [{ protocol: 'uart' }]);
    await openPackets(page);
    const t0 = Date.now();
    await waitFor(page, async () => (await count(page)).startsWith('100000 of 100000'), 30000);
    const listedMs = Date.now() - t0;
    await waitFor(page, async () => (await rowsNow(page)).some((x) => x.n === 0), 4000);
    const first = (await rowsNow(page)).find((x) => x.row === 0);
    const inDom = (await rowsNow(page)).length;
    await page.locator(LIST).focus();
    await page.keyboard.press('End');
    await waitFor(page, async () => (await selected(page))?.n === 99_999, 5000);
    const last = await selected(page);
    expect('packets big: 100 000 UART frames listed; first and last frame as encoded; only the visible rows in the DOM', [
      (await count(page)).startsWith('100000 of 100000') ? '' : `count "${await count(page)}"`,
      ...rowProblems(first, fl.first, 'first'),
      ...rowProblems(last, fl.last, 'last'),
      last?.cells[0] === '100000' ? '' : `last row number ${last?.cells[0]}`,
      inDom <= 60 ? '' : `${inDom} rows in the DOM`,
    ], `listed in ${listedMs} ms; ${inDom} rows in the DOM; last ${last?.cells.slice(1).join(' ')}`);

    // A fast scroll: 50 rows per animation frame over 300 frames from the top, timed by a trace.
    await page.keyboard.press('Home');
    await frames(page, 3);
    const { out, events } = await traced(page, () => page.evaluate(async () => {
      const el = document.querySelector('[data-testid=plotter-packets-list]');
      let i = 0;
      const t0 = performance.now();
      await new Promise((res) => {
        const step = () => {
          performance.mark(`ps:${i}`);
          if (i >= 300 || performance.now() - t0 > 30000) return res();
          el.scrollTop += 1200;
          i++;
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      return { n: i, top: el.scrollTop };
    }));
    const marks = events.filter((e) => /^ps:\d+$/.test(e.name)).sort((a, b) => a.ts - b.ts);
    const work = [];
    const raf = [];
    let longest = 0;
    if (marks.length > 2) {
      const { pid, tid } = marks[0];
      const tasks = events.filter((e) => e.name === 'RunTask' && e.ph === 'X' && e.pid === pid && e.tid === tid).map((e) => [e.ts, e.ts + (e.dur ?? 0)]);
      for (const [s, e] of tasks) if (s >= marks[0].ts && s <= marks[marks.length - 1].ts) longest = Math.max(longest, (e - s) / 1000);
      for (let i = 2; i + 1 < marks.length; i++) {
        const a = marks[i].ts, z = marks[i + 1].ts;
        let busy = 0;
        for (const [s, e] of tasks) if (e > a && s < z) busy += Math.min(e, z) - Math.max(s, a);
        work.push(busy / 1000);
        raf.push((z - a) / 1000);
      }
    }
    await waitFor(page, async () => (await rowsNow(page)).every((x) => x.n !== null), 4000);
    const after = await rowsNow(page);
    const firstShown = Math.min(...after.map((x) => x.row));
    const filled = after.every((x) => x.n === x.row);
    const p95 = q(work, 0.95);
    expect('packets big: a fast scroll over 15 000 rows: main-thread work per frame p95 ≤ 16 ms, no task over 50 ms, the rows filled after', [
      work.length >= 200 ? '' : `${work.length} frames measured`,
      p95 <= 16 ? '' : `work p95 ${p95.toFixed(1)} ms`,
      longest <= 50 ? '' : `a task of ${longest.toFixed(0)} ms`,
      filled ? '' : 'rows left empty or out of place after the scroll',
      after.length <= 60 ? '' : `${after.length} rows in the DOM`,
      out.top >= 300 * 1200 - 2000 ? '' : `scrolled to ${out.top} px`,
    ], `${work.length} frames: work p50 ${q(work, 0.5).toFixed(1)} / p95 ${p95.toFixed(1)} / max ${Math.max(...work).toFixed(1)} ms, rAF p95 ${q(raf, 0.95).toFixed(1)} ms, longest task ${longest.toFixed(1)} ms; at row ${firstShown}, ${after.length} rows in the DOM`);
    note('packets big: timings', `listed in ${listedMs} ms (decoding in the data core included)`);
  } finally {
    await closeArea('packetsbig', context, page);
  }
}
