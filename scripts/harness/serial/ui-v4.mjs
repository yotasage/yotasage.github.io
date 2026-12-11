// V4's rows (feedback-2.md "What a logger writes", R29, R32, D504, D505; D600–D609; docs/serial-monitor/notes-V4.md):
// area `loggers`, against the fake Web Serial's examples:
// - the lab board's temperature (a capture of steps, `temp`) in a CSV logger whose row is the chips time, temp: the
//   preview's header and newest rows are the file's, and the file is `time,temp` then a row per status line;
// - the same value in a text logger with the template `{time}  T1 = {temp} °C` (temp put in at the caret from "+"),
//   whose file has such lines; an unknown name is flagged and cannot be saved;
// - moving a chip (Alt+← on the focused chip, then ▸) changes the header in the preview; Apply is one undo entry and
//   Ctrl+Z brings the old row back;
// - two values from different lines, at most every 5 s with the latest values: the GPS receiver prints `$GPGGA`
//   (satellites, `sats`) and `$GPRMC` (the date, `date`) as separate sentences each second, so two regex captures
//   each match their own sentence kind (the weather station prints all its values on one line); the file's rows are
//   about 5 s apart with both values;
// - "New capture…" opens the builder (Inspector › Capture); an example's Use and "Add to the list" put a capture in the
//   list and the logger's editor has its value ticked;
// and area `session`: an old logger (a session file from before V1b with its own capture, "at most every 3 s" and no
// "Keep the last value") shows its row (time, temp; the older "with that line's values" choice) without a change, and
// writes the rows its old spec wrote.

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const LAB_KEY = 'device:lab-board';
const T1 = /T1 (-?\d+(?:\.\d+)?) C/;
const TEMP = { id: 'c1', kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp' };
const SATS = { id: 'c2', kind: 'regex', pattern: String.raw`^\$GPGGA,(?:[^,]*,){6}(?<sats>\d\d),` };
const DATE = { id: 'c3', kind: 'regex', pattern: String.raw`^\$GPRMC,(?:[^,]*,){8}(?<date>\d{6}),` };
const ED = '[data-testid=serial-logger-editor]';
const CB = '[data-testid=serial-capture-builder]';

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

/** An init script running `fn(args)` before the page's own (Playwright's addInitScript keeps no closure). */
const script = (fn, args) => ({ content: `(${fn.toString()})(${JSON.stringify(args)})` });

/** Puts `caps` in the page's captures list (once the model has read it), as one change of the hub. */
export async function addCaptures(page, caps) {
  await waitFor(page, () => page.evaluate(() => !!window.__serial?.hub?.get().captures), 10000);
  await page.evaluate((cs) => {
    const hub = window.__serial.hub;
    const list = hub.get().captures.list.filter((c) => !cs.some((x) => x.id === c.id));
    hub.set('captures', { list: [...list, ...cs] }, 'harness');
  }, caps);
}

async function openDevice(page, id) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-start-button]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click(`[data-device=${id}]`);
  await waitFor(page, async () => (await mirrorOf(page, `dev-${id}`))?.state === 'open', 8000);
}

const list = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list);
const byName = async (page, name) => (await list(page)).find((e) => e.spec.name === name);
const filesOf = async (page, name) => (await page.evaluate(() => window.__serialLoggers.files()))[name] ?? [];
const chips = (page) => page.$$eval(`${ED} [data-testid=serial-le-col]`, (els) => els.map((e) => `${e.dataset.column}:${e.dataset.header}`));
const head = (page) => page.textContent(`${ED} [data-testid=serial-le-head]`).catch(() => '');
const storeLines = (page, id) => page.evaluate((i) => {
  const m = window.__serial.client.mirrors.get(i);
  const out = [];
  for (let n = m.first; n < m.end; n++) if (m.has(n)) out.push(m.text(n));
  return out;
}, id);

