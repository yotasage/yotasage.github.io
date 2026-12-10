// U3a's rows of the serial monitor's `npm run ui` (R17, R22, D420–D429): the Logs tab's view. Five logs of two loggers
// over two days (an earlier visit's session written into OPFS as the journal writes it: two manifest slots and the
// journal files) show in the tree by day, then logger; a press shows a log's details; the tree's keys (WAI-ARIA tree
// pattern); Download and Delete (which asks) from the view; Open as a read-only tab on the Monitor; a file being written
// grows in its own row while nothing else in the tree changes; the Loggers section's one line to the view and no list
// left in the column (area logs). At 390 px the browser and the log are one pane at a time with a way back and 40 px
// targets (area phone). Shots out/serial-shots/u3a-*.png. The helpers are for the other areas' rows on the Logs list.
import { record } from './lib.mjs';
import { openArea, shot, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board';
const DET = '[data-testid=serial-logview-details]';
export const VIEW = '[data-testid=serial-view-logs]';

/** The Logs tab (its part loads on first use); waits for the view and its first look for logs. */
export async function openLogs(page) {
  await page.click('[data-testid=serial-ws-logs]');
  await page.waitForSelector(VIEW, { state: 'visible', timeout: 10000 });
  await waitFor(page, () => page.evaluate(() => window.__serialLogs.api.scanned), 8000);
}

/** Back to the Monitor tab. */
export async function toMonitor(page) {
  await page.click('[data-testid=serial-ws-monitor]');
  await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=serial-view-logs]')), 3000);
}

/** The file row of journal id `id` (of `session` when given), unfolding its day and logger when folded. */
export async function pickLog(page, id, session) {
  const sel = session ? `[data-testid=serial-log-row][data-row="${session}/${id}"]` : `[data-testid=serial-log-row][data-id=${id}]`;
  if (!(await page.isVisible(sel))) {
    // unfold every folded group (the file may sit in one)
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('[data-testid=serial-view-logs] [role=treeitem][aria-expanded=false]')) el.click();
    });
  }
  await page.waitForSelector(sel, { state: 'visible', timeout: 5000 });
  await page.click(sel);
  await waitFor(page, async () => (await page.getAttribute(DET, 'data-key').catch(() => null))?.endsWith(`/${id}`), 3000);
  return DET;
}

/** One of the selected log's actions (download, save, delete, openrow). */
export const logAct = (page, act) => page.click(`${DET} [data-testid=serial-log-${act}]`);

const pad = (n) => String(n).padStart(2, '0');
const nameAt = (logger, ms) => {
  const d = new Date(ms);
  return `${logger}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.csv`;
};
const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** An earlier visit's five logs: temp and volts, two yesterday and three today; returns their entries by id. */
export async function seedFive(page, session = 's-u3aold-aaaaaa') {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 5).getTime();
  const yday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0).getTime();
  const M = 60_000;
  const plan = [['j000001', 'temp', yday, 4], ['j000002', 'volts', yday + 10 * M, 6], ['j000003', 'temp', today, 3], ['j000004', 'volts', today + 10 * M, 5], ['j000005', 'temp', today + 20 * M, 7]];
  const files = {};
  const entries = plan.map(([id, logger, wall, n], k) => {
    let text = `time,${logger === 'temp' ? 'temp' : 'volts'}\n`;
    for (let i = 0; i < n; i++) text += `${new Date(wall + i * 1000).toISOString()},${(k + 1) * 10 + i}.5\n`;
    files[id] = text;
    const bytes = new TextEncoder().encode(text).length;
    return {
      id, name: nameAt(logger, wall), logger, loggerId: logger === 'temp' ? 1 : 2, format: 'csv', index: 0, pair: { stamp: 0, wall }, stamp: 0, wall,
      state: 'closed', reason: 'stop', bytes, records: n, dest: 'browser', target: '', copied: 0, parts: 0, done: false, updated: wall + n * 1000, ended: wall + n * 1000, error: null,
    };
  });
  await page.evaluate(async ([s, es, fs]) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('serial', { create: true });
    const dir = await root.getDirectoryHandle(s, { create: true });
    const put = async (name, text) => {
      const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await w.write(text);
      await w.close();
    };
    for (const [id, text] of Object.entries(fs)) await put(id, text);
    await put('manifest-0.json', JSON.stringify({ v: 1, session: s, seq: 2, started: es[0].wall, written: Date.now(), entries: es }));
  }, [session, entries, files]);
  return { session, entries: Object.fromEntries(entries.map((e) => [e.id, e])), files, today: dayOf(today), yday: dayOf(yday) };
}

