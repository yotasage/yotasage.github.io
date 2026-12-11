// Area `logs` of the serial monitor's `npm run ui` (S5e1): deleting a logger whose lines are kept only in this browser
// asks first (Keep it keeps it, Delete logger deletes it, Undo brings it back); the Logs section lists the closed file
// with its status and size, Download gives its bytes equal to the journal file in OPFS, Delete asks and removes the
// journal file; after a reload the earlier visit's files are listed. Firefox (the folder picker hidden, as Firefox has
// none): the editor offers "In this browser and downloads" with research-storage-view §1.4's words, the destination's
// undo and redo reach the worker, and each finished file (at an Apply, at rotation and at stop) arrives as a download
// equal to its journal file. Text contrast of the Logs section in Light, Dark and High Contrast; 390 px without
// sideways scrolling.
import { readFileSync } from 'node:fs';
import { record } from './lib.mjs';
import { openArea, shot, waitFor } from './ui-lib.mjs';
import { logAct, openLogs, pickLog, toMonitor } from './ui-u3a.mjs';

const G = 'logs';
const LAB = 'dev-lab-board';
const FIREFOX_WORDS = 'Firefox cannot write to a folder you choose. Logs are kept in this browser and downloaded when a file is finished or when you press Download.';

const list = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list);
const infos = (page) => page.evaluate(() => window.__serialLoggers.infos());
const placed = (page) => page.evaluate(() => window.__serialLoggers.placed());
const live = (page) => page.evaluate(() => window.__serialLogs.live());
const row = (id) => `[data-testid=serial-logger-row][data-id=${id}]`;
const logRow = (id) => `[data-testid=serial-log-row][data-id=${id}]`;
const undo = (page) => page.click('[data-testid=serial-undo]');
const redo = (page) => page.click('[data-testid=serial-redo]');

/** The journal file `id` of `session` (this page's when not given) as bytes, or null when it is not there. */
async function journalBytes(page, id, session) {
  const b64 = await page.evaluate(async ([i, s]) => {
    try {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('serial');
      const dir = await root.getDirectoryHandle(s ?? window.__serial.client.session);
      const buf = new Uint8Array(await (await (await dir.getFileHandle(i)).getFile()).arrayBuffer());
      let out = '';
      for (let k = 0; k < buf.length; k += 0x8000) out += String.fromCharCode(...buf.subarray(k, k + 0x8000));
      return btoa(out);
    } catch {
      return null;
    }
  }, [id, session ?? null]);
  return b64 === null ? null : Buffer.from(b64, 'base64');
}

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  return waitFor(page, () => page.evaluate((id) => (window.__serial?.client?.mirrors.get(id)?.size ?? 0) >= 3, LAB), 20000);
}

/** Record on the toolbar: the new logger's id (its editor opens). */
async function recordNow(page) {
  const before = new Set((await list(page)).map((e) => e.id));
  await page.click('[data-testid=serial-record]');
  return waitFor(page, async () => (await list(page)).find((e) => !before.has(e.id))?.id, 3000);
}

/** WCAG contrast of each matched element's text against the first opaque background behind it; the worst. */
export function worstContrast(page, selector) {
  return page.evaluate((sel) => {
    const parse = (c) => {
      const m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(c);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
    };
    const lum = ([r, g, b]) => {
      const f = (v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bgOf = (el) => {
      const layers = [];
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c && c[3] > 0) {
          layers.push(c);
          if (c[3] >= 1) break;
        }
      }
      let out = [255, 255, 255];
      for (const c of layers.reverse()) out = out.map((v, i) => v * (1 - c[3]) + c[i] * c[3]);
      return out;
    };
    let worst = Infinity;
    let at = '';
    for (const el of document.querySelectorAll(sel)) {
      if (!el.textContent.trim() || el.getClientRects().length === 0) continue;
      const fg = parse(getComputedStyle(el).color);
      if (!fg) continue;
      const bg = bgOf(el);
      const mixed = fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]));
      const [a, b] = [lum(mixed), lum(bg)].sort((x, y) => y - x);
      const r = (a + 0.05) / (b + 0.05);
      if (r < worst) {
        worst = r;
        at = el.textContent.trim().slice(0, 30);
      }
    }
    return { worst, at };
  }, selector);
}

