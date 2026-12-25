// Instrument control, the page in a browser: the checks of step C9 (fl1–fl12 on `#sim`, BL548): the Files view's
// search, sort and filters. A short run of the four simulated instruments makes the data files (the events file is
// the session's own) and the debug log a debug file; then the list's order is read back from the rows' `data-started`,
// `data-size`, `data-model` and `data-serial` for each sort, the kind and instrument filters and the search are
// checked against those attributes, the head's "n of m", Show all, a Delete on a filtered row (the right file goes),
// the sort kept over a reload and the filters not, Bokmål, both themes and a phone's 390 px. `c9Checks` is called by
// check.mjs after C7f's checks (and alone with `--c9`); it leaves the page as it found it (cards, 1280 × 900,
// English, the newest first; the debug files it made deleted, and their folder once empty). Nothing is sent to a real instrument.
// BL552: fl13, a finished data file compressed in the browser (Compress finished files is on by default) shows the gz
// mark with both sizes and downloads plain, byte for byte the .gz's content; Size sorts by the stored size (`data-stored`).
// L3: fl14, Compress while logging (liveCheck, at the end). BL558: fl15–fl17, the compression table at a phone's width
// and its greyed reasons' contrast, a type set to Compressed (.gz) in the folder, and Reset to defaults (tableChecks, in
// check-c9-gz.mjs).

import { sleep, until } from './cdp.mjs';
import { tableChecks } from './check-c9-gz.mjs';
import { openSettings } from './check-view.mjs';
import { button, LANGUAGE, OVERFLOW, PANELS, SESSION, TAB, THEME_GROUP } from './dom.mjs';

const ROWS = `(() => { const s = document.querySelector('[data-testid="bench-files"]'); if (!s) return []; const h3 = s.querySelector('h3');
  return [...s.querySelectorAll('li')].map((li) => ({ name: li.firstElementChild.textContent, kind: li.dataset.kind, state: li.dataset.state, started: +li.dataset.started, size: +li.dataset.size, stored: +(li.dataset.stored ?? li.dataset.size), gz: li.dataset.gz !== undefined,
    model: li.dataset.model, serial: li.dataset.serial, recovered: h3 !== null && (h3.compareDocumentPosition(li) & 4) !== 0 })); })()`;
const COUNT = `document.querySelector('[data-testid="bench-files-count"]').textContent.trim()`;
const BAR = `document.querySelector('[data-testid="bench-files-bar"]')`;
const ACT = (a) => `document.querySelector('[data-act="${a}"]')`;
/** A React-controlled select or input set as a visitor would (the value's setter, then its event). */
const SET = (act, value) => `(() => { const e = ${ACT(act)}; const sel = e instanceof HTMLSelectElement; const proto = sel ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event(sel ? 'change' : 'input', { bubbles: true })); return e.value; })()`;
const READ_BAR = `(() => { const b = ${BAR}; if (!b) return null; const v = (a) => (b.querySelector('[data-act="' + a + '"]') || {}).value;
  return { sort: v('files-sort'), dir: b.querySelector('[data-act="files-dir"]').textContent.trim(), kind: v('files-kind'), who: v('files-who'), date: v('files-date'), text: v('files-search'),
    on: [...b.querySelectorAll('[data-on]')].map((e) => e.dataset.act), clear: b.querySelector('[data-act="files-clear"]') !== null,
    kinds: [...b.querySelectorAll('[data-act="files-kind"] option')].map((o) => o.value), whos: [...b.querySelectorAll('[data-act="files-who"] option')].map((o) => o.value) }; })()`;
const SAVED = `(JSON.parse(localStorage.getItem('bench.settings') || '{}').filesSort ?? null)`;

