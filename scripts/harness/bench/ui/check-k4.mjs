// Instrument control, the page in a browser: the checks of step K4 (p1–p8), the live copy to a folder (D68). Called
// by check.mjs after step K3's checks (and alone with `--k4`). The folder is an OPFS directory, `k4-folder`, handed to
// the page by a test hook installed before the page's scripts (D63): `showDirectoryPicker` is replaced by one that
// returns it (and records its options); the permission is the browser's own, except that sessionStorage `k4.perm`
// set to `prompt` stands for a browser restart (queryPermission says `prompt` until requestPermission, on a click,
// grants it), and `k4.nopicker` takes the picker away (a browser without one, as Firefox). A refused folder is made
// in the worker (over its own DevTools session): its FileSystemDirectoryHandle methods reject with NotAllowedError
// for `k4-folder` and its `.parts` folders while `self.__k4deny` is true. The copied files are read back from OPFS and
// compared with the Downloads. The page's `folder` and `folderSave` commands are recorded (`window.__k4.posts`).
// Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { CONTRAST } from './check-x4.mjs';
import { LANGUAGE, OVERFLOW, SESSION, THEME_GROUP, button } from './dom.mjs';
import { MESSAGE_HOOK } from './hook.mjs';

const FOLDER = 'k4-folder';
const HOOK = `(() => {
  if (window.__k4) return;
  const k4 = window.__k4 = { picks: [], posts: [], requests: 0, folder: undefined };
  if (sessionStorage.getItem('k4.nopicker')) window.showDirectoryPicker = undefined;
  else window.showDirectoryPicker = async (o) => { k4.picks.push(o ?? null); return (await navigator.storage.getDirectory()).getDirectoryHandle('${FOLDER}', { create: true }); };
  const H = FileSystemHandle.prototype;
  const q = H.queryPermission;
  const r = H.requestPermission;
  H.queryPermission = function (o) { const p = sessionStorage.getItem('k4.perm'); return p ? Promise.resolve(p) : q ? q.call(this, o) : Promise.resolve('granted'); };
  H.requestPermission = function (o) { k4.requests++; if (sessionStorage.getItem('k4.perm')) { sessionStorage.removeItem('k4.perm'); return Promise.resolve('granted'); } return r ? r.call(this, o) : Promise.resolve('granted'); };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    try { if (m !== null && typeof m === 'object' && (m.type === 'folder' || m.type === 'folderSave')) k4.posts.push({ type: m.type, name: m.type === 'folder' ? (m.handle ? m.handle.name : null) : null, id: m.id ?? null }); } catch {}
    return post.call(this, m, ...rest);
  };
})()`;
// The worker's state as it comes in: its folder kept for the checks, and (for p6) waits added to it.
const WATCH = `window.__patch = (m) => { if (m.type !== 'state') return; window.__k4.folder = m.state.folder; window.__k4.files = m.state.files.map((f) => ({ name: f.name, id: f.id, session: f.session, current: f.current, kind: f.kind, state: f.state, toFolder: f.toFolder, target: f.target, copied: f.copied, saved: f.saved, size: f.size }));
  if (window.__k4.extra) m.state.busy.push(...window.__k4.extra); }; window.__replay(); 1`;