async function edgePath(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle });
  try {
    await openLab(page);
    const recId = await recordNow(page);
    await page.waitForSelector('[data-testid=serial-le-dest-choice]', { timeout: 5000 });
    const radios = await page.locator('[data-testid=serial-le-dest-choice] input').evaluateAll((xs) => xs.map((x) => x.dataset.testid));
    const sysWords = await page.textContent('[data-testid=serial-le-dest]');
    record(G, 'Saves to offers this browser and a folder, with the system-folder words', radios.join(',') === 'serial-le-dest-browser,serial-le-dest-folder' && /system folders/.test(sysWords ?? ''),
      `${radios.join(', ')}`);
    await page.click('[data-testid=serial-le-close]');
    await waitFor(page, async () => ((await infos(page))[recId]?.records ?? 0) >= 3, 15000);

    // 1. Deleting a logger with lines kept only in this browser asks first.
    await page.click(`${row(recId)} [data-testid=serial-logger-delete]`);
    const asked = await page.waitForSelector('[data-testid=serial-remove-dialog]', { state: 'visible', timeout: 3000 }).then(() => true, () => false);
    const askText = asked ? await page.textContent('[data-testid=serial-remove-dialog]') : '';
    await page.click('[data-testid=serial-remove-cancel]').catch(() => undefined);
    const kept = await waitFor(page, async () => !(await page.isVisible('[data-testid=serial-remove-dialog]')) && (await list(page)).some((e) => e.id === recId), 2000);
    await page.click(`${row(recId)} [data-testid=serial-logger-delete]`);
    await page.click('[data-testid=serial-remove-go]');
    const gone = await waitFor(page, async () => !(await list(page)).some((e) => e.id === recId), 3000);
    await undo(page);
    const back = await waitFor(page, async () => (await list(page)).some((e) => e.id === recId) && page.isVisible(row(recId)), 3000);
    record(G, 'deleting a logger with unsaved lines asks; Keep it keeps it, Delete logger deletes it, Undo brings it back', asked && !!kept && !!gone && !!back,
      `asked ${asked} ("${(askText ?? '').replace(/\s+/g, ' ').slice(0, 90)}…"); kept ${!!kept}; deleted ${!!gone}; undone ${!!back}`);
    await waitFor(page, async () => (await infos(page))[recId]?.state === 'running', 5000);
    await page.waitForTimeout(1500);
    await page.click(`${row(recId)} [data-testid=serial-logger-stop]`);

    // 2. Logs: the closed files with status and size; Download equals the journal; Delete asks and removes it (U3a: in
    // the Logs tab's view, the file's actions with its details).
    await openLogs(page);
    const closed = await waitFor(page, async () => {
      const es = (await live(page)).filter((e) => e.logger === 'record' && e.state === 'closed');
      return es.length >= 2 ? es : null;
    }, 6000);
    const first = closed ? closed[0] : null;
    const shownRow = first ? await waitFor(page, () => page.isVisible(logRow(first.id)), 3000) : false;
    const status = first ? await page.getAttribute(logRow(first.id), 'data-status') : null;
    const meta = first ? await page.textContent(await pickLog(page, first.id)) : '';
    record(G, 'Logs lists this visit\'s closed files (status, size, time)', !!shownRow && status === 'browser' && /In this browser/.test(meta ?? ''),
      `${closed ? closed.length : 0} closed files; ${first?.name}: ${status}; "${(meta ?? '').replace(/\s+/g, ' ').slice(0, 100)}"`);
    let dlOk = false;
    let dlDetail = 'no file';
    if (first) {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), logAct(page, 'download')]);
      const got = readFileSync(await dl.path());
      const want = await journalBytes(page, first.id);
      dlOk = !!want && got.equals(want) && dl.suggestedFilename() === first.name;
      dlDetail = `${dl.suggestedFilename()}: ${got.length} bytes, journal ${want?.length} bytes, equal ${!!want && got.equals(want)}`;
    }
    record(G, 'Download from Logs gives the journal file byte for byte', dlOk, dlDetail);
    let delOk = false;
    if (first) {
      await pickLog(page, first.id);
      await logAct(page, 'delete');
      const dlg = await page.waitForSelector('[data-testid=serial-logdel-dialog]', { state: 'visible', timeout: 3000 }).then(() => true, () => false);
      const words = dlg ? await page.textContent('[data-testid=serial-logdel-dialog]') : '';
      await page.click('[data-testid=serial-logdel-go]');
      const rowGone = await waitFor(page, async () => !(await page.isVisible(logRow(first.id))), 3000);
      const fileGone = (await journalBytes(page, first.id)) === null;
      delOk = dlg && /cannot be undone/.test(words ?? '') && !!rowGone && fileGone;
      record(G, 'Delete in Logs asks, then removes the row and the journal file', delOk, `asked ${dlg}; row gone ${!!rowGone}; file gone ${fileGone}`);
    }

    // 3. Contrast of the Logs section in Light, Dark and High Contrast.
    if (await page.isVisible('[data-testid=serial-log-row]')) await page.click('[data-testid=serial-log-row]');
    const sel = ['button', '[role=treeitem] span', 'p', 'dt', 'dd', 'h2', 'h3'].map((x) => `[data-testid=serial-view-logs] ${x}`).join(', ');
    const out = [];
    let worst = Infinity;
    for (const th of ['light', 'dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await page.waitForTimeout(300);
      const c = await worstContrast(page, sel);
      worst = Math.min(worst, c.worst);
      out.push(`${th} ${c.worst.toFixed(2)} ("${c.at}")`);
      if (th !== 'light') await shot(page, `logs-1440-${th}`);
    }
    await page.click('[data-testid=serial-theme-light]');
    record(G, 'Logs text contrast ≥ 4.5 in Light, Dark and High Contrast', worst >= 4.5, out.join('; '));

    // 4. A reload: the earlier visit's files are listed (the Logs tab is kept).
    const session = await page.evaluate(() => window.__serial.client.session);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    await toMonitor(page);
    await openLab(page);
    await openLogs(page);
    const earlier = await waitFor(page, async () => page.locator(`[data-testid=serial-log-row][data-row^="${session}/"]`).count(), 8000);
    const ids = await page.locator(`[data-testid=serial-log-row][data-row^="${session}/"]`).evaluateAll((xs) => xs.map((x) => `${x.dataset.id}:${x.dataset.status}:${x.dataset.live === undefined ? 'past' : 'live'}`));
    record(G, 'after a reload the earlier visit\'s logs are listed', !!earlier && ids.every((x) => x.endsWith(':past')), ids.join(' '));
    await shot(page, 'logs-1440-light');
  } finally {
    await context.close();
  }
}

