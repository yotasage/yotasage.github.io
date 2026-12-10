// U4a's rows (the owner's feedback R20; docs/serial-monitor/notes-U4a.md), each in the area it belongs to and called
// at the end of that area's run: `connect` (a fake port running the lab board's program, with `sentLog`: the row's DTR
// and RTS and the Inspector's Signals in step both ways, DTR off silencing the board; Pause and Resume counted against
// the chunks the fake port gave its reader, in the terminal and a logger's records; the paused state on the row, the
// status line and the Inspector; none of it an undo entry), `loggers` (the lab board example's own logger waits while
// its port is paused, with its file open, and takes every T1 line after Resume), `keys` (the row's controls by Tab, Pause
// and Resume by Enter and Space) and `phone` (390 px: the controls in the Ports sheet are 40 px targets and work).

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board';
const NOTE = 128;
const GAP = 2;
const STATUS = /^Internal, .*T1 [\d.]+ C$/;

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, LAB))?.state === 'open', 8000);
  await waitFor(page, async () => ((await mirrorOf(page, LAB))?.size ?? 0) > 5, 8000);
}

const row = (id) => `li[data-id="${id}"]`;
const attr = (page, sel, a) => page.evaluate(([s, x]) => document.querySelector(s)?.getAttribute(x) ?? null, [sel, a]);
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);
const endOf = (page, id) => page.evaluate((i) => window.__serial.client.mirrors.get(i)?.end ?? 0, id);
const undoState = (page) => page.evaluate(() => {
  const b = document.querySelector('[data-testid=serial-undo]');
  return b ? `${b.getAttribute('title')}|${b.disabled}` : 'none';
});

/** Lines [from, end) of source `id` as { text, flags, time }, fetched where the mirror does not hold them. */
async function linesOf(page, id, from) {
  return page.evaluate(async ([i, f]) => {
    const m = window.__serial.client.mirrors.get(i);
    const a = Math.max(f, m.first);
    m.want(a, m.end);
    const t0 = performance.now();
    while (performance.now() - t0 < 3000) {
      let all = true;
      for (let n = a; n < m.end; n++) if (!m.has(n)) all = false;
      if (all) break;
      await new Promise((r) => setTimeout(r, 30));
    }
    const out = [];
    for (let n = a; n < m.end; n++) out.push(m.has(n) ? { n, text: m.text(n), flags: m.flags(n), time: m.time(n) } : { n, text: null, flags: 0, time: 0 });
    return out;
  }, [id, from]);
}

/** Pause at the row, wait `ms`, Resume at the row; what the terminal, the logger and the fake port's sentLog say. */
async function pauseRun(page, id, { ms = 2600, after = 3500, key = null, slot = null } = {}) {
  const r0 = key === null ? 0 : await page.evaluate((k) => window.__serial.client.loggers.find((l) => l.key === k)?.records ?? -1, key);
  await page.click(`${row(id)} [data-testid=serial-row-pause]`);
  const shown = await waitFor(page, async () => {
    const st = {
      row: (await attr(page, row(id), 'data-paused')) !== null,
      dot: (await attr(page, `${row(id)} [data-testid=serial-port-row] span[aria-hidden]`, 'data-state')) === 'paused',
      line: /paused/.test(await text(page, `${row(id)} [data-testid=serial-port-state]`)),
      status: (await text(page, '[data-testid=serial-status-state]')) === 'paused',
      button: (await text(page, `${row(id)} [data-testid=serial-row-pause]`)) === 'Resume',
    };
    return Object.values(st).every(Boolean) ? st : null;
  }, 3000, 30);
  const atPause = await endOf(page, id);
  await page.waitForTimeout(ms);
  const insp = await text(page, '[data-testid=serial-insp-reading]');
  const during = (await endOf(page, id)) - atPause;
  const rMid = key === null ? 0 : await page.evaluate((k) => window.__serial.client.loggers.find((l) => l.key === k)?.records ?? -1, key);
  await page.click(`${row(id)} [data-testid=serial-row-pause]`);
  const back = await waitFor(page, async () => (await attr(page, row(id), 'data-paused')) === null && (await text(page, '[data-testid=serial-status-state]')) !== 'paused', 3000, 30);
  await page.waitForTimeout(after);
  const lines = await linesOf(page, id, atPause - 1);
  const qi = lines.findIndex((l) => l.text && l.text.startsWith('Resumed after'));
  const pi = lines.findIndex((l) => l.text && l.text.startsWith('Paused:'));
  const note = qi >= 0 ? lines[qi] : null;
  const afterLines = qi >= 0 ? lines.slice(qi + 1).map((l) => l.text) : [];
  const r1 = key === null ? 0 : await page.evaluate((k) => window.__serial.client.loggers.find((l) => l.key === k)?.records ?? -1, key);
  let sent = null;
  if (slot !== null && note) {
    // the status lines the port gave its reader after the Resume note's stamp (and some time before now, so they arrived)
    sent = await page.evaluate(([s, from]) => {
      const a = window.__fakeSerial.sent(s);
      const now = performance.timeOrigin + performance.now();
      const out = { after: [], during: 0 };
      for (let i = 0; i < a.length; i += 2) {
        const line = a[i + 1].replace(/\r?\n$/, '').replace(/\r$/, '');
        if (!/^Internal, /.test(line)) continue;
        if (a[i] >= from && a[i] < now - 400) out.after.push(line);
      }
      return out;
    }, [slot, note.time]);
    sent.during = await page.evaluate(([s, from, to]) => {
      const a = window.__fakeSerial.sent(s);
      let n = 0;
      for (let i = 0; i < a.length; i += 2) if (a[i] > from && a[i] < to && /^Internal, /.test(a[i + 1])) n++;
      return n;
    }, [slot, pi >= 0 ? lines[pi].time : 0, note.time]);
  }
  return { shown, insp, during, back: !!back, pi, qi, note, afterLines, gap: !!note && (note.flags & (NOTE | GAP)) === (NOTE | GAP), r0, rMid, r1, sent };
}

