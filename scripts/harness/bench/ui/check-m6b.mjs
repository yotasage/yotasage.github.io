// Instrument control, the page in a browser: the checks of step M6b (mf1–mf8), "Files on the meter" (D76, D77) and
// what waits for a read (BL527). Called by check.mjs after step M6a's checks (and alone with `--m6b`). The page is
// opened on `#sim-ownlog`: the simulated bench with the second meter's own log running. The simulated meters hold
// lib/bench/sim/files.ts's SIM_FILES (meter 1: A2.CSV 400 rows, A1.CSV 12 500, A0.CSV 126 000 on the stick and
// BT0001.CSV in internal memory; meter 2: B0.CSV), sent at about 30 kB/s. Nothing is sent to a real instrument.
//
// Its own recorder (`window.__mf`, `Worker.prototype.postMessage` wrapped before the page's scripts) keeps the
// `stick`, `log`, `panel` and `disconnect` commands posted, so "not posted" (a disabled button) is read; what the
// worker refused is read from its words on the page. That a refusal sends no line to the instrument is the unit
// tests' (lib/bench/worker/stick.test.ts, which read the simulators' own logs); over the fake Web Serial check
// mf9 (check-serial.mjs) reads every line the fake meter received.

import { readFileSync } from 'node:fs';
import { sleep, until } from './cdp.mjs';
import { CONTRAST } from './check-x4.mjs';
import { button, LANGUAGE, OVERFLOW, READ_FILES, SESSION, THEME_GROUP } from './dom.mjs';

const HOOK = `(() => {
  if (window.__mf) return;
  window.__mf = { posts: [] };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    if (m !== null && typeof m === 'object' && ['stick', 'log', 'panel', 'disconnect'].includes(m.type)) window.__mf.posts.push({ at: Date.now(), ...JSON.parse(JSON.stringify(m)) });
    return post.call(this, m, ...rest);
  };
})()`;

const CARD = (n) => `document.querySelectorAll('[data-testid="bench-panel"]')[${n}]`;
const IN = (n, sel) => `${CARD(n)}.querySelector('${sel}')`;
const MF = (n) => IN(n, '[data-testid="bench-meterfiles"]');
const DETAILS_MF = `document.querySelector('[data-testid="bench-deck-details"] [data-testid="bench-meterfiles"]')`;

