// U2b's rows (the owner's feedback R14, R15, R19; docs/serial-monitor/notes-U2b.md), in area `loggers`, against the
// fake Web Serial with one lab board on a USB port (the Pico's IDs) besides the examples:
// - R14: with no port open, New logger opens the editor on the kept port profile, its Port field listing the kept
//   ports and the examples; the logger waits ("Waiting for … to open") in the list and the editor and starts with a
//   file when the port opens; Record with no port opens its logger in the editor with the Port field focused.
// - R19: one logger on the lab board example with two captures that match different lines (the status line's
//   `T1 … C` and the answer `OK, dc, code N` to a command): each capture's own count and marked lines, the columns as
//   the engine makes them, empty cells in the preview with Keep the last value off, held values with it on, and the
//   file's rows in line order equal to rows made here from the port's own lines.
// - R15: moving the running logger to the USB lab board is one undo entry (the Undo button's label) that closes its
//   file with the reason `move` and opens a new one there; undo moves it back with another new file.
// - A kept setup in the form written before U2a (a single `capture`) opens unchanged in the editor; the editor with two
//   captures at 390 px has no sideways scroll, and is shot in Dark and High Contrast.

import { record } from './lib.mjs';
import { openArea, shot, waitFor } from './ui-lib.mjs';
import { addCaptures } from './ui-v4.mjs';

