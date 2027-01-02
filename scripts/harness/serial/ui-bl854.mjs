// BL854 (docs/log-hub/notes-BL854.md): the page never runs a visitor's capture, so no line that comes later can hold it.
// Area `values`, on the lab board: a pattern that was accepted meets a line on which it would run for seconds (sent by
// hand, as the board echoes it), steps that count numbers meet theirs, and a logger that uses such a capture meets one in
// the tool's own worker. Each time the page's longest pause is measured and the rest of the page is used. Area `perf`:
// the marks in the terminal at 15,000 lines/s, in how many painted frames they are there.

import { record } from './lib.mjs';
import { f1, mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board', HOSE = 'dev-fire-hose';
const CB = '[data-testid=serial-capture-builder]';
const cb = (x) => `${CB} [data-testid=serial-cb-${x}]`;
/** Found on an x and letters only when a ~ comes after them: 2^n ways to split n letters. */
export const RUNAWAY = 'x(?<n>(\\w+\\s?)+)~';
/** One line of an x and 29 letters: some 10 s of one exec, so the build before the fix still gets to the end. */
export const LINE = `x${'a'.repeat(29)}`;
/** Ten numbers of six digits, where the steps look for an eleventh: 6^10 ways. */
const NUMBERS = Array.from({ length: 10 }, (_, i) => String(123450 + i)).join(' ');
/** The page's longest pause allowed. */
export const PAUSE_MS = 200;

/** Notes the longest time between two beats of the page's own timer from now on. */
export const startBeat = (page) => page.evaluate(() => {
  clearInterval(window.__beat?.id);
  const w = (window.__beat = { last: performance.now(), gap: 0 });
  w.id = setInterval(() => { const n = performance.now(); w.gap = Math.max(w.gap, n - w.last); w.last = n; }, 10);
});
export const stopBeat = (page) => page.evaluate(() => { clearInterval(window.__beat.id); return Math.round(Math.max(window.__beat.gap, performance.now() - window.__beat.last)); });

const capMarks = (page) => page.evaluate(() => {
  const k = [...(CSS.highlights?.keys() ?? [])].find((x) => x.endsWith('serial-cap'));
  return (k && CSS.highlights.get(k).size) || 0;
});
const words = (page, sel) => page.locator(sel).first().innerText({ timeout: 500 }).catch(() => '');
const setCaptures = (page, list) => page.evaluate((l) => window.__serial.hub.set('captures', { list: l }), list);

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openDevice(page, device, id) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click(`[data-device=${device}]`);
  await waitFor(page, async () => (await mirrorOf(page, id))?.state === 'open', 8000);
}

/** Sends a line; the terminal shows it at once (the echo), as a line of the port. */
async function sendLine(page, text) {
  await page.fill('[data-testid=serial-send-field]', text, { timeout: 120_000 });
  await page.press('[data-testid=serial-send-field]', 'Enter', { timeout: 120_000 });
}

/** The page goes on: lines arrive, and a press is answered (a page that is held answers nothing for a long time). */
async function alive(page) {
  try {
    const a = (await mirrorOf(page, LAB))?.end ?? 0;
    const more = await waitFor(page, async () => ((await mirrorOf(page, LAB))?.end ?? 0) > a, 5000);
    await page.click('[data-testid=serial-rt-port]', { timeout: 5000 });
    const port = await page.getAttribute('[data-testid=serial-rt-port]', 'aria-selected', { timeout: 5000 });
    await page.click('[data-testid=serial-rt-capture]', { timeout: 5000 });
    return !!more && port === 'true';
  } catch {
    return false;
  }
}