/** What "Files on the meter" shows. */
const READ_MF = (root) => `(() => {
  const s = ${root};
  if (!s) return null;
  const q = (sel) => s.querySelector(sel);
  const said = (k) => (q('[data-said="' + k + '"]') || {}).textContent || null;
  const saved = q('[data-said="saved"]');
  return {
    kind: s.dataset.kind, working: s.dataset.working !== undefined, text: s.innerText,
    lists: [...s.querySelectorAll('[data-act="stick-list"]')].map((b) => b.dataset.where + (b.disabled ? ' (off)' : '')),
    listed: q('[data-said="listed"]') ? { where: q('[data-said="listed"]').dataset.where, n: Number(q('[data-said="listed"]').dataset.n), text: said('listed') } : null,
    files: [...s.querySelectorAll('li[data-file]')].map((li) => ({ name: li.dataset.file, rows: li.dataset.rows === undefined ? null : Number(li.dataset.rows), bytes: li.dataset.bytes === undefined ? null : Number(li.dataset.bytes),
      text: li.innerText.replace(/\\s+/g, ' ').trim(), off: li.querySelector('[data-act="stick-read"]').disabled })),
    refused: said('refused'), failed: said('failed'), cancelled: said('cancelled'), cancelling: said('cancelling'), held: said('held'), reading: said('reading'), unlinked: said('unlinked'),
    saved: saved ? { name: saved.dataset.name, bytes: Number(saved.dataset.bytes), text: saved.querySelector('p').textContent } : null,
    cancel: q('[data-act="stick-cancel"]') ? (q('[data-act="stick-cancel"]').disabled ? 'off' : 'on') : null,
    busy: [...s.querySelectorAll('[data-testid="bench-busy"]')].map((b) => ({ what: b.dataset.what, text: b.textContent, cancelling: b.dataset.cancelling !== undefined })),
    buttons: s.querySelectorAll('button').length,
  };
})()`;
/** A card's own actions: Start logging, Pause reading, Disconnect (off or on, with the title), and its waits. */
const ACTS = (n) => `(() => {
  const c = ${CARD(n)};
  const b = (re) => { const x = [...c.querySelectorAll('button')].find((e) => re.test(e.textContent.trim())); return x ? (x.disabled ? 'off' : 'on') + (x.title ? ' "' + x.title + '"' : '') : 'none'; };
  return { start: b(/^Start logging$/), give: b(/^Pause reading$/), disconnect: b(/^Disconnect$/), head: [...c.querySelectorAll(':scope > [data-face="front"] > [data-testid="bench-busy"]')].map((x) => x.dataset.what) };
})()`;
const FRONT_ACTS = `(() => {
  const f = document.querySelector('[data-testid="bench-front"]');
  const b = (sel) => { const x = f.querySelector(sel); return x ? (x.disabled ? 'off' : 'on') : 'none'; };
  return { start: b('[data-act="start"]'), give: b('[data-act="give"]'), disconnect: b('[data-act="disconnect"]'), busy: [...f.querySelectorAll('[data-testid="bench-busy"]')].map((x) => x.dataset.what) };
})()`;
const ALERT = `(document.querySelector('[data-testid="bench-action-error"]') || {}).textContent || ''`;
const DISMISS = `document.querySelector('[data-testid="bench-action-error"] button')`;
const posts = (page) => page.eval(`window.__mf.posts`);

/** The meter's own log format (sim/files.ts, as the HMC8012 writes it): read by patterns of this check, not the site's. */
function parseMeterLog(text) {
  const lines = text.split('\r\n');
  const count = /^"Actual Count:";(\d+)\s*;$/.exec(lines.find((l) => l.startsWith('"Actual Count:"')) ?? '');
  const head = lines.indexOf('"DCV[V];Flag;Timestamp";');
  const rows = [];
  let bad = 0;
  for (const l of lines.slice(head + 1)) {
    if (l === '') continue;
    const m = /^(-?\d+\.\d{6});;(\d\d):(\d\d):(\d\d):(\d{3})$/.exec(l);
    if (m === null) { bad++; continue; }
    rows.push({ v: Number(m[1]), t: ((Number(m[2]) * 60 + Number(m[3])) * 60 + Number(m[4])) * 1000 + Number(m[5]) });
  }
  const steps = rows.slice(1).map((r, i) => r.t - rows[i].t);
  return { title: lines[0], count: count ? Number(count[1]) : NaN, head, rows: rows.length, bad, crlf: text.endsWith('\r\n'), every: steps.length > 0 && steps.every((s) => s === steps[0]) ? steps[0] : null };
}

