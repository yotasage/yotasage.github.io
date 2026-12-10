// U3b's rows of the serial monitor's `npm run ui` (R17, D460–D467): the Logs view's tabbed reader. Five logs of an
// earlier visit (ui-u3a.mjs's seedFive) open in five tabs; a press previews in one reused tab and a double-click keeps
// it; in each tab Ctrl+A and Ctrl+C copy the log's exact text, find and a filter work, and Download gives the file;
// the tab keys (← → Home End, Delete, Enter) and ×, middle-click; Delete in a tab's head asks and then closes the tab;
// a log still being written opens up to the moment it was read and Reload brings the lines since; a 100 MB log opens
// with its progress shown while the page keeps its frames (area logs). At 390 px one log at a time with a picker of
// the open ones, 40 px targets and no sideways scroll (area phone). Shots out/serial-shots/u3b-*.png.
import { record } from './lib.mjs';
import { openArea, pct, shot, startFrames, stopFrames, waitFor } from './ui-lib.mjs';
import { openLogs, seedFive, toMonitor } from './ui-u3a.mjs';

const LAB = 'dev-lab-board';
const DET = '[data-testid=serial-logview-details]';
const BODY = '[data-testid=serial-logtab-body]';
const ROW = (S, id) => `[data-testid=serial-log-row][data-row="${S}/${id}"]`;

const tabs = (page) => page.$$eval('[data-testid=serial-logtab]', (els) => els.map((e) => ({ key: e.dataset.key, preview: 'preview' in e.dataset, on: e.getAttribute('aria-selected') === 'true' })));
const tabText = (list) => list.map((x) => `${x.key.split('/').pop()}${x.preview ? '*' : ''}${x.on ? '<' : ''}`).join(' ');
const focusedKey = (page) => page.evaluate(() => document.activeElement?.dataset?.key ?? document.activeElement?.dataset?.testid ?? document.activeElement?.tagName);

/** Waits until the shown tab is `key`'s and its log is read (`phase`, ready by default). */
const shown = (page, key, phase = 'ready', ms = 8000) => waitFor(page, () => page.evaluate(([d, k, p]) => {
  const el = document.querySelector(d);
  return !!el && el.dataset.key === k && el.dataset.phase === p;
}, [DET, key, phase]), ms);

/** Unfolds every folded group of the tree. */
const unfold = (page) => page.evaluate(() => {
  for (const el of document.querySelectorAll('[data-testid=serial-view-logs] [role=treeitem][aria-expanded=false]')) el.click();
});

/** The shown tab's terminal: its drawn rows' texts. */
const rowsShown = (page) => page.$$eval(`${BODY} [data-testid=serial-rows] > div`, (els) => els.filter((e) => !e.hidden).map((e) => e.children[2]?.textContent ?? '').filter((x) => x.trim()));

async function copyAll(page) {
  await page.click(`${BODY} [data-testid=serial-scroller]`);
  await page.keyboard.press('Control+a');
  const before = await page.evaluate(() => window.__serialCopy?.count ?? 0);
  await page.keyboard.press('Control+c');
  const done = await waitFor(page, async () => (await page.evaluate(() => window.__serialCopy?.count ?? 0)) > before, 5000, 30);
  if (!done) return null;
  return (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
}

/** An earlier visit's 100 MB CSV log written into OPFS as the journal writes it; returns its entry and line count. */
async function seedBig(page, session = 's-u3bbig-bbbbbb') {
  return page.evaluate(async (s) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('serial', { create: true });
    const dir = await root.getDirectoryHandle(s, { create: true });
    const wall = Date.now() - 3 * 3600_000;
    const w = await (await dir.getFileHandle('j000001', { create: true })).createWritable();
    let bytes = 0, n = 0;
    const head = 'time,line\n';
    await w.write(head);
    bytes += head.length;
    while (bytes < 100e6) {
      let chunk = '';
      while (chunk.length < 1 << 20) {
        chunk += `${new Date(wall + n * 10).toISOString()},T=21.${String(n % 100).padStart(2, '0')} V=3.300 I=0.125 n=${n}\n`;
        n++;
      }
      await w.write(chunk);
      bytes += chunk.length;
    }
    await w.close();
    const entry = {
      id: 'j000001', name: 'big-2026.csv', logger: 'big', loggerId: 9, format: 'csv', index: 0, pair: { stamp: 0, wall }, stamp: 0, wall,
      state: 'closed', reason: 'stop', bytes, records: n, dest: 'browser', target: '', copied: 0, parts: 0, done: false, updated: wall + n * 10, ended: wall + n * 10, error: null,
    };
    const m = await (await dir.getFileHandle('manifest-0.json', { create: true })).createWritable();
    await m.write(JSON.stringify({ v: 1, session: s, seq: 2, started: wall, written: Date.now(), entries: [entry] }));
    await m.close();
    return { session: s, bytes, lines: n + 1 };
  }, session);
}

