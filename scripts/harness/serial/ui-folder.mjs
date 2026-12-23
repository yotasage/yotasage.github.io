// Area `folder` of the serial monitor's `npm run ui` (S5e1): Edge started by path with a profile of its own (a headed
// window: the native folder dialog needs one; storage.mjs's launch, dialog and close), the page from the site under
// test. Record on the lab board, "In a folder…" in the editor picks the real test folder E:\…\.local\serial-disk-test\
// through the native dialog (Win32 messages, then UI Automation for Edge's sheet); a part reaches the folder within
// the 10 s copy, and at stop the joined file equals the journal file byte for byte with no parts folder left. Then Edge
// is closed and started again with the same profile: the page asks once ("Reconnect folder"), one click and Edge's
// "Allow" resume the copy, a reload does not ask again, and the second joined file equals its journal. When the
// dialog cannot be driven the real-folder rows are SKIP and an OPFS folder handed over by the harness stands in
// (UI_FOLDER=standin takes the stand-in without trying the dialog). The first part is looked for in the folder itself,
// the real one or the stand-in: the page's own list of this visit's files hears of a file's parts only when it closes
// (BL564: the stand-in's row read that list and so never saw a part).
// The test folder and the profile are removed afterwards, also on failure.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { record } from './lib.mjs';
import { ROUTE, session, shot, waitFor } from './ui-lib.mjs';
import { close, dialog, DISK, launch, MARKER } from './storage.mjs';

const G = 'folder';
const LAB = 'dev-lab-board';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list);
const infos = (page) => page.evaluate(() => window.__serialLoggers.infos());
const live = (page) => page.evaluate(() => window.__serialLogs.live());
const folderKind = (page) => page.evaluate(() => window.__serialLogs?.api.folder.kind ?? null);
const row = (id) => `[data-testid=serial-logger-row][data-id=${id}]`;

/** What the test folder holds: files with their sizes, parts folders with their part count. */
function disk() {
  if (!existsSync(DISK)) return [];
  return readdirSync(DISK, { withFileTypes: true }).map((d) => (d.isDirectory() ? { name: d.name, parts: readdirSync(join(DISK, d.name)).length } : { name: d.name, size: readFileSync(join(DISK, d.name)).length }));
}
const diskText = () => disk().map((x) => (x.parts !== undefined ? `${x.name}/ (${x.parts})` : `${x.name} ${x.size} B`)).join(', ') || 'empty';

async function openPage(e, base) {
  const page = await e.context.newPage();
  page.on('pageerror', (x) => session.pageErrors.push({ area: G, text: String(x.message).slice(0, 300) }));
  page.on('console', (m) => {
    if (m.type() === 'error') session.consoleErrors.push({ area: G, text: m.text().slice(0, 300) });
  });
  page.on('request', (r) => session.requests.push({ area: G, url: r.url() }));
  await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
  return page;
}

async function openLab(page) {
  await page.waitForSelector('[data-device=lab-board]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  return waitFor(page, () => page.evaluate((id) => (window.__serial?.client?.mirrors.get(id)?.size ?? 0) >= 3, LAB), 20000);
}

async function journalBytes(page, id) {
  const b64 = await page.evaluate(async (i) => {
    try {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('serial');
      const dir = await root.getDirectoryHandle(window.__serial.client.session);
      const buf = new Uint8Array(await (await (await dir.getFileHandle(i)).getFile()).arrayBuffer());
      let out = '';
      for (let k = 0; k < buf.length; k += 0x8000) out += String.fromCharCode(...buf.subarray(k, k + 0x8000));
      return btoa(out);
    } catch {
      return null;
    }
  }, id);
  return b64 === null ? null : Buffer.from(b64, 'base64');
}

/** The stand-in's joined file (an OPFS folder handed to the page). */
async function standInBytes(page, name) {
  const b64 = await page.evaluate(async (n) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('serial-folder-stand-in');
    const buf = new Uint8Array(await (await (await dir.getFileHandle(n)).getFile()).arrayBuffer());
    let out = '';
    for (let k = 0; k < buf.length; k += 0x8000) out += String.fromCharCode(...buf.subarray(k, k + 0x8000));
    return btoa(out);
  }, name);
  return Buffer.from(b64, 'base64');
}

/** What the stand-in folder holds, as `disk()` says it of the real one. */
const standInDisk = (page) => page.evaluate(async () => {
  const out = [];
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('serial-folder-stand-in');
    for await (const [name, h] of dir.entries()) {
      if (h.kind === 'file') out.push({ name, size: (await h.getFile()).size });
      else {
        let parts = 0;
        // eslint-disable-next-line no-unused-vars
        for await (const _ of h.keys()) parts++;
        out.push({ name, parts });
      }
    }
  } catch {
    // not there yet
  }
  return out;
});
const text = (list) => list.map((x) => (x.parts !== undefined ? `${x.name}/ (${x.parts})` : `${x.name} ${x.size} B`)).join(', ') || 'empty';