const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const groups = (rows) => [rows.filter((r) => !r.recovered), rows.filter((r) => r.recovered)];
/** Each group (this session's, the recovered) in the order `cmp` gives (`cmp(a, b) <= 0` for each neighbour pair). */
const inOrder = (rows, cmp) => groups(rows).every((g) => g.every((r, i) => i === 0 || cmp(g[i - 1], r) <= 0));
const ORDERS = {
  'date desc': (a, b) => b.started - a.started,
  'date asc': (a, b) => a.started - b.started,
  'name asc': (a, b) => coll.compare(a.name, b.name),
  'name desc': (a, b) => coll.compare(b.name, a.name),
  'size desc': (a, b) => b.stored - a.stored,
  'size asc': (a, b) => a.stored - b.stored,
  'instrument asc': (a, b) => ((a.model === '') !== (b.model === '') ? (a.model === '' ? 1 : -1) : coll.compare(a.model, b.model) || coll.compare(a.serial, b.serial)),
  'instrument desc': (a, b) => ((a.model === '') !== (b.model === '') ? (a.model === '' ? 1 : -1) : coll.compare(b.model, a.model) || coll.compare(b.serial, a.serial)),
};
const brief = (rows) => rows.map((r) => `${r.name.slice(0, 22)}${r.recovered ? '*' : ''}`).join(', ');

async function shot(page, shots, name) {
  if (shots === null || shots === undefined) return;
  const { writeFileSync } = await import('node:fs');
  const path = await import('node:path');
  const m = await page.eval('({ w: innerWidth, h: innerHeight })');
  const scale = Math.min(1, 1000 / m.w);
  const r = await page.send('Page.captureScreenshot', scale < 1 ? { format: 'png', clip: { x: 0, y: 0, width: m.w, height: m.h, scale } } : { format: 'png' });
  writeFileSync(path.join(shots, name), Buffer.from(r.data, 'base64'));
}

