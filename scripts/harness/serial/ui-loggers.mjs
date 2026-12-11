// Area `loggers` of the serial monitor's `npm run ui` (S5c2): "Log this value" on the lab board's temperature and Start
// (two clicks) make a CSV logger whose journal file matches the simulated board's own record (values equal, run in
// Node from the same seed) and the store's line times (within 1 ms through the file's clock pair, S3a's method); four
// loggers on one port at once (the temperature CSV, Record, one made in the editor, a raw logger), each file as its rule
// says; the editor's preview counts the matches of the last 200 lines, and a runaway regex is stopped and named by the
// trial within 1.1 s and cannot be saved; Record with and without "include the lines already shown"; undo and redo of
// add, edit, start/stop and delete; a reload keeps the setup and running loggers start with their port; the panel and
// editor in Dark and High Contrast, at 800 px (panel and editor over the terminal) and Record at 390 px.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { compileDevices, record, ROOT } from './lib.mjs';
import { f1, openArea, shot, waitFor } from './ui-lib.mjs';
import { addCaptures } from './ui-v4.mjs';

const G = 'loggers';
const LAB = 'dev-lab-board';
const T1 = /T1 (-?\d+(?:\.\d+)?) C/;

/** The lab board's own record (S3a's recordingLabBoard) for `seconds`, from the worker's seed. */
async function labRecord(seconds) {
  const c = compileDevices();
  try {
    const req = createRequire(join(c.outDir, 'index.js'));
    const { simulate } = req('./simulate.js');
    const { recordingLabBoard } = req('./labBoard.js');
    const { deviceById } = req('./index.js');
    const lab = deviceById('lab-board');
    const rec = [];
    await simulate(recordingLabBoard((at, temp) => rec.push({ at, temp })), { seconds, seed: lab.seed, lineEnd: lab.lineEnd });
    return rec;
  } finally {
    c.cleanup();
  }
}

/** The mirror's lines [from, end): text, stamp, flags. */
function lines(page, from = 0) {
  return page.evaluate(([id, f]) => {
    const m = window.__serial?.client?.mirrors.get(id);
    if (!m) return { first: 0, end: 0, lines: [] };
    const out = [];
    for (let n = Math.max(f, m.first); n < m.end; n++) if (m.has(n)) out.push({ n, text: m.text(n), time: m.time(n), flags: m.flags(n) });
    return { first: m.first, end: m.end, lines: out };
  }, [LAB, from]);
}

const list = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list);
const infos = (page) => page.evaluate(() => window.__serialLoggers.infos());
const placed = (page) => page.evaluate(() => window.__serialLoggers.placed());
const idOf = async (page, name) => (await list(page)).find((e) => e.spec.name === name)?.id;
const row = (id) => `[data-testid=serial-logger-row][data-id=${id}]`;

/** The journal files of a logger (newest last). */
const filesOf = async (page, name) => (await page.evaluate(() => window.__serialLoggers.files()))[name] ?? [];

/** Waits for a closed file of `name` not in `skip`, then reads it from OPFS (retrying while the worker releases it). */
async function closedFile(page, name, skip = new Set(), ms = 8000) {
  const f = await waitFor(page, async () => (await filesOf(page, name)).find((x) => x.state === 'closed' && !skip.has(x.id)), ms);
  if (!f) return null;
  const until = Date.now() + 5000;
  for (;;) {
    const text = await page.evaluate(async (id) => {
      try {
        const root = await navigator.storage.getDirectory();
        const dir = await (await root.getDirectoryHandle('serial')).getDirectoryHandle(window.__serial.client.session);
        return await (await (await dir.getFileHandle(id)).getFile()).text();
      } catch (e) {
        return { error: String(e) };
      }
    }, f.id);
    if (typeof text === 'string') return { entry: f, text };
    if (Date.now() > until) return { entry: f, text: '', error: text.error };
    await page.waitForTimeout(150);
  }
}

/** The clock pair at a file's top: unix ms minus stamp ms (the line clock's offset to the wall clock in the file). */
function pairOffset(text) {
  const m = /# clock pair: unix_ms=(\d+) stamp_ms=([\d.]+)/.exec(text);
  return m ? Number(m[1]) - Number(m[2]) : NaN;
}

/** CSV rows without `#` lines and the header. */
function csvBody(text) {
  return text.split(/\r?\n/).filter((l) => l !== '' && !l.startsWith('#')).slice(1).map((l) => l.split(','));
}

/** Text log lines without the clock pair: [time, text]. */
function textBody(text) {
  return text.split(/\r?\n/).filter((l) => l !== '' && !l.startsWith('# clock pair')).map((l) => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1)]);
}