const DENY = (on) => `(() => {
  if (self.__k4deny === undefined) {
    self.__k4deny = false;
    const hit = (h) => self.__k4deny && (h.name === '${FOLDER}' || /\\.parts$/.test(h.name));
    const D = FileSystemDirectoryHandle.prototype;
    for (const m of ['getFileHandle', 'getDirectoryHandle', 'removeEntry']) {
      const f = D[m];
      D[m] = function (...a) { return hit(this) ? Promise.reject(new DOMException('Refused by the K4 check.', 'NotAllowedError')) : f.apply(this, a); };
    }
  }
  self.__k4deny = ${on};
  return true;
})()`;
const RESET = `(async () => {
  try { await (await navigator.storage.getDirectory()).removeEntry('${FOLDER}', { recursive: true }); } catch {}
  await new Promise((r) => { const q = indexedDB.deleteDatabase('yotasage_bench_v1'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
  sessionStorage.removeItem('k4.perm'); sessionStorage.removeItem('k4.nopicker');
  return true;
})()`;
const LIST = `(async () => {
  let d; try { d = await (await navigator.storage.getDirectory()).getDirectoryHandle('${FOLDER}'); } catch { return null; }
  const out = {};
  // BL555: the page joins and removes a \`.parts\` folder while it copies, so an entry listed may be gone by the time
  // it is read (NotFoundError): what is gone is left out, as a list made a moment later would.
  const gone = (e) => e && e.name === 'NotFoundError';
  const walk = async (dir, at) => {
    try {
      for await (const [n, h] of dir.entries()) {
        try { if (h.kind === 'directory') await walk(h, at + n + '/'); else out[at + n] = (await h.getFile()).size; } catch (e) { if (!gone(e)) throw e; }
      }
    } catch (e) { if (!gone(e)) throw e; }
  };
  await walk(d, '');
  return out;
})()`;
const TEXT = (name) => `(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('${FOLDER}')).getFileHandle(${JSON.stringify(name)})).getFile()).text())()`;
const KEPT = `new Promise((res) => { const q = indexedDB.open('yotasage_bench_v1', 1); q.onupgradeneeded = () => q.result.createObjectStore('handles');
  q.onsuccess = () => { const db = q.result; const g = db.transaction('handles').objectStore('handles').get('folder'); g.onsuccess = () => { res(g.result ? g.result.name : null); db.close(); }; g.onerror = () => { res('error'); db.close(); }; }; q.onerror = () => res('error'); })`;
const BAR = `(() => { const b = document.querySelector('[data-testid="bench-folder"]'); if (!b) return null;
  return { state: b.dataset.folder, text: b.innerText.replace(/\\s+/g, ' ').trim(), acts: [...b.querySelectorAll('button')].map((x) => x.dataset.act || x.textContent.trim()),
    said: (b.querySelector('[data-folder-said]') || { dataset: {} }).dataset.folderSaid || null, last: (b.querySelector('[data-folder-last]') || {}).textContent || '',
    busy: [...b.querySelectorAll('[data-what="copy"]')].map((x) => x.innerText.replace(/\\s+/g, ' ').trim()), progress: b.querySelectorAll('[data-what="copy"] progress').length }; })()`;
const ROWS = `[...document.querySelectorAll('[data-testid="bench-files"] li')].map((li) => { const h3 = document.querySelector('[data-testid="bench-files"] h3');
  return { name: li.firstElementChild.textContent, state: li.dataset.state, recovered: h3 !== null && (h3.compareDocumentPosition(li) & 4) !== 0,
    inFolder: (li.querySelector('[data-in-folder]') || { dataset: {} }).dataset.inFolder ?? null, toFolder: li.querySelector('[data-to-folder]') ? li.querySelector('[data-to-folder]').textContent : null,
    save: li.querySelector('[data-act="folder-save"]') !== null, meta: li.children[1].textContent }; })`;
const ACT = (a) => `document.querySelector('[data-testid="bench-folder"] [data-act="${a}"]')`;
const ROW_SAVE = (name) => `[...document.querySelectorAll('[data-testid="bench-files"] li')].find((li) => li.firstElementChild.textContent === ${JSON.stringify(name)} && li.querySelector('[data-act="folder-save"]'))?.querySelector('[data-act="folder-save"]')`;
const K4 = (what) => `window.__k4.${what}`;

async function at(page, hash) {
  await page.eval(`history.replaceState(null, '', location.pathname + '${hash}')`);
  await page.send('Page.reload', {});
  await sleep(300);
}

