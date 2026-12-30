// Area `recover` of the serial monitor's `npm run ui` (S5e2, D7, D195, D196): two loggers on the lab board, one kept in
// this browser and one copying to a folder (an OPFS folder kept in IndexedDB stands in for a picked one, as headless
// Edge cannot drive the picker); the tab is killed (closed without unload; its worker dies with it) and the page opened
// again in the same profile. The note offers both logs: the folder logger's file is finished in the folder by itself
// ("resumed"), its parts and the rest of the journal joined, equal to the journal byte for byte, and its parts folder
// gone; the browser logger's "Download" and "Save what was kept" give files equal to its journal. A reload offers
// neither again. Light, Dark and High Contrast text contrast of the note, and 390 px without sideways scrolling.
import { readFileSync } from 'node:fs';
import { record } from './lib.mjs';
import { openArea, session, shot, waitFor, ROUTE } from './ui-lib.mjs';
import { worstContrast } from './ui-logs.mjs';

const G = 'recover';
const LAB = 'dev-lab-board';
const STAND_IN = 'serial-folder-stand-in';
const THEMES = ['light', 'dark', 'hc'];

const list = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list);
const live = (page) => page.evaluate(() => window.__serialLogs.live());
const offers = (page) => page.evaluate(() => window.__serialSession?.offers() ?? []);

/** Bytes of an OPFS file at `path` (array of names), or null. */
async function opfsBytes(page, path) {
  const b64 = await page.evaluate(async (p) => {
    try {
      let dir = await navigator.storage.getDirectory();
      for (const n of p.slice(0, -1)) dir = await dir.getDirectoryHandle(n);
      const buf = new Uint8Array(await (await (await dir.getFileHandle(p[p.length - 1])).getFile()).arrayBuffer());
      let out = '';
      for (let k = 0; k < buf.length; k += 0x8000) out += String.fromCharCode(...buf.subarray(k, k + 0x8000));
      return btoa(out);
    } catch {
      return null;
    }
  }, path);
  return b64 === null ? null : Buffer.from(b64, 'base64');
}

const opfsHas = (page, path, dir = false) => page.evaluate(async ([p, d]) => {
  try {
    let h = await navigator.storage.getDirectory();
    for (const n of p.slice(0, -1)) h = await h.getDirectoryHandle(n);
    if (d) await h.getDirectoryHandle(p[p.length - 1]);
    else await h.getFileHandle(p[p.length - 1]);
    return true;
  } catch {
    return false;
  }
}, [path, dir]);

/** The journal up to its last whole line (what "save what was kept" keeps). */
const whole = (b) => (b ? b.subarray(0, b.lastIndexOf(0x0a) + 1) : null);

/** An OPFS folder as the kept folder (IndexedDB, as a picked one) and handed to this page at once. */
const keepStandIn = (page) => page.evaluate(async ([name]) => {
  const h = await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
  await new Promise((res, rej) => {
    const req = indexedDB.open('yotasage_serial_v1', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles');
    };
    req.onsuccess = () => {
      const tx = req.result.transaction('handles', 'readwrite');
      tx.objectStore('handles').put(h, 'folder');
      tx.oncomplete = () => { req.result.close(); res(); };
      tx.onerror = () => rej(tx.error);
    };
    req.onerror = () => rej(req.error);
  });
  window.__serialLogs.useFolder(h);
}, [STAND_IN]);

function track(page) {
  page.on('pageerror', (e) => session.pageErrors.push({ area: G, text: String(e.message).slice(0, 300) }));
  page.on('console', (m) => {
    if (m.type() === 'error') session.consoleErrors.push({ area: G, text: m.text().slice(0, 300) });
  });
  page.on('request', (r) => session.requests.push({ area: G, url: r.url() }));
  page.on('dialog', (d) => void (d.type() === 'beforeunload' ? d.accept() : d.dismiss()).catch(() => undefined));
}