export async function bl854Values(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openDevice(page, 'lab-board', LAB);
    // the capture is the list's own, so that it can be opened as a visitor's from another day too
    await setCaptures(page, [{ id: 'c1', kind: 'regex', pattern: 'T1 (?<n>[\\d.]+)' }]);
    await waitFor(page, async () => ((await mirrorOf(page, LAB))?.size ?? 0) > 20, 15000);
    await page.click('[data-testid=serial-capture-row][data-id=c1] button');
    await page.waitForSelector(cb('pattern'), { timeout: 8000 });
    await waitFor(page, async () => /^= \d/.test(await words(page, cb('result'))) && (await capMarks(page)) > 0, 5000);
    await page.fill(cb('pattern'), RUNAWAY);
    const taken = await waitFor(page, async () => (await page.isEnabled(cb('apply'))) && (await page.locator(cb('pattern-err')).count()) === 0, 5000);
    await startBeat(page);
    const t0 = Date.now();
    await sendLine(page, LINE);
    const said = await waitFor(page, async () => { const x = await words(page, cb('pattern-err')); return /took \d+ ms/.test(x) && x; }, 30_000);
    const took = Date.now() - t0;
    const gap = await stopBeat(page);
    const kept = await page.inputValue(cb('pattern'), { timeout: 60_000 }).catch(() => '');
    const marks = await capMarks(page), off = await page.isDisabled(cb('apply'));
    const on = await alive(page);
    await shot(page, 'bl854-1440-runaway');
    record(G, `BL854: an accepted pattern that runs away on a line that comes later is stopped in its worker: the page's longest pause is under ${PAUSE_MS} ms, the message names the line, what was typed stays, and the page goes on`,
      !!taken && !!said && said.includes(LINE) && gap < PAUSE_MS && kept === RUNAWAY && marks === 0 && off && on,
      `accepted ${!!taken}; longest pause ${gap} ms; after ${took} ms "${said || 'nothing said'}"; field ${kept === RUNAWAY ? 'kept' : `"${kept}"`}; ${marks} marks; Apply ${off ? 'off' : 'on'}; page ${on ? 'goes on' : 'stands'}`);

    // changed, it is tried anew
    await page.fill(cb('pattern'), 'T1 (?<n>\\d+)');
    const again = await waitFor(page, async () => /^= \d/.test(await words(page, cb('result'))) && (await capMarks(page)) > 0 && (await page.isEnabled(cb('apply'))), 5000);
    record(G, 'BL854: the pattern changed is tried anew: its value, the marks and Apply are back', !!again && (await page.locator(cb('pattern-err')).count()) === 0, `${await words(page, cb('result'))}; ${await capMarks(page)} marks`);
  } finally {
    await shut(context);
  }
}

/** Steps compile to a pattern too: the eleventh number of a line that has ten. */
export async function bl854Steps(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openDevice(page, 'lab-board', LAB);
    await setCaptures(page, [{ id: 'c1', kind: 'steps', name: 'n', steps: [{ kind: 'number', n: 11 }] }]);
    await page.click('[data-testid=serial-capture-row][data-id=c1] button');
    await page.waitForSelector(cb('step'), { timeout: 8000 });
    await page.waitForTimeout(1500);
    const calm = (await page.locator(cb('steps-err')).count()) === 0;
    await startBeat(page);
    await sendLine(page, NUMBERS);
    const sSaid = await waitFor(page, async () => { const x = await words(page, cb('steps-err')); return /took \d+ ms/.test(x) && x; }, 30_000);
    const sGap = await stopBeat(page);
    const sOn = await alive(page);
    await shot(page, 'bl854-1440-steps');
    record(G, `BL854: steps that run away on a line are stopped and told of in the same way (pause under ${PAUSE_MS} ms)`, calm && !!sSaid && sSaid.includes(NUMBERS.slice(0, 40)) && sGap < PAUSE_MS && sOn, `longest pause ${sGap} ms; "${sSaid || 'nothing said'}"`);
  } finally {
    await shut(context);
  }
}

