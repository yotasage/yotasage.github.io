// Instrument control, the page in a browser: BL558's checks fl15–fl17, called last by check-c9.mjs's `c9Checks` (so
// with `--c9` and in the full run): Settings, Logging's compression table (components/Bench/CompressTable.tsx) at
// 1280 px and folded at a phone's 390 px, with the greyed reasons' contrast in both themes; Data files set to
// Compressed (.gz) in the folder (an OPFS directory `c9-folder` handed over by a stand-in for `showDirectoryPicker`,
// forgotten and removed after): plain parts while written, `<name>.gz` after Stop; Reset to defaults, kept over a
// reload, and where the focus lands. It leaves every cell at the defaults, no folder, the Instruments view, 1280 × 900.
// Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { openSettings } from './check-view.mjs';
import { CONTRAST } from './check-x4.mjs';
import { button, OVERFLOW, SESSION, TAB, THEME_GROUP } from './dom.mjs';

const TABLE = `document.querySelector('[data-testid="bench-compress"]')`;
const CELL = (kind, col) => `document.querySelector('[data-testid="bench-compress"] [data-kind="${kind}"] select[data-col="${col}"]')`;
/** Each row's cells as the page shows them: the browser and folder choices (the folder's words where it has no choice). */
const READ_TABLE = `(() => { const t = ${TABLE}; return { def: t.dataset.default, reset: t.querySelector('[data-act="compress-reset"]') !== null,
  rows: [...t.querySelectorAll('[data-kind]')].map((r) => { const b = r.querySelector('select[data-col="browser"]'); const f = r.querySelector('[data-col="folder"]');
    return { kind: r.dataset.kind, browser: b.value, folder: f instanceof HTMLSelectElement ? f.value : 'none:' + f.textContent.trim() }; }) }; })()`;