export async function u3bLogs(browser, base, bundle) {
  const G = 'logs';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    const seed = await seedFive(page);
    const S = seed.session;
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    // the copies below are of the lines alone
    await page.evaluate(() => {
      const hub = window.__serial.hub;
      hub.set('view', { ...hub.get().view, time: 'off' }, 'times off');
    });
    await openLogs(page);
    await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 5, 8000);
    await unfold(page);
    const ids = ['j000001', 'j000002', 'j000003', 'j000004', 'j000005'];

    // 1. A press previews in one reused tab; a double-click keeps it; five logs open in five tabs
    await page.click(ROW(S, 'j000001'));
    await shown(page, `${S}/j000001`);
    const p1 = tabText(await tabs(page));
    await page.click(ROW(S, 'j000002'));
    await shown(page, `${S}/j000002`);
    const p2 = tabText(await tabs(page));
    const italic = await page.$eval('[data-testid=serial-logtab][data-preview]', (e) => getComputedStyle(e).fontStyle).catch(() => '');
    for (const id of ids) {
      await page.dblclick(ROW(S, id));
      await shown(page, `${S}/${id}`);
    }
    const five = await tabs(page);
    const lineCounts = [];
    for (const id of ids) {
      await page.click(`[data-testid=serial-logtab][data-key="${S}/${id}"]`);
      await shown(page, `${S}/${id}`);
      lineCounts.push((await page.textContent('[data-testid=serial-logtab-count]'))?.trim());
    }
    const wantLines = ids.map((id) => seed.files[id].trimEnd().split('\n').length);
    record(G, 'U3b: a press previews a log in one reused tab (in italics), a double-click keeps it; five logs open in five tabs, each read',
      p1 === 'j000001*<' && p2 === 'j000002*<' && italic === 'italic' && five.length === 5 && five.every((x) => !x.preview) && lineCounts.every((c, i) => c?.startsWith(`${wantLines[i]} lines`)),
      `preview ${p1} → ${p2} (${italic}); kept ${tabText(five)}; ${lineCounts.join(' | ')} (want ${wantLines.join(', ')} lines)`);
    await shot(page, 'u3b-logs-1440-five');

    // 2. In each tab: Ctrl+A Ctrl+C copies the exact text; find; a filter; Download
    const each = [];
    for (const [i, id] of ids.entries()) {
      const key = `${S}/${id}`;
      await page.click(`[data-testid=serial-logtab][data-key="${key}"]`);
      await shown(page, key);
      const want = seed.files[id].trimEnd();
      const got = await copyAll(page);
      const value = `${(i + 1) * 10 + 1}.5`;
      await page.keyboard.press('Control+f');
      await page.waitForSelector(`${BODY} [data-testid=serial-find-field]`, { timeout: 3000 });
      await page.fill(`${BODY} [data-testid=serial-find-field]`, value);
      const found = await waitFor(page, async () => {
        const c = (await page.textContent(`${BODY} [data-testid=serial-find-count]`)) ?? '';
        return /1 of 1/.test(c) ? c : false;
      }, 5000);
      await page.keyboard.press('Escape');
      const findGone = await waitFor(page, async () => !(await page.isVisible(`${BODY} [data-testid=serial-find]`)), 2000);
      await page.keyboard.press('Control+Shift+f');
      await page.waitForSelector(`${BODY} [data-testid=serial-filter-field]`, { timeout: 3000 });
      await page.fill(`${BODY} [data-testid=serial-filter-field]`, value);
      const filtered = await waitFor(page, async () => {
        const r = (await rowsShown(page)).filter((x) => /^\d{4}-\d\d-\d\dT/.test(x));
        return r.length === 1 && r[0].includes(value) ? r : false;
      }, 5000);
      await page.click(`${BODY} [data-testid=serial-filter-clear]`);
      const back = await waitFor(page, async () => (await rowsShown(page)).length === want.split('\n').length, 5000);
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click(`${DET} [data-testid=serial-log-download]`)]);
      const file = (await import('node:fs')).readFileSync(await dl.path(), 'utf8');
      each.push({ id, copy: got === want, find: !!found, findGone: !!findGone, filter: !!filtered, back: !!back, dl: file === seed.files[id], got: got?.slice(0, 40) });
    }
    record(G, 'U3b: in each of the five tabs Ctrl+A Ctrl+C copies the log\'s exact text, Ctrl+F finds a value (Escape closes it), a filter shows its one line and Clear brings the rest, Download gives the file',
      each.length === 5 && each.every((x) => x.copy && x.find && x.findGone && x.filter && x.back && x.dl),
      each.map((x) => `${x.id}: copy ${x.copy}${x.copy ? '' : ` (${JSON.stringify(x.got)})`}, find ${x.find}/${x.findGone}, filter ${x.filter}/${x.back}, download ${x.dl}`).join('; '));

    // 3. The tab keys: one Tab stop, → ← Home End show and focus, Enter keeps, Delete closes; × and middle-click close
    const stops = await page.locator('[data-testid=serial-logtab][tabindex="0"]').count();
    const k = [];
    const press = async (key) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(80);
      k.push(`${key}→${String(await focusedKey(page)).split('/').pop()}`);
    };
    await page.focus(`[data-testid=serial-logtab][data-key="${S}/j000003"]`);
    await press('ArrowRight');
    const right = (await focusedKey(page)) === `${S}/j000004` && (await page.getAttribute(DET, 'data-key')) === `${S}/j000004`;
    await press('End');
    const end = (await focusedKey(page)) === `${S}/j000005`;
    await press('ArrowRight');
    const wrapped = (await focusedKey(page)) === `${S}/j000001`;
    await press('ArrowLeft');
    await press('Home');
    const home = (await focusedKey(page)) === `${S}/j000001`;
    await press('Delete');
    const del = await waitFor(page, async () => (await tabs(page)).length === 4 && (await focusedKey(page)) === `${S}/j000002`, 2000);
    await page.click(`[data-testid=serial-logtab][data-key="${S}/j000003"]`, { button: 'middle' });
    const mid = await waitFor(page, async () => (await tabs(page)).map((x) => x.key).join() === [`${S}/j000002`, `${S}/j000004`, `${S}/j000005`].join(), 2000);
    await page.click(`[data-testid=serial-logtab][data-key="${S}/j000005"] + [data-testid=serial-logtab-close]`);
    const x = await waitFor(page, async () => (await tabs(page)).length === 2, 2000);
    // a preview kept by Enter on its tab
    await page.click(ROW(S, 'j000001'));
    await shown(page, `${S}/j000001`);
    const pv = (await tabs(page)).find((t) => t.key === `${S}/j000001`)?.preview;
    await page.focus(`[data-testid=serial-logtab][data-key="${S}/j000001"]`);
    await press('Enter');
    const keptByEnter = (await tabs(page)).find((t) => t.key === `${S}/j000001`)?.preview === false;
    record(G, 'U3b: the tab keys (one Tab stop; → ← wrap, Home, End show and focus; Delete closes and the next tab takes the focus; Enter keeps a preview); × and middle-click close a tab',
      stops === 1 && right && end && wrapped && home && !!del && !!mid && !!x && pv === true && keptByEnter,
      `${stops} Tab stop; ${k.join(' ')}; Delete ${!!del}, middle-click ${!!mid}, × ${!!x}; preview ${pv} kept by Enter ${keptByEnter}; tabs ${tabText(await tabs(page))}`);

    // 4. Delete in a tab's head asks; Keep it keeps the tab, Delete closes it and removes the log
    const dk = `${S}/j000004`;
    await page.click(`[data-testid=serial-logtab][data-key="${dk}"]`);
    await shown(page, dk);
    await page.click(`${DET} [data-testid=serial-log-delete]`);
    const asked = await page.waitForSelector('[data-testid=serial-logdel-dialog]', { state: 'visible', timeout: 3000 }).then(() => true, () => false);
    await page.click('[data-testid=serial-logdel-cancel]');
    const stillOpen = (await tabs(page)).some((t) => t.key === dk);
    await page.click(`${DET} [data-testid=serial-log-delete]`);
    await page.waitForSelector('[data-testid=serial-logdel-dialog]', { state: 'visible', timeout: 3000 });
    await page.click('[data-testid=serial-logdel-go]');
    const closed = await waitFor(page, async () => !(await tabs(page)).some((t) => t.key === dk) && !(await page.isVisible(ROW(S, 'j000004'))), 4000);
    record(G, 'U3b: Delete in a tab\'s head asks first (Keep it keeps the tab); Delete closes the tab and removes the log',
      asked && stillOpen && !!closed, `asked ${asked}; kept after Keep it ${stillOpen}; closed and gone ${!!closed}; tabs ${tabText(await tabs(page))}`);

    // 5. A log still being written: its lines up to when it was opened, "Being written", Reload brings the lines since
    await toMonitor(page);
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 }).catch(() => undefined);
    await page.click('[data-device=lab-board]').catch(() => undefined);
    await waitFor(page, () => page.evaluate((id) => (window.__serial?.client?.mirrors.get(id)?.size ?? 0) >= 3, LAB), 20000);
    await page.click('[data-testid=serial-record]');
    await page.waitForTimeout(1500);
    await page.keyboard.press('Escape');
    await openLogs(page);
    const writing = '[data-testid=serial-log-row][data-status=writing]';
    await waitFor(page, () => page.isVisible(writing), 8000);
    const wkey = await page.getAttribute(writing, 'data-row');
    await page.click(writing);
    const w1 = await shown(page, wkey, 'ready', 10000);
    const lines1 = Number(((await page.textContent('[data-testid=serial-logtab-count]')) ?? '').replace(/[^\d].*$/, ''));
    const note1 = await page.textContent('[data-testid=serial-logtab-writing]').catch(() => '');
    const dlOff = await page.isDisabled(`${DET} [data-testid=serial-log-download]`);
    await page.waitForTimeout(2000);
    await page.click('[data-testid=serial-logtab-reload]');
    const w2 = await waitFor(page, async () => {
      const ph = await page.getAttribute(DET, 'data-phase');
      const n = Number(((await page.textContent('[data-testid=serial-logtab-count]')) ?? '').replace(/[^\d].*$/, ''));
      return ph === 'ready' && n > lines1 ? n : false;
    }, 10000);
    record(G, 'U3b: a log still being written opens with its lines up to then and says "Being written" (Download off); Reload reads the lines since',
      !!w1 && lines1 >= 1 && /Being written/.test(note1 ?? '') && dlOff && !!w2,
      `opened ${!!w1} with ${lines1} lines; "${(note1 ?? '').trim().slice(0, 60)}"; Download off ${dlOff}; after Reload ${w2 || 'no more lines'}`);
    await shot(page, 'u3b-logs-1440-writing');

    // 6. A 100 MB log: the share read shows in the tab, the page keeps its frames
    await toMonitor(page);
    const big = await seedBig(page);
    await openLogs(page);
    await page.evaluate(() => window.__serialLogs.api.scan());
    const bigRow = ROW(big.session, 'j000001');
    await waitFor(page, async () => {
      await unfold(page);
      return page.isVisible(bigRow);
    }, 10000);
    await startFrames(page);
    const shares = [];
    let polling = true;
    const poll = (async () => {
      while (polling) {
        const s = await page.textContent('[data-testid=serial-logtab-progress]', { timeout: 200 }).catch(() => null);
        if (s) shares.push(s);
        await page.waitForTimeout(250);
      }
    })();
    const t0 = Date.now();
    await page.dblclick(bigRow);
    const done = await shown(page, `${big.session}/j000001`, 'ready', 240000);
    const ms = Date.now() - t0;
    polling = false;
    await poll;
    const frames = await stopFrames(page);
    const nums = [...new Set(shares.map((s) => Number((/(\d+)\s*%/.exec(s) ?? [])[1])).filter((n) => n >= 0))];
    const p95 = pct(frames, 95);
    const count = (await page.textContent('[data-testid=serial-logtab-count]'))?.trim();
    const cut = await page.isVisible('[data-testid=serial-logtab-cut]');
    record(G, 'U3b: a 100 MB log opens in a tab with its progress shown (share, size and time left) and the page stays responsive (frames p95 under 50 ms while it loads)',
      !!done && nums.length >= 2 && frames.length > 20 && p95 < 50,
      `${(big.bytes / 1e6).toFixed(1)} MB, ${big.lines.toLocaleString('en-US')} lines in ${(ms / 1000).toFixed(1)} s; shares ${nums.slice(0, 8).join(',')} % ("${(shares[Math.floor(shares.length / 2)] ?? '').slice(0, 70)}"); ${frames.length} frames, p50 ${pct(frames, 50).toFixed(1)}, p95 ${p95.toFixed(1)}, longest ${Math.max(...frames).toFixed(1)} ms; ${count}; newest kept note ${cut}`);
    await shot(page, 'u3b-logs-1440-big');
  } finally {
    await context.close();
  }
}