/** Stops the logger and waits for its file to be joined; compares it with its journal. */
/** `skipIds`: joined names of earlier files (journal ids start again at j000001 in each session). */
async function joinedRow(page, recId, label, standIn, skipIds = new Set()) {
  const t0 = Date.now();
  await page.click(`${row(recId)} [data-testid=serial-logger-stop]`);
  const e = await waitFor(page, async () => (await live(page)).find((x) => x.logger === 'record' && x.state === 'closed' && x.done && x.target && !skipIds.has(x.target)), 15000, 200);
  const ms = Date.now() - t0;
  if (!e) {
    const es = (await live(page)).filter((x) => x.logger === 'record').map((x) => `${x.name} ${x.state} ${x.dest} done=${x.done} target=${x.target}`);
    const fk = await folderKind(page);
    record(G, label, false, `not joined within 15 s; folder ${fk}; entries: ${es.join('; ')}; disk: ${diskText()}`);
    return null;
  }
  const want = await journalBytes(page, e.id);
  const got = standIn ? await standInBytes(page, e.target) : existsSync(join(DISK, e.target)) ? readFileSync(join(DISK, e.target)) : null;
  const leftParts = standIn ? [] : disk().filter((x) => x.name === e.target.replace(/\.[^.]+$/, '.parts'));
  const ok = !!want && !!got && got.equals(want) && leftParts.length === 0;
  record(G, label, ok, `${e.target}: ${got?.length ?? 'missing'} B, journal ${want?.length} B, equal ${!!want && !!got && got.equals(want)}; ${e.parts} parts copied before the stop; joined ${ms} ms after Stop; folder: ${standIn ? 'stand-in' : diskText()}`);
  return e;
}