/** Waits for a closed file of `name`, then reads it from OPFS (retrying while the worker releases it). */
async function closedFile(page, name, ms = 8000) {
  const f = await waitFor(page, async () => (await filesOf(page, name)).find((x) => x.state === 'closed'), ms);
  if (!f) return '';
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
    if (typeof text === 'string') return text;
    if (Date.now() > until) return '';
    await page.waitForTimeout(150);
  }
}

/** A new logger named `name` in `format` picking `values`; returns once the editor can start it. */
async function newLogger(page, name, format, values) {
  await page.click('[data-testid=serial-logger-new]');
  await page.waitForSelector(ED, { timeout: 8000 });
  await page.fill('[data-testid=serial-le-name]', name);
  await page.selectOption('[data-testid=serial-le-format]', format);
  for (const v of values) await page.check(`[data-testid=serial-le-value][data-value=${v}]`);
  await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 8000);
}

/** Starts the open editor's logger, lets it write for `ms`, stops it and reads its file. */
async function runFor(page, name, ms) {
  await page.click('[data-testid=serial-le-start]');
  const e = await waitFor(page, () => byName(page, name), 3000);
  await waitFor(page, async () => ((await page.evaluate(() => window.__serialLoggers.infos()))[e?.id]?.records ?? 0) > 0, 10000);
  await page.waitForTimeout(ms);
  await page.evaluate((id) => window.__serialLoggers.api.stop(id), e.id);
  return { id: e?.id, text: await closedFile(page, name) };
}

const body = (text) => text.split(/\r?\n/).filter((l) => l !== '' && !l.startsWith('#'));