/**
 * Rows [time, value] against the store's status lines: each row's line (nearest by time through the clock pair) has
 * the same value; worst time error; and every status line between the first and last row was logged.
 */
function againstLines(rows, all, off) {
  const status = all.filter((l) => T1.test(l.text) && !(l.flags & 64));
  let worst = 0;
  let bad = 0;
  const used = [];
  for (const [time, v] of rows) {
    const t = Date.parse(time);
    let best = null;
    for (const l of status) if (!best || Math.abs(l.time + off - t) < Math.abs(best.time + off - t)) best = l;
    if (!best || T1.exec(best.text)[1] !== v) bad++;
    else used.push(best.n);
    worst = Math.max(worst, best ? Math.abs(best.time + off - t) : Infinity);
  }
  const between = used.length ? status.filter((l) => l.n >= used[0] && l.n <= used[used.length - 1]).length : 0;
  return { worst, bad, between, rows: rows.length };
}

/** The CSV values as a run of the device's record (nulls, "not ready", skipped): the offsets and timing spread. */
function againstRecord(values, rec, times) {
  for (let o = 0; o < rec.length; o++) {
    if (rec[o].temp !== values[0]) continue;
    let k = o;
    const ats = [];
    let ok = true;
    for (const v of values) {
      while (k < rec.length && rec[k].temp === null) k++;
      if (k >= rec.length || rec[k].temp !== v) {
        ok = false;
        break;
      }
      ats.push(rec[k].at);
      k++;
    }
    if (!ok) continue;
    let spread = 0;
    for (let i = 1; i < ats.length; i++) spread = Math.max(spread, Math.abs(times[i] - times[0] - (ats[i] - ats[0]) * 1000));
    return { tick: o, spread };
  }
  return null;
}

/** The point of column `col` in the newest drawn row matching `src` (ui-select.mjs's locate, copied). */
function locate(page, src, col) {
  return page.evaluate(([s, c]) => {
    const re = new RegExp(s);
    const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
    const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => {
      if (r.hidden) return false;
      const b = r.getBoundingClientRect();
      return b.top >= layer.top - 1 && b.bottom <= layer.bottom + 1 && re.test(r.children[2]?.textContent ?? '');
    });
    const r = rows[rows.length - 1];
    if (!r) return null;
    const x = r.children[2], b = r.getBoundingClientRect();
    const tn = x.querySelector('span')?.firstChild;
    const rg = document.createRange();
    rg.setStart(tn, 0);
    rg.setEnd(tn, 1);
    const cw = rg.getBoundingClientRect().width;
    return { x: x.getBoundingClientRect().left + (c + 0.25) * cw, y: (b.top + b.bottom) / 2, text: x.textContent };
  }, [src, col]);
}

/** "Matches n of m" within one line of the harness's own count (a line may arrive between the two reads). */
function near(text, want, of) {
  const m = /Matches (\d+) of (\d+)/.exec(text ?? '');
  return !!m && Math.abs(Number(m[1]) - want) <= 1 && Math.abs(Number(m[2]) - of) <= 1;
}

async function stopById(page, id) {
  await page.click(`${row(id)} [data-testid=serial-logger-stop]`);
}