async function firefoxPath(browser, base, bundle) {
  const hide = () => {
    try {
      delete Window.prototype.showDirectoryPicker;
    } catch {
      // not configurable
    }
    try {
      delete window.showDirectoryPicker;
    } catch {
      // not there
    }
  };
  const { context, page } = await openArea(browser, base, G, { bundle, init: hide });
  const downloads = [];
  page.on('download', (d) => downloads.push(d));
  try {
    const hidden = await page.evaluate(() => typeof window.showDirectoryPicker);
    await openLab(page);
    const recId = await recordNow(page);
    await page.waitForSelector('[data-testid=serial-le-dest-choice]', { timeout: 5000 });
    const radios = await page.locator('[data-testid=serial-le-dest-choice] input').evaluateAll((xs) => xs.map((x) => x.dataset.testid.replace('serial-le-dest-', '')));
    await page.click('[data-testid=serial-le-dest-download]');
    const hint = (await waitFor(page, async () => {
      const h = await page.textContent('[data-testid=serial-le-dest-hint]');
      return h === FIREFOX_WORDS ? h : null;
    }, 3000)) || (await page.textContent('[data-testid=serial-le-dest-hint]'));
    record(G, 'Firefox (no folder picker): this browser or downloads, with research-storage-view §1.4\'s words', hidden === 'undefined' && radios.join(',') === 'browser,download' && hint === FIREFOX_WORDS,
      `showDirectoryPicker ${hidden}; ${radios.join(', ')}; "${hint}"`);

    // Undo and redo of the destination reach the entry and the worker (no new file).
    const destOf = async () => ({ e: (await list(page)).find((x) => x.id === recId)?.dest, p: (await placed(page)).find((x) => x.id === recId)?.dest });
    const s1 = await waitFor(page, async () => { const d = await destOf(); return d.e === 'download' && d.p === 'download'; }, 3000);
    const filesBefore = (await live(page)).filter((e) => e.logger === 'record').length;
    await undo(page);
    const s2 = await waitFor(page, async () => { const d = await destOf(); return d.e === 'browser' && d.p === 'browser'; }, 3000);
    await redo(page);
    const s3 = await waitFor(page, async () => { const d = await destOf(); return d.e === 'download' && d.p === 'download'; }, 3000);
    const filesAfter = (await live(page)).filter((e) => e.logger === 'record').length;
    const label = await page.getAttribute('[data-testid=serial-undo]', 'title');
    record(G, 'undo and redo of the destination (entry and worker; the open file goes on)', !!(s1 && s2 && s3) && filesAfter === filesBefore,
      `${[s1, s2, s3].map((x) => (x ? 'ok' : 'no')).join(' ')}; files ${filesBefore} → ${filesAfter}; undo "${label}"`);

    // Rotation at about 1 KB: the file closed by the Apply, the rotated one and the one stopped each download.
    await page.selectOption('[data-testid=serial-le-rotate-kind]', 'size');
    await page.fill('[data-testid=serial-le-size]', '0.001');
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-apply]'), 6000);
    await page.click('[data-testid=serial-le-apply]');
    const rotated = await waitFor(page, async () => (await live(page)).find((e) => e.logger === 'record' && e.reason === 'rotate' && e.done), 40000, 250);
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);
    await page.click(`${row(recId)} [data-testid=serial-logger-stop]`);
    const stopped = await waitFor(page, async () => {
      const es = (await live(page)).filter((e) => e.logger === 'record' && e.state === 'closed');
      return es.length >= 3 && es.every((e) => e.done) ? es : null;
    }, 10000, 250);
    await waitFor(page, async () => downloads.length >= (stopped ? stopped.length : 3), 5000);
    const rows = [];
    let equal = 0;
    for (const d of downloads) {
      const name = d.suggestedFilename();
      // two files closed in the same second share a D10 name (the browser numbers the second download)
      const got = readFileSync(await d.path());
      let e = null;
      let want = null;
      for (const c of (await live(page)).filter((x) => x.name === name)) {
        const j = await journalBytes(page, c.id);
        if (j && j.equals(got)) {
          e = c;
          want = j;
          break;
        }
      }
      const ok = !!want && got.equals(want);
      if (ok) equal++;
      rows.push(`${name} (${e?.reason ?? '?'}) ${got.length} B ${ok ? '=' : '≠'} journal`);
    }
    const reasons = new Set((stopped ?? []).map((e) => e.reason));
    record(G, 'Firefox: each finished file arrives as a download equal to its journal (at rotation and at stop)', !!rotated && !!stopped && equal === downloads.length && downloads.length === stopped.length && reasons.has('rotate') && reasons.has('stop'),
      `${downloads.length} downloads: ${rows.join('; ')}`);
    const statuses = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-log-row]')].map((r) => r.dataset.status));
    await openLogs(page);
    const shownStatuses = await waitFor(page, async () => {
      const st = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-log-row]')].map((r) => r.dataset.status));
      return st.length >= 3 && st.every((x) => x === 'downloaded') ? st : null;
    }, 4000) || (await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-log-row]')].map((r) => r.dataset.status)));
    record(G, 'Firefox: Logs shows them as downloaded and Firefox\'s words', Array.isArray(shownStatuses) && shownStatuses.length >= 3 && shownStatuses.every((s) => s === 'downloaded') && (await page.textContent('[data-testid=serial-logs-firefox]')) === FIREFOX_WORDS,
      `${(shownStatuses || statuses).join(', ')}`);
    // a logger whose files download does not ask before it goes
    await toMonitor(page);
    await page.click(`${row(recId)} [data-testid=serial-logger-delete]`);
    const noAsk = await waitFor(page, async () => !(await list(page)).some((e) => e.id === recId), 2000);
    record(G, 'a logger whose files download is deleted without the question', !!noAsk && !(await page.isVisible('[data-testid=serial-remove-dialog]')), `deleted ${!!noAsk}`);
  } finally {
    await context.close();
  }
}

async function phone(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle, viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    const recId = await recordNow(page);
    const running = await waitFor(page, async () => (await infos(page))[recId]?.state === 'running', 5000);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    await shot(page, 'logs-390');
    record(G, '390 px: Record works and nothing scrolls sideways', !!running && sw <= 390, `running ${!!running}; scroll width ${sw} px`);
  } finally {
    await context.close();
  }
}

export async function runLogs(browser, base, bundle) {
  await edgePath(browser, base, bundle);
  await firefoxPath(browser, base, bundle);
  await phone(browser, base, bundle);
}