export async function v4Loggers(browser, base, bundle) {
  const G = 'loggers';
  const seed = ([caps]) => {
    try {
      if (sessionStorage.getItem('v4.seeded')) return;
      sessionStorage.setItem('v4.seeded', '1');
      localStorage.setItem('serial.captures', JSON.stringify({ v: 1, list: caps }));
    } catch {
      // opaque origin
    }
  };
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', init: script(seed, [[TEMP, SATS, DATE]]) });
  try {
    await openDevice(page, 'lab-board');
    await waitFor(page, async () => (await storeLines(page, 'dev-lab-board')).filter((l) => T1.test(l)).length >= 4, 15000);

    // --- one value in a CSV logger with the chips time, temp ----------------------------------------------------------
    await newLogger(page, 'v4csv', 'csv', ['temp']);
    const c1 = await waitFor(page, async () => {
      const c = await chips(page);
      const h = await head(page);
      return c.join() === 'time:time,temp:temp' && /\ntime,temp\n/.test(h ?? '') ? { c, h } : null;
    }, 6000);
    await shot(page, 'v4-csv-chips');
    const csv = await runFor(page, 'v4csv', 4000);
    const rows = body(csv.text);
    const lab = await storeLines(page, 'dev-lab-board');
    const temps = new Set(lab.map((l) => T1.exec(l)?.[1]).filter(Boolean));
    const okRows = rows.slice(1).filter((r) => /^\d{4}-\d\d-\d\dT[^,]+,-?\d+(?:\.\d+)?$/.test(r) && temps.has(r.split(',')[1]));
    record(G, 'V4: one value (temp on the lab board) in a CSV logger with the chips time, temp: the preview and the file are `time,temp` then a row per status line',
      !!c1 && rows[0] === 'time,temp' && rows.length >= 4 && okRows.length === rows.length - 1,
      `chips ${c1 ? c1.c.join(' ') : (await chips(page)).join(' ')}; file ${rows.length} lines, header "${rows[0]}", ${okRows.length} rows of the board's values; first ${rows[1]}`);

    // --- moving a chip changes the header and the preview; Apply is one undo entry, Ctrl+Z brings the row back ----------
    const e1 = await byName(page, 'v4csv');
    await page.evaluate((id) => window.__serialLoggers.api.edit(id), e1.id);
    await page.waitForSelector(`${ED} [data-testid=serial-le-col][data-column=temp]`, { timeout: 6000 });
    await page.focus(`${ED} [data-testid=serial-le-col][data-column=temp]`);
    await page.keyboard.press('Alt+ArrowLeft');
    const moved = await waitFor(page, async () => {
      const c = await chips(page);
      const h = await head(page);
      return c.join() === 'temp:temp,time:time' && /\ntemp,time\n/.test(h ?? '') ? { c, h } : null;
    }, 6000);
    const focusKept = await page.evaluate(() => document.activeElement?.dataset?.column ?? null);
    await page.click(`${ED} [data-testid=serial-le-col][data-column=temp] [data-testid=serial-le-col-right]`);
    const back = await waitFor(page, async () => ((await chips(page)).join() === 'time:time,temp:temp' ? true : null), 3000);
    await page.click(`${ED} [data-testid=serial-le-col][data-column=temp] [data-testid=serial-le-col-left]`);
    await page.fill(`${ED} [data-testid=serial-le-col][data-column=temp] [data-testid=serial-le-col-header]`, 'T1');
    const renamed = await waitFor(page, async () => (/\nT1,time\n/.test((await head(page)) ?? '') ? head(page) : null), 6000);
    record(G, 'V4: a chip moved with Alt+← (focus kept) and with ◂ ▸, and a header typed, change the row and the preview\'s header (T1,time)',
      !!moved && focusKept === 'temp' && !!back && !!renamed, `moved ${moved ? moved.c.join(' ') : (await chips(page)).join(' ')}; focus on ${focusKept}; ▸ back ${!!back}; preview ${renamed ? 'T1,time' : (await head(page))?.split('\n').slice(0, 3).join(' | ')}`);
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-apply]'), 6000);
    await page.click('[data-testid=serial-le-apply]');
    const applied = await waitFor(page, async () => {
      const e = await byName(page, 'v4csv');
      return JSON.stringify(e?.spec.columns) === '["temp","time"]' && e?.headers?.temp === 'T1' ? e : null;
    }, 3000);
    const undoTitle = await page.getAttribute('[data-testid=serial-undo]', 'title');
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Control+z');
    const undone = await waitFor(page, async () => {
      const e = await byName(page, 'v4csv');
      return !e?.spec.columns && !e?.headers ? e : null;
    }, 3000);
    const edChips = await waitFor(page, async () => ((await chips(page)).join() === 'time:time,temp:temp' ? true : null), 3000);
    record(G, 'V4: Apply of the moved row is one undo entry and Ctrl+Z brings the old row back (in the list and the editor)',
      !!applied && !!undone && !!edChips, `applied ${!!applied} ("${undoTitle}"); undone ${!!undone}; editor ${(await chips(page)).join(' ')}`);
    await page.click('[data-testid=serial-le-close]').catch(() => undefined);

    // --- the same value in a text logger with a template ------------------------------------------------------------------
    await newLogger(page, 'v4text', 'text', ['temp']);
    await page.selectOption('[data-testid=serial-le-text-kind]', 'template');
    await page.fill('[data-testid=serial-le-template]', '{time}  T1 =  °C');
    await page.evaluate(() => {
      const f = document.querySelector('[data-testid=serial-le-template]');
      const at = f.value.indexOf(' °C');
      f.focus();
      f.setSelectionRange(at, at);
    });
    await page.selectOption('[data-testid=serial-le-template-add]', 'temp');
    const tpl = await page.inputValue('[data-testid=serial-le-template]');
    const caret = await page.evaluate(() => document.querySelector('[data-testid=serial-le-template]').selectionStart);
    const tplHead = await waitFor(page, async () => {
      const h = (await head(page)) ?? '';
      return /\n\S+ {2}T1 = -?\d+\.\d+ °C/.test(h) ? h : null;
    }, 6000);
    await page.fill('[data-testid=serial-le-template]', '{time}  T1 = {nope} °C');
    const flagged = await waitFor(page, () => page.isVisible('[data-testid=serial-le-template-unknown]'), 3000);
    const refused = await waitFor(page, async () => !(await page.isEnabled('[data-testid=serial-le-start]')), 4000);
    await page.fill('[data-testid=serial-le-template]', tpl);
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 6000);
    await shot(page, 'v4-template');
    const text = await runFor(page, 'v4text', 4000);
    const lines = body(text.text);
    for (const l of await storeLines(page, 'dev-lab-board')) {
      const m = T1.exec(l);
      if (m) temps.add(m[1]);
    }
    const okLines = lines.filter((l) => /^\d{4}-\d\d-\d\dT\S+ {2}T1 = (-?\d+\.\d+) °C$/.test(l) && temps.has(/T1 = (\S+) °C/.exec(l)[1]));
    record(G, 'V4: the same value in a text logger with the template `{time}  T1 = {temp} °C` ({temp} put in at the caret from +) writes such lines; an unknown name is flagged and cannot be saved',
      tpl === '{time}  T1 = {temp} °C' && caret === tpl.indexOf(' °C') && !!tplHead && !!flagged && !!refused && lines.length >= 3 && okLines.length === lines.length,
      `template "${tpl}" caret ${caret}; preview ${!!tplHead}; {nope} flagged ${!!flagged}, Start off ${!!refused}; file ${lines.length} lines, ${okLines.length} as the template says; first "${lines[0]}"`);

    // --- "New capture…" opens the builder; its applied value is ticked -------------------------------------------------------
    await newLogger(page, 'v4new', 'csv', []);
    await page.click('[data-testid=serial-le-new-capture]');
    const opened = await waitFor(page, () => page.isVisible(`${CB} [data-testid=serial-cb-examples]`).catch(() => false), 6000);
    await page.click(`${CB} [data-example=labelValue] [data-testid=serial-cb-use]`);
    await page.click(`${CB} [data-testid=serial-cb-apply]`);
    const added = await waitFor(page, () => page.evaluate(() => window.__serial.hub.get().captures.list.find((c) => c.name === 'vbat') ?? null), 4000);
    await page.click('[data-testid=serial-rt-logger]');
    const ticked = await waitFor(page, () => page.isChecked(`${ED} [data-testid=serial-le-value][data-value=vbat]`).catch(() => false), 4000);
    const newChips = await chips(page);
    record(G, 'V4: "New capture…" opens the builder in Inspector › Capture, and the capture it adds to the list has its value ticked in the logger (a column of its row)',
      !!opened && !!added && !!ticked && newChips.join() === 'time:time,vbat:vbat', `builder ${!!opened}; added ${added?.name}; ticked ${!!ticked}; chips ${newChips.join(' ')}`);
    await page.click('[data-testid=serial-le-cancel]').catch(() => undefined);

    // --- two values from different lines, at most every 5 s with the latest values (the GPS receiver) ----------------------
    await openDevice(page, 'gps-receiver');
    await page.click('[data-testid=serial-tab][data-id=dev-gps-receiver]').catch(() => undefined);
    await waitFor(page, async () => (await storeLines(page, 'dev-gps-receiver')).filter((l) => l.startsWith('$GPRMC')).length >= 3, 10000);
    await newLogger(page, 'v4gps', 'csv', ['sats', 'date']);
    const port = await page.inputValue('[data-testid=serial-le-port]');
    await page.selectOption('[data-testid=serial-le-when]', 'latest');
    await page.fill('[data-testid=serial-le-every]', '5');
    await page.selectOption('[data-testid=serial-le-time]', 'since');
    await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 6000);
    const gps = await runFor(page, 'v4gps', 16500);
    const g = body(gps.text);
    const gr = g.slice(1).map((l) => l.split(','));
    const gaps = gr.slice(1).map((r, k) => Number(r[0]) - Number(gr[k][0]));
    const whole = gr.slice(1).every((r) => /^\d\d$/.test(r[1]) && /^\d{6}$/.test(r[2]));
    record(G, 'V4: two values from different lines (the GPS receiver\'s $GPGGA satellites and $GPRMC date), at most every 5 s with the latest values: rows about 5 s apart, each with both values',
      port === 'device:gps-receiver' && g[0] === 'time,sats,date' && gr.length >= 3 && gaps.every((x) => x >= 4.9 && x <= 5.2) && whole,
      `port ${port}; header "${g[0]}"; ${gr.length} rows; gaps ${gaps.map((x) => x.toFixed(2)).join(', ')} s; ${gr.map((r) => r.join(',')).slice(0, 3).join(' | ')}`);
  } finally {
    await shut(context);
  }
}