const STORED = `(JSON.parse(localStorage.getItem('bench.settings') || '{}').compression ?? null)`;
const KINDS = ['data', 'events', 'combined', 'stick', 'debug'];
// G10: a debug log's folder cell is a choice too ("Not copied", the default; "Plain" parts; "Compressed (.gz)" parts).
const DEFAULT_ROWS = KINDS.map((k) => ({ kind: k, browser: 'finished', folder: k === 'debug' ? 'none' : 'plain' }));
/** A React-controlled select of the table set as a visitor would. */
const choose = async (page, kind, col, v) => {
  const got = await page.eval(`(() => { const s = ${CELL(kind, col)}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(v)}); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
  await sleep(200);
  return got;
};
const sameRows = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const storedDefault = (s) => s !== null && KINDS.every((k) => s[k] && s[k].browser === 'finished' && s[k].folder === (k === 'debug' ? 'none' : 'plain'));

// The folder of fl16: an OPFS directory the page is handed by a stand-in for the picker (as K4's `k4-folder`).
const FOLDER = 'c9-folder';
const PICKER = `(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('${FOLDER}', { create: true }); return 1; })()`;
const FOLDER_BAR = `document.querySelector('[data-testid="bench-folder"]')`;
/** The folder's files (path → size), parts folders walked; what is gone while it is walked is left out (BL555). */
const LIST = `(async () => {
  let d; try { d = await (await navigator.storage.getDirectory()).getDirectoryHandle('${FOLDER}'); } catch { return null; }
  const out = {}; const gone = (e) => e && e.name === 'NotFoundError';
  const walk = async (dir, at) => { try { for await (const [n, h] of dir.entries()) { try { if (h.kind === 'directory') await walk(h, at + n + '/'); else out[at + n] = (await h.getFile()).size; } catch (e) { if (!gone(e)) throw e; } } } catch (e) { if (!gone(e)) throw e; } };
  await walk(d, ''); return out; })()`;
/** A file of the folder as base64 (its path's folders walked). */
const BYTES = (p) => `(async () => { let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('${FOLDER}'); const parts = ${JSON.stringify(p)}.split('/');
  for (const n of parts.slice(0, -1)) d = await d.getDirectoryHandle(n); const b = new Uint8Array(await (await (await d.getFileHandle(parts[parts.length - 1])).getFile()).arrayBuffer());
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); })()`;
const FOLDER_ROWS = `[...document.querySelectorAll('[data-testid="bench-files"] li')].map((li) => { const h3 = document.querySelector('[data-testid="bench-files"] h3');
  return { name: li.firstElementChild.textContent, kind: li.dataset.kind, state: li.dataset.state, recovered: h3 !== null && (h3.compareDocumentPosition(li) & 4) !== 0,
    inFolder: (li.querySelector('[data-in-folder]') || { dataset: {} }).dataset.inFolder ?? null, toFolder: li.querySelector('[data-to-folder]') !== null }; })`;

/** `shot(name)`, `reload()` and `files()` are check-c9.mjs's helpers for this page. */
export async function tableChecks(page, { check, download, shot, reload, files }) {
  // ---- fl15: the table at a phone's 390 px (one block per type), at 1280 px a table; the greyed reasons' contrast --------
  await page.size(1280, 900);
  await openSettings(page);
  await page.eval(`(() => { ${TABLE}.scrollIntoView({ block: 'start' }); return 1; })()`);
  // One cell changed, so that Reset to defaults is shown and measured too.
  await choose(page, 'events', 'browser', 'plain');
  const LAYOUT = `(() => { const t = ${TABLE}; const head = t.querySelector('[class*="colHead"]'); const tr = t.getBoundingClientRect();
    const rows = [...t.querySelectorAll('[data-kind]')].map((r) => { const k = r.querySelector('[class*="kind"]').getBoundingClientRect(); const b = r.querySelector('select[data-col="browser"]').getBoundingClientRect();
      const f = r.querySelector('[data-col="folder"]').getBoundingClientRect(); return { kind: r.dataset.kind, sameLine: Math.abs(k.top + k.height / 2 - (b.top + b.height / 2)) < 8 && Math.abs(b.top - f.top) < 8 && k.right <= b.left && b.right <= f.left, stacked: b.top >= k.bottom - 0.5 && f.top >= b.bottom - 0.5 }; });
    const labels = [...t.querySelectorAll('[class*="cellLabel"]')].map((l) => getComputedStyle(l).position === 'static' && l.getBoundingClientRect().width > 10);
    const over = [...t.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (cs.position === 'absolute' && cs.clipPath !== 'none') return false; return r.width > 0 && (r.left < tr.left - 0.5 || r.right > tr.right + 0.5 || e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== 'visible' && !(e instanceof HTMLSelectElement)); }).map((e) => e.className || e.tagName);
    const ctrls = [...t.querySelectorAll('select, button')].map((e) => ({ what: e.dataset.act || e.dataset.col + ':' + e.closest('[data-kind]').dataset.kind, h: Math.round(e.getBoundingClientRect().height * 10) / 10 }));
    const greyed = [...t.querySelectorAll('option:disabled')].map((o) => o.closest('[data-kind]').dataset.kind + ': ' + o.textContent.trim());
    return { head: head !== null && getComputedStyle(head).display !== 'none', rows, labels, over, ctrls, greyed, page: ${OVERFLOW}, tableW: Math.round(tr.width) }; })()`;
  const desk = await page.eval(LAYOUT);
  await page.size(390, 844, true);
  await sleep(400);
  await page.eval(`(() => { ${TABLE}.scrollIntoView({ block: 'start' }); return 1; })()`);
  await sleep(200);
  const phone = await page.eval(LAYOUT);
  await shot('c9-compress-phone.png');
  await page.size(1280, 900);
  await sleep(300);
  const theme0 = await page.eval(`[...${THEME_GROUP}.querySelectorAll('button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true')`);
  // The greyed reasons: the options not offered (their words say why), "Not copied" and the line below the table.
  const GREY = `(() => { const t = ${TABLE}; t.querySelectorAll('option:disabled, [data-col="folder"] [class*="none"], [data-testid="bench-compress-line"]').forEach((e) => e.setAttribute('data-c9-grey', '')); return 1; })()`;
  await page.eval(GREY);
  const contrast = [];
  for (const theme of ['light', 'dark']) {
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme === 'dark' ? 1 : 0}]`);
    await sleep(300);
    const grey = await page.eval(CONTRAST('[data-c9-grey]'));
    const all = await page.eval(CONTRAST('[data-testid="bench-compress"]'));
    contrast.push({ theme, grey, all });
  }
  if (theme0 >= 0) await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme0}]`);
  await page.eval(`(() => { document.querySelectorAll('[data-c9-grey]').forEach((e) => e.removeAttribute('data-c9-grey')); return 1; })()`);
  const greyOk = (g) => g.length === 2 && g.every((x) => /^(combined|stick): While written \(not for this type\)$/.test(x));
  check('fl15 (BL558) the compression table is a table at 1280 px (column heads, each type on one line) and at 390 px one block per type (the column\'s name beside each choice, the choices below the type), nothing wider than its box or the page, every choice and Reset ≥ 44 px tall; "While written" is greyed with its reason for combined files and files from a meter; the greyed reasons and the whole table have contrast ≥ 4.5 in the light and the dark theme',
    desk.head && desk.rows.length === 5 && desk.rows.every((r) => r.sameLine) && greyOk(desk.greyed)
      && !phone.head && phone.rows.length === 5 && phone.rows.every((r) => r.stacked) && phone.labels.length >= 9 && phone.labels.every(Boolean) && phone.over.length === 0 && phone.page.scroll <= phone.page.inner
      && phone.ctrls.length === 11 && phone.ctrls.every((c) => c.h >= 44) && greyOk(phone.greyed)
      && contrast.every((c) => c.grey.n >= 3 && c.grey.min >= 4.5 && c.all.min >= 4.5),
    `1280 px: heads ${desk.head}, one line ${desk.rows.filter((r) => r.sameLine).map((r) => r.kind).join(',')}; 390 px: heads ${phone.head}, blocks ${phone.rows.filter((r) => r.stacked).map((r) => r.kind).join(',')}, labels shown ${phone.labels.filter(Boolean).length}/${phone.labels.length}, past its box ${phone.over.join(',') || 'none'}, page ${phone.page.scroll} of ${phone.page.inner}, table ${phone.tableW} px; heights ${phone.ctrls.map((c) => `${c.what} ${c.h}`).join(', ')}; greyed ${JSON.stringify(phone.greyed)}; contrast ${contrast.map((c) => `${c.theme}: reasons ${c.grey.min.toFixed(2)} (${c.grey.n}, worst "${c.grey.worst}"), table ${c.all.min.toFixed(2)} (${c.all.n}, worst "${c.all.worst}")`).join('; ')}`);
  await choose(page, 'events', 'browser', 'finished');

  // ---- fl16: Data files set to Compressed (.gz) in the folder: plain parts while written, `<name>.gz` once whole -------------
  const set16 = await choose(page, 'data', 'folder', 'gz');
  await page.eval(PICKER);
  await page.eval(`(async () => { try { await (await navigator.storage.getDirectory()).removeEntry('${FOLDER}', { recursive: true }); } catch {} return 1; })()`);
  await files();
  await until('the folder bar', 5000, () => page.eval(`${FOLDER_BAR} !== null && ${FOLDER_BAR}.querySelector('[data-act="folder-pick"]') !== null`));
  await page.click(`${FOLDER_BAR}.querySelector('[data-act="folder-pick"]')`);
  await until('copying to the folder', 5000, () => page.eval(`${FOLDER_BAR}.dataset.folder === 'copying'`));
  await page.click(TAB('instruments'));
  await sleep(200);
  await page.click(button(SESSION, 'Start all'));
  // While written: the folder holds the live copy's plain parts (a `.parts` folder) and no `.gz`.
  const live = await until('a part of a data file in the folder', 25000, async () => {
    const l = await page.eval(LIST);
    return l !== null && Object.keys(l).some((p) => /\.parts\//.test(p) && !/events/i.test(p) && l[p] > 0) ? l : null;
  }, 300).catch(() => null);
  const part = live === null ? null : Object.keys(live).find((p) => /\.parts\//.test(p) && !/events/i.test(p) && live[p] > 0);
  const partBytes = part === undefined || part === null ? null : Buffer.from(await page.eval(BYTES(part)), 'base64');
  await page.click(TAB('instruments'));
  await page.click(`${SESSION}.querySelector('[data-act="stop-all"]')`);
  await files();
  // The data files of this run (written while the folder was set), each whole in the folder as its `.gz`.
  const mine = await until('this run\'s data files whole in the folder', 30000, async () => {
    const r = (await page.eval(FOLDER_ROWS)).filter((x) => !x.recovered && x.kind === 'data' && (x.inFolder !== null || x.toFolder));
    return r.length >= 3 && r.every((x) => x.state === 'ready' && x.inFolder !== null && x.inFolder.endsWith('.gz')) ? r : null;
  }, 300).catch(async () => { console.log(`fl16 rows: ${JSON.stringify((await page.eval(FOLDER_ROWS)).filter((x) => !x.recovered))}`); return null; });
  await sleep(500);
  const after = await page.eval(LIST);
  const names = after === null ? [] : Object.keys(after);
  let compare = null;
  if (mine !== null) {
    const f = mine[0];
    const plain = await download(page, f.name);
    const { gunzipSync } = await import('node:zlib');
    const gz = Buffer.from(await page.eval(BYTES(f.inFolder)), 'base64');
    compare = { name: f.name, target: f.inFolder, gz: gz.length, plain: Buffer.byteLength(plain, 'utf8'), same: gunzipSync(gz).toString('utf8') === plain };
  }
  const dataOk = mine !== null && mine.every((x) => names.includes(x.inFolder) && !names.includes(x.inFolder.slice(0, -3)) && !names.some((n) => n.startsWith(`${x.inFolder.slice(0, -3)}.parts/`)));
  // What is not a data file of this run (the events file, a type left Plain) is plain in the folder.
  const others = names.filter((n) => mine === null || !mine.some((x) => x.inFolder === n));
  const othersPlain = others.every((n) => !n.endsWith('.gz'));
  const gzMagic = partBytes !== null && partBytes.length > 2 && partBytes[0] === 0x1f && partBytes[1] === 0x8b;
  const liveGz = live === null ? [] : Object.keys(live).filter((p) => p.endsWith('.gz'));
  await shot('c9-folder-gz.png');
  // The folder forgotten and removed, data files plain in the folder again (Reset below puts every cell back anyway).
  await page.click(`${FOLDER_BAR}.querySelector('[data-act="folder-stop"]')`);
  await until('not copying', 5000, () => page.eval(`${FOLDER_BAR}.dataset.folder === 'none'`)).catch(() => {});
  await page.eval(`(async () => { try { await (await navigator.storage.getDirectory()).removeEntry('${FOLDER}', { recursive: true }); } catch {} return 1; })()`);
  check('fl16 (BL558) Data files set to Compressed (.gz) in the folder: while written the folder holds their plain parts (no .gz); after Stop each is <name>.gz there with no plain file or parts left, the Files line names the .gz, its gunzipped bytes equal the file\'s plain Download, and the files of types left Plain (events) stay plain in the folder',
    set16 === 'gz' && part !== null && part !== undefined && partBytes !== null && !gzMagic && /^[-+.\d\w#"]/.test(partBytes.toString('utf8', 0, 1)) && liveGz.length === 0
      && dataOk && compare !== null && compare.same && compare.gz < compare.plain && others.length >= 1 && othersPlain,
    `set ${set16}; while written ${part ? `${part} ${partBytes?.length} B, starts "${partBytes?.toString('utf8', 0, 24).replace(/\s+/g, ' ')}", gzip ${gzMagic}` : 'no part'}, .gz then ${liveGz.join(',') || 'none'}; after Stop ${mine === null ? 'not every data file whole as .gz' : mine.map((x) => x.inFolder).join(', ')}; folder ${JSON.stringify(after)}; ${compare === null ? 'no compare' : `${compare.target} ${compare.gz} B unpacks to ${compare.plain} B, same as Download ${compare.same}`}; others ${others.join(', ') || 'none'}`);

  // ---- fl17: Reset to defaults puts every cell back, kept over a reload; the focus stays in the table --------------------
  await openSettings(page);
  const changes = [['data', 'browser', 'plain'], ['events', 'browser', 'live'], ['combined', 'folder', 'gz'], ['stick', 'browser', 'plain'], ['debug', 'browser', 'live'], ['data', 'folder', 'gz']];
  for (const [k, c, v] of changes) await choose(page, k, c, v);
  const changed = { table: await page.eval(READ_TABLE), stored: await page.eval(STORED) };
  await page.click(`${TABLE}.querySelector('[data-act="compress-reset"]')`);
  await sleep(300);
  const focus = await page.eval(`(() => { const a = document.activeElement; if (!a || a === document.body) return { inTable: false, what: 'body' };
    return { inTable: ${TABLE}.contains(a), what: a.tagName.toLowerCase() + (a.dataset.act ? '[data-act=' + a.dataset.act + ']' : '') + (a.dataset.said ? '[data-said=' + a.dataset.said + ']' : '') + (a.dataset.col ? '[data-col=' + a.dataset.col + ']' : '') + ' "' + (a.textContent || '').trim().slice(0, 40) + '"' }; })()`);
  const reset = { table: await page.eval(READ_TABLE), stored: await page.eval(STORED) };
  await reload();
  await openSettings(page);
  const reloaded = { table: await page.eval(READ_TABLE), stored: await page.eval(STORED) };
  await page.click(TAB('instruments'));
  await sleep(200);
  const changedOk = changed.table.def === 'false' && changed.table.reset && changes.every(([k, c, v]) => changed.stored?.[k]?.[c] === v);
  check('fl17 (BL558) Reset to defaults puts every cell back (In the browser "When finished", In the folder "Plain", debug logs "Not copied"), the stored settings say so before and after a reload, and the focus lands in the table (not on the page)',
    changedOk && reset.table.def === 'true' && !reset.table.reset && sameRows(reset.table.rows, DEFAULT_ROWS) && storedDefault(reset.stored)
      && reloaded.table.def === 'true' && sameRows(reloaded.table.rows, DEFAULT_ROWS) && storedDefault(reloaded.stored) && focus.inTable,
    `changed ${changes.length} cells (default ${changed.table.def}, Reset shown ${changed.table.reset}, stored ${changedOk}); after Reset ${JSON.stringify(reset.table.rows.map((r) => `${r.kind}:${r.browser}/${r.folder}`))}, default ${reset.table.def}, stored default ${storedDefault(reset.stored)}; after a reload default ${reloaded.table.def}, rows default ${sameRows(reloaded.table.rows, DEFAULT_ROWS)}, stored default ${storedDefault(reloaded.stored)}; focus ${focus.what}`);
}