/** The tree as `kind:label` (days by date, loggers by name, files by journal id), in the order shown. */
const treeOrder = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-view-logs] [role=treeitem]')].map((el) => {
  const t = el.dataset.testid;
  if (t === 'serial-logtree-day') return `day:${el.dataset.day}`;
  if (t === 'serial-logtree-logger') return `logger:${el.querySelector('span:nth-of-type(3)')?.textContent ?? '?'}`;
  return `file:${el.dataset.id}`;
}));

const focused = (page) => page.evaluate(() => document.activeElement?.dataset?.key ?? document.activeElement?.dataset?.testid ?? document.activeElement?.tagName);

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  return waitFor(page, () => page.evaluate((id) => (window.__serial?.client?.mirrors.get(id)?.size ?? 0) >= 3, LAB), 20000);
}

export async function u3aLogs(browser, base, bundle) {
  const G = 'logs';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    const seed = await seedFive(page);
    const S = seed.session;
    // 1. The Loggers section's line to the view; no list left in the column
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    const link = await page.isVisible('[data-testid=serial-logs-open]');
    const leftList = await page.locator('#serial-left-pane [data-testid=serial-log-row], [data-testid=serial-logs-head]').count();
    await page.click('[data-testid=serial-logs-open]');
    await page.waitForSelector(VIEW, { state: 'visible', timeout: 10000 });
    const tab = await page.getAttribute('[data-testid=serial-ws-logs]', 'aria-selected');
    record(G, 'U3a: the Loggers section ends with one line to the Logs tab, and the column holds no Logs list', link && leftList === 0 && tab === 'true', `link ${link}; rows in the column ${leftList}; Logs tab selected ${tab}`);

    // 2. The tree by day, then logger
    await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 5, 8000);
    const order = (await treeOrder(page)).join(' ');
    const want = `day:${seed.today} logger:temp file:j000005 file:j000003 logger:volts file:j000004 day:${seed.yday} logger:volts file:j000002 logger:temp file:j000001`;
    const sizes = await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"] [data-testid=serial-log-size]`).allTextContents();
    const chips = await page.locator(`[data-testid=serial-log-row][data-row="${S}/j000005"]`).textContent();
    const dayText = await page.textContent(`[data-testid=serial-logtree-day][data-day="${seed.today}"]`);
    record(G, 'U3a: five logs of two loggers over two days show by day (newest first), then logger (by its newest file), each file with its state and size',
      order === want && sizes.every((s) => /\d+ B$/.test(s.trim())) && /browser/.test(chips ?? '') && /^›?Today · /.test((dayText ?? '').trim()) && /3 files/.test(dayText ?? ''),
      `${order}${order === want ? '' : ` (want ${want})`}; sizes ${sizes.join(', ')}; "${(dayText ?? '').trim()}"`);
    await shot(page, 'u3a-logs-1440-tree');

    // 3. A press shows the log's details
    await pickLog(page, 'j000005', S);
    const det = (await page.textContent(DET)) ?? '';
    const e5 = seed.entries.j000005;
    const name = (await page.textContent('[data-testid=serial-logview-name]'))?.trim();
    const size = (await page.textContent('[data-testid=serial-logview-size]'))?.trim();
    const lines = (await page.textContent('[data-testid=serial-logview-lines]'))?.trim();
    const sel = await page.getAttribute(`[data-testid=serial-log-row][data-row="${S}/j000005"]`, 'aria-selected');
    record(G, 'U3a: a press on a file shows its details (name, logger, format, size, lines, state, where, started, ended, visit) with Open, Download, Save to folder and Delete',
      name === e5.name && size === `${e5.bytes} B` && lines === '7' && /CSV/.test(det) && /In this browser/.test(det) && /earlier visit/.test(det) && /temp \(no longer a logger\)/.test(det) && sel === 'true' && (await page.locator(`${DET} button`).count()) >= 4,
      `${name}; ${size}; ${lines} lines; selected ${sel}; "${det.replace(/\s+/g, ' ').slice(0, 160)}"`);
    await shot(page, 'u3a-logs-1440-details');

    // 4. The tree's keys
    const stops = await page.locator('[data-testid=serial-view-logs] [role=treeitem][tabindex="0"]').count();
    const k = [];
    const press = async (key) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(60);
      k.push(`${key}→${await focused(page)}`);
    };
    await page.focus(`[data-testid=serial-log-row][data-row="${S}/j000005"]`);
    await press('ArrowUp');
    const onLogger = (await focused(page)) === `g:${seed.today}/temp`;
    await press('ArrowLeft');
    const foldedNow = (await page.getAttribute(`[data-key="g:${seed.today}/temp"]`, 'aria-expanded')) === 'false' && !(await page.isVisible(`[data-row="${S}/j000005"]`));
    await press('ArrowRight');
    await press('ArrowRight');
    const backIn = (await focused(page)) === `f:${S}/j000005`;
    await press('End');
    const atEnd = (await focused(page)) === `f:${S}/j000001`;
    await press('Home');
    const atHome = (await focused(page)) === `d:${seed.today}`;
    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowDown');
    await press('Enter');
    const entered = (await page.getAttribute(DET, 'data-key')) === `${S}/j000003`;
    await press('Delete');
    const asked = await page.waitForSelector('[data-testid=serial-logdel-dialog]', { state: 'visible', timeout: 2000 }).then(() => true, () => false);
    await page.keyboard.press('Escape');
    const keptRow = await waitFor(page, async () => !(await page.isVisible('[data-testid=serial-logdel-dialog]')) && page.isVisible(`[data-row="${S}/j000003"]`), 2000);
    record(G, 'U3a: the tree\'s keys (one Tab stop; ↑ to the logger, ← folds, → unfolds and enters, End, Home, ↓, Enter selects, Delete asks and Escape keeps it)',
      stops === 1 && onLogger && foldedNow && backIn && atEnd && atHome && entered && asked && !!keptRow,
      `${stops} Tab stop; ${k.join(' ')}; selected by Enter ${entered}; asked ${asked}; kept ${!!keptRow}`);

    // 5. Download from the view: the journal file byte for byte
    await pickLog(page, 'j000004', S);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), logAct(page, 'download')]);
    const got = (await import('node:fs')).readFileSync(await dl.path(), 'utf8');
    record(G, 'U3a: Download in the Logs view gives the log as kept', got === seed.files.j000004 && dl.suggestedFilename() === seed.entries.j000004.name, `${dl.suggestedFilename()}: ${got.length} B, equal ${got === seed.files.j000004}`);

    // 6. Delete asks, then the row and the journal file go and the next file is selected
    await pickLog(page, 'j000002', S);
    await logAct(page, 'delete');
    const dlg = await page.waitForSelector('[data-testid=serial-logdel-dialog]', { state: 'visible', timeout: 3000 }).then(() => true, () => false);
    const words = dlg ? await page.textContent('[data-testid=serial-logdel-dialog]') : '';
    await page.click('[data-testid=serial-logdel-go]');
    const gone = await waitFor(page, async () => !(await page.isVisible(`[data-row="${S}/j000002"]`)), 3000);
    const fileGone = await page.evaluate(async (s) => {
      try {
        await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('serial')).getDirectoryHandle(s)).getFileHandle('j000002');
        return false;
      } catch {
        return true;
      }
    }, S);
    const next = await waitFor(page, async () => (await page.getAttribute(DET, 'data-key')) === `${S}/j000001` && (await focused(page)) === `f:${S}/j000001`, 2000);
    record(G, 'U3a: Delete in the Logs view asks, then removes the row and the journal file and selects the next file', dlg && /cannot be undone/.test(words ?? '') && !!gone && fileGone && !!next,
      `asked ${dlg}; row gone ${!!gone}; file gone ${fileGone}; next selected and focused ${!!next}`);

    // 7. A file being written: its row grows; nothing else in the tree changes
    await toMonitor(page);
    await openLab(page);
    const before = new Set((await page.evaluate(() => window.__serial.hub.get().loggers.list)).map((e) => e.id));
    await page.click('[data-testid=serial-record]');
    await waitFor(page, async () => (await page.evaluate(() => window.__serial.hub.get().loggers.list)).some((e) => !before.has(e.id)), 3000);
    await page.keyboard.press('Escape');
    await openLogs(page);
    const writing = '[data-testid=serial-log-row][data-status=writing]';
    await waitFor(page, () => page.isVisible(writing), 8000);
    await page.click(writing);
    await page.evaluate(() => {
      const tree = document.querySelector('[data-testid=serial-logs-list]');
      const w = tree.querySelector('[data-status=writing] [data-testid=serial-log-size]');
      window.__u3aMut = { other: 0, own: 0 };
      window.__u3aObs = new MutationObserver((ms) => {
        for (const m of ms) {
          if (w.contains(m.target)) window.__u3aMut.own++;
          else window.__u3aMut.other++;
        }
      });
      window.__u3aObs.observe(tree, { subtree: true, childList: true, characterData: true, attributes: true });
    });
    const seen = [];
    for (let i = 0; i < 6; i++) {
      seen.push((await page.textContent(`${writing} [data-testid=serial-log-size]`))?.trim());
      await page.waitForTimeout(500);
    }
    const detSize = (await page.textContent('[data-testid=serial-logview-size]'))?.trim();
    const mut = await page.evaluate(() => {
      window.__u3aObs.disconnect();
      return window.__u3aMut;
    });
    const offOpen = await page.isDisabled(`${DET} [data-testid=serial-log-openrow]`);
    const offDel = await page.isDisabled(`${DET} [data-testid=serial-log-delete]`);
    const distinct = new Set(seen).size;
    record(G, 'U3a: while a logger writes, its file\'s size grows in its own row and in the details (Open and Delete off) and nothing else in the tree changes',
      distinct >= 3 && mut.own > 0 && mut.other === 0 && !!detSize && offOpen && offDel,
      `sizes ${seen.join(' → ')}; details ${detSize}; changes in the row ${mut.own}, elsewhere ${mut.other}; Open off ${offOpen}, Delete off ${offDel}`);
    await shot(page, 'u3a-logs-1440-writing');

    // 8. Open: the log as a read-only tab on the Monitor
    await pickLog(page, 'j000005', S);
    await logAct(page, 'openrow');
    const opened = await waitFor(page, () => page.evaluate(() => {
      const m = [...window.__serial.client.mirrors.entries()].find(([k2, v]) => k2.startsWith('file-') && v.state.kind === 'closed' && v.end >= 7);
      return !!m && !document.querySelector('[data-testid=serial-view-logs]');
    }), 10000);
    record(G, 'U3a: Open in the Logs view opens the log as a read-only tab on the Monitor', !!opened, `opened on the Monitor ${!!opened}`);
  } finally {
    await context.close();
  }
}

