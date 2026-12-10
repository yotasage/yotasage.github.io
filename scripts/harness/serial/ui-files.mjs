// Area `files` of the serial monitor's `npm run ui` (S5d3, D19, D250–D256): the storage manager's Data tab lists the
// `serial.` keys with their meaning and the logs kept in this browser with their size; "Clear logs" asks, is refused
// while a logger writes (named), and then frees what it says. A 50 MB log generated into .local/ opens from disk as a
// read-only tab with the read's progress shown, no frame over ~100 ms on the main thread, and find works in it; a
// logger's own CSV, opened from Logs, has its times (each row's time column, against the store's own line times).
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { record, ROOT } from './lib.mjs';
import { openArea, pct, shot, startFrames, stopFrames, waitFor } from './ui-lib.mjs';
import { logAct, openLogs, toMonitor } from './ui-u3a.mjs';

const G = 'files';
const LAB = 'dev-lab-board';
const BIG = join(ROOT, '.local', 's5d3-big.csv');
const MARK_EVERY = 10_000;

async function openLab(page) {
  if (await page.isVisible('[data-testid=serial-start]')) await page.click('[data-device=lab-board]');
  else {
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-dev-lab-board]');
  }
  return waitFor(page, () => page.evaluate((i) => (window.__serial?.client?.mirrors.get(i)?.size ?? 0) >= 3, LAB), 20000);
}

const message = (page) => page.textContent('[data-testid=serial-status-message]').catch(() => '');
const loggers = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list.map((e) => ({ id: e.id, name: e.spec.name, on: e.on })));

/** The Data tab of the site's settings, its serial row (data-bytes) once loaded. */
async function dataTab(page) {
  await page.click('[data-testid=serial-title-bar] [data-settings-trigger]');
  await page.click('#settings-tab-data');
  await page.waitForSelector('[data-testid=storage-extra-serial-logs]', { timeout: 10000 });
  return Number(await page.getAttribute('[data-testid=storage-extra-serial-logs]', 'data-bytes'));
}

async function clearLogs(page) {
  await page.click('[data-testid=storage-extra-clear]');
  const ask = await page.textContent('[data-testid=storage-extra-ask]');
  await page.click('[data-testid=storage-extra-confirm]');
  await page.waitForSelector('[data-testid=storage-extra-msg]', { timeout: 15000 });
  return { ask, msg: await page.textContent('[data-testid=storage-extra-msg]') };
}