export async function v4Session(browser, base, bundle) {
  const G = 'session';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    const old = {
      format: 'serial-monitor-session', v: 1, saved: '2026-12-09T10:00:00.000Z', sources: [{ kind: 'device', device: 'lab-board' }], profiles: [],
      loggers: [{ spec: { name: 'old3s', format: 'csv', capture: { kind: 'regex', pattern: 'T1 (?<temp>-?\\d+(?:\\.\\d+)?) C', columns: [{ name: 'temp', unit: '°C' }] }, throttle: { every: 3 } }, on: true, port: LAB_KEY, portName: 'lab-board', colour: '#0072b2', dest: 'browser' }],
      macros: [], colours: [], tiles: [], filters: [], view: null,
    };
    await page.waitForFunction(() => !!window.__serialSession, null, { timeout: 10000 });
    await page.evaluate((x) => window.__serialSession.open(x, 'old.serial.json'), JSON.stringify(old));
    await waitFor(page, async () => !!(await page.evaluate(() => window.__serialSession.review()?.session)), 8000);
    await page.evaluate(() => window.__serialSession.confirm());
    const e = await waitFor(page, () => byName(page, 'old3s'), 8000);
    await openDevice(page, 'lab-board');
    await page.evaluate((id) => window.__serialLoggers.api.edit(id), e.id);
    await page.waitForSelector(`${ED} [data-testid=serial-le-col]`, { timeout: 8000 });
    const c = await chips(page);
    const when = await page.inputValue('[data-testid=serial-le-when]');
    const every = await page.inputValue('[data-testid=serial-le-every]');
    const apply = await page.isEnabled('[data-testid=serial-le-apply]');
    await page.click('[data-testid=serial-le-close]');
    await waitFor(page, async () => ((await page.evaluate(() => window.__serialLoggers.infos()))[e.id]?.records ?? 0) >= 3, 15000);
    await page.evaluate((id) => window.__serialLoggers.api.stop(id), e.id);
    const f = body(await closedFile(page, 'old3s'));
    const rows = f.slice(1).map((l) => l.split(','));
    const gaps = rows.slice(1).map((r, k) => Date.parse(r[0]) - Date.parse(rows[k][0]));
    const lab = await storeLines(page, 'dev-lab-board');
    const temps = new Set(lab.map((l) => T1.exec(l)?.[1]).filter(Boolean));
    record(G, 'V4: an old logger (a session file from before, its own capture, at most every 3 s) shows its row (time, temp) and the older "with that line\'s values" choice with nothing to apply, and writes the rows its old spec wrote',
      c.join() === 'time:time,temp:temp' && when === 'every' && every === '3' && !apply && f[0] === 'time,temp [°C]' && rows.length >= 3 && gaps.every((x) => x >= 2940) && rows.every((r) => temps.has(r[1])),
      `chips ${c.join(' ')}; when ${when} ${every} s; Apply ${apply}; header "${f[0]}"; ${rows.length} rows, gaps ${gaps.join(', ')} ms`);
  } finally {
    await shut(context);
  }
}