export async function runLoggers(browser, base, bundle) {
  const recP = labRecord(1800);
  const { context, page } = await openArea(browser, base, G, { bundle });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=lab-board]');
    await waitFor(page, async () => (await lines(page)).lines.filter((l) => T1.test(l.text)).length >= 4, 25000);
    const rec = await recP;

    // 1. "Log this value" on the newest temperature, then Start: two clicks (the first through the hook until S5c1's
    // menu is driven here; it is the same handler).
    const pick = await page.evaluate(([id, src]) => {
      const m = window.__serial?.client?.mirrors.get(id);
      if (!m) return null;
      for (let n = m.end - 1; n >= m.first; n--) {
        if (!m.has(n)) continue;
        const r = new RegExp(src).exec(m.text(n));
        if (r) return { source: id, line: n, text: m.text(n), start: r.index + 3, end: r.index + 3 + r[1].length, value: r[1] };
      }
      return null;
    }, [LAB, T1.source]);
    await page.evaluate((p) => window.__serialLoggers.logValue(p), pick);
    await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 5000 });
    const ready = await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 6000);
    // V2a (D563): the value is a capture made of steps that the logger picks (ticked in its Values)
    const pattern = await page.getAttribute('[data-testid=serial-le-value]:checked', 'data-value').catch(() => null);
    const count = await page.textContent('[data-testid=serial-le-preview-count]').catch(() => '');
    const shown = (await lines(page)).lines.slice(-200);
    const want = shown.filter((l) => T1.test(l.text)).length;
    record(G, '"Log this value" opens the editor with the value picked (a capture of steps), its preview counting the matches', ready && pattern === 'temp' && near(count, want, shown.length),
      `pick ${pick?.value}; picked "${pattern}"; "${count}" (want ${want} of ${shown.length})`);
    const csvHead = await page.locator('[data-testid=serial-le-csv] th').allTextContents();
    await page.click('[data-testid=serial-le-start]');
    const tempId = await waitFor(page, () => idOf(page, 'temp'), 3000);
    const running = await waitFor(page, async () => (await infos(page))[tempId]?.state === 'running', 5000);
    // S6c1 (D281): the capture takes the unit the line writes after the value
    record(G, 'Start (the second click) runs the temperature logger', !!running && csvHead.join(',') === 'time,temp (°C)', `id ${tempId}; CSV sample ${csvHead.join(',')}`);
    await shot(page, 'loggers-1440-editor');
    await page.waitForTimeout(12000);
    await stopById(page, tempId);
    const f1st = await closedFile(page, 'temp');
    const rows = f1st ? csvBody(f1st.text) : [];
    const off = f1st ? pairOffset(f1st.text) : NaN;
    const all = (await lines(page)).lines;
    const vsLines = againstLines(rows, all, off);
    const vsRec = againstRecord(rows.map((r) => r[1]), rec, rows.map((r) => Date.parse(r[0])));
    record(G, 'temperature journal = the board\'s record (values) and the store (times ≤ 1 ms, every line)', rows.length >= 8 && !!vsRec && vsLines.bad === 0 && vsLines.worst <= 1 && vsLines.between === rows.length,
      `${rows.length} rows; record from tick ${vsRec?.tick}, device-time spread ${f1(vsRec?.spread)} ms; worst time ${f1(vsLines.worst)} ms, ${vsLines.bad} differ, ${vsLines.between} status lines between${f1st?.error ? `; ${f1st.error}` : ''}`);
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);

    // 2. Four loggers on one port at once (browser only).
    const tempFiles = new Set((await filesOf(page, 'temp')).map((f) => f.id));
    await page.click(`${row(tempId)} [data-testid=serial-logger-start]`);
    await page.click('[data-testid=serial-record]');
    const recId = await waitFor(page, () => idOf(page, 'record'), 3000);
    await page.click('[data-testid=serial-logger-new]');
    await page.fill('[data-testid=serial-le-name]', 'clock');
    await page.click('[data-testid=serial-le-add-include]');
    await page.fill('[data-testid=serial-le-step-text]', 'clock locked');
    await page.selectOption('[data-testid=serial-le-format]', 'json');
    // V4 (D602): "at most one line every N seconds" is a choice of When a row is written, with its seconds
    await page.selectOption('[data-testid=serial-le-when]', 'latest');
    await page.fill('[data-testid=serial-le-every]', '3');
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 6000);
    await page.click('[data-testid=serial-le-start]');
    const clockId = await waitFor(page, () => idOf(page, 'clock'), 3000);
    const rawId = await page.evaluate(() => window.__serialLoggers.api.addSpec({ name: 'raw', format: 'raw' }));
    const four = await waitFor(page, async () => {
      const i = await infos(page);
      return [tempId, recId, clockId, rawId].every((id) => i[id]?.state === 'running');
    }, 6000);
    await page.waitForTimeout(9000);
    const i4 = await infos(page);
    record(G, 'four loggers run on one port at once', !!four && Object.keys(i4).length >= 4, Object.values(i4).map((x) => `${x.name} ${x.state} ${x.records}`).join('; '));
    for (const id of [tempId, recId, clockId, rawId]) await stopById(page, id);
    const fa = await closedFile(page, 'temp', tempFiles);
    const fb = await closedFile(page, 'record');
    const fc = await closedFile(page, 'clock');
    const fd = await closedFile(page, 'raw');
    const all4 = (await lines(page)).lines;
    const ra = fa ? againstLines(csvBody(fa.text), all4, pairOffset(fa.text)) : null;
    const tb = fb ? textBody(fb.text) : [];
    const firstB = tb.length ? all4.findIndex((l) => l.text === tb[0][1] && Math.abs(l.time + pairOffset(fb.text) - Date.parse(tb[0][0])) <= 1) : -1;
    const seqB = firstB >= 0 && tb.every(([, text], k) => all4[firstB + k]?.text === text);
    const jc = fc ? fc.text.split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l)).filter((o) => !('clock' in o)) : [];
    const gaps = jc.slice(1).map((o, k) => Date.parse(o.time) - Date.parse(jc[k].time));
    const okC = jc.length >= 2 && jc.every((o) => /clock locked/.test(o.line)) && gaps.every((g) => g >= 2940);
    const rawLines = fd ? fd.text.split('\r\n').slice(1, -1) : [];
    const firstD = rawLines.length ? all4.findIndex((l) => l.text === rawLines[0]) : -1;
    const okD = rawLines.length >= 5 && firstD >= 0 && rawLines.every((text, k) => all4[firstD + k]?.text === text);
    record(G, 'each of the four files as its rule says', !!ra && ra.bad === 0 && ra.worst <= 1 && ra.between === ra.rows && seqB && tb.length >= 8 && okC && okD,
      `CSV ${ra?.rows} rows worst ${f1(ra?.worst)} ms; text ${tb.length} lines in order ${seqB}; JSON ${jc.length} records gaps ≥ ${Math.min(...gaps)} ms; raw ${rawLines.length} whole lines in order ${okD}`);

    // 3. The preview and a runaway regex (D45, D113, D156).
    // V4 (D601): the editor's typed capture rows are gone: the captures are the list's (a regex value `t`, and a runaway
    // regex `x` picked only for the trial), and the new logger ticks them
    await addCaptures(page, [{ id: 'c90', kind: 'regex', pattern: String.raw`T1 (?<t>-?[\d.]+) C` }, { id: 'c91', kind: 'regex', pattern: '^(?<x>(.+)+Z)$' }]);
    await page.click('[data-testid=serial-logger-new]');
    await page.check('[data-testid=serial-le-value][data-value=t]');
    await waitFor(page, () => page.isVisible('[data-testid=serial-le-preview-count]'), 6000);
    const pc = await page.textContent('[data-testid=serial-le-preview-count]');
    const last = (await lines(page)).lines.slice(-200);
    const nWant = last.filter((l) => T1.test(l.text)).length;
    const nGot = Number(/Matches (\d+) of (\d+)/.exec(pc ?? '')?.[1]);
    const firstRow = await page.locator('[data-testid=serial-le-csv] tbody tr').first().locator('td').allTextContents();
    record(G, 'the preview counts the matches of the last 200 lines and shows a CSV sample', Math.abs(nGot - nWant) <= 1 && firstRow.length === 2 && T1.test(`T1 ${firstRow[1]} C`), `"${pc}" (want ${nWant} of ${last.length}); first row ${firstRow.join(',')}`);
    await page.evaluate(() => {
      const w = (window.__runaway = { trying: 0, runaway: 0 });
      const obs = new MutationObserver(() => {
        const now = performance.now();
        if (!w.trying && document.querySelector('[data-testid=serial-le-trying]')) w.trying = now;
        if (!w.runaway && document.querySelector('[data-testid=serial-le-runaway]')) w.runaway = now;
      });
      obs.observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await page.check('[data-testid=serial-le-value][data-value=x]');
    await waitFor(page, () => page.isVisible('[data-testid=serial-le-runaway]'), 5000);
    const ra2 = await page.evaluate(() => window.__runaway);
    const msg = await page.textContent('[data-testid=serial-le-runaway]').catch(() => '');
    const blocked = !(await page.isEnabled('[data-testid=serial-le-start]'));
    const linesMoved = await (async () => {
      const a = (await lines(page)).end;
      await page.waitForTimeout(1500);
      return (await lines(page)).end > a;
    })();
    record(G, 'a runaway regex is stopped and named within 1.1 s and cannot be saved', ra2.runaway > 0 && ra2.runaway - ra2.trying <= 1100 && /capture/.test(msg ?? '') && blocked && linesMoved,
      `${f1(ra2.runaway - ra2.trying)} ms from the trial's start; "${msg?.slice(0, 90)}"; Start disabled ${blocked}; lines still arriving ${linesMoved}`);
    await shot(page, 'loggers-1440-runaway');
    await page.click('[data-testid=serial-le-cancel]');
    await page.evaluate(() => {
      const hub = window.__serial.hub;
      hub.set('captures', { list: hub.get().captures.list.filter((c) => c.id !== 'c90' && c.id !== 'c91') }, 'harness');
    });

    // 4. Record without and with "include the lines already shown" (D28).
    const before = await lines(page);
    await page.click('[data-testid=serial-record]');
    const r1 = await waitFor(page, async () => (await list(page)).filter((e) => e.spec.name.startsWith('record')).at(-1)?.id, 3000);
    const r1Name = (await list(page)).find((e) => e.id === r1)?.spec.name;
    await page.waitForTimeout(4000);
    await stopById(page, r1);
    const fr1 = await closedFile(page, r1Name);
    const b1 = fr1 ? textBody(fr1.text) : [];
    const firstNew = before.lines.length ? before.lines[before.lines.length - 1].n : 0;
    const allR = (await lines(page)).lines;
    const idx1 = b1.length ? allR.findIndex((l) => l.text === b1[0][1] && Math.abs(l.time + pairOffset(fr1.text) - Date.parse(b1[0][0])) <= 1) : -1;
    const okR1 = idx1 >= 0 && allR[idx1].n >= firstNew && b1.every(([, text], k) => allR[idx1 + k]?.text === text);
    await page.click('[data-testid=serial-record-menu]');
    await page.check('[data-testid=serial-record-shown]');
    const atClick = await lines(page);
    await page.click('[data-testid=serial-record-go]');
    const r2 = await waitFor(page, async () => {
      const l = (await list(page)).filter((e) => e.spec.name.startsWith('record'));
      return l.length && l.at(-1).id !== r1 ? l.at(-1).id : null;
    }, 3000);
    const r2Name = (await list(page)).find((e) => e.id === r2)?.spec.name;
    await page.waitForTimeout(3500);
    await stopById(page, r2);
    const fr2 = await closedFile(page, r2Name);
    const b2 = fr2 ? textBody(fr2.text) : [];
    const allR2 = (await lines(page)).lines;
    const from2 = allR2.findIndex((l) => l.n === atClick.first);
    const okR2 = b2.length > atClick.end - atClick.first && from2 >= 0 && b2.every(([, text], k) => allR2[from2 + k]?.text === text);
    record(G, 'Record logs from its start; with "include the lines already shown" the store\'s lines come first', okR1 && okR2,
      `without: ${b1.length} lines from line ${allR[idx1]?.n} (store ended at ${firstNew}); with: ${b2.length} lines from the store's first ${atClick.first} (${atClick.end - atClick.first} shown at the click), in order ${okR2}`);
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);

    // 5. Undo and redo of add, edit, start/stop and delete (D158).
    const undo = () => page.click('[data-testid=serial-undo]');
    const redo = () => page.click('[data-testid=serial-redo]');
    const n0 = (await list(page)).length;
    await page.click('[data-testid=serial-record]');
    await waitFor(page, async () => (await list(page)).length === n0 + 1, 2000);
    const addId = (await list(page)).at(-1).id;
    const addPlaced = !!(await waitFor(page, async () => (await placed(page)).some((p) => p.id === addId), 3000));
    await undo();
    const unAdd = !!(await waitFor(page, async () => (await list(page)).length === n0 && !(await placed(page)).some((p) => p.id === addId), 3000));
    await redo();
    const reAdd = !!(await waitFor(page, async () => (await list(page)).length === n0 + 1 && (await infos(page))[addId]?.state === 'running', 4000));
    record(G, 'undo and redo of an add (the worker\'s logger goes and comes back)', addPlaced && unAdd && reAdd, `placed ${addPlaced}, undone ${unAdd}, redone ${reAdd}`);
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);

    await page.click(`${row(clockId)} [data-testid=serial-logger-edit]`);
    await page.fill('[data-testid=serial-le-name]', 'clock2');
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-apply]'), 6000);
    await page.click('[data-testid=serial-le-apply]');
    const nm = async () => (await list(page)).find((e) => e.id === clockId)?.spec.name;
    const e1 = await waitFor(page, async () => (await nm()) === 'clock2', 2000);
    await undo();
    const e2 = await waitFor(page, async () => (await nm()) === 'clock', 2000);
    await redo();
    const e3 = await waitFor(page, async () => (await nm()) === 'clock2', 2000);
    record(G, 'undo and redo of an edit', !!(e1 && e2 && e3), `${e1 ? 'clock2' : '?'} → ${e2 ? 'clock' : '?'} → ${e3 ? 'clock2' : '?'}`);
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);

    const st = async () => (await infos(page))[tempId]?.state;
    await page.click(`${row(tempId)} [data-testid=serial-logger-start]`);
    const s1 = await waitFor(page, async () => (await st()) === 'running', 3000);
    await undo();
    const s2 = await waitFor(page, async () => (await st()) === 'stopped' && !(await list(page)).find((e) => e.id === tempId).on, 3000);
    await redo();
    const s3 = await waitFor(page, async () => (await st()) === 'running', 3000);
    await stopById(page, tempId);
    const s4 = await waitFor(page, async () => (await st()) === 'stopped', 3000);
    await undo();
    const s5 = await waitFor(page, async () => (await st()) === 'running', 3000);
    record(G, 'undo and redo of start and stop', !!(s1 && s2 && s3 && s4 && s5), [s1, s2, s3, s4, s5].map((x) => (x ? 'ok' : 'no')).join(' '));

    await page.click(`${row(rawId)} [data-testid=serial-logger-delete]`);
    // S5e1: a raw logger's lines kept only in this browser ask first (area logs checks the question)
    if (await page.waitForSelector('[data-testid=serial-remove-go]', { state: 'visible', timeout: 1500 }).catch(() => null)) await page.click('[data-testid=serial-remove-go]');
    const d1 = await waitFor(page, async () => !(await list(page)).some((e) => e.id === rawId) && !(await placed(page)).some((p) => p.id === rawId), 3000);
    await undo();
    const d2 = await waitFor(page, async () => (await list(page)).some((e) => e.id === rawId) && (await page.isVisible(row(rawId))), 3000);
    await redo();
    const d3 = await waitFor(page, async () => !(await list(page)).some((e) => e.id === rawId), 3000);
    await undo();
    record(G, 'undo and redo of a delete', !!(d1 && d2 && d3), [d1, d2, d3].map((x) => (x ? 'ok' : 'no')).join(' '));

    // 6. Themes, then a reload keeps the setup and the running loggers start with their port (D153).
    for (const th of ['dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await page.click(`${row(tempId)} [data-testid=serial-logger-edit]`);
      await page.waitForTimeout(400);
      await shot(page, `loggers-1440-${th}`);
    }
    await page.click('[data-testid=serial-theme-light]');
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);
    const strip = (l) => JSON.stringify(l.map(({ history: _h, ...e }) => e));
    const keep = strip(await list(page));
    const onIds = (await list(page)).filter((e) => e.on).map((e) => e.id);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    const back = strip(await list(page));
    await page.click('[data-device=lab-board]').catch(() => undefined);
    const restarted = await waitFor(page, async () => {
      const i = await infos(page);
      return onIds.every((id) => i[id]?.state === 'running');
    }, 15000);
    record(G, 'a reload keeps the logger setup; running loggers start again with their port', back === keep && !!restarted && onIds.length > 0,
      `${JSON.parse(back).length} loggers kept equal ${back === keep}; ${onIds.length} on, running again ${!!restarted}`);

    // 6b. The terminal's own way in (S5c1): a double click on the value, then its floating "Log this value".
    const STATUS = 'T1 \\d+\\.\\d\\d C$';
    await waitFor(page, async () => !!(await locate(page, STATUS, 0)), 5000);
    const rowAt = await locate(page, STATUS, 0);
    if (!rowAt || !(await page.$('[data-testid=serial-log-value]'))) record(G, '"Log this value" from the terminal opens the editor ready to Start', null, 'no button or row');
    else {
      const v = /T1 (\d+\.\d\d) C$/.exec(rowAt.text)[1];
      const p = await locate(page, STATUS, rowAt.text.lastIndexOf(v) + 1);
      await page.mouse.dblclick(p.x, p.y);
      await waitFor(page, () => page.$eval('[data-testid=serial-log-value]', (b) => !b.closest('[hidden]')), 2000);
      await page.click('[data-testid=serial-log-value]');
      const opened = await waitFor(page, () => page.isVisible('[data-testid=serial-logger-editor]'), 3000);
      const pat = opened ? await page.getAttribute('[data-testid=serial-le-value]:checked', 'data-value').catch(() => null) : '';
      const can = !!(await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 6000));
      record(G, '"Log this value" from the terminal opens the editor ready to Start', !!opened && pat === 'temp' && can, `value ${v}; picked "${pat}"; Start enabled ${can}`);
      await page.click('[data-testid=serial-le-cancel]').catch(() => undefined);
    }

    // 7. Narrow (800 px): the panel under Ports over the terminal and the editor within the width; a phone (390 px):
    // Record works from the toolbar (the side panels become sheets in S5d).
    await page.setViewportSize({ width: 800, height: 900 });
    await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=serial-shell]')?.hasAttribute('data-left-open')), 2000);
    await page.click('[data-testid=serial-toggle-left]');
    const panelVisible = !!(await waitFor(page, () => page.isVisible('[data-testid=serial-loggers]'), 3000));
    await shot(page, 'loggers-800-panel');
    await page.click(`${row(tempId)} [data-testid=serial-logger-edit]`, { timeout: 5000 }).catch(() => undefined);
    await page.waitForTimeout(500);
    const fits = await page.evaluate(() => {
      const ed = document.querySelector('[data-testid=serial-logger-editor]');
      if (!ed) return null;
      const r = ed.getBoundingClientRect();
      return { w: Math.round(r.width), right: Math.round(r.right), vw: window.innerWidth, over: ed.scrollWidth - ed.clientWidth };
    });
    await shot(page, 'loggers-800-editor');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const nPhone = (await list(page)).length;
    await page.click('[data-testid=serial-record]', { timeout: 5000 }).catch(() => undefined);
    const phoneRec = !!(await waitFor(page, async () => (await list(page)).length === nPhone + 1, 3000));
    await shot(page, 'loggers-390-record');
    record(G, 'at 800 px the panel shows and the editor fits; at 390 px Record works', panelVisible && !!fits && fits.right <= fits.vw + 1 && fits.over <= 1 && phoneRec,
      `panel ${panelVisible}; editor ${JSON.stringify(fits)}; Record at 390 px ${phoneRec}`);
  } finally {
    await context.close();
  }
  await runLoggersS6c1(browser, base, bundle);
}