function fmt(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/** A logger-style CSV of about `mb` MB: the clock pair, the header, rows with UTC ISO times 10 ms apart. */
function bigLog(mb) {
  mkdirSync(join(ROOT, '.local'), { recursive: true });
  const t0 = Date.UTC(2026, 11, 9, 9, 0, 0);
  const parts = [`# clock pair: unix_ms=${t0} stamp_ms=1.000 local=2026-12-09T10:00:00.000+01:00\r\n`, 'time,line\r\n'];
  let size = parts[0].length + parts[1].length;
  let n = 0;
  let marks = 0;
  while (size < mb * 1e6) {
    const mark = n % MARK_EVERY === 0 ? ' MARK' : '';
    if (mark) marks++;
    const row = `${new Date(t0 + n * 10).toISOString()},T=21.${String(n % 100).padStart(2, '0')} V=3.300 I=0.125 n=${n}${mark}\r\n`;
    parts.push(row);
    size += row.length;
    n++;
  }
  writeFileSync(BIG, parts.join(''));
  return { lines: n + 2, marks, t0, bytes: statSync(BIG).size };
}

export async function runFiles(browser, base, bundle) {
  const a = await openArea(browser, base, G, { bundle });
  const page = a.page;
  try {
    // 1. Logs kept in this browser: an earlier visit's (a reload) and this visit's running logger.
    await openLab(page);
    await page.click('[data-testid=serial-record]');
    await waitFor(page, async () => (await loggers(page)).length > 0, 5000);
    await page.waitForTimeout(2500);
    let [lg] = await loggers(page);
    await page.evaluate((id) => window.__serialLoggers.api.stop(id), lg.id);
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    await openLab(page);
    [lg] = await loggers(page);
    await page.evaluate((id) => window.__serialLoggers.api.start(id), lg.id);
    await waitFor(page, () => page.evaluate(() => window.__serialLogs.live().some((e) => e.state === 'open')), 8000);
    await page.waitForTimeout(1500);
    const bytes0 = await dataTab(page);
    const detail = await page.textContent('[data-testid=storage-extra-detail]');
    const keys = await page.$$eval('[data-testid=storage-extra-keys] li', (els) => els.map((e) => e.textContent));
    const meaningful = keys.filter((k) => / · .+ · /.test(k));
    record(G, 'the Data tab lists the serial. keys with their meaning and the logs kept in this browser with their size',
      bytes0 > 0 && keys.length >= 3 && meaningful.length === keys.length && /serial\.loggers/.test(keys.join()),
      `"${detail}" (${bytes0} B); ${keys.length} keys, ${meaningful.length} with a meaning: ${keys.slice(0, 2).join(' | ').slice(0, 90)}`);
    await shot(page, 'files-storage');
    const refused = await clearLogs(page);
    const bytes1 = Number(await page.getAttribute('[data-testid=storage-extra-serial-logs]', 'data-bytes'));
    record(G, 'Clear logs asks first and is refused while a logger writes, naming it', /cannot be undone/.test(refused.ask) && refused.msg.includes(lg.name) && bytes1 >= bytes0,
      `asked "${refused.ask.slice(0, 60)}…"; "${refused.msg}"; ${bytes0} → ${bytes1} B`);
    await page.keyboard.press('Escape');
    await page.evaluate((id) => window.__serialLoggers.api.stop(id), lg.id);
    await waitFor(page, () => page.evaluate(() => !window.__serialLogs.live().some((e) => e.state === 'open')), 8000);
    await page.waitForTimeout(800);
    const before = await dataTab(page);
    const done = await clearLogs(page);
    await page.waitForTimeout(800);
    const after = Number(await page.getAttribute('[data-testid=storage-extra-serial-logs]', 'data-bytes'));
    const rows = await page.evaluate(() => window.__serialLogs.api.rows.length);
    const folderGone = await page.evaluate(() => window.__serialLogs.api.folder.kind === 'none');
    record(G, 'once the logger stopped, Clear logs frees what it says (size before − after) and the Logs list empties',
      done.msg.includes(`Freed ${fmt(before - after)}`) && before > after && rows === 0 && folderGone,
      `"${done.msg}"; ${before} → ${after} B (${fmt(before - after)}); Logs rows ${rows}`);
    await page.keyboard.press('Escape');

    // 2. A logger's own CSV from Logs: its times are the rows' time column, against the store's own line times.
    await page.evaluate(() => {
      const hub = window.__serial.hub;
      const s = hub.get();
      hub.set('loggers', { list: [...s.loggers.list, { id: 'csv1', port: 'device:lab-board', portName: 'Lab board', spec: { name: 'csvlog', format: 'csv' }, on: true, colour: '#0072b2', dest: 'browser' }] }, 'csv logger');
    });
    await page.waitForTimeout(6000);
    await page.evaluate(() => window.__serialLoggers.api.stop('csv1'));
    await waitFor(page, () => page.evaluate(() => window.__serialLogs.api.rows.some((r) => r.entry.logger === 'csvlog' && r.status !== 'writing')), 8000);
    // U3a: Open is the Logs tab's, with the selected log's details; it brings the Monitor back with the log's tab
    await openLogs(page);
    const rowSel = '[data-testid=serial-log-row]:has-text("csvlog"):not([data-status=writing])';
    if (!(await page.isVisible(rowSel))) {
      await toMonitor(page);
      await page.evaluate(() => { const r = window.__serialLogs.api.rows.find((x) => x.entry.logger === 'csvlog'); return window.__serialLogs.api.openInTab(r); });
    } else {
      await page.click(rowSel);
      await logAct(page, 'openrow');
    }
    const fileId = await waitFor(page, () => page.evaluate(() => {
      const m = [...window.__serial.client.mirrors.entries()].find(([k, v]) => k.startsWith('file-') && v.state.kind === 'closed' && v.end > 3);
      return m ? m[0] : false;
    }), 15000);
    const cmp = await page.evaluate(([fid, lab]) => {
      const f = window.__serial.client.mirrors.get(fid);
      const l = window.__serial.client.mirrors.get(lab);
      const labByText = new Map();
      for (let n = l.first; n < l.end; n++) if (l.has(n)) labByText.set(l.text(n), l.time(n));
      let rows = 0, matched = 0, worst = 0, untimed = 0;
      for (let n = f.first; n < f.end; n++) {
        if (!f.has(n)) continue;
        const text = f.text(n);
        if (text.startsWith('#') || text === 'time,line') continue;
        rows++;
        const t = f.time(n);
        if (!(t === t)) untimed++;
        const comma = text.indexOf(',');
        let line = text.slice(comma + 1);
        if (line.startsWith('"')) line = line.slice(1, -1).replace(/""/g, '"');
        if (labByText.has(line)) {
          matched++;
          worst = Math.max(worst, Math.abs(t - labByText.get(line)));
        }
      }
      return { rows, matched, worst, untimed };
    }, [fileId, LAB]);
    record(G, 'a logger\'s own CSV opened from Logs has its times (each row against the store\'s line, ≤ 50 ms)',
      !!fileId && cmp.rows >= 3 && cmp.untimed === 0 && cmp.matched >= cmp.rows * 0.9 && cmp.worst <= 50,
      `${cmp.rows} rows, ${cmp.matched} matched to the lab tab, worst |Δt| ${cmp.worst.toFixed(1)} ms, ${cmp.untimed} without a time; "${(await message(page)).slice(0, 60)}"`);

    // 3. A 50 MB log from disk: progress, no long frame, find in it, Log this value on it.
    const big = bigLog(50);
    await startFrames(page);
    const waits = [];
    const poll = setInterval(() => {
      void page.evaluate(() => {
        const w = document.querySelector('[data-testid=serial-status-wait]');
        return w ? `${w.dataset.kind}|${w.textContent}` : '';
      }).then((x) => x && waits.push(x)).catch(() => undefined);
    }, 250);
    await page.click('[data-testid=serial-save-menu]');
    const inMenu = await page.isVisible('[data-testid=serial-log-open]');
    await page.keyboard.press('Escape');
    const t0 = Date.now();
    await page.setInputFiles('[data-testid=serial-log-file]', BIG);
    const bigId = await waitFor(page, () => page.evaluate((n) => {
      const m = [...window.__serial.client.mirrors.entries()].find(([k, v]) => k.startsWith('file-') && v.end >= n && v.state.kind === 'closed');
      return m ? m[0] : false;
    }, big.lines - 1), 180000, 200);
    const readMs = Date.now() - t0;
    clearInterval(poll);
    const frames = await stopFrames(page);
    const fileWaits = waits.filter((w) => w.startsWith('files.read'));
    const shares = fileWaits.map((w) => Number((/(\d+)\s*%/.exec(w) ?? [])[1])).filter((x) => x >= 0);
    const m = await page.evaluate((id) => { const x = window.__serial.client.mirrors.get(id); return { first: x.first, end: x.end, t: x.time(x.end - 1), text: x.text(x.end - 1) }; }, bigId || 'none');
    record(G, 'a 50 MB log opens from disk with its progress shown and every line with its time',
      inMenu && !!bigId && m.end - m.first === big.lines && m.t === big.t0 + (big.lines - 3) * 10 && fileWaits.length >= 2 && new Set(shares).size >= 2,
      `Save ▾ › Open a saved log… ${inMenu}; ${(big.bytes / 1e6).toFixed(1)} MB, ${big.lines.toLocaleString('en-US')} lines in ${(readMs / 1000).toFixed(1)} s; ${fileWaits.length} wait samples, shares ${[...new Set(shares)].slice(0, 6).join(',')}%: "${(fileWaits[1] ?? fileWaits[0] ?? '').slice(11, 80)}"`);
    const longest = frames.length ? Math.max(...frames) : NaN;
    record(G, 'the page stays responsive while it reads (no frame over ~100 ms on the main thread)', frames.length > 20 && longest <= 110,
      `${frames.length} frames, p50 ${pct(frames, 50).toFixed(1)}, p99 ${pct(frames, 99).toFixed(1)}, longest ${longest.toFixed(1)} ms`);
    await page.click(`[data-testid=serial-tab][data-id="${bigId}"]`).catch(() => undefined);
    await page.keyboard.press('Control+f');
    await page.waitForSelector('[data-testid=serial-find-field]');
    await page.fill('[data-testid=serial-find-field]', 'MARK');
    const tf = Date.now();
    const count = await waitFor(page, async () => {
      const c = (await page.textContent('[data-testid=serial-find-count]')) ?? '';
      return /\d/.test(c) && !c.includes('+') ? c : false;
    }, 60000, 100);
    const n = Number(String(count).replace(/[^\d ]/g, ' ').trim().split(/\s+/).pop());
    const pick = await page.evaluate((id) => {
      const x = window.__serial.client.mirrors.get(id);
      const line = x.end - 1;
      const text = x.text(line);
      const i = text.indexOf('V=') + 2;
      return window.__serialLoggers.logValue({ source: id, line, text, start: i, end: i + 5 });
    }, bigId).then(async (ok) => {
      await page.waitForTimeout(400);
      // D253 (S6a): the editor says that a logger does not run over a finished file yet
      const note = await waitFor(page, () => page.locator('[data-testid=serial-le-filenote]').textContent().catch(() => null), 3000);
      return { ok, note, draft: await page.evaluate(() => { const d = window.__serialLoggers.api.draft; return d ? `${d.entry?.port ?? d.port ?? '?'} ${d.entry?.spec?.name ?? ''}` : ''; }) };
    });
    record(G, 'find works in the opened log (every MARK found), and Log this value makes a logger from its line, the editor saying it does not run over the file',
      n === big.marks && pick.ok && /file:/.test(pick.draft) && /finished file/.test(pick.note || ''), `"${count}" in ${Date.now() - tf} ms (want ${big.marks}); Log this value ${pick.ok}, editor "${pick.draft}", note "${pick.note || 'missing'}"`);
    await shot(page, 'files-big');
  } finally {
    rmSync(BIG, { force: true });
    await a.context.close().catch(() => undefined);
  }
}