/** A logger that uses such a capture: it stalls the tool's worker, which the page tells of and can restart (D45). */
export async function bl854Logger(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openDevice(page, 'lab-board', LAB);
    await page.evaluate((pattern) => {
      const hub = window.__serial.hub;
      hub.set('captures', { list: [{ id: 'c1', kind: 'regex', pattern }] });
      hub.set('loggers', { list: [{ id: 'l1', port: 'device:lab-board', portName: 'Lab board', spec: { name: 'room', format: 'csv' }, on: true, colour: '#0072b2', dest: 'browser', values: ['n'] }] });
    }, RUNAWAY);
    const runs = await waitFor(page, async () => { const x = await words(page, '[data-testid=serial-logger-state]'); return /logging/i.test(x) && x; }, 8000) || (await words(page, '[data-testid=serial-logger-state]'));
    await startBeat(page);
    // two letters more, four times as long: the page speaks of a stall after 1.5 s, and a quick PC was done with LINE by then (BL864)
    await sendLine(page, `${LINE}aa`);
    const stalled = await waitFor(page, () => page.locator('[data-testid=serial-restart]').isVisible(), 6000);
    const told = stalled ? await words(page, '[data-testid=serial-restart] >> xpath=..') : '';
    await page.locator('[data-testid=serial-restart]').click().catch(() => undefined);
    const held = await waitFor(page, async () => { const x = await words(page, '[data-testid=serial-logger-state]'); return /paus|held/i.test(x) && x; }, 8000);
    const gap = await stopBeat(page);
    const a = (await mirrorOf(page, LAB))?.end ?? 0;
    const more = await waitFor(page, async () => ((await mirrorOf(page, LAB))?.end ?? 0) > a, 8000);
    await shot(page, 'bl854-1440-logger');
    record(G, `BL854: a logger that meets such a line stalls the tool's worker, not the page (pause under ${PAUSE_MS} ms): the status line says so, Restart brings the lines back and holds the logger (D45)`,
      /logging/i.test(runs) && !!stalled && !!held && !!more && gap < PAUSE_MS, `longest pause ${gap} ms; status "${told.replace(/\s+/g, ' ').slice(-90)}"; logger "${runs}", then "${held}"; lines ${more ? 'arrive' : 'do not arrive'}`);
  } finally {
    await shut(context);
  }
}

/** Every painted frame for `ms`: how many rows of the terminal hold digits and how many values are marked. */
export const watchMarks = (page, ms) => page.evaluate((m) => new Promise((done) => {
  const rows = document.querySelector('[data-testid=serial-rows]');
  const out = [];
  const end = performance.now() + m;
  const look = () => {
    const k = [...CSS.highlights.keys()].find((x) => x.endsWith('serial-cap'));
    const drawn = [...rows.children].filter((r) => !r.hidden && /^\d{10} /.test(r.children[2]?.textContent ?? ''));
    out.push([drawn.length, (k && CSS.highlights.get(k).size) || 0, drawn.at(-1)?.children[2].textContent ?? '']);
    if (performance.now() < end) requestAnimationFrame(after);
    else done(out);
  };
  // after the frame's own callbacks, when what will be painted is there
  const ch = new MessageChannel();
  ch.port1.onmessage = look;
  const after = () => ch.port2.postMessage(0);
  requestAnimationFrame(after);
}), ms);

export async function bl854Perf(browser, base, bundle) {
  const G = 'perf';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await setCaptures(page, [{ id: 'c1', kind: 'regex', pattern: '^\\d{6}(?<n>\\d{4}) ' }]);
    await openDevice(page, 'fire-hose', HOSE);
    await waitFor(page, async () => ((await mirrorOf(page, HOSE))?.size ?? 0) > 20000, 15000);
    await page.click('[data-testid=serial-capture-row][data-id=c1] button');
    await waitFor(page, async () => (await capMarks(page)) >= 10, 6000);
    await page.waitForTimeout(1500);
    const a = (await mirrorOf(page, HOSE)).end;
    const seen = await watchMarks(page, 10_000);
    const rate = ((await mirrorOf(page, HOSE)).end - a) / 10;
    // the last row may be the open line, and lines cut short by it
    const bare = seen.filter(([rows, marks]) => marks < rows - 2).length;
    const moved = seen.filter((x, i) => i > 0 && x[2] !== seen[i - 1][2]).length;
    record(G, 'BL854: at 15,000 lines/s with a pattern open, the rows are painted with their marks (at most 1 % of the frames without)', rate >= 14000 && bare <= seen.length / 100 && moved > seen.length / 3,
      `${bare} of ${seen.length} frames with rows bare; new lines in ${moved} of them; ${Math.round(rate)} lines/s; ${f1(seen.reduce((n, x) => n + x[1], 0) / seen.length)} marks a frame`);
  } finally {
    await shut(context);
  }
}