const hubParts = (page) => page.evaluate(() => {
  const h = window.__serial.hub.get();
  return { loggers: h.loggers.list, tiles: h.tiles.list, rules: h.rules.list.length };
});

/** The tile's value and unit as drawn, painted now (S5c3's handle). */
const tileDrawn = (page, id) => page.evaluate((i) => {
  window.__serialValues?.paint();
  const el = document.querySelector(`[data-testid=serial-tile][data-id=${i}]`);
  const q = (k) => el?.querySelector(`[data-testid=serial-tile-${k}]`)?.textContent ?? null;
  return el ? { value: q('value'), unit: q('unit') } : null;
}, id);

const editorOpen = (page) => page.$('[data-testid=serial-logger-editor]').then((x) => !!x);

/**
 * S6c1: an example's first open sets up its loggers and tiles as one undo entry, and only once (D280, finding 2);
 * Escape closes the logger editor from the terminal and from its own fields, but a dialog takes it first (D289,
 * finding 21); Record is off on a saved log's tab with its reason (D286, finding 13). A context of its own, with the
 * examples not yet set up (`examples: true`).
 */
export async function runLoggersS6c1(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle, examples: true });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=lab-board]');
    const seeded = await waitFor(page, async () => {
      const h = await hubParts(page);
      return h.loggers.length === 1 && h.tiles.length === 1 ? h : false;
    }, 6000);
    const lg = seeded ? seeded.loggers[0] : null;
    const tile = seeded ? seeded.tiles[0] : null;
    const running = lg ? await waitFor(page, async () => (await infos(page))[lg.id]?.state === 'running', 8000) : false;
    const drawn = tile ? await waitFor(page, async () => {
      const x = await tileDrawn(page, tile.id);
      return x && /\d/.test(x.value ?? '') ? x : false;
    }, 12000) : null;
    const undoTitle = await page.getAttribute('[data-testid=serial-undo]', 'title');
    await shot(page, 'loggers-1440-example');
    record(G, 'the lab board opens with its temperature logger running and its T1 tile in °C (examples.md, finding 2)',
      !!lg && lg.spec.name === 'temperature' && lg.on && !!running && tile?.label === 'T1' && tile?.unit === '°C' && tile?.port === 'device:lab-board' && tile?.value === 'temp' && lg.values?.[0] === 'temp' && drawn?.unit === '°C' && seeded?.rules === 1,
      `logger ${lg?.spec.name} ${running ? 'running' : 'not running'}; tile ${tile?.label} "${drawn?.value} ${drawn?.unit}"; ${seeded?.rules} colour rule; undo "${undoTitle}"`);

    await page.click('[data-testid=serial-undo]');
    const gone = await waitFor(page, async () => {
      const h = await hubParts(page);
      return h.loggers.length === 0 && h.tiles.length === 0 && h.rules === 0 ? h : false;
    }, 3000);
    const stripGone = gone ? await waitFor(page, async () => !(await page.$('[data-testid=serial-tile]')), 2000) : false;
    // a later open (after a reload) does not set them up again
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    if (await page.isVisible('[data-testid=serial-start]')) await page.click('[data-device=lab-board]');
    else {
      await page.click('[data-testid=serial-port-menu]');
      await page.click('[data-testid=serial-menu-dev-lab-board]');
    }
    await waitFor(page, () => page.evaluate((i) => (window.__serial?.client?.mirrors.get(i)?.size ?? 0) >= 3, LAB), 20000);
    await page.waitForTimeout(800);
    const again = await hubParts(page);
    record(G, 'one undo takes the example\'s logger, tile and colour rule away; a later open does not set them up again',
      !!gone && !!stripGone && again.loggers.length === 0 && again.tiles.length === 0,
      `after undo ${gone ? `${gone.loggers.length} loggers, ${gone.tiles.length} tiles, ${gone.rules} rules` : 'still there'}, strip gone ${!!stripGone}; reopened: ${again.loggers.length} loggers, ${again.tiles.length} tiles`);

    // Escape closes the editor: from the terminal, from its own field; an open pop-up takes it first
    await page.click('[data-testid=serial-logger-new]');
    await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 5000 });
    await page.evaluate(() => document.querySelector('[data-testid=serial-scroller]')?.focus());
    await page.keyboard.press('Escape');
    const fromTerm = await waitFor(page, async () => !(await editorOpen(page)), 2000);
    await page.click('[data-testid=serial-logger-new]');
    await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 5000 });
    await page.focus('[data-testid=serial-le-name]');
    await page.keyboard.press('Escape');
    const fromField = await waitFor(page, async () => !(await editorOpen(page)), 2000);
    await page.click('[data-testid=serial-logger-new]');
    await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 5000 });
    await page.click('[data-testid=serial-record-menu]');
    await page.waitForSelector('[data-testid=serial-record-pop]', { timeout: 3000 });
    await page.focus('[data-testid=serial-record-shown]');
    await page.keyboard.press('Escape');
    const popClosed = await waitFor(page, async () => !(await page.isVisible('[data-testid=serial-record-pop]')), 2000);
    const stillOpen = await editorOpen(page);
    await page.keyboard.press('Escape');
    const thenClosed = await waitFor(page, async () => !(await editorOpen(page)), 2000);
    record(G, 'Escape closes the logger editor from the terminal and from its fields; an open pop-up takes it first (finding 21)',
      !!fromTerm && !!fromField && !!popClosed && stillOpen && !!thenClosed,
      `from the terminal ${!!fromTerm}; from the name field ${!!fromField}; Record ▾ closed first ${!!popClosed} with the editor kept ${stillOpen}, then closed ${!!thenClosed}`);

    // Record on a saved log's tab: off, with its reason; on again on the port's tab
    mkdirSync(join(ROOT, '.local'), { recursive: true });
    const small = join(ROOT, '.local', 's6c1-small.csv');
    writeFileSync(small, `time,temp\n${Array.from({ length: 50 }, (_, i) => `2026-12-09T13:00:${String(i).padStart(2, '0')}.000Z,${(25 + i / 100).toFixed(2)}`).join('\n')}\n`);
    await page.setInputFiles('[data-testid=serial-log-file]', small);
    const fileId = await waitFor(page, () => page.evaluate(() => {
      const m = [...window.__serial.client.mirrors.entries()].find(([k, v]) => k.startsWith('file-') && v.state.kind === 'closed' && v.end > 10);
      return m ? m[0] : false;
    }), 15000);
    if (fileId) await page.click(`[data-testid=serial-tab][data-id="${fileId}"]`).catch(() => undefined);
    const onFile = await waitFor(page, () => page.evaluate(() => {
      const b = document.querySelector('[data-testid=serial-record]');
      return b && b.disabled ? { title: b.title, menu: document.querySelector('[data-testid=serial-record-menu]')?.disabled } : false;
    }), 3000);
    await shot(page, 'loggers-1440-record-file');
    const n0 = (await list(page)).length;
    await page.evaluate(() => window.__serialLoggers.api.record(false));
    const n1 = (await list(page)).length;
    await page.click(`[data-testid=serial-tab][data-id=${LAB}]`).catch(() => undefined);
    const onPort = await waitFor(page, () => page.isEnabled('[data-testid=serial-record]'), 3000);
    record(G, 'Record is off on a saved log\'s tab, with its reason in its title, and on again on the port\'s tab (finding 13)',
      !!fileId && !!onFile && onFile.menu === true && /saved log/.test(onFile.title) && n1 === n0 && !!onPort,
      `tab ${fileId}; Record ${onFile ? `off ("${onFile.title.slice(0, 70)}…"), ▾ off ${onFile.menu}` : 'on'}; record() made ${n1 - n0} loggers; on the port's tab ${!!onPort}`);
  } finally {
    await context.close();
  }
}