export async function runFolder(browser, base) {
  void browser;
  rmSync(DISK, { recursive: true, force: true });
  mkdirSync(DISK, { recursive: true });
  const profile = mkdtempSync(join(tmpdir(), MARKER));
  let e = null;
  try {
    e = await launch(profile);
    let page = await openPage(e, base);
    await openLab(page);
    const before = new Set((await list(page)).map((x) => x.id));
    await page.click('[data-testid=serial-record]');
    const recId = await waitFor(page, async () => (await list(page)).find((x) => !before.has(x.id))?.id, 3000);
    await page.waitForSelector('[data-testid=serial-le-dest-folder]', { timeout: 5000 });

    // 1. Pick the test folder through the native dialog.
    const forced = process.env.UI_FOLDER === 'standin';
    let filled = '';
    let ready = false;
    let allow = '';
    if (!forced) {
      await page.click('[data-testid=serial-le-dest-folder]');
      filled = dialog('fill', { path: DISK }, 20);
      ready = await waitFor(page, async () => (await folderKind(page)) === 'ready', 3000);
      if (!ready) {
        allow = dialog('allow', {}, 10);
        ready = await waitFor(page, async () => (await folderKind(page)) === 'ready', 5000);
      }
    }
    const standIn = !ready;
    if (standIn) {
      record(G, 'the real folder picked through the native dialog', null, forced ? 'SKIP: UI_FOLDER=standin; an OPFS folder stands in' : `SKIP: the dialog could not be driven (${filled}; ${allow || 'no sheet'}); an OPFS folder stands in`);
      await page.evaluate(async () => {
        const h = await (await navigator.storage.getDirectory()).getDirectoryHandle('serial-folder-stand-in', { create: true });
        window.__serialLogs.useFolder(h);
      });
      await page.evaluate((id) => window.__serialLoggers.api.setDest(id, 'folder'), recId);
    } else {
      record(G, 'the real folder picked through the native dialog', true, `${filled}; ${allow || 'no sheet needed'}`);
    }
    const dest = await waitFor(page, async () => (await list(page)).find((x) => x.id === recId)?.dest === 'folder', 3000);
    const hint = await page.textContent('[data-testid=serial-le-dest-hint]').catch(() => '');
    await shot(page, 'folder-editor');
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);

    // 2. A part within the 10 s copy, then the join at stop equals the journal.
    const partT0 = Date.now();
    const part = standIn ? await waitFor(page, async () => (await standInDisk(page)).some((x) => x.parts >= 1), 15000, 250)
      : await waitFor(page, async () => disk().some((x) => x.parts >= 1), 15000, 250);
    const partMs = Date.now() - partT0;
    record(G, 'a folder logger\'s copy reaches the folder within 10 s (a part)', !!dest && !!part && partMs <= 12000,
      `dest folder ${!!dest}; first part after ${(partMs / 1000).toFixed(1)} s of waiting; ${standIn ? `stand-in: ${text(await standInDisk(page))}` : diskText()}; "${(hint ?? '').slice(0, 80)}"`);
    const first = await joinedRow(page, recId, 'at stop the joined file in the folder matches the journal byte for byte', standIn);

    if (standIn) {
      record(G, 'after a browser restart the page asks once and the copy resumes', null, 'SKIP: needs the real folder (an OPFS handle never asks)');
      return;
    }

    // 3. A browser restart with the logger on: the page asks once, the copy resumes after one click and "Allow".
    await page.click(`${row(recId)} [data-testid=serial-logger-start]`);
    await waitFor(page, async () => (await infos(page))[recId]?.state === 'running', 5000);
    await sleep(1500);
    await close(e);
    e = null;
    e = await launch(profile);
    page = await openPage(e, base);
    await openLab(page);
    const askShown = await waitFor(page, () => page.isVisible('[data-testid=serial-folder-ask]'), 10000);
    const kind = await folderKind(page);
    const bars = await page.locator('[data-testid=serial-folder-ask]').count();
    const tool = await page.isVisible('[data-testid=serial-folder-ask-tool]');
    const running = await waitFor(page, async () => (await infos(page))[recId]?.state === 'running', 8000);
    const waiting = (await live(page)).filter((x) => x.logger === 'record' && x.state === 'open' && x.dest === 'folder');
    await shot(page, 'folder-ask');
    const partsBefore = disk().filter((x) => x.parts !== undefined).map((x) => `${x.name}:${x.parts}`);
    // Edge holds a permission prompt back while its window is not in front (a restarted, CDP-driven window is not).
    await page.bringToFront();
    const front = dialog('front', {}, 5);
    await page.click('[data-testid=serial-folder-ask-go]');
    await shot(page, 'folder-asking');
    // Edge 158 offers "Allow this time", "Allow on every visit" and "Don't allow" here (Chrome 122's persistent
    // permissions); "Allow this time" keeps the next restart's question.
    const ALLOW = '^(Allow this time|Allow)$';
    let allow2 = dialog('allow', { arg: ALLOW }, 15);
    if (allow2.startsWith('NO_BUTTON')) {
      await page.click('[data-testid=serial-folder-ask-go]').catch(() => undefined);
      allow2 = `${dialog('allow', { arg: ALLOW }, 10).slice(0, 200)} (second try; ${front})`;
    }
    const after = await page.evaluate(() => JSON.stringify(window.__serialLogs.api.folder));
    const back = await waitFor(page, async () => (await folderKind(page)) === 'ready', 6000);
    const resumeT0 = Date.now();
    // the copy catches up at once: a parts folder of this session's file appears (the page's entries learn of parts
    // only at close, so the folder itself is looked at)
    const openNames = (await live(page)).filter((x) => x.logger === 'record' && x.state === 'open').map((x) => x.name.replace(/\.[^.]+$/, '.parts'));
    const resumed = await waitFor(page, async () => disk().some((x) => x.parts >= 1 && openNames.includes(x.name)), 6000, 200);
    const gone = !(await page.isVisible('[data-testid=serial-folder-ask]'));
    record(G, 'after a browser restart the page asks once; one click and "Allow" resume the copy',
      !!askShown && kind === 'ask' && bars === 1 && tool && !!running && waiting.length === 1 && !!back && !!resumed && gone,
      `asked ${!!askShown} (state ${kind}, ${bars} bar, toolbar button ${tool}); logger running ${!!running}, ${waiting.length} file waiting for the folder; ${allow2} ${after.slice(0, 80)}; ready ${!!back}; first part ${((Date.now() - resumeT0) / 1000).toFixed(1)} s after; parts folders before ${partsBefore.join(' ') || 'none'}`);

    // 4. A reload keeps the permission (Edge keeps it for the browser session): no question.
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const readyAgain = await waitFor(page, async () => (await folderKind(page)) === 'ready', 5000);
    const askAgain = await page.isVisible('[data-testid=serial-folder-ask]');
    await openLab(page);
    await waitFor(page, async () => (await infos(page))[recId]?.state === 'running', 8000);
    await sleep(1500);
    record(G, 'a reload after Reconnect does not ask again', !!readyAgain && !askAgain, `ready ${!!readyAgain}; asked ${askAgain}`);
    await joinedRow(page, recId, 'after the restart the next joined file matches its journal byte for byte', false, new Set(first ? [first.target] : []));
  } catch (err) {
    record(G, 'area ran to the end', false, String(err?.stack ?? err).split('\n').slice(0, 3).join(' | '));
  } finally {
    if (e) await close(e).catch(() => dialog('kill', {}, 10));
    else dialog('kill', {}, 10);
    rmSync(DISK, { recursive: true, force: true });
    for (let i = 0; i < 10 && existsSync(profile); i++) {
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        await sleep(500);
      }
    }
  }
}