/** Area `connect`: a fake port with the lab board's program (slot 0), with sentLog. */
export async function u4aConnect(browser, base, bundle) {
  const G = 'connect';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', fake: { sentLog: true } });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.evaluate(() => window.__fakeSerial.choose(0));
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-connect]');
    const id = await waitFor(page, () => page.evaluate(() => {
      const s = window.__serial.sources().find((x) => x.kind === 'port');
      return s && window.__serial.client?.mirrors.get(s.id)?.state.kind === 'open' ? s.id : null;
    }), 10000);
    if (!id) {
      record(G, 'U4a: the fake lab board port opens', false, 'not open');
      return;
    }
    await waitFor(page, async () => (await endOf(page, id)) > 3, 8000);
    const u0 = await undoState(page);

    // 1. The row's toggles and the Inspector's Signals, in step both ways; DTR off silences the board.
    const pressed = async () => ({
      rd: await attr(page, `${row(id)} [data-testid=serial-row-dtr]`, 'aria-pressed'),
      rr: await attr(page, `${row(id)} [data-testid=serial-row-rts]`, 'aria-pressed'),
      id: await attr(page, '[data-testid=serial-insp-dtr]', 'aria-pressed'),
      ir: await attr(page, '[data-testid=serial-insp-rts]', 'aria-pressed'),
    });
    // the opening batch carries the counters before the link has its signals: wait for the first batch after it
    const p0 = (await waitFor(page, async () => { const p = await pressed(); return Object.values(p).every((v) => v === 'true') ? p : null; }, 2000, 20)) || (await pressed());
    const title = await attr(page, `${row(id)} [data-testid=serial-row-dtr]`, 'title');
    let t0 = Date.now();
    await page.click(`${row(id)} [data-testid=serial-row-dtr]`);
    const dtrOff = await waitFor(page, async () => { const p = await pressed(); return p.rd === 'false' && p.id === 'false' ? p : null; }, 2000, 10);
    const dtrMs = Date.now() - t0;
    await page.waitForTimeout(1200);
    const e0 = await endOf(page, id);
    await page.waitForTimeout(2200);
    const e1 = await endOf(page, id);
    t0 = Date.now();
    await page.click(`${row(id)} [data-testid=serial-row-rts]`);
    const rtsOff = await waitFor(page, async () => { const p = await pressed(); return p.rr === 'false' && p.ir === 'false' ? p : null; }, 2000, 10);
    const rtsMs = Date.now() - t0;
    const titleOff = await attr(page, `${row(id)} [data-testid=serial-row-dtr]`, 'title');
    record(G, 'U4a: DTR off from the port\'s row silences the lab board and the Inspector\'s Signals shows it at once; RTS off from the row likewise',
      p0.rd === 'true' && p0.rr === 'true' && p0.id === 'true' && p0.ir === 'true' && !!dtrOff && dtrMs < 600 && e1 === e0 && !!rtsOff && rtsMs < 600 && /Many boards stop sending or reset when DTR changes/.test(title ?? '') && /now on/.test(title ?? '') && /now off/.test(titleOff ?? ''),
      `before ${JSON.stringify(p0)}; DTR off in both after ${dtrMs} ms, lines ${e0} → ${e1} in 2.2 s; RTS off in both after ${rtsMs} ms; title "${(title ?? '').slice(0, 60)}…"`);
    t0 = Date.now();
    await page.click('[data-testid=serial-insp-dtr]');
    await page.click('[data-testid=serial-insp-rts]');
    const bothOn = await waitFor(page, async () => { const p = await pressed(); return Object.values(p).every((v) => v === 'true') ? p : null; }, 2000, 10);
    const onMs = Date.now() - t0;
    const data = await waitFor(page, async () => (await endOf(page, id)) > e1, 3000);
    record(G, 'U4a: DTR and RTS switched on from the Inspector show on the row at once, and the board talks again', !!bothOn && onMs < 600 && !!data, `both on in row and Inspector after ${onMs} ms; data back ${!!data}`);

    // 2. Pause and Resume, counted against the fake port's sentLog, with a logger of the T1 lines.
    const key = await page.evaluate(() => window.__serial.client.addLogger({ name: 'u4a-t1', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`T1 (?<t>-?[\d.]+) C` }] }));
    await waitFor(page, () => page.evaluate((k) => (window.__serial.client.loggers.find((l) => l.key === k)?.records ?? 0) > 0, key), 4000);
    const r = await pauseRun(page, id, { key, slot: 0 });
    const afterStatus = r.afterLines.filter((x) => x && STATUS.test(x));
    const missing = r.sent ? r.sent.after.filter((x) => !afterStatus.includes(x)) : ['no sentLog'];
    record(G, 'U4a: Pause shows on the row (ring dot, "paused", Resume), the status line and the Inspector\'s Reading; nothing is taken while paused',
      !!r.shown && /^ReadingPaused since .*dropped so far/.test(r.insp) && r.during === 0 && r.rMid === r.r0 && (r.sent?.during ?? 0) >= 2,
      `shown ${JSON.stringify(r.shown)}; Inspector "${r.insp}"; ${r.during} lines and ${r.rMid - r.r0} records while paused, the port sent ${r.sent?.during ?? '?'} status lines meanwhile`);
    record(G, 'U4a: Resume takes every status line the port sent after it, in the terminal and the logger, after a note with the gap hairline',
      r.back && r.pi >= 0 && r.qi === r.pi + 1 && r.gap && !!r.sent && r.sent.after.length >= 2 && missing.length === 0 && r.r1 - r.rMid === afterStatus.length,
      `notes at ${r.pi}, ${r.qi} ("${r.note?.text ?? ''}", gap ${r.gap}); sent after Resume ${r.sent?.after.length ?? '?'}, in the terminal ${afterStatus.length}, missing ${missing.length}; logger records +${r.r1 - r.rMid}`);
    const u1 = await undoState(page);
    record(G, 'U4a: the row\'s DTR, RTS, Pause and Resume make no undo entry (they act on the device, D20)', u1 === u0, `undo before "${u0}", after "${u1}"`);
    await page.setViewportSize({ width: 1000, height: 700 });
    await shot(page, 'u4a-row-controls');
  } finally {
    await shut(context);
  }
}