export async function u3bPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    const seed = await seedFive(page);
    const S = seed.session;
    await openLogs(page);
    await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 5, 8000);
    await unfold(page);
    // a press shows the log alone (a preview); Keep open keeps it; the next press previews another beside it
    await page.click(ROW(S, 'j000004'));
    await shown(page, `${S}/j000004`);
    await page.click('[data-testid=serial-logtab-keep]');
    await page.click('[data-testid=serial-logview-back]');
    await page.waitForSelector('[data-testid=serial-logview-browser]', { state: 'visible', timeout: 3000 });
    await page.click(ROW(S, 'j000005'));
    await shown(page, `${S}/j000005`);
    const stripHidden = !(await page.isVisible('[data-testid=serial-logtab-list]'));
    const opts = await page.$$eval('[data-testid=serial-logtab-pick] option', (os) => os.map((o) => o.value));
    await page.selectOption('[data-testid=serial-logtab-pick]', `${S}/j000004`);
    const picked = await shown(page, `${S}/j000004`, 'ready', 3000);
    const sizes = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-logview-detail] button, [data-testid=serial-logview-detail] select')]
      .filter((e) => e.getClientRects().length).map((e) => `${e.dataset.testid ?? e.textContent.trim().slice(0, 12)}:${Math.round(e.getBoundingClientRect().height)}`));
    const small = sizes.filter((s) => Number(s.split(':').pop()) < 40);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    const termH = await page.evaluate((b) => Math.round(document.querySelector(`${b} [data-testid=serial-scroller]`)?.getBoundingClientRect().height ?? 0), BODY);
    await shot(page, 'u3b-logs-390');
    await page.click('[data-testid=serial-logtab-close-phone]');
    const closedOne = await waitFor(page, async () => (await page.$$eval('[data-testid=serial-logtab]', (e) => e.length)) === 1, 2000);
    record(G, 'U3b: 390 px: one log at a time with a picker of the open ones (no tab strip), its close and "All logs"; 40 px targets, the lines in sight, no sideways scrolling',
      stripHidden && opts.length === 2 && !!picked && small.length === 0 && sw <= 390 && termH >= 200 && !!closedOne,
      `strip hidden ${stripHidden}; picker ${opts.length} logs, picked ${!!picked}; small ${small.join(', ') || 'none'}; terminal ${termH} px high; page ${sw} px; closed ${!!closedOne}`);
  } finally {
    await context.close();
  }
}

