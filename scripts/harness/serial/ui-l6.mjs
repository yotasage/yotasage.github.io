// Two tools' logs in one browser (L6, D36; area `files`): the serial monitor's folder `serial/` beside Instrument control's
// `bench/`, whose page is open in a tab of its own (its worker keeps a live session there, its lock under the serial
// monitor's prefix), and a folder of a tool to come. The storage manager opened on the home page, on the serial monitor and
// on Instrument control shows the same size, that of `serial/` alone; "Clear logs" there takes the serial monitor's logs of
// closed tabs and leaves its live tab's, and every other folder's files, byte for byte.
import { record } from './lib.mjs';
import { openArea, waitFor } from './ui-lib.mjs';

const G = 'files';
const LAB = 'dev-lab-board';

/** In a page: every file of OPFS by path with its size and SHA-256, and the locks held. An open journal's file cannot be read. */
const look = (page) => page.evaluate(async () => {
  const files = {};
  const walk = async (dir, at) => {
    for await (const h of dir.values()) {
      if (h.kind === 'directory') {
        files[`${at}${h.name}/`] = { size: 0, sha: '' };
        await walk(h, `${at}${h.name}/`);
      } else {
        try {
          const b = await (await h.getFile()).arrayBuffer();
          const d = new Uint8Array(await crypto.subtle.digest('SHA-256', b));
          files[at + h.name] = { size: b.byteLength, sha: [...d.slice(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('') };
        } catch (e) {
          files[at + h.name] = { size: 0, sha: e.name };
        }
      }
    }
  };
  await walk(await navigator.storage.getDirectory(), '');
  return { files, locks: (await navigator.locks.query()).held.map((l) => l.name).sort() };
});

/** In a page: a session of a closed tab under `root`, with a log saved nowhere else, one cut short and one saved long ago. */
const plant = (page, root, session) => page.evaluate(async ([name, s]) => {
  const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true })).getDirectoryHandle(s, { create: true });
  const put = async (file, text) => {
    const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(text);
    await w.close();
  };
  const wall = Date.now() - 3 * 86_400_000;
  const text = Array.from({ length: 50 }, (_, i) => `${name} ${i}\n`).join('');
  const entry = (id, o) => ({
    id, name: `${id}-${name}.txt`, logger: `old ${name}`, loggerId: 1, format: 'text', index: 0, pair: { stamp: 0, wall }, stamp: 0, wall, state: 'closed', reason: 'stop',
    bytes: text.length, records: 50, dest: 'browser', target: '', copied: 0, parts: 0, done: false, updated: wall, ended: wall, error: null, ...o,
  });
  const entries = [entry('j000001', {}), entry('j000002', { state: 'open', reason: null, ended: 0 }), entry('j000003', { done: true })];
  for (const e of entries) await put(e.id, text);
  await put('manifest-1.json', JSON.stringify({ v: 1, session: s, seq: 1, started: wall, written: wall, entries }));
}, [root, session]);

const part = (x, root) => Object.fromEntries(Object.entries(x.files).filter(([k]) => k.startsWith(`${root}/`)));
const sizeOf = (x) => Object.values(x).reduce((a, f) => a + f.size, 0);

/** The Data tab of the site's settings on any page: the serial monitor's row and how many rows there are. */
async function dataTab(page) {
  await page.locator('[data-settings-trigger]').first().click();
  await page.click('#settings-tab-data');
  await page.waitForSelector('[data-testid=storage-extra-serial-logs]', { timeout: 10000 });
  return page.evaluate(() => ({
    bytes: Number(document.querySelector('[data-testid=storage-extra-serial-logs]').dataset.bytes),
    detail: document.querySelector('[data-testid=storage-extra-detail]').textContent,
    rows: document.querySelectorAll('[data-testid=storage-extras] > li').length,
  }));
}