export async function runRecover(browser, base, bundle) {
  const { context, page: first } = await openArea(browser, base, G, { bundle });
  let page = first;
  try {
    // 1. Two loggers on the lab board: one in this browser, one to the (stand-in) folder.
    await keepStandIn(page);
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=lab-board]');
    await waitFor(page, () => page.evaluate((id) => (window.__serial?.client?.mirrors.get(id)?.size ?? 0) >= 3, LAB), 20000);
    const made = [];
    for (let k = 0; k < 2; k++) {
      const before = new Set((await list(page)).map((e) => e.id));
      await page.click('[data-testid=serial-record]');
      made.push(await waitFor(page, async () => (await list(page)).find((e) => !before.has(e.id))?.id, 3000));
    }
    await page.evaluate((id) => window.__serialLoggers.api.setDest(id, 'folder'), made[1]);
    const names = Object.fromEntries((await list(page)).map((e) => [e.id, e.spec.name]));
    // both files open, the folder one with a part copied into the folder (the copy runs every 10 s)
    const ents = await waitFor(page, async () => {
      const es = await live(page);
      const a = es.find((e) => e.logger === names[made[0]] && e.state === 'open');
      const b = es.find((e) => e.logger === names[made[1]] && e.state === 'open');
      const parts = await page.evaluate(async (n) => {
        const out = [];
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(n);
        for await (const h of dir.values()) if (h.kind === 'directory') for await (const f of h.values()) out.push(`${h.name}/${f.name}`);
        return out;
      }, STAND_IN);
      return a && b && parts.length > 0 ? { a, b, parts } : null;
    }, 25000, 250);
    const sess = await page.evaluate(() => window.__serial.client.session);
    // a little more after the part, so the join needs the journal's rest too
    await page.waitForTimeout(1500);
    if (!ents) {
      record(G, 'a killed tab\'s logs are offered back on the next load', false, `files not ready: ${JSON.stringify(await live(page)).slice(0, 300)}`);
      return;
    }

    // 2. Kill the tab: closed without unload, its worker ends with it; then the page again in the same profile.
    await page.close({ runBeforeUnload: false });
    await new Promise((r) => setTimeout(r, 1000));
    page = await context.newPage();
    track(page);
    await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const ka = `${sess}/${ents.a.id}`, kb = `${sess}/${ents.b.id}`;
    const shown = await waitFor(page, async () => {
      const o = await offers(page);
      return o.some((x) => x.key === ka) && o.some((x) => x.key === kb) ? o : null;
    }, 15000);
    const rowsShown = await page.locator('[data-testid=serial-recover-row]').count();
    record(G, 'a killed tab\'s logs are offered back on the next load (both loggers, with what became of them)', !!shown && rowsShown >= 2,
      shown ? shown.map((o) => `${o.key.split('/')[1]} ${o.status} ${o.dest} ${o.kind}`).join('; ') : `offers ${JSON.stringify(await offers(page)).slice(0, 300)}`);

    // 3. The folder logger: resumed into the folder by itself, equal to its journal; its parts folder gone.
    const jb = whole(await opfsBytes(page, ['serial', sess, ents.b.id]));
    const resumed = await waitFor(page, async () => {
      const o = (await offers(page)).find((x) => x.key === kb);
      return o && o.state === 'saved' && o.status === 'folder' ? o : null;
    }, 15000);
    const target = resumed?.target || ents.b.target;
    const got = target ? await opfsBytes(page, [STAND_IN, target]) : null;
    const partsLeft = target ? await opfsHas(page, [STAND_IN, `${target.replace(/\.[^.]*$/, '')}.parts`], true) : true;
    const words = await page.textContent(`[data-testid=serial-recover-row][data-key="${kb}"]`).catch(() => '');
    record(G, 'a folder logger killed mid-copy resumes: the joined file equals the journal byte for byte, no parts left',
      !!resumed && !!got && !!jb && got.equals(jb) && !partsLeft && /Resumed/.test(words ?? ''),
      `${target}: ${got?.length ?? 'missing'} B, journal ${jb?.length} B (whole lines), equal ${!!got && !!jb && got.equals(jb)}; in the folder before the kill: ${ents.parts.join(', ')}; parts folder left ${partsLeft}; "${(words ?? '').slice(0, 90)}"`);

    // 4. The browser logger: Download and "Save what was kept" both equal to its journal.
    const ja = whole(await opfsBytes(page, ['serial', sess, ents.a.id]));
    const rowA = `[data-testid=serial-recover-row][data-key="${ka}"]`;
    const dlP = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
    const clicked = await page.click(`${rowA} [data-testid=serial-recover-download]`, { timeout: 8000 }).then(() => 'clicked', (e) => String(e).slice(0, 80));
    const dl = await dlP;
    if (!dl) {
      await shot(page, 'recover-nodownload');
      console.log('recover debug', clicked, JSON.stringify(await offers(page)), (await page.textContent('[data-testid=serial-recover]').catch(() => 'no bar'))?.slice(0, 300));
    }
    const said = await page.textContent('[data-testid=serial-status-message]').catch(() => '');
    const dlBytes = dl ? readFileSync(await dl.path()) : Buffer.alloc(0);
    await page.click(`${rowA} [data-testid=serial-recover-keep]`);
    const keptA = await waitFor(page, async () => {
      const o = (await offers(page)).find((x) => x.key === ka);
      return o && o.state === 'saved' && o.target ? o : null;
    }, 10000);
    const savedA = keptA ? await opfsBytes(page, [STAND_IN, keptA.target]) : null;
    record(G, '"Save what was kept" and Download give files equal to the journal', !!ja && dlBytes.equals(ja) && !!savedA && savedA.equals(ja),
      `journal ${ja?.length} B; download ${dl ? dl.suggestedFilename() : `none ("${(said ?? '').slice(0, 120)}")`} ${dlBytes.length} B equal ${!!ja && dlBytes.equals(ja)}; saved ${keptA?.target} ${savedA?.length ?? 'missing'} B equal ${!!savedA && !!ja && savedA.equals(ja)}`);

    // 5. Contrast and 390 px while the note shows.
    const cs = [];
    for (const th of THEMES) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await page.waitForTimeout(150);
      cs.push((await worstContrast(page, '[data-testid=serial-recover] p, [data-testid=serial-recover] button')).worst);
    }
    await page.click('[data-testid=serial-theme-light]');
    record(G, 'the note\'s text contrast in Light, Dark and High Contrast (≥ 4.5)', cs.every((c) => c >= 4.5), cs.map((c) => c.toFixed(2)).join(', '));
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(200);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    const vis = await page.isVisible('[data-testid=serial-recover]');
    await shot(page, 'recover-390');
    record(G, 'the note at 390 px without sideways scrolling', sw <= 390 && vis, `scroll width ${sw}; note shown ${vis}`);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 6. A reload: neither is offered again (each log once), both still in Logs.
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    await page.waitForTimeout(2500);
    const again = await offers(page);
    record(G, 'each found log is offered once (a reload offers neither again)', !again.some((o) => o.key === ka || o.key === kb), `${again.length} offered after the reload`);
  } finally {
    await page.evaluate(async (n) => {
      try {
        await (await navigator.storage.getDirectory()).removeEntry(n, { recursive: true });
      } catch {
        // gone already
      }
    }, STAND_IN).catch(() => undefined);
    await context.close();
  }
}