const G = 'loggers';
const LAB = 'dev-lab-board';
const PICO = { vendorId: 0x2e8a, productId: 0x0009 };
const PICO_KEY = 'usb:2e8a-0009';
const TEMP = String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`;
const OK = String.raw`^OK, dc, code (?<code>\d+)`;
const T1 = /T1 (-?\d+(?:\.\d+)?) C/;
const OKRE = /^OK, dc, code (\d+)/;

const list = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list);
const infos = (page) => page.evaluate(() => window.__serialLoggers.infos());
const byName = async (page, name) => (await list(page)).find((e) => e.spec.name === name);
const row = (id) => `[data-testid=serial-logger-row][data-id="${id}"]`;
const filesOf = async (page, name) => (await page.evaluate(() => window.__serialLoggers.files()))[name] ?? [];
const portSources = (page) => page.evaluate(() => window.__serial.sources().filter((s) => s.kind === 'port').map((s) => s.id));
const stateOf = (page, id) => page.evaluate((i) => window.__serial.client?.mirrors.get(i)?.state.kind ?? null, id);

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

/** Reads a journal file from OPFS (retrying while the worker releases it). */
async function readFile(page, id) {
  const until = Date.now() + 5000;
  for (;;) {
    const text = await page.evaluate(async (i) => {
      try {
        const root = await navigator.storage.getDirectory();
        const dir = await (await root.getDirectoryHandle('serial')).getDirectoryHandle(window.__serial.client.session);
        return await (await (await dir.getFileHandle(i)).getFile()).text();
      } catch (e) {
        return { error: String(e) };
      }
    }, id);
    if (typeof text === 'string') return text;
    if (Date.now() > until) return '';
    await page.waitForTimeout(150);
  }
}

/** Connects the fake USB lab board (slot 0) with whichever connect button is shown; its source id or null. */
async function connectPico(page) {
  const before = new Set(await portSources(page));
  await page.evaluate(() => window.__fakeSerial.choose(0));
  const sel = (await page.isVisible('[data-testid=serial-start-connect]')) ? '[data-testid=serial-start-connect]' : '[data-testid=serial-ports-connect]';
  await page.click(sel);
  return waitFor(page, async () => {
    const id = (await portSources(page)).find((x) => !before.has(x));
    return id && (await stateOf(page, id)) === 'open' ? id : null;
  }, 10000);
}

async function closePort(page, id) {
  await page.click(`li[data-id="${id}"] [data-testid=serial-port-close]`);
  return waitFor(page, async () => !(await portSources(page)).includes(id), 6000);
}

const optionGroups = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-le-port] optgroup')].map((g) => ({ label: g.label, keys: [...g.querySelectorAll('option')].map((o) => o.value) })));

async function send(page, text) {
  await page.fill('[data-testid=serial-send-field]', text);
  await page.press('[data-testid=serial-send-field]', 'Enter');
}

/** The lab board's lines in its store, oldest first. */
const storeLines = (page, id) => page.evaluate((i) => {
  const m = window.__serial.client.mirrors.get(i);
  const out = [];
  for (let n = m.first; n < m.end; n++) if (m.has(n)) out.push(m.text(n));
  return out;
}, id);

/** Rows [temp, code] made here from lines (Keep the last value on), starting with nothing held. */
function expectRows(lines) {
  const out = [];
  let temp = '';
  let code = '';
  for (const l of lines) {
    const a = T1.exec(l);
    const b = OKRE.exec(l);
    if (!a && !b) continue;
    if (a) temp = a[1];
    if (b) code = b[1];
    out.push([temp, code]);
  }
  return out;
}

export async function u2bLoggers(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', fake: { ports: [{ device: 'lab-board', usb: PICO }] } });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    // V4 (D601): the captures are the list's (the editor's typed rows are gone): the status line's temp, the answer's code
    await addCaptures(page, [{ id: 'c1', kind: 'regex', pattern: TEMP }, { id: 'c2', kind: 'regex', pattern: OK }]);
    // A kept profile: the USB lab board connected once and closed.
    const pico1 = await connectPico(page);
    const closed = pico1 ? await closePort(page, pico1) : false;

    // --- R14: New logger with no port open ------------------------------------------------------------------------------
    await page.click('[data-testid=serial-logger-new]');
    await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 8000 });
    const dflt = await waitFor(page, async () => (await page.inputValue('[data-testid=serial-le-port]')) || null, 3000);
    const groups = await optionGroups(page);
    const ask = await page.isVisible('[data-testid=serial-le-ask]');
    const waitsNote = await page.textContent('[data-testid=serial-le-waits]').catch(() => '');
    record(G, 'U2b: New logger with no port open opens the editor on the kept port, its Port field listing kept ports and examples',
      !!closed && dflt === PICO_KEY && groups.length === 2 && groups[0].keys.includes(PICO_KEY) && groups[1].keys.includes('device:lab-board') && groups[1].keys.length === 7 && ask && /Waits for/.test(waitsNote ?? ''),
      `profile kept ${!!closed}; port ${dflt}; groups ${groups.map((g) => `${g.label}: ${g.keys.length}`).join(', ')}; ask ${ask}; "${waitsNote}"`);
    await page.fill('[data-testid=serial-le-name]', 'early');
    await page.selectOption('[data-testid=serial-le-format]', 'csv');
    await page.check('[data-testid=serial-le-value][data-value=temp]');
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 5000);
    await page.click('[data-testid=serial-le-start]');
    const early = await waitFor(page, () => byName(page, 'early'), 3000);
    const waitRow = early ? await waitFor(page, async () => {
      const st = await page.getAttribute(`${row(early.id)}`, 'data-state');
      const tx = await page.textContent(`${row(early.id)} [data-testid=serial-logger-state]`);
      return st === 'waiting' && /Waiting for .+ to open/.test(tx) ? tx : null;
    }, 3000) : null;
    const edState = await page.textContent('[data-testid=serial-logger-editor] [data-state]').catch(() => '');

    // --- R14: Record with no port asks which port ----------------------------------------------------------------------
    await page.click('[data-testid=serial-le-close]');
    const n0 = (await list(page)).length;
    await page.click('[data-testid=serial-record]');
    await page.waitForSelector('[data-testid=serial-le-ask]', { timeout: 5000 }).catch(() => undefined);
    const askText = await page.textContent('[data-testid=serial-le-ask]').catch(() => '');
    const focused = await page.evaluate(() => document.activeElement?.dataset?.testid ?? null);
    const n1 = (await list(page)).length;
    await page.selectOption('[data-testid=serial-le-port]', 'device:weather-station');
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 5000);
    await page.click('[data-testid=serial-le-start]');
    const rec = await waitFor(page, async () => (await list(page)).find((e) => e.spec.name.startsWith('record') && e.port === 'device:weather-station'), 3000);
    record(G, 'U2b: Record with no port open opens its logger in the editor, the Port field focused, and nothing is made until Start',
      /Which port/.test(askText ?? '') && focused === 'serial-le-port' && n1 === n0 && !!rec && rec.spec.format === 'text',
      `"${(askText ?? '').slice(0, 40)}…"; focus ${focused}; loggers ${n0} → ${n1} before Start; made ${rec ? `${rec.spec.name} on ${rec.port}` : 'none'}`);
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);

    // --- R14: the logger made before connecting starts when its port opens ------------------------------------------------
    const pico2 = await connectPico(page);
    const started = early ? await waitFor(page, async () => {
      const i = (await infos(page))[early.id];
      const f = (await filesOf(page, 'early')).find((x) => x.state === 'open');
      return i && i.state === 'running' && i.records > 0 && f ? { records: i.records, file: f.name } : null;
    }, 12000) : null;
    record(G, 'U2b: a logger made before connecting waits ("Waiting for … to open", in the list and the editor) and starts with a file when its port opens',
      !!waitRow && /Waiting for/.test(edState ?? '') && !!pico2 && !!started, `"${waitRow}"; editor "${edState}"; opened ${!!pico2}; ${started ? `${started.records} rows in ${started.file}` : 'not started'}`);

    // --- R19: two captures on the lab board example ------------------------------------------------------------------------
    await page.click('[data-testid=serial-start-button]');
    await page.click('[data-device=lab-board]');
    await waitFor(page, async () => (await stateOf(page, LAB)) === 'open' && (await storeLines(page, LAB)).filter((l) => T1.test(l)).length >= 3, 15000);
    await page.click(`[data-testid=serial-tab][data-id=${LAB}]`).catch(() => undefined);
    await send(page, 'dc 5');
    await waitFor(page, async () => (await storeLines(page, LAB)).some((l) => OKRE.test(l)), 6000);
    await page.click('[data-testid=serial-logger-new]');
    await page.waitForSelector('[data-testid=serial-logger-editor]', { timeout: 8000 });
    const port2 = await page.inputValue('[data-testid=serial-le-port]');
    await page.fill('[data-testid=serial-le-name]', 'two');
    await page.selectOption('[data-testid=serial-le-format]', 'csv');
    await page.check('[data-testid=serial-le-value][data-value=temp]');
    await page.check('[data-testid=serial-le-value][data-value=code]');
    // V4: the row's chips are the columns as the engine makes them, and so is the preview's CSV sample
    const per = await waitFor(page, () => page.evaluate(() => {
      const cols = [...document.querySelectorAll('[data-testid=serial-le-col]')].map((x) => x.dataset.column);
      const th = [...document.querySelectorAll('[data-testid=serial-le-csv] thead th')].map((x) => x.textContent);
      return th.length === 3 ? { cols, th } : null;
    }), 6000);
    record(G, 'U2b, V4: two values from captures matching different lines, the row\'s columns as the engine makes them (time, temp, code)',
      port2 === 'device:lab-board' && !!per && per.cols.join() === 'time,temp,code' && per.th.join() === 'time,temp,code',
      per ? `port ${port2}; chips ${per.cols.join(', ')}; CSV ${per.th.join(',')}` : `port ${port2}; no preview`);
    const csvRows = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-le-csv] tbody tr')].map((r) => [...r.querySelectorAll('td')].map((d) => d.textContent)));
    const off = await waitFor(page, async () => {
      const r = (await csvRows()).filter((x) => x[2] === '5');
      return r.length > 0 ? r : null;
    }, 4000);
    // V4 (D602): "Keep the last value" is When a row is written's "the others with their latest values"
    await page.selectOption('[data-testid=serial-le-when]', 'keep');
    const on = await waitFor(page, async () => {
      const r = await csvRows();
      const i = r.findIndex((x) => x[2] === '5');
      return i > 0 && r[i][1] !== '' ? r : null;
    }, 4000);
    record(G, 'U2b: the preview shows the OK line\'s temperature empty with Keep the last value off, and held with it on',
      !!off && off.every((x) => x[1] === '') && !!on, `off: ${off ? JSON.stringify(off[0]) : 'no OK row in the first rows'}; on: ${on ? 'held' : 'not held'}`);
    await shot(page, 'u2b-two-captures');
    await page.click('[data-testid=serial-le-start]');
    const two = await waitFor(page, () => byName(page, 'two'), 3000);
    await waitFor(page, async () => ((await infos(page))[two?.id]?.records ?? 0) > 1, 8000);
    await send(page, 'dc 7');
    await waitFor(page, async () => {
      const ls = await storeLines(page, LAB);
      const k = ls.findIndex((l) => l === 'OK, dc, code 7');
      return k >= 0 && ls.slice(k).filter((l) => T1.test(l)).length >= 3;
    }, 10000);

    // --- R15: move the running logger to the USB lab board, then undo ----------------------------------------------------
    await page.click(`${row(two.id)} [data-testid=serial-logger-edit]`);
    await page.selectOption('[data-testid=serial-le-port]', PICO_KEY);
    const moveNote = await page.waitForSelector('[data-testid=serial-le-move]', { timeout: 3000 }).then((h) => h.evaluate((el) => ({ text: el.textContent, running: el.hasAttribute('data-running') }))).catch(() => null);
    const filesBefore = (await filesOf(page, 'two')).length;
    await page.click('[data-testid=serial-le-apply]');
    const undoTitle = await waitFor(page, async () => {
      const t = await page.getAttribute('[data-testid=serial-undo]', 'title');
      return /moved to/.test(t ?? '') ? t : null;
    }, 3000);
    const moved = await waitFor(page, async () => {
      const e = await byName(page, 'two');
      const fs = await filesOf(page, 'two');
      const closedMove = fs.find((f) => f.state === 'closed' && f.reason === 'move');
      const open = fs.filter((f) => f.state === 'open');
      const i = (await infos(page))[two.id];
      return e?.port === PICO_KEY && closedMove && open.length === 1 && fs.length === filesBefore + 1 && i?.records > 0 ? { closedMove, open: open[0] } : null;
    }, 10000);
    record(G, 'U2b: moving the running logger to another port: the editor says so first, Apply is one undo entry, its file closes as "move" and a new one opens there',
      !!moveNote?.running && /file closes/.test(moveNote.text) && !!undoTitle && !!moved,
      `note "${moveNote?.text?.slice(0, 60)}…" (running ${moveNote?.running}); undo "${undoTitle}"; ${moved ? `${moved.closedMove.name} closed (move), ${moved.open.name} open` : 'not moved'}`);

    // the file the move closed: rows in line order, empty code until the first OK line, held values (Keep the last value)
    const text = moved ? await readFile(page, moved.closedMove.id) : '';
    const fileRows = text.split('\n').filter((l) => /^\d{4}-/.test(l)).map((l) => l.split(',').slice(1).map((x) => x.trim()));
    const all = await storeLines(page, LAB);
    let at = -1;
    for (let s = 0; s < all.length && at < 0; s++) {
      if (!T1.test(all[s]) && !OKRE.test(all[s])) continue;
      const want = expectRows(all.slice(s)).slice(0, fileRows.length);
      if (want.length === fileRows.length && want.every((r, i) => r[0] === fileRows[i][0] && r[1] === fileRows[i][1])) at = s;
    }
    const okRows = fileRows.filter((r) => r[1] === '7');
    record(G, 'U2b: the two-capture file\'s rows are in line order and equal rows made from the port\'s lines, the OK line\'s temperature held',
      fileRows.length >= 5 && at >= 0 && okRows.length >= 1 && fileRows.some((r) => r[1] === ''),
      `${fileRows.length} rows; aligned at line ${at}; rows with code 7: ${okRows.length}; first ${JSON.stringify(fileRows.slice(0, 2))}`);

    await page.click('[data-testid=serial-undo]');
    const back = await waitFor(page, async () => {
      const e = await byName(page, 'two');
      const fs = await filesOf(page, 'two');
      const open = fs.filter((f) => f.state === 'open');
      return e?.port === 'device:lab-board' && fs.filter((f) => f.reason === 'move').length === 2 && open.length === 1 && fs.length === filesBefore + 2 ? open[0].name : null;
    }, 10000);
    const nextUndo = await page.getAttribute('[data-testid=serial-undo]', 'title');
    record(G, 'U2b: one Undo moves it back to the lab board example with another new file',
      !!back && !/moved to/.test(nextUndo ?? ''), `${back ?? 'not back'}; next undo "${nextUndo}"`);
  } finally {
    await shut(context);
  }
  await oldAndNarrow(browser, base, bundle);
}

/** A kept setup in the form before U2a opens unchanged; the editor with two captures at 390 px, Dark and High Contrast. */
async function oldAndNarrow(browser, base, bundle) {
  const old = {
    v: 1,
    list: [{ id: 'l1', port: 'device:lab-board', portName: 'Lab board', on: false, colour: '#d95f02', dest: 'browser',
      spec: { name: 'old', format: 'csv', capture: { kind: 'regex', pattern: TEMP, columns: [{ name: 'temp', unit: '°C' }] }, columns: ['time', 'temp'] } }],
  };
  const init = (o) => {
    if (!sessionStorage.getItem('u2b.old')) {
      localStorage.setItem('serial.loggers', JSON.stringify(o));
      sessionStorage.setItem('u2b.old', '1');
    }
  };
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: `(${init})(${JSON.stringify(old)})` });
  try {
    await page.waitForSelector('[data-testid=serial-logger-row][data-id=l1]', { timeout: 10000 });
    await page.click('[data-testid=serial-logger-row][data-id=l1] [data-testid=serial-logger-edit]');
    // V2a (D506, D562): the kept logger is read into the model: its capture joins the list and it picks its value
    await page.waitForSelector('[data-testid=serial-le-value][data-value=temp]', { timeout: 8000 });
    const pat = await page.isChecked('[data-testid=serial-le-value][data-value=temp]') ? 'temp' : '';
    const unit = await page.textContent('[data-testid=serial-le-values] li[data-value=temp]').catch(() => '');
    const port = await page.inputValue('[data-testid=serial-le-port]');
    const caps = await page.evaluate(() => window.__serial.hub.get().captures.list.filter((c) => c.kind === 'regex').length);
    const apply = await page.isEnabled('[data-testid=serial-le-apply]');
    const revert = await page.isEnabled('[data-testid=serial-le-revert]');
    record(G, 'U2b, V2a: a kept setup written before U2a (one capture) opens in the editor picking its value from the list (temp in °C, its port; nothing to apply)',
      pat === 'temp' && /temp \[°C\]/.test(unit ?? '') && port === 'device:lab-board' && caps === 1 && !apply && !revert, `picked "${pat}", "${(unit ?? '').slice(0, 60)}", port ${port}, ${caps} capture in the list; Apply ${apply}, Revert ${revert}`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    // on a phone the editor is in the right sheet: opening the logger again shows it (as the Loggers sheet's row does)
    await page.evaluate(() => window.__serialLoggers.api.edit('l1'));
    // V4: the Values and row section with a longer row (the device time and the whole line added as chips)
    await page.waitForSelector('[data-testid=serial-le-col-add]', { state: 'visible', timeout: 4000 }).catch(() => undefined);
    const shown = await page.isVisible('[data-testid=serial-le-col-add]');
    if (shown) {
      await page.selectOption('[data-testid=serial-le-col-add]', 'deviceTime');
      await page.selectOption('[data-testid=serial-le-col-add]', 'line');
    }
    await page.waitForTimeout(300);
    const fit = await page.evaluate(() => {
      const ed = document.querySelector('[data-testid=serial-logger-editor]');
      if (!ed) return null;
      const over = [...ed.querySelectorAll('[data-testid=serial-le-col], [data-testid=serial-le-values] > li, [data-testid=serial-le-when]')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length;
      return { sw: document.documentElement.scrollWidth, w: window.innerWidth, over };
    });
    await shot(page, 'u2b-390-light');
    for (const th of ['dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`).catch(() => undefined);
      await page.waitForTimeout(250);
      await shot(page, `u2b-390-${th}`);
    }
    await page.click('[data-testid=serial-theme-light]').catch(() => undefined);
    record(G, 'U2b, V4: at 390 px the editor\'s values and its row of four chips fit the width (no sideways scroll); shots in Light, Dark and High Contrast',
      shown && !!fit && fit.sw <= fit.w + 1 && fit.over === 0, fit ? `editor shown ${shown}; page ${fit.sw} of ${fit.w} px; ${fit.over} parts past the edge` : `editor shown ${shown}`);
  } finally {
    await shut(context);
  }
}