async function reload(page) {
  await page.eval(`(() => { history.replaceState(null, '', location.pathname + '#sim'); return 1; })()`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await until('four connected cards', 12000, () => page.eval(`${PANELS}.length === 4 && ${PANELS}.every((p) => p.dataset.status === 'connected')`));
}
const files = async (page) => {
  await page.click(TAB('files'));
  await until('the files bar', 4000, () => page.eval(`${BAR} !== null`));
};
const set = async (page, act, value) => { await page.eval(SET(act, value)); await sleep(150); };

export async function c9Checks(page, { check, shots, download, downloads }) {
  await page.size(1280, 900);
  // The newest first as the default: no sort kept from an earlier run.
  await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('bench.settings') || 'null'); if (s && s.filesSort) { delete s.filesSort; localStorage.setItem('bench.settings', JSON.stringify(s)); } return 1; })()`);
  await reload(page);

  // A short run of every instrument (its data files), then the debug log on and off (a debug file).
  await page.click(button(SESSION, 'Start all'));
  await sleep(2500);
  await page.click(`${SESSION}.querySelector('[data-act="stop-all"]')`);
  await openSettings(page);
  await page.click(`document.querySelector('[data-testid="bench-debug-log"] [data-act="dlog-start"]')`);
  await sleep(1500);
  await page.click(`document.querySelector('[data-testid="bench-debug-log"] [data-act="dlog-stop"]')`);
  await files(page);
  await until('the run\'s files finished and the debug file listed', 12000, async () => {
    const r = (await page.eval(ROWS)).filter((x) => !x.recovered);
    return r.some((x) => x.kind === 'debug') && r.filter((x) => x.kind === 'data').length >= 3 && r.filter((x) => x.kind !== 'events').every((x) => x.state === 'ready');
  }, 150).catch(async (e) => { console.log(`c9 files: ${JSON.stringify((await page.eval(ROWS)).filter((x) => !x.recovered).map((x) => [x.name, x.kind, x.state]))}`); throw e; });
  const all = await page.eval(ROWS);
  const total = all.length;
  const mine = all.filter((r) => !r.recovered);

  // ---- fl1: the newest first by default ---------------------------------------------------------------------------------
  const b1 = await page.eval(READ_BAR);
  check('fl1 the Files list shows the newest first by default (each group by start, newest at the top), said by the sort and its direction; nothing filtered',
    b1.sort === 'date' && b1.dir === '↓Newest first' && inOrder(all, ORDERS['date desc']) && mine[0].kind === 'debug' && b1.on.length === 0 && !b1.clear && (await page.eval(COUNT)) === String(total),
    `sort ${b1.sort} "${b1.dir}"; on ${b1.on.join(',') || 'none'}; count "${await page.eval(COUNT)}" of ${total}; this session ${brief(mine)}`);
  await shot(page, shots, 'c9-files-desktop.png');

  // ---- fl13 (BL552): a finished file kept compressed: the gz mark, both sizes, Download gives the plain file --------------
  const gzRow = await until('a finished data file compressed', 15000, async () => (await page.eval(ROWS)).find((r) => !r.recovered && r.kind === 'data' && r.gz), 200).catch(() => null);
  if (gzRow === null) check('fl13 a finished data file is compressed in the browser and marked gz', false, `no row with data-gz: ${brief(await page.eval(ROWS))}`);
  else {
    const li = `[...document.querySelectorAll('[data-testid="bench-files"] li')].find((x) => x.firstElementChild.textContent === ${JSON.stringify(gzRow.name)})`;
    const line = await page.eval(`(() => { const li = ${li}; const m = li.querySelector('[data-gz-mark]');
      return { text: li.children[1].textContent, mark: m ? m.textContent : null, gzButton: li.querySelector('[data-act="download-gz"]') !== null }; })()`);
    const plain = await download(page, gzRow.name);
    await page.click(`${li}.querySelector('[data-act="download-gz"]')`);
    const { readFileSync } = await import('node:fs');
    const { gunzipSync } = await import('node:zlib');
    const gzPath = await until('the .gz download', 10000, () => downloads.get(`${gzRow.name}.gz`)).catch(() => null);
    const gz = gzPath === null ? null : readFileSync(gzPath);
    downloads.delete(`${gzRow.name}.gz`);
    const unzipped = gz === null ? '' : gunzipSync(gz).toString('utf8');
    const rows = plain.split('\n').filter((l) => /^\d/.test(l)).length;
    check('fl13 (BL552) a finished data file is kept compressed: the gz mark and "plain → stored" in its line, Download gives the plain file (its listed size, every row) and ".gz" the gzip of the same bytes',
      line.mark === 'gz' && line.text.includes('→') && gzRow.stored < gzRow.size && Buffer.byteLength(plain, 'utf8') === gzRow.size && rows > 0 && line.gzButton && gz !== null && gz.length === gzRow.stored && unzipped === plain,
      `${gzRow.name}: "${line.text}", mark ${line.mark}; ${gzRow.size} B → ${gzRow.stored} B; plain download ${Buffer.byteLength(plain, 'utf8')} B, ${rows} rows; .gz ${gz === null ? 'none' : `${gz.length} B, same bytes ${unzipped === plain}`}`);
  }

  // ---- fl2: every sort, both ways ---------------------------------------------------------------------------------------
  const sorts = [];
  for (const by of ['name', 'size', 'instrument', 'date']) {
    await set(page, 'files-sort', by);
    const first = await page.eval(ROWS);
    const d1 = (await page.eval(READ_BAR)).dir;
    await page.click(ACT('files-dir'));
    await sleep(150);
    const second = await page.eval(ROWS);
    const d2 = (await page.eval(READ_BAR)).dir;
    const natural = by === 'date' || by === 'size' ? ['desc', 'asc'] : ['asc', 'desc'];
    sorts.push({ by, ok: inOrder(first, ORDERS[`${by} ${natural[0]}`]) && inOrder(second, ORDERS[`${by} ${natural[1]}`]) && first.length === total && second.length === total, d1, d2 });
  }
  check('fl2 the list sorts by name, size, model or instrument and date, each in its natural direction first and the other way round with the direction button',
    sorts.every((s) => s.ok), sorts.map((s) => `${s.by} ${s.ok ? 'ok' : 'WRONG'} ("${s.d1}" then "${s.d2}")`).join('; '));
  await page.click(ACT('files-dir'));
  await sleep(150);

  // ---- fl3–fl4: the kind filter ---------------------------------------------------------------------------------------
  await set(page, 'files-kind', 'events');
  const r3 = await page.eval(ROWS);
  const b3 = await page.eval(READ_BAR);
  const c3 = await page.eval(COUNT);
  const ev = all.filter((r) => r.kind === 'events').length;
  check('fl3 only events files: every row an events file, the head says "n of m", the filter drawn as on and Show all offered',
    r3.length === ev && ev > 0 && r3.every((r) => r.kind === 'events') && c3 === `${ev} of ${total}` && b3.on.includes('files-kind') && b3.clear && b3.kinds.join() === ['', ...new Set(['data', 'events', 'combined', 'stick', 'debug'].filter((k) => all.some((r) => r.kind === k)))].join(),
    `${r3.length} rows (${ev} events files), count "${c3}", on ${b3.on.join(',')}, kinds offered ${b3.kinds.join('|')}`);
  await set(page, 'files-kind', 'debug');
  const r4 = await page.eval(ROWS);
  check('fl4 only debug files: the debug log\'s files only', r4.length > 0 && r4.every((r) => r.kind === 'debug') && r4.length === all.filter((r) => r.kind === 'debug').length, `${brief(r4)}`);
  await set(page, 'files-kind', '');

  // ---- fl5: the model and instrument filter -----------------------------------------------------------------------------
  await set(page, 'files-who', 'm:HMC8012');
  const r5 = await page.eval(ROWS);
  await set(page, 'files-who', 'i:HMC8042:SIM0003');
  const r5b = await page.eval(ROWS);
  const b5 = await page.eval(READ_BAR);
  check('fl5 only HMC8012 shows every HMC8012 file and nothing else; one instrument (HMC8042 SIM0003) shows its files only',
    r5.length === all.filter((r) => r.model === 'HMC8012').length && r5.length >= 2 && r5.every((r) => r.model === 'HMC8012') && r5b.length >= 1 && r5b.every((r) => r.model === 'HMC8042' && r5b.every((x) => x.serial === 'SIM0003')) && b5.whos.includes('m:HMC8042'),
    `HMC8012: ${r5.length} rows; SIM0003: ${brief(r5b)}; offered ${b5.whos.join('|')}`);
  await set(page, 'files-who', '');

  // ---- fl6: the search (case and accents ignored), Escape empties it --------------------------------------------------
  await page.click(ACT('files-search'));
  await page.type('sím0002');
  await sleep(200);
  const r6 = await page.eval(ROWS);
  await page.key('Escape', 'Escape', 27);
  await sleep(150);
  const r6b = await page.eval(ROWS);
  check('fl6 the search "sím0002" finds the SIM0002 files only (case and accents ignored); Escape empties it and every file is back',
    r6.length >= 1 && r6.every((r) => r.serial === 'SIM0002') && r6b.length === total && (await page.eval(READ_BAR)).text === '', `${brief(r6)}; after Escape ${r6b.length} of ${total}`);

  // ---- fl7: nothing matches; Show all takes every filter back ----------------------------------------------------------
  await set(page, 'files-kind', 'debug');
  await set(page, 'files-date', 'hour');
  await set(page, 'files-search', 'no such file');
  const none = await page.eval(`document.querySelector('[data-testid="bench-files-none"]') !== null`);
  const c7 = await page.eval(COUNT);
  await page.click(ACT('files-clear'));
  await sleep(150);
  const b7 = await page.eval(READ_BAR);
  check('fl7 no file matching says so with "0 of m" and Show all, which takes back the kind, the date and the search at once',
    none && c7 === `0 of ${total}` && b7.kind === '' && b7.date === 'all' && b7.text === '' && b7.on.length === 0 && (await page.eval(ROWS)).length === total && (await page.eval(COUNT)) === String(total),
    `said ${none}, count "${c7}"; after Show all kind "${b7.kind}" date ${b7.date} text "${b7.text}", on ${b7.on.join(',') || 'none'}`);

  // ---- fl8: Delete on a filtered row deletes that file; a changed filter closes an open question -------------------------
  const victim = mine.find((r) => r.kind === 'data' && r.serial === 'SIM0003') ?? mine.find((r) => r.kind === 'data');
  await set(page, 'files-search', victim.name);
  const r8 = await page.eval(ROWS);
  await page.click(`document.querySelector('[data-testid="bench-files"] li [data-act="file-delete"]')`);
  await sleep(150);
  await set(page, 'files-kind', 'events');
  const asked = await page.eval(`[...document.querySelectorAll('[data-testid="bench-files"] li')].some((li) => /Delete this file for good/.test(li.textContent))`);
  await set(page, 'files-kind', '');
  const reopened = await page.eval(`[...document.querySelectorAll('[data-testid="bench-files"] li')].some((li) => /Delete this file for good/.test(li.textContent))`);
  await page.click(`document.querySelector('[data-testid="bench-files"] li [data-act="file-delete"]')`);
  await sleep(150);
  await page.click(button(`document.querySelector('[data-testid="bench-files"] li')`, 'Yes, delete'));
  await until('the file deleted', 5000, async () => !(await page.eval(ROWS)).some((r) => !r.recovered), 100).catch(() => {});
  await page.click(ACT('files-clear'));
  await sleep(200);
  const r8b = await page.eval(ROWS);
  check('fl8 Delete on the row of this session a search leaves deletes that file and no other (the earlier sessions\' files of that name stay); a filter changed while it asked closes the question',
    r8.filter((r) => !r.recovered).length === 1 && r8[0].name === victim.name && !r8[0].recovered && r8.every((r) => r.name === victim.name) && !asked && !reopened && r8b.length === total - 1 && !r8b.some((r) => r.name === victim.name && !r.recovered),
    `searched "${victim.name}": ${r8.length} rows (${r8.filter((r) => r.recovered).length} of earlier sessions); question after a filter change ${asked || reopened}; ${r8b.length} files after (of ${total})`);

  // ---- fl9: the sort is kept over a reload, the filters are not ---------------------------------------------------------
  await set(page, 'files-sort', 'size');
  await page.click(ACT('files-dir'));
  await sleep(150);
  await set(page, 'files-kind', 'data');
  const saved = await page.eval(SAVED);
  await reload(page);
  await files(page);
  const b9 = await page.eval(READ_BAR);
  const r9 = await page.eval(ROWS);
  check('fl9 the sort (size, smallest first) is kept in the settings over a reload; the filters are for the visit and start empty',
    saved !== null && saved.by === 'size' && saved.desc === false && b9.sort === 'size' && b9.dir === '↑Smallest first' && inOrder(r9, ORDERS['size asc']) && b9.kind === '' && b9.on.length === 0,
    `saved ${JSON.stringify(saved)}; after the reload sort ${b9.sort} "${b9.dir}", kind "${b9.kind}", on ${b9.on.join(',') || 'none'}`);
  await set(page, 'files-sort', 'date');

  // ---- fl10: Bokmål -----------------------------------------------------------------------------------------------------
  await set(page, 'files-kind', 'events');
  await page.click(LANGUAGE);
  await sleep(300);
  const nb = await page.eval(`({ bar: ${BAR}.innerText.replace(/\\s+/g, ' '), count: ${COUNT}, search: ${ACT('files-search')}.placeholder })`);
  await page.click(LANGUAGE);
  await sleep(300);
  check('fl10 in Bokmål: Sorter, Dato og tid, Nyeste først, Hendelser, Vis alle, "n av m" and the search\'s hint',
    /Sorter/.test(nb.bar) && /Dato og tid/.test(nb.bar) && /Nyeste først/.test(nb.bar) && /Hendelser/.test(nb.bar) && /Vis alle/.test(nb.bar) && / av /.test(nb.count) && /^Søk i navn/.test(nb.search),
    `"${nb.bar.slice(0, 140)}"; count "${nb.count}"; hint "${nb.search}"`);

  // ---- fl11: a filter that is on is drawn so, in both themes ------------------------------------------------------------
  const theme0 = await page.eval(`[...${THEME_GROUP}.querySelectorAll('button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true')`);
  const looks = [];
  for (const theme of ['light', 'dark']) {
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme === 'dark' ? 1 : 0}]`);
    await sleep(250);
    looks.push({ theme, ...(await page.eval(`(() => { const on = getComputedStyle(${ACT('files-kind')}).borderColor; const off = getComputedStyle(${ACT('files-who')}).borderColor; return { on, off }; })()`)) });
    if (theme === 'dark') await shot(page, shots, 'c9-files-dark.png');
  }
  if (theme0 >= 0) await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme0}]`);
  check('fl11 a filter that is on has its own border colour in the light and the dark theme', looks.every((l) => l.on !== l.off), looks.map((l) => `${l.theme}: on ${l.on}, off ${l.off}`).join('; '));

  // ---- fl12: a phone's 390 px: no sideways scroll, every control in the window ------------------------------------------
  await set(page, 'files-date', 'range');
  await page.size(390, 844, true);
  await sleep(400);
  const o12 = await page.eval(OVERFLOW);
  const out = await page.eval(`[...${BAR}.querySelectorAll('input, select, button')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > innerWidth + 0.5; }).map((e) => e.dataset.act)`);
  await page.eval(`(() => { ${BAR}.scrollIntoView({ block: 'start' }); return 1; })()`);
  await sleep(200);
  await shot(page, shots, 'c9-files-phone.png');
  check('fl12 at 390 px the Files view does not scroll sideways and every search, sort and filter control (the date range open) is inside the window',
    o12.scroll <= o12.inner && out.length === 0, `scrollWidth ${o12.scroll} of ${o12.inner}; outside: ${out.join(', ') || 'none'}`);
  await page.click(ACT('files-clear'));
  await page.size(1280, 900);
  // The debug files this step made are deleted (G3's g1 wants none in OPFS before its Start, g6 and g8 count them).
  await set(page, 'files-kind', 'debug');
  for (let i = 0; i < 6 && (await page.eval(ROWS)).some((r) => r.kind === 'debug'); i++) {
    const n = (await page.eval(ROWS)).length;
    await page.click(`document.querySelector('[data-testid="bench-files"] li [data-act="file-delete"]')`);
    await sleep(150);
    await page.click(button(`document.querySelector('[data-testid="bench-files"] li')`, 'Yes, delete'));
    await until('a debug file deleted', 5000, async () => (await page.eval(ROWS)).length < n, 100);
  }
  await page.click(ACT('files-clear'));
  // And the debug log's folder, left empty, as G3 finds a page that never had it on.
  await page.eval(`(async () => { try { const b = await (await navigator.storage.getDirectory()).getDirectoryHandle('bench'); const d = await b.getDirectoryHandle('debug'); for await (const _ of d.keys()) return 'kept'; await b.removeEntry('debug'); return 'removed'; } catch { return 'none'; } })()`);
  await page.click(TAB('instruments'));
  await sleep(200);
  await liveCheck(page, { check, download, downloads });
  await tableChecks(page, { check, download, shot: (name) => shot(page, shots, name), reload: () => reload(page), files: () => files(page) });
}

// ---- fl14 (L3; BL558: the table's Data files row, In the browser, "While written"), its batch period shortened by the
// harness's hook (`window.__benchBatchMs`, read when the setting is sent; visitors always get 5 minutes): a data file
// being written is marked gz and its stored size
// grows batch by batch while it stays below the plain size; stopped, its Download holds every row exactly once and its
// .gz (the members and the last one) unpacks to the same bytes.
async function liveCheck(page, { check, download, downloads }) {
  const SEL = `document.querySelector('[data-testid="bench-compress"] [data-kind="data"] select[data-col="browser"]')`;
  const LIVE_OK = `!document.querySelector('[data-testid="bench-compress"] [data-kind="data"] option[value="live"]').disabled && document.querySelector('[data-testid="bench-compress"] [data-kind="combined"] option[value="live"]').disabled`;
  // A React select is changed through the native value setter and a change event.
  const choose = (v) => `(() => { const s = ${SEL}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(v)}); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`;
  await page.eval('(() => { window.__benchBatchMs = 2000; return 1; })()');
  await openSettings(page);
  const off = await page.eval(`[${SEL}.value, ${LIVE_OK}, document.querySelector('[data-testid="bench-compress"]').dataset.default]`);
  await page.eval(choose('live'));
  await sleep(300);
  const on = await page.eval(`[${SEL}.value, !!document.querySelector('[data-act="compress-reset"]')]`);
  await page.click(TAB('instruments'));
  await sleep(200);
  await page.click(button(SESSION, 'Start all'));
  await sleep(4500);
  await files(page);
  const pick = async () => (await page.eval(ROWS)).filter((r) => !r.recovered && r.kind === 'data' && r.state === 'writing' && r.gz).sort((a, b) => b.size - a.size)[0] ?? null;
  const first = await until('a data file compressed while written', 12000, pick, 200).catch(() => null);
  await sleep(4500);
  const later = first === null ? null : (await page.eval(ROWS)).find((r) => r.name === first.name) ?? null;
  await page.click(TAB('instruments'));
  await page.click(`${SESSION}.querySelector('[data-act="stop-all"]')`);
  await files(page);
  const done = first === null ? null : await until('the file stopped', 12000, async () => (await page.eval(ROWS)).find((r) => r.name === first.name && r.state === 'ready') ?? null, 200).catch(() => null);
  let plain = '';
  let gz = null;
  if (done !== null) {
    plain = await download(page, done.name);
    const li = `[...document.querySelectorAll('[data-testid="bench-files"] li')].find((x) => x.firstElementChild.textContent === ${JSON.stringify(done.name)})`;
    await page.click(`${li}.querySelector('[data-act="download-gz"]')`);
    const { readFileSync } = await import('node:fs');
    const gzPath = await until('the .gz download', 10000, () => downloads.get(`${done.name}.gz`)).catch(() => null);
    gz = gzPath === null ? null : readFileSync(gzPath);
    downloads.delete(`${done.name}.gz`);
  }
  const { gunzipSync } = await import('node:zlib');
  const unzipped = gz === null ? '' : gunzipSync(gz).toString('utf8');
  const rows = plain.split(/\r?\n/).filter((l) => /^[-+.\d]/.test(l));
  const unique = new Set(rows).size === rows.length;
  // Back to the defaults, as later checks expect.
  await openSettings(page);
  await page.click(`document.querySelector('[data-act="compress-reset"]')`);
  await page.eval('(() => { delete window.__benchBatchMs; return 1; })()');
  await page.click(TAB('instruments'));
  await sleep(200);
  check('fl14 (L3, BL558) Data files are compressed when finished by default ("While written" offered to them, greyed for combined files); set While written, a data file being written is marked gz, its stored size grows batch by batch below its plain size, and stopped, Download holds every row exactly once and its .gz unpacks to the same bytes',
    off[0] === 'finished' && off[1] === true && off[2] === 'true' && on[0] === 'live' && on[1] === true && first !== null && later !== null && later.gz && later.stored > first.stored && later.stored < later.size
      && done !== null && Buffer.byteLength(plain, 'utf8') === done.size && rows.length > 5 && unique && gz !== null && unzipped === plain,
    `setting ${JSON.stringify(off)} → ${JSON.stringify(on)}; ${first === null ? 'no gz row while written' : `${first.name}: ${first.size} → ${first.stored} B, then ${later?.size} → ${later?.stored} B`}; stopped ${done === null ? 'never' : `${done.size} B, download ${Buffer.byteLength(plain, 'utf8')} B, ${rows.length} rows, unique ${unique}; .gz ${gz === null ? 'none' : `${gz.length} B, same bytes ${unzipped === plain}`}`}`);
}