/** Area `loggers`: the lab board example with its own loggers (examples not yet set up). */
export async function u4aLoggers(browser, base, bundle) {
  const G = 'loggers';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    await openLab(page);
    const tempRow = '[data-testid=serial-logger-row]';
    const running = await waitFor(page, () => page.evaluate(() => {
      const l = window.__serial.client.loggers.find((x) => x.name === 'temperature');
      return l && l.state === 'running' && l.records > 0 ? l.key : null;
    }), 8000);
    if (!running) {
      record(G, 'U4a: the lab board\'s temperature logger runs', false, 'not running');
      return;
    }
    await page.click(`${row(LAB)} [data-testid=serial-row-pause]`);
    const waits = await waitFor(page, async () => {
      const t = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((r) => r.querySelector('[data-testid=serial-logger-state]')?.textContent ?? ''), tempRow);
      return t.length && t.every((x) => /^File open, waiting for Lab board/.test(x)) ? t : null;
    }, 3000, 30);
    const fileKept = await page.evaluate((k) => window.__serial.client.loggers.find((l) => l.key === k)?.state, running);
    await page.click(`${row(LAB)} [data-testid=serial-row-pause]`);
    const again = await waitFor(page, async () => {
      const t = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((r) => r.querySelector('[data-testid=serial-logger-state]')?.textContent ?? ''), tempRow);
      return t.length && t.every((x) => !/waiting/.test(x)) ? t : null;
    }, 3000, 30);
    record(G, 'U4a: a paused port\'s loggers say "File open, waiting for <port>" and keep their files running; after Resume they run again',
      !!waits && fileKept === 'running' && !!again, `while paused ${JSON.stringify(waits)} (worker: ${fileKept}); after ${JSON.stringify(again)}`);

    const r = await pauseRun(page, LAB, { key: running, ms: 2200, after: 3300 });
    const t1 = r.afterLines.filter((x) => x && /T1 -?[\d.]+ C/.test(x)).length;
    record(G, 'U4a: the lab board example paused: no line and no record while paused; after Resume every T1 line is a record in the same file',
      r.during === 0 && r.rMid === r.r0 && r.gap && t1 >= 2 && r.r1 - r.rMid === t1,
      `${r.during} lines, ${r.rMid - r.r0} records while paused; after Resume ${t1} T1 lines, +${r.r1 - r.rMid} records; gap note ${r.gap}`);
  } finally {
    await shut(context);
  }
}