export async function m6bChecks(page, { check, boot, shots, downloads }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  await page.size(1280, 900);
  await page.eval(`window.__patch = null; localStorage.removeItem('bench.settings'); history.replaceState(null, '', location.pathname + '#sim-ownlog'); 1`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await boot(page);
  if (await page.eval(`document.documentElement.lang === 'nb'`)) await page.click(LANGUAGE);
  const flip = async (n) => {
    if (await page.eval(`${CARD(n)}.dataset.face === 'back'`)) return; // open already (the bench view's details are the same inspector)
    await page.click(IN(n, '[data-act="flip"]'));
    await until(`card ${n}'s back`, 3000, () => page.eval(`${CARD(n)}.dataset.face === 'back'`));
  };
  const front = async (n) => { if (await page.eval(`${CARD(n)}.dataset.face === 'back'`)) await page.click(IN(n, '[data-act="flip"]')); };
  const click = (n, sel) => page.click(`${MF(n)}.querySelector('${sel}')`);

  // ---- mf1: meter 2 (its own log runs) refused in words; meter 1's stick and internal memory listed --------------------
  await flip(1);
  await click(1, '[data-act="stick-list"][data-where="EXT"]');
  const m2 = await until('meter 2\'s refusal', 5000, async () => { const r = await page.eval(READ_MF(MF(1))); return r !== null && r.refused !== null ? r : null; });
  await front(1);
  await flip(0);
  const p0 = (await posts(page)).length;
  await click(0, '[data-act="stick-list"][data-where="EXT"]');
  const ext = await until('meter 1\'s stick listed', 5000, async () => { const r = await page.eval(READ_MF(MF(0))); return r !== null && r.listed !== null ? r : null; });
  // Internal memory answers after about 4.5 s: its wait shows in the section, and Start, Pause reading and Disconnect wait.
  const tInt = Date.now();
  await click(0, '[data-act="stick-list"][data-where="INT"]');
  let firstWait = null;
  let during = null;
  let mfDuring = null;
  await until('internal memory listed', 10000, async () => {
    const r = await page.eval(READ_MF(MF(0)));
    if (firstWait === null && r.busy.some((b) => b.what === 'stick-list')) firstWait = Date.now() - tInt;
    if (during === null && Date.now() - tInt > 1500) { during = await page.eval(ACTS(0)); mfDuring = r; }
    return r.listed !== null && r.listed.where === 'INT';
  }, 40);
  const intList = await page.eval(READ_MF(MF(0)));
  await sleep(300);
  const after = await page.eval(ACTS(0));
  const sentList = (await posts(page)).slice(p0).filter((x) => x.type === 'stick');
  const rowsOk = ext.files.map((f) => `${f.name}:${f.rows}`).join() === 'A2.CSV:400,A1.CSV:12500,A0.CSV:126000';
  check('mf1 "Files on the meter": meter 2, whose own log runs, is refused in words; meter 1\'s stick lists A2, A1 and A0 with rows, size and read time, its internal memory BT0001.CSV',
    m2.refused !== null && /^The meter’s own log is running: stop it at the meter first/.test(m2.refused) && rowsOk && ext.listed.where === 'EXT' && ext.listed.n === 3 && /^Files on its USB stick: 3, listed at \d\d:\d\d:\d\d\.$/.test(ext.listed.text)
      && ext.files.every((f) => /rows · ≈ [\d.]+ [kM]B · about \d+ (s|min) to read/.test(f.text) && f.bytes > f.rows * 20 && !f.off) && /A0\.CSV 126 000 rows · ≈ 3\.\d+ MB · about (1|2) min to read/.test(ext.files[2].text)
      && intList.files.map((f) => f.name).join() === 'BT0001.CSV' && intList.listed.where === 'INT' && sentList.map((x) => `${x.action} ${x.where}`).join() === 'list EXT,list INT',
    `meter 2: "${m2.refused}"; meter 1's stick: "${ext.listed.text}" ${ext.files.map((f) => `"${f.text}"`).join('; ')}; internal: ${intList.files.map((f) => `"${f.text}"`).join('; ')}; posted ${sentList.map((x) => `${x.action} ${x.where}`).join(', ')}`);
  check('mf2 while internal memory is listed its wait shows in the section after 150 ms (not on the card\'s head while the back shows), the List buttons are off, and Start logging, Pause reading and Disconnect are off with the reason; after it all are on again',
    firstWait !== null && firstWait >= 150 && mfDuring !== null && mfDuring.lists.every((l) => /\(off\)/.test(l)) && mfDuring.held !== null && /readings pause, and its Start logging, Pause reading and Disconnect wait/.test(mfDuring.held)
      && during.start === 'off' && /^off "Its files are being read: this waits until that is done\."$/.test(during.give) && /^off /.test(during.disconnect) && !during.head.includes('stick-list')
      && after.start === 'on' && /^on/.test(after.give) && /^on/.test(after.disconnect),
    `the wait first seen ${firstWait} ms after the click; during: List ${mfDuring.lists.join(', ')}, "${mfDuring.held}", Start ${during.start}, Pause reading ${during.give}, Disconnect ${during.disconnect}, card head waits ${JSON.stringify(during.head)}; after: Start ${after.start}, Pause reading ${after.give}, Disconnect ${after.disconnect}`);

  // ---- mf3: A1.CSV (300 kB) read: bytes, rate, time left, Cancel; saved, downloaded and parsed; in Files as a stick file -
  await click(0, '[data-act="stick-list"][data-where="EXT"]');
  await until('the stick listed again', 5000, async () => (await page.eval(READ_MF(MF(0)))).listed?.where === 'EXT');
  const p3 = (await posts(page)).length;
  const t3 = Date.now();
  await click(0, '[data-act="stick-read"][data-file="A1.CSV"]');
  let seen3 = null;
  let mid = null;
  let acts3 = null;
  await until('A1.CSV saved', 30000, async () => {
    const r = await page.eval(READ_MF(MF(0)));
    const w = r.busy.find((b) => b.what === 'stick');
    if (w !== undefined && seen3 === null) seen3 = Date.now() - t3;
    if (w !== undefined && mid === null && Date.now() - t3 > 4000) { mid = { r, w }; acts3 = await page.eval(ACTS(0)); }
    return r.saved !== null || r.failed !== null || r.refused !== null;
  }, 50);
  const took3 = Date.now() - t3;
  const r3 = await page.eval(READ_MF(MF(0)));
  const files3 = await page.eval(READ_FILES);
  const row3 = files3.find((f) => f.name === 'A1.CSV' && !f.recovered);
  await sleep(500); // the wait's line goes away as the result comes: let the layout settle before the click
  await page.click(`${MF(0)}.querySelector('[data-act="stick-download"]')`);
  const got = await until('the download of A1.CSV', 10000, () => downloads.get('A1.CSV'));
  downloads.delete('A1.CSV');
  const text3 = readFileSync(got, 'latin1');
  const log3 = parseMeterLog(text3);
  check('mf3 Read to this computer: the wait in kB of about the estimate, with its rate and the time left, after 150 ms, Cancel offered; A1.CSV is saved under its own name, said with its size and rate, downloaded whole (12 500 rows of the meter\'s own format) and listed in Files as a stick file',
    seen3 !== null && seen3 >= 150 && mid !== null && /^Reading a file from the meter… [\d.]+ kB of about [\d.]+ kB · \d+ s so far · [\d.]+ kB\/s · about \d+ s left/.test(mid.w.text) && mid.r.cancel === 'on' && /^Reading A1\.CSV\./.test(mid.r.reading)
      && acts3.start === 'off' && /^off/.test(acts3.give) && /^off/.test(acts3.disconnect)
      && r3.saved !== null && r3.saved.name === 'A1.CSV' && /^A1\.CSV is saved as A1\.CSV: 3\d\d\.\d kB, 12 519 lines, read at 3\d\.\d kB\/s\. It is in Files below as a stick file\.$/.test(r3.saved.text)
      && text3.length === r3.saved.bytes && log3.rows === 12500 && log3.count === 12500 && log3.bad === 0 && log3.crlf && log3.every === 200 && log3.title === '"Rohde&Schwarz HMC8012 -Log-File"'
      && row3 !== undefined && /^Stick file of HMC8012 SIM0001 · /.test(row3.meta) && row3.buttons.includes('Download') && took3 > 9000 && took3 < 25000
      && (await posts(page)).slice(p3).filter((x) => x.type === 'stick').map((x) => `${x.action} ${x.name}`).join() === 'read A1.CSV',
    `the wait first seen after ${seen3} ms: "${mid?.w.text}"; Start ${acts3?.start}, Pause reading ${acts3?.give}, Disconnect ${acts3?.disconnect}; "${r3.saved?.text ?? r3.failed ?? r3.refused}" after ${took3} ms; downloaded ${text3.length} bytes: ${log3.rows} rows (Actual Count ${log3.count}, ${log3.bad} lines not rows, every ${log3.every} ms); Files: "${row3?.meta}" ${JSON.stringify(row3?.buttons)}`);

  // ---- mf4: Cancel: it says it waits for the meter to finish sending; nothing kept; the bytes went on -------------------
  const n4 = (await page.eval(READ_FILES)).length;
  await click(0, '[data-act="stick-read"][data-file="A1.CSV"]');
  await until('the read under way', 5000, async () => (await page.eval(READ_MF(MF(0)))).busy.some((b) => b.what === 'stick' && /kB of about/.test(b.text)), 50);
  await sleep(2500);
  const p4 = (await posts(page)).length;
  await click(0, '[data-act="stick-cancel"]');
  const c4 = await until('the cancelled wait', 3000, async () => { const r = await page.eval(READ_MF(MF(0))); return r.busy.some((b) => b.cancelling) ? r : null; }, 50);
  const bytesAt = Number(/([\d.]+) kB of about/.exec(c4.busy[0].text)?.[1] ?? NaN);
  let last4 = c4;
  const r4 = await until('the read ended', 30000, async () => { const r = await page.eval(READ_MF(MF(0))); if (r.busy.length > 0) last4 = r; return r.cancelled !== null || r.saved !== null || r.failed !== null ? r : null; }, 100);
  const bytesLast = Number(/([\d.]+) kB of about/.exec(last4.busy[0]?.text ?? '')?.[1] ?? NaN);
  const files4 = await page.eval(READ_FILES);
  const sent4 = (await posts(page)).slice(p4).filter((x) => x.type === 'stick');
  check('mf4 Cancel: the wait says "Cancelled: waiting for the meter to finish sending" and the section that nothing is kept and the meter goes on to the end of the file; its bytes go on; then "Cancelled: nothing of A1.CSV was kept." and no file is added',
    /^Cancelled: waiting for the meter to finish sending… /.test(c4.busy[0].text) && c4.cancel === 'off' && /^Nothing of it will be kept\. The meter goes on sending to the end of the file/.test(c4.cancelling)
      && bytesLast > bytesAt + 50 && r4.cancelled === 'Cancelled: nothing of A1.CSV was kept.' && files4.length === n4 && !files4.some((f) => f.name === 'A1-2.CSV') && sent4.map((x) => x.action).join() === 'cancel',
    `"${c4.busy[0].text.slice(0, 80)}…", Cancel ${c4.cancel}; "${c4.cancelling?.slice(0, 90)}…"; ${bytesAt} kB at Cancel, ${bytesLast} kB last seen; "${r4.cancelled ?? r4.saved?.text ?? r4.failed}"; files ${n4} → ${files4.length}; posted ${sent4.map((x) => x.action).join(', ')}`);

  // ---- mf5: refusals in words: logged by the tool, its panel, a stale list, Start all and Disconnect all during a read ----
  const words = {};
  await page.click(button(CARD(0), 'Start logging'));
  await until('meter 1 logging', 5000, () => page.eval(`${CARD(0)}.dataset.logging !== undefined`));
  await click(0, '[data-act="stick-list"][data-where="EXT"]');
  words.logging = (await until('refused while logged', 5000, async () => (await page.eval(READ_MF(MF(0)))).refused)) ?? '';
  await page.click(`${CARD(0)}.querySelector('[data-act="stop"]')`);
  if (await page.eval(`${CARD(0)}.querySelector('[data-act="stop-yes"]') !== null`)) await page.click(`${CARD(0)}.querySelector('[data-act="stop-yes"]')`);
  await until('meter 1 stopped', 5000, () => page.eval(`${CARD(0)}.dataset.logging === undefined`));
  await page.click(button(CARD(0), 'Pause reading'));
  await until('meter 1 paused', 5000, () => page.eval(`${CARD(0)}.dataset.status === 'paused'`));
  await sleep(200);
  const pausedMf = await page.eval(READ_MF(MF(0)));
  await page.click(button(CARD(0), 'Resume reading')).catch(async () => page.click(`[...${CARD(0)}.querySelectorAll('button')].find((b) => /^Resume|^Take/.test(b.textContent.trim()))`));
  await until('meter 1 read again', 8000, () => page.eval(`${CARD(0)}.dataset.status === 'connected'`));
  // A list made on an earlier link: the worker refuses its names until the files are listed again.
  await page.click(`${CARD(0)}.querySelector('[data-act="disconnect"]')`);
  await until('meter 1 disconnected', 5000, () => page.eval(`${CARD(0)}.dataset.status === 'disconnected'`));
  const unlinked = await page.eval(READ_MF(MF(0)));
  await page.click(`${CARD(0)}.querySelector('[data-act="connect"]')`);
  await until('meter 1 connected', 8000, () => page.eval(`${CARD(0)}.dataset.status === 'connected'`));
  await sleep(1500);
  await click(0, '[data-act="stick-read"][data-file="A2.CSV"]');
  words.stale = (await until('refused: listed on an earlier link', 5000, async () => (await page.eval(READ_MF(MF(0)))).refused)) ?? '';
  // Start all and Disconnect all while A2.CSV is read: refused by the worker, said in words; nothing started or ended.
  await click(0, '[data-act="stick-list"][data-where="EXT"]');
  await until('listed on this link', 5000, async () => (await page.eval(READ_MF(MF(0)))).listed?.where === 'EXT' && (await page.eval(READ_MF(MF(0)))).working === false);
  await click(0, '[data-act="stick-read"][data-file="A2.CSV"]');
  await until('the read under way', 3000, () => page.eval(`${CARD(0)}.querySelector('[data-testid="bench-meterfiles"]').dataset.working !== undefined`), 30);
  const p5 = (await posts(page)).length;
  await page.click(button(SESSION, 'Start all'));
  words.startAll = await until('Start all refused', 3000, () => page.eval(ALERT));
  await page.click(DISMISS);
  await page.click(`document.querySelector('[data-act="disconnect-all"]')`);
  if (await page.eval(`document.querySelector('[data-act="disconnect-all-yes"]') !== null`)) await page.click(`document.querySelector('[data-act="disconnect-all-yes"]')`);
  words.disconnectAll = await until('Disconnect all refused', 3000, () => page.eval(ALERT));
  await page.click(DISMISS);
  const posted5 = (await posts(page)).slice(p5).map((x) => `${x.type}${x.on !== undefined ? ` ${x.on}` : ''}${x.key !== undefined ? ` ${x.key}` : ''}`);
  const panels5 = await page.eval(`[...document.querySelectorAll('[data-testid="bench-panel"]')].map((c) => c.dataset.status + (c.dataset.logging !== undefined ? ' logging' : ''))`);
  const r5 = await until('A2.CSV saved', 15000, async () => { const r = await page.eval(READ_MF(MF(0))); return r.saved !== null ? r : null; });
  await sleep(500); // the wait's line goes away as the result comes: let the layout settle before the click
  await page.click(`${MF(0)}.querySelector('[data-act="stick-download"]')`);
  const got5 = await until('the download of A2.CSV', 10000, () => downloads.get('A2.CSV'));
  downloads.delete('A2.CSV');
  const log5 = parseMeterLog(readFileSync(got5, 'latin1'));
  // A supply: no buttons, the sentence (D77).
  await flip(2);
  const supply = await page.eval(READ_MF(MF(2)));
  await front(2);
  check('mf5 every refusal is said in words and nothing starts or ends: logged by the tool, left to its panel (List off), a list of an earlier link, Start all and Disconnect all during a read; a supply says to read its stick on a computer, with no buttons',
    /^The tool is logging this meter: stop its log first/.test(words.logging) && pausedMf.lists.every((l) => /\(off\)/.test(l)) && unlinked.unlinked === 'Connect it to list its files.'
      && /^The meter did not list “A2\.CSV” on its USB stick on this connection: list its files again first\.$/.test(words.stale)
      && /^That did not work: The files of HMC8012:SIM0001 are being listed or read: wait for that, or cancel the read/.test(words.startAll) && /^That did not work: The files of HMC8012:SIM0001 are being listed or read/.test(words.disconnectAll)
      && posted5.join() === 'log true,disconnect' && panels5.every((s) => s === 'connected') && r5.saved.name === 'A2.CSV' && log5.rows === 400 && log5.count === 400 && log5.bad === 0
      && supply !== null && supply.kind === 'supply' && supply.buttons === 0 && /^Files on the supply\s+This tool does not read a supply’s files\. Read its stick on a computer, or put it in a meter\.$/.test(supply.text.trim()),
    `logged: "${words.logging}"; paused: List ${pausedMf.lists.join(', ')}; disconnected: "${unlinked.unlinked}"; stale: "${words.stale}"; "${words.startAll}"; "${words.disconnectAll}"; posted ${posted5.join(', ')}; cards ${panels5.join(', ')}; A2.CSV ${log5.rows} rows; supply: "${supply?.text.replace(/\s+/g, ' ')}" (${supply?.buttons} buttons)`);
  await shot('m6b-card');

  // ---- mf6: the bench view: the section in the details, the front's Start, Pause reading and Disconnect off during a read
  await front(0);
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="bench"]')`);
  await until('the fronts', 5000, () => page.eval(`document.querySelectorAll('[data-testid="bench-front"]').length === 4`));
  await page.click(`document.querySelector('[data-act="density"][data-density="single"]')`);
  await sleep(300);
  if (await page.eval(`document.querySelector('[data-testid="bench-deck-details"]') === null`)) await page.click(`document.querySelector('[data-testid="bench-front"] [data-act="front-details"]')`);
  await until('the section in the details', 3000, () => page.eval(`${DETAILS_MF} !== null`));
  const kept6 = await page.eval(READ_MF(DETAILS_MF));
  await page.click(`${DETAILS_MF}.querySelector('[data-act="stick-read"][data-file="A2.CSV"]')`);
  const f6 = await until('the front during the read', 3000, async () => { const f = await page.eval(FRONT_ACTS); return f.busy.includes('stick') ? f : null; }, 50);
  const d6 = await page.eval(READ_MF(DETAILS_MF));
  const r6 = await until('A2.CSV saved again', 15000, async () => { const r = await page.eval(READ_MF(DETAILS_MF)); return r.saved !== null && r.saved.name !== 'A2.CSV' ? r : null; });
  const fAfter = await page.eval(FRONT_ACTS);
  check('mf6 in the bench view the details have the section with the list kept; during a read the front shows the wait and its Start, Pause reading and Disconnect are off (the details show Cancel, not the wait again); a second copy is saved as A2-2.CSV',
    kept6.listed !== null && kept6.files.length === 3 && f6.start === 'off' && f6.give === 'off' && f6.disconnect === 'off' && d6.busy.length === 0 && d6.cancel === 'on'
      && r6.saved.name === 'A2-2.CSV' && /^A2\.CSV is saved as A2-2\.CSV/.test(r6.saved.text) && fAfter.start === 'on' && fAfter.give === 'on' && fAfter.disconnect === 'on',
    `details: ${kept6.files.length} files kept; during: front Start ${f6.start}, Pause reading ${f6.give}, Disconnect ${f6.disconnect}, waits ${JSON.stringify(f6.busy)}, in the details ${d6.busy.length} waits, Cancel ${d6.cancel}; "${r6.saved.text}"; after: ${fAfter.start}, ${fAfter.give}, ${fAfter.disconnect}`);
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="cards"]')`);
  await until('the cards', 5000, () => page.eval(`document.querySelectorAll('[data-testid="bench-panel"]').length === 4`));

  // ---- mf7: the honest note and howto words --------------------------------------------------------------------------
  // The redesign: the note is a small "Read-only" button; its words are in the panel it opens (in the page while closed).
  const note = await page.eval(`document.getElementById(document.querySelector('[data-testid="bench-note"]').getAttribute('aria-controls')).textContent`);
  check('mf7 the honest note says reading a meter\'s files is checked on simulated meters only',
    /Reading the files on a meter’s USB stick or memory is so far checked on simulated meters only\./.test(note), `"${(/Reading the files[^.]*\./.exec(note) ?? [''])[0]}"`);

  // ---- mf8: 390 px, buttons at least 42 px, dark contrast, Bokmål ------------------------------------------------------
  // The redesign: one inspector at a time: the meter's section is measured first, the supply's after it.
  await flip(0);
  await page.size(390, 844);
  await sleep(500);
  const o8 = await page.eval(OVERFLOW);
  const sizes = await page.eval(`[...document.querySelectorAll('[data-testid="bench-meterfiles"] button')].map((b) => Math.round(b.getBoundingClientRect().height))`);
  const wide = await page.eval(`[...document.querySelectorAll('[data-testid="bench-meterfiles"]')].map((s) => s.scrollWidth - s.clientWidth)`);
  await shot('m6b-phone');
  await page.click(`${THEME_GROUP}.querySelectorAll('button')[1]`).catch(() => {});
  await sleep(300);
  const dark = await page.eval(CONTRAST('[data-testid="bench-meterfiles"]'));
  await page.click(`${THEME_GROUP}.querySelectorAll('button')[0]`);
  await page.size(1280, 900);
  await page.click(LANGUAGE);
  await sleep(400);
  const nb = await page.eval(`({ meter: ${MF(0)}.innerText, files: document.querySelector('[data-testid="bench-files"]').innerText })`);
  await flip(2);
  nb.supply = await page.eval(`${MF(2)}.innerText`);
  await page.click(LANGUAGE);
  await sleep(200);
  await page.size(390, 844);
  await sleep(400);
  wide.push(...await page.eval(`[...document.querySelectorAll('[data-testid="bench-meterfiles"]')].map((s) => s.scrollWidth - s.clientWidth)`));
  const o8s = await page.eval(OVERFLOW);
  await page.size(1280, 900);
  await front(2);
  check('mf8 at 390 px nothing overflows (the page and each section) and the section\'s buttons are at least 42 px high; dark has contrast ≥ 4.5; Bokmål has the words',
    o8.scroll <= o8.inner && o8s.scroll <= o8s.inner && wide.length === 2 && wide.every((w) => w <= 0) && sizes.length > 3 && sizes.every((h) => h >= 42) && dark.min >= 4.5
      && /Filer på multimeteret/.test(nb.meter) && /Les til denne datamaskinen/.test(nb.meter) && /Vis filene på USB-pinnen/.test(nb.meter) && /Les pinnen dens på en datamaskin, eller sett den i et multimeter/.test(nb.supply) && /Fil fra pinnen til HMC8012 SIM0001/.test(nb.files),
    `scrollWidth ${o8.scroll} / ${o8.inner}, sections ${wide.join(', ')}; heights ${[...new Set(sizes)].join(', ')} px; dark ${dark.min.toFixed(2)} (${dark.n} texts, worst "${dark.worst}"); Bokmål "${nb.meter.slice(0, 60).replace(/\s+/g, ' ')}…", "${nb.supply.replace(/\s+/g, ' ').slice(0, 80)}"`);
}