export async function l6TwoTools(browser, base, bundle) {
  const a = await openArea(browser, base, G, { bundle });
  const serial = a.page;
  try {
    // the serial monitor: a live tab with one closed log; then a session of a closed tab beside it
    await serial.click('[data-device=lab-board]');
    await waitFor(serial, () => serial.evaluate((i) => (window.__serial?.client?.mirrors.get(i)?.size ?? 0) >= 3, LAB), 20000);
    await serial.click('[data-testid=serial-record]');
    await waitFor(serial, () => serial.evaluate(() => window.__serialLogs.live().some((e) => e.state === 'open')), 8000);
    await serial.waitForTimeout(1500);
    await serial.evaluate(() => window.__serialLoggers.api.stop(window.__serial.hub.get().loggers.list[0].id));
    await waitFor(serial, () => serial.evaluate(() => window.__serialLogs.live().length > 0 && !window.__serialLogs.live().some((e) => e.state === 'open')), 8000);
    await plant(serial, 'serial', 's-dead-1');
    // Instrument control in a tab of its own, and sessions of closed tabs of it and of a tool to come
    const bench = await a.context.newPage();
    await bench.goto(`${base}/instruments/main`, { waitUntil: 'load', timeout: 60000 });
    const own = await serial.evaluate(() => window.__serial.client.session);
    const benchLive = await waitFor(bench, async () => {
      const x = await look(bench);
      const s = [...new Set(Object.keys(part(x, 'bench')).map((k) => k.split('/')[1]))].filter((n) => n.startsWith('s-'));
      return s.find((n) => x.locks.includes(`serial-journal:${n}`)) ?? false;
    }, 20000, 250);
    await plant(serial, 'bench', 's-dead-1'); // the same name as the serial monitor's: only the folder tells them apart
    await plant(serial, 'log-hub', 's-dead-1');
    await serial.waitForTimeout(1500); // the live manifests come to rest
    const before = await look(serial);

    const home = await a.context.newPage();
    await home.goto(`${base}/`, { waitUntil: 'load', timeout: 60000 });
    const shown = {};
    for (const [name, page] of [['home', home], ['serial', serial], ['bench', bench]]) {
      shown[name] = await dataTab(page);
      await page.keyboard.press('Escape');
    }
    const want = sizeOf(part(before, 'serial'));
    const same = Object.values(shown).every((x) => x.rows === 1 && x.bytes === shown.home.bytes && x.detail === shown.home.detail);
    record(G, 'two tools\' logs: the storage manager shows the same size on the home page, the serial monitor and Instrument control, that of the serial monitor\'s folder alone',
      !!benchLive && same && shown.home.bytes === want && sizeOf(part(before, 'bench')) > 0,
      `${JSON.stringify(shown.home)}; serial/ ${want} B, bench/ ${sizeOf(part(before, 'bench'))} B, log-hub/ ${sizeOf(part(before, 'log-hub'))} B; Instrument control's live session ${benchLive}`);

    // clear, on the home page: no hook there, so the live tab's session stays
    await dataTab(home);
    await home.click('[data-testid=storage-extra-clear]');
    await home.click('[data-testid=storage-extra-confirm]');
    await home.waitForSelector('[data-testid=storage-extra-msg]', { timeout: 15000 });
    const msg = await home.textContent('[data-testid=storage-extra-msg]');
    const after = await look(serial);
    const live = (x, s) => Object.fromEntries(Object.entries(x.files).filter(([k]) => k.startsWith(s)));
    const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    const gone = Object.keys(live(before, 'serial/s-dead-1/')).length > 3 && Object.keys(live(after, 'serial/s-dead-1/')).length === 0;
    const serialKept = eq(live(before, `serial/${own}/`), live(after, `serial/${own}/`));
    record(G, 'two tools\' logs: Clear logs on the home page deletes the serial monitor\'s logs of a closed tab and keeps its live tab\'s, every byte of it',
      gone && serialKept && /^Freed /.test(msg) && /another open tab/.test(msg), `"${msg}"; the closed tab's ${gone ? 'gone' : 'still there'}, the live tab's ${serialKept ? 'the same' : 'changed'}`);

    // clear on the serial monitor itself: its hook empties this tab's session too
    await dataTab(serial);
    await serial.click('[data-testid=storage-extra-clear]');
    await serial.click('[data-testid=storage-extra-confirm]');
    await serial.waitForSelector('[data-testid=storage-extra-msg]', { timeout: 15000 });
    const own2 = await serial.textContent('[data-testid=storage-extra-msg]');
    const rows = await waitFor(serial, () => serial.evaluate(() => window.__serialLogs.api.rows.length === 0), 5000);
    // on Instrument control's page there is nothing of its own to clear
    const onBench = await dataTab(bench);
    const end = await look(serial);
    const others = (x) => Object.fromEntries(Object.entries(x.files).filter(([k]) => !k.startsWith('serial/')));
    const benchSame = eq(others(before), others(end)) && Object.keys(live(end, 'bench/s-dead-1/')).length > 3 && Object.keys(live(end, 'log-hub/s-dead-1/')).length > 3;
    const locks = end.locks.includes(`serial-journal:${benchLive}`);
    record(G, 'two tools\' logs: after both clears Instrument control\'s logs, of its live and its closed tab, and another tool\'s are as they were, byte for byte',
      rows && /^Freed /.test(own2) && benchSame && locks && onBench.rows === 1,
      `on the serial monitor "${own2}"; ${Object.keys(others(end)).length} files and folders of the others ${benchSame ? 'the same' : 'CHANGED'}; its live session ${locks ? 'locked still' : 'NOT locked'}`);

    // the serial monitor opened anew looks for lost logs and prunes: again only in its own folder
    await serial.reload({ waitUntil: 'load' });
    await serial.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    await waitFor(serial, () => serial.evaluate(() => window.__serialLogs?.api.scanned === true), 15000);
    const anew = await look(serial);
    const list = await serial.evaluate(() => window.__serialLogs.api.rows.map((r) => r.entry.name));
    record(G, 'two tools\' logs: the serial monitor opened again offers, lists and prunes nothing of Instrument control or another tool',
      list.length === 0 && eq(others(before), others(anew)), `${list.length} logs listed; the others ${eq(others(before), others(anew)) ? 'the same' : 'CHANGED'}`);
  } finally {
    await a.context.close().catch(() => undefined);
  }
}