/** Area `keys`: the row's controls by Tab; Pause and Resume by Enter and Space. */
export async function u4aKeys(browser, base, bundle) {
  const G = 'keys';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);
    await page.focus(`${row(LAB)} [data-testid=serial-port-row]`);
    const order = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => document.activeElement?.dataset.testid ?? document.activeElement?.tagName));
    }
    const at = order.indexOf('serial-row-pause');
    // focus Pause, Enter pauses, Space resumes
    await page.focus(`${row(LAB)} [data-testid=serial-row-pause]`);
    await page.keyboard.press('Enter');
    const p = await waitFor(page, async () => (await attr(page, row(LAB), 'data-paused')) !== null, 2000, 30);
    const focusKept = await page.evaluate(() => document.activeElement?.dataset.testid);
    await page.keyboard.press('Space');
    const q = await waitFor(page, async () => (await attr(page, row(LAB), 'data-paused')) === null, 2000, 30);
    await page.focus(`${row(LAB)} [data-testid=serial-row-dtr]`);
    await page.keyboard.press('Space');
    const d = await waitFor(page, async () => (await attr(page, `${row(LAB)} [data-testid=serial-row-dtr]`, 'aria-pressed')) === 'false', 2000, 30);
    await page.keyboard.press('Enter');
    const d2 = await waitFor(page, async () => (await attr(page, `${row(LAB)} [data-testid=serial-row-dtr]`, 'aria-pressed')) === 'true', 2000, 30);
    record(G, 'U4a: Tab from a port\'s row reaches DTR, RTS and Pause; Enter and Space pause, resume and switch DTR, the focus stays',
      order.join(',').includes('serial-row-dtr,serial-row-rts,serial-row-pause') && at >= 2 && !!p && focusKept === 'serial-row-pause' && !!q && !!d && !!d2,
      `Tab order ${order.join(' → ')}; paused ${!!p} (focus ${focusKept}), resumed ${!!q}; DTR off ${!!d}, on ${!!d2}`);
  } finally {
    await shut(context);
  }
}

/** Area `phone`: 390 px, the controls in the Ports sheet. */
export async function u4aPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    await page.click('[data-testid=serial-nav-ports]');
    await waitFor(page, async () => (await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)) === 'left', 3000);
    const sizes = await page.evaluate(() => ['dtr', 'rts', 'pause'].map((k) => {
      const e = document.querySelector(`#serial-left-pane [data-testid=serial-row-${k}]`);
      if (!e) return null;
      const b = e.getBoundingClientRect();
      return { k, w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right) };
    }));
    await page.click('#serial-left-pane [data-testid=serial-row-pause]');
    const p = await waitFor(page, async () => (await attr(page, `#serial-left-pane ${row(LAB)}`, 'data-paused')) !== null && /paused/.test(await text(page, `#serial-left-pane ${row(LAB)} [data-testid=serial-port-state]`)), 2000, 30);
    await shot(page, 'u4a-phone-paused');
    const e0 = await endOf(page, LAB);
    await page.waitForTimeout(1500);
    const e1 = await endOf(page, LAB);
    await page.click('#serial-left-pane [data-testid=serial-row-pause]');
    const q = await waitFor(page, async () => (await attr(page, `#serial-left-pane ${row(LAB)}`, 'data-paused')) === null, 2000, 30);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    record(G, '390 px: the row\'s DTR, RTS and Pause in the Ports sheet are 40 px targets within the width; Pause holds the lines and Resume goes on',
      sizes.every((x) => x && x.h >= 40 && x.w >= 40 && x.right <= 390) && !!p && e1 === e0 && !!q && sw <= 390,
      `${JSON.stringify(sizes)}; paused ${!!p}, lines ${e0} → ${e1}; resumed ${!!q}; page width ${sw}`);
  } finally {
    await shut(context);
  }
}