/** BL841: a killed tab whose lock is freed late. A second tab of the site asks for the dead session's lock before the kill,
 * so it holds it from then on: the page must not offer the logs while it is held, and must once it is free. */
export async function runRecoverLate(browser, base, bundle) {
  const { context, page: first } = await openArea(browser, base, G, { bundle });
  try {
    await first.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await first.click('[data-device=lab-board]');
    await waitFor(first, () => first.evaluate((id) => (window.__serial?.client?.mirrors.get(id)?.size ?? 0) >= 3, LAB), 20000);
    await first.click('[data-testid=serial-record]');
    const e = await waitFor(first, async () => (await live(first)).find((x) => x.state === 'open'), 15000, 250);
    await first.waitForTimeout(2500); // a few lines in the file
    const sess = await first.evaluate(() => window.__serial.client.session);
    const holder = await context.newPage();
    await holder.goto(`${base}/text-case/main`, { waitUntil: 'load', timeout: 60000 });
    await holder.evaluate((name) => void navigator.locks.request(name, () => new Promise((r) => (window.__free = r))), `serial-journal:${sess}`);
    await first.close({ runBeforeUnload: false });
    const got = await waitFor(holder, () => holder.evaluate(() => typeof window.__free === 'function'), 10000);
    const page = await context.newPage();
    track(page);
    await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    await page.waitForTimeout(4000); // nothing must happen: the looks at 0, 1 and 3 s find the lock held
    const early = (await offers(page)).length;
    await holder.evaluate(() => window.__free());
    const t0 = Date.now();
    const late = await waitFor(page, async () => (await offers(page)).find((x) => x.key === `${sess}/${e?.id}`), 13000);
    record(G, 'a killed tab whose lock is freed late: not offered while held, offered after it (BL841)', !!e && got && early === 0 && !!late,
      `${early} offered in 4 s with the lock held; ${late ? `offered ${((Date.now() - t0) / 1000).toFixed(1)} s after it was free` : 'never offered'}`);
  } finally {
    await context.close();
  }
}