export async function u3aPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    const seed = await seedFive(page);
    const S = seed.session;
    await openLogs(page);
    await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 5, 8000);
    const listOnly = (await page.isVisible('[data-testid=serial-logview-browser]')) && !(await page.isVisible('[data-testid=serial-logview-detail]'));
    const heights = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-view-logs] [role=treeitem], [data-testid=serial-view-logs] button')].filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().height)));
    const sw1 = await page.evaluate(() => document.documentElement.scrollWidth);
    await shot(page, 'u3a-logs-390-list');
    await page.click(`[data-testid=serial-log-row][data-row="${S}/j000004"]`);
    const detailOnly = await waitFor(page, async () => (await page.isVisible('[data-testid=serial-logview-detail]')) && !(await page.isVisible('[data-testid=serial-logview-browser]')), 2000);
    const headFocus = (await page.evaluate(() => document.activeElement?.dataset?.testid)) === 'serial-logview-name';
    const btns = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-logview-detail] button')].filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().height)));
    const sw2 = await page.evaluate(() => document.documentElement.scrollWidth);
    await shot(page, 'u3a-logs-390-details');
    await page.click('[data-testid=serial-logview-back]');
    const backList = await waitFor(page, async () => (await page.isVisible('[data-testid=serial-logview-browser]')) && !(await page.isVisible('[data-testid=serial-logview-detail]')), 2000);
    const rowFocus = (await focused(page)) === `f:${S}/j000004`;
    record(G, 'U3a: 390 px: the Logs view shows the browser first, a press shows the log alone (focus on its name) and "All logs" goes back to the row; 40 px targets, no sideways scrolling',
      listOnly && !!detailOnly && headFocus && !!backList && rowFocus && heights.every((h) => h >= 40) && btns.every((h) => h >= 40) && sw1 <= 390 && sw2 <= 390,
      `list only ${listOnly}; details only ${!!detailOnly} (focus on the name ${headFocus}); back ${!!backList} (row focused ${rowFocus}); smallest row or button ${Math.min(...heights)} px, details' buttons ${Math.min(...btns)} px; page ${sw1}/${sw2} px`);
  } finally {
    await context.close();
  }
}