/** Sets the worker's refusal of the folder on or off, in every worker of the page; how many took it. */
async function deny(page, on) {
  let n = 0;
  for (const w of [...(page.workers ?? [])].reverse()) {
    try { if (await Promise.race([w.eval(DENY(on)), sleep(3000).then(() => false)])) n++; } catch { /* a worker of an earlier load */ }
  }
  return n;
}

export async function k4Checks(page, { check, boot, shots, download }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  await page.size(1280, 900);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: MESSAGE_HOOK });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  await page.eval(`localStorage.removeItem('bench.settings'); 1`);
  await page.eval(`sessionStorage.setItem('k4.nopicker', '1'); 1`);
  await at(page, '#sim');
  await boot(page);
  await page.eval(RESET);

  // ---- p1: where a page cannot write to a folder, one line says why and nothing else shows ------------------------------
  await until('the files section', 5000, () => page.eval(`${BAR} !== null`));
  const none = await page.eval(BAR);
  const nonePosts = await page.eval(K4('posts'));
  check('p1 without a folder picker one line says why, with no button', none.state === 'unsupported' && none.acts.length === 0 && /needs a browser that lets a page write to a folder/.test(none.text) && nonePosts.length === 0,
    `"${none.text}", ${none.acts.length} buttons, ${nonePosts.length} folder commands posted`);

  // ---- p2: by default no folder; "Save logs to a folder" opens the picker (id bench-logs) and the copy starts ------------
  await at(page, '#sim');
  await boot(page);
  await page.eval(WATCH);
  await until('the folder bar', 5000, () => page.eval(`(${BAR} || {}).state === 'none'`));
  await sleep(500);
  const off = { bar: await page.eval(BAR), posts: (await page.eval(K4('posts'))).length, kept: await page.eval(KEPT) };
  await page.click(ACT('folder-pick'));
  await until('copying to the folder', 5000, () => page.eval(`(${BAR} || {}).state === 'copying'`));
  const on = { bar: await page.eval(BAR), picks: await page.eval(K4('picks')), posts: await page.eval(K4('posts')), kept: await page.eval(KEPT), folder: await page.eval(K4('folder')) };
  check('p2 no folder by default; "Save logs to a folder" picks one (id bench-logs, read-write), keeps it and copies to it',
    off.bar.acts.join() === 'folder-pick' && /Off: the files stay in this browser/.test(off.bar.text) && off.posts === 0 && off.kept === null
    && on.picks.length === 1 && on.picks[0].id === 'bench-logs' && on.picks[0].mode === 'readwrite' && on.posts.length === 1 && on.posts[0].name === FOLDER
    && on.kept === FOLDER && on.folder !== null && on.folder.name === FOLDER && /Copying new log files to the folder “k4-folder”/.test(on.bar.text) && on.bar.acts.join() === 'folder-change,folder-stop',
    `before: [${off.bar.acts}] "${off.bar.text.slice(0, 60)}…", ${off.posts} posted, kept ${off.kept}; after the click: picker ${JSON.stringify(on.picks[0])}, posted ${JSON.stringify(on.posts)}, kept "${on.kept}", the bar "${on.bar.text.slice(0, 80)}…" [${on.bar.acts}]`);

  // ---- p3: a run's files go to the folder in parts while written --------------------------------------------------------
  await page.click(button(SESSION, 'Start all'));
  // The simulated bench's second supply has its master output off, so it logs no file: three data files.
  await until('a part of every data file in the folder', 30000, async () => {
    const l = Object.keys((await page.eval(LIST)) ?? {});
    const data = ((await page.eval(K4('files'))) ?? []).filter((f) => f.current && f.kind === 'data');
    return data.length >= 3 && data.every((f) => l.some((n) => n.startsWith(f.name.replace(/\.CSV$/, '.parts/'))));
  });
  await sleep(600);
  const live = { list: await page.eval(LIST), rows: await page.eval(ROWS), bar: await page.eval(BAR), files: await page.eval(K4('files')) };
  const liveData = live.rows.filter((r) => !r.recovered && /^HMC80/.test(r.name) && r.state === 'writing');
  check('p3 while a run logs, each data file has parts in the folder and its line says so; files from before the folder do not',
    liveData.length >= 3 && liveData.every((r) => r.toFolder !== null && /copying to the folder, [\d.]+ (B|kB) there/.test(r.toFolder)) && /Last copied \d+ s ago/.test(live.bar.last)
    && live.files.filter((f) => f.current && f.kind === 'events').every((f) => !f.toFolder),
    `${liveData.length} data files: ${liveData.map((r) => `${r.name} "${r.toFolder}"`).join('; ')}; ${Object.keys(live.list ?? {}).length} entries in the folder; "${live.bar.last}"; this session's events file (made before the folder) not copied`);

  // ---- p4: a refused folder shows "Reconnect folder"; the click asks the browser and the copy catches up ------------------
  const took = await deny(page, true);
  await until('the refused folder', 15000, () => page.eval(`(${BAR} || {}).state === 'refused'`));
  const ref = { bar: await page.eval(BAR), contrast: await page.eval(CONTRAST('[data-testid="bench-folder-reconnect"]')) };
  await sleep(4000);
  await deny(page, false);
  const before = await page.eval(`({ posts: ${K4('posts')}.length, req: ${K4('requests')}, t: Date.now() })`);
  await page.click(ACT('folder-reconnect'));
  await until('copying again', 5000, () => page.eval(`(${BAR} || {}).state === 'copying'`));
  await until('a copy after the reconnect', 15000, () => page.eval(`(${K4('folder')} || {}).last > ${before.t}`));
  const back = { bar: await page.eval(BAR), posts: await page.eval(K4('posts')), req: await page.eval(K4('requests')), folder: await page.eval(K4('folder')) };
  check('p4 a refused folder shows "Reconnect folder"; the click asks the browser, posts the same folder and the copy catches up',
    took >= 1 && /no longer lets the tool write to “k4-folder”/.test(ref.bar.text) && ref.bar.acts.join() === 'folder-reconnect,folder-stop' && ref.contrast.min >= 4.5
    && back.req === before.req + 1 && back.posts.length === before.posts + 1 && back.posts[back.posts.length - 1].name === FOLDER && back.folder.state === 'copying' && back.folder.last > before.t,
    `refused in ${took} worker(s): "${ref.bar.text.slice(0, 90)}…" [${ref.bar.acts}], contrast ${ref.contrast.min.toFixed(2)}; after Reconnect: ${back.req - before.req} permission request, ${back.posts.length - before.posts} folder posted ("${back.posts[back.posts.length - 1].name}"), state ${back.folder.state}, copied ${((back.folder.last - before.t) / 1000).toFixed(1)} s after the click, ${back.folder.behind} B behind`);

  // ---- p5: after Stop all every data file is joined in the folder, byte-equal to its Download ----------------------------
  await page.click(button(SESSION, 'Stop all'));
  await until('every data file joined in the folder', 25000, async () => {
    const r = (await page.eval(ROWS)).filter((x) => !x.recovered && /^HMC80/.test(x.name));
    return r.length === liveData.length && r.every((x) => x.state === 'ready' && x.inFolder);
  });
  const done = (await page.eval(ROWS)).filter((x) => !x.recovered && /^HMC80/.test(x.name));
  const list = (await page.eval(LIST)) ?? {};
  const cmp = [];
  for (const r of done) {
    const got = await download(page, r.name);
    const there = await page.eval(TEXT(r.inFolder));
    cmp.push({ name: r.name, target: r.inFolder, equal: got === there, bytes: Buffer.byteLength(got, 'utf8'), size: list[r.inFolder], rows: got.split('\n').length - 1 });
  }
  const partsLeft = Object.keys(list).filter((n) => n.includes('.parts/'));
  check('p5 after Stop all each data file is joined in the folder under its own name, byte-equal to its Download, no parts left',
    cmp.length === liveData.length && cmp.every((c) => c.equal && c.bytes === c.size && c.target === c.name && c.rows > 10) && partsLeft.length === 0 && done.every((r) => !r.save),
    `${cmp.map((c) => `${c.target}: ${c.equal ? 'equal' : 'DIFFERS'}, ${c.bytes} B (folder ${c.size} B), ${c.rows} lines`).join('; ')}; ${partsLeft.length} parts left; no "Save to the folder" on them`);
  const events = (await page.eval(K4('files'))).find((f) => f.current && f.kind === 'events');

  // ---- p6: after a browser restart the kept folder waits for a click; a recovered file is saved to it -------------------
  await page.eval(`sessionStorage.setItem('k4.perm', 'prompt'); 1`);
  await at(page, '#sim');
  await boot(page);
  await page.eval(WATCH);
  await until('the kept folder asking', 5000, () => page.eval(`(${BAR} || {}).state === 'ask'`));
  await sleep(1500);
  const ask = { bar: await page.eval(BAR), posts: (await page.eval(K4('posts'))).length, rows: await page.eval(ROWS) };
  await page.click(ACT('folder-reconnect'));
  await until('copying after the reconnect', 5000, () => page.eval(`(${BAR} || {}).state === 'copying'`));
  const rec = (await page.eval(ROWS)).filter((r) => r.recovered);
  const evRow = rec.find((r) => events !== undefined && r.name === events.name);
  const joined = rec.filter((r) => done.some((d) => d.name === r.name));
  let saved = { ok: false, detail: 'no recovered events file' };
  if (evRow !== undefined && evRow.save) {
    await page.click(ROW_SAVE(evRow.name));
    await until('the recovered events file in the folder', 10000, () => page.eval(`${ROWS}.some((r) => r.recovered && r.name === ${JSON.stringify(evRow.name)} && r.inFolder)`));
    const r = (await page.eval(ROWS)).find((x) => x.recovered && x.name === evRow.name);
    const got = await download(page, r.name);
    const there = await page.eval(TEXT(r.inFolder));
    const posts = (await page.eval(K4('posts'))).filter((p) => p.type === 'folderSave');
    saved = { ok: got === there && got.length > 0 && !r.save && posts.length === 1 && posts[0].id === events.id, detail: `"Save to the folder" on ${r.name}: in the folder as ${r.inFolder}, ${got === there ? 'equal to' : 'DIFFERENT from'} its Download (${Buffer.byteLength(got, 'utf8')} B), ${posts.length} folderSave posted` };
  }
  check('p6 after a restart the kept folder asks for a click before anything is posted; joined files stay "in the folder"; a recovered file is saved to it',
    /asks again before the tool may write to “k4-folder”/.test(ask.bar.text) && ask.bar.acts.join() === 'folder-reconnect,folder-stop' && ask.posts === 0 && joined.length === done.length && joined.every((r) => r.inFolder !== null && !r.save) && saved.ok,
    `"${ask.bar.text.slice(0, 80)}…" [${ask.bar.acts}], ${ask.posts} posted before the click; ${joined.length} recovered data files of the run "in the folder"; ${saved.detail}`);

  // ---- p7: the copy's wait, in bytes with time left, shown only after 150 ms ------------------------------------------------
  const key = events !== undefined ? events.id : 'x';
  await page.eval(`window.__k4.extra = [{ id: 990001, what: 'copy', key: ${JSON.stringify(key)}, done: 1000000, total: 4000000, since: Date.now() - 4000 }]; window.__replay(); 1`);
  await until('the copy\'s wait', 3000, () => page.eval(`(${BAR} || { busy: [] }).busy.length === 1`));
  await sleep(1100);
  const wait = await page.eval(BAR);
  await page.eval(`window.__k4.extra = [{ id: 990002, what: 'copy', key: null, done: 0, total: 2000000, since: Date.now() }]; window.__replay(); 1`);
  await sleep(60);
  const early = (await page.eval(BAR)).busy.length;
  await sleep(500);
  const late = (await page.eval(BAR)).busy.length;
  await page.eval(`window.__k4.extra = null; window.__replay(); 1`);
  await sleep(200);
  const gone = (await page.eval(BAR)).busy.length;
  check('p7 the copy\'s wait shows the file, bytes done of total, the time so far and left, and not before 150 ms',
    /^Copying to the folder( .+)?… 1\.00 MB of 4\.00 MB · \d s so far · about 1\d s left$/.test(wait.busy[0] ?? '') && wait.progress === 1 && early === 0 && late === 1 && gone === 0,
    `"${wait.busy[0]}" with a progress bar; a new wait: ${early} shown after 60 ms, ${late} after 560 ms, ${gone} once it ended`);

  // ---- p8: Stop copying with Undo; 390 px, dark and Bokmål ---------------------------------------------------------------
  await page.click(ACT('folder-stop'));
  await until('stopped', 5000, () => page.eval(`(${BAR} || {}).state === 'none'`));
  const stopped = { bar: await page.eval(BAR), kept: await page.eval(KEPT), last: (await page.eval(K4('posts'))).slice(-1)[0] };
  await page.click(`document.querySelector('[data-act="folder-undo"]')`);
  await until('copying after Undo', 5000, () => page.eval(`(${BAR} || {}).state === 'copying'`));
  const undone = { kept: await page.eval(KEPT), last: (await page.eval(K4('posts'))).slice(-1)[0] };
  await page.size(390, 844, true);
  await sleep(400);
  await page.eval(`document.querySelector('[data-testid="bench-files"]').scrollIntoView(); 1`);
  await sleep(300);
  const phone = await page.eval(`({ ...${OVERFLOW}, wide: [...document.querySelectorAll('[data-testid="bench-files"] *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length,
    h: [...document.querySelectorAll('[data-testid="bench-folder"] button, [data-act="folder-save"]')].map((b) => Math.round(b.getBoundingClientRect().height)) })`);
  await shot('k4-folder-phone');
  await page.size(1280, 900);
  await page.click(`${THEME_GROUP}.querySelectorAll('button')[1]`);
  await sleep(400);
  const dark = await page.eval(CONTRAST('[data-testid="bench-folder"]'));
  await page.click(`${THEME_GROUP}.querySelectorAll('button')[0]`);
  await page.click(LANGUAGE);
  await until('Bokmål', 5000, () => page.eval(`/Kopierer nye loggfiler til mappen/.test((${BAR} || {}).text || '')`)).catch(() => {});
  const nb = await page.eval(BAR);
  await page.click(LANGUAGE);
  await sleep(300);
  await page.click(ACT('folder-stop'));
  await until('stopped at the end', 5000, () => page.eval(`(${BAR} || {}).state === 'none'`));
  check('p8 Stop copying forgets the folder and Undo brings it back; at 390 px the files fit with 42 px targets; dark has contrast; Bokmål',
    stopped.bar.said === 'stopped' && /Not copying to “k4-folder” any more/.test(stopped.bar.text) && stopped.kept === null && stopped.last.name === null
    && undone.kept === FOLDER && undone.last.name === FOLDER && phone.scroll <= phone.inner && phone.wide === 0 && phone.h.length >= 2 && phone.h.every((h) => h >= 42)
    && dark.min >= 4.5 && /Kopierer nye loggfiler til mappen «k4-folder»/.test(nb.text),
    `after Stop copying "${stopped.bar.text.slice(0, 70)}…", kept ${stopped.kept}, posted ${JSON.stringify(stopped.last)}; after Undo kept "${undone.kept}", posted "${undone.last.name}"; 390 px scrollWidth ${phone.scroll} of ${phone.inner}, ${phone.wide} past the edge, buttons ${phone.h.join('/')} px; dark contrast ${dark.min.toFixed(2)} (${dark.n} texts); NB "${nb.text.slice(0, 60)}…"`);
  await page.eval(`window.__patch = null; 1`);
}
