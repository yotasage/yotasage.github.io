// BL856, BL857, BL858 (docs/serial-monitor/notes-BL856.md): a find, a filter and a colour rule whose regular expression
// runs away on a line that comes later. Areas `find` and `rules`, on the lab board: BL854's pattern and its line, sent by
// hand. Each time the page's longest pause is measured, the message is read, the lines and a running logger go on, and the
// pattern is turned on again and changed. Area `find` also: B-FIND with patterns searched in the worker of their own.
// Area `perf`: marks and colours at 15,000 lines/s, in how many painted frames they are there.

import { record } from './lib.mjs';
import { LINE, PAUSE_MS, RUNAWAY, startBeat, stopBeat } from './ui-bl854.mjs';
import { f1, mirrorOf, openArea, pct, shot, startFrames, stopFrames, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board', HOSE = 'dev-fire-hose';
const words = (page, sel) => page.locator(sel).first().innerText({ timeout: 500 }).catch(() => '');
const highlights = (page, name) => page.evaluate((n) => {
  const k = [...(CSS.highlights?.keys() ?? [])].find((x) => x.endsWith(n));
  return (k && CSS.highlights.get(k).size) || 0;
}, name);

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => ((await mirrorOf(page, LAB))?.size ?? 0) > 20, 15000);
}

async function sendLine(page, text) {
  await page.fill('[data-testid=serial-send-field]', text, { timeout: 120_000 });
  await page.press('[data-testid=serial-send-field]', 'Enter', { timeout: 120_000 });
}

/** A text logger of every line, from now on. */
const startLog = (page) => page.evaluate((id) => window.__serial.client.addLogger({ name: 'bl856', format: 'text' }).then((key) => ({ key, from: window.__serial.client.mirrors.get(id).end })), LAB);

/** Stops it and compares its file with the terminal's lines: every line from the first one logged to the last, in order.
 * An engine that stands still never answers: a file that is not whole after 15 s. */
const wholeLog = (page, log) => Promise.race([readLog(page, log), page.waitForTimeout(15_000).then(() => ({ lines: 0, whole: false, left: -1 }))]);
async function readLog(page, { key, from }) {
  await page.evaluate((k) => window.__serial.client.logger(k, 'stop'), key).catch(() => undefined);
  return page.evaluate(async ([id, f]) => {
    const c = window.__serial.client, m = c.mirrors.get(id);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await sleep(600);
    const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('serial')).getDirectoryHandle(c.session);
    let text = '';
    for (let i = 0; i < 20 && !text; i++) {
      for await (const [name, h] of dir.entries()) {
        if (h.kind !== 'file' || /\.json/.test(name)) continue;
        const x = await h.getFile().then((g) => g.text(), () => '');
        if (/# clock pair/.test(x)) text = x;
      }
      if (!text) await sleep(150);
    }
    // (a sent line has its mark before the text)
    const file = text.split(/\r?\n/).filter((l) => l && !l.startsWith('# clock pair')).map((l) => l.slice(l.indexOf(' ') + 1));
    const a = Math.max(m.first, f - 3);
    m.want(a, m.end);
    for (let i = 0; i < 50 && !(m.has(a) && m.has(m.end - 1)); i++) await sleep(20);
    const shown = [];
    for (let n = a; n < m.end; n++) shown.push(m.text(n));
    const at = [0, 1, 2, 3, 4, 5, 6].find((i) => file.length > 0 && file.every((x, k) => shown[i + k] !== undefined && x.endsWith(shown[i + k])));
    return { lines: file.length, whole: at !== undefined, left: at === undefined ? -1 : shown.length - at - file.length };
  }, [LAB, from]);
}

/** Lines that came in 3 s, sampled every 250 ms: how many, and the longest stretch without one (ms). */
async function flow(page, ms = 4000) {
  const ends = [];
  for (let t = 0; t <= ms; t += 250) {
    ends.push((await mirrorOf(page, LAB))?.end ?? 0);
    await page.waitForTimeout(250);
  }
  let still = 0, worst = 0;
  for (let i = 1; i < ends.length; i++) worst = Math.max(worst, (still = ends[i] > ends[i - 1] ? 0 : still + 250));
  return { more: ends[ends.length - 1] - ends[0], worst };
}

const stalled = (page) => page.locator('[data-testid=serial-restart]').isVisible();

export async function bl856Find(browser, base, bundle) {
  const G = 'find';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);
    await page.press('[data-testid=serial-scroller]', 'Control+f');
    await page.click('[data-testid=serial-find-regex]');
    await page.fill('[data-testid=serial-find-field]', 'T1 [\\d.]+');
    const marked = await waitFor(page, async () => (await highlights(page, 'serial-find')) + (await highlights(page, 'serial-cur')) > 0 && /\d+ lines/.test(await words(page, '[data-testid=serial-find-count]')), 5000);
    await page.fill('[data-testid=serial-find-field]', RUNAWAY);
    await waitFor(page, async () => /No lines/.test(await words(page, '[data-testid=serial-find-count]')), 5000);
    const log = await startLog(page);
    await startBeat(page);
    const t0 = Date.now();
    await sendLine(page, LINE);
    const [said, fl] = await Promise.all([waitFor(page, async () => { const x = await words(page, '[data-testid=serial-find-stuck]'); return /took \d+ ms/.test(x) && x; }, 20_000), flow(page)]);
    const gap = await stopBeat(page), took = Date.now() - t0;
    const kept = await page.inputValue('[data-testid=serial-find-field]');
    await shot(page, 'bl856-1440-find');
    const quiet = !(await stalled(page)), file = await wholeLog(page, log);
    record(G, `BL856: a find that runs away on a line that comes later is stopped: the page's longest pause is under ${PAUSE_MS} ms, the bar names the line, what was typed stays, and the lines and a logger go on`,
      !!marked && !!said && said.includes(LINE) && gap < PAUSE_MS && kept === RUNAWAY && quiet && fl.more >= 3 && fl.worst <= 1500 && file.whole && file.lines > 3 && file.left <= 2,
      `marked before ${!!marked}; longest pause ${gap} ms; "${said || 'nothing said'}" (${took} ms with the watch); ${fl.more} lines in 4 s, longest without one ${fl.worst} ms; engine ${quiet ? 'answers' : 'does not answer'}; the log's ${file.lines} lines ${file.whole ? 'are the terminal\'s' : 'differ'}, ${file.left} later ones`);

    // on again with the line there: stopped again; changed: tried anew
    await page.click('[data-testid=serial-find-stuck-again]', { timeout: 5000 });
    const off = await waitFor(page, async () => !(await page.locator('[data-testid=serial-find-stuck]').count()), 2000, 10);
    const twice = await waitFor(page, () => page.locator('[data-testid=serial-find-stuck]').isVisible(), 10_000);
    await page.fill('[data-testid=serial-find-field]', 'xa+');
    const found = await waitFor(page, async () => /\d+ of \d+ lines/.test(await words(page, '[data-testid=serial-find-count]')) && (await highlights(page, 'serial-cur')) > 0, 5000);
    record(G, 'BL856: Turn on again tries the pattern anew, and so does a change of it, which finds the line', !!off && !!twice && !!found && !(await page.locator('[data-testid=serial-find-stuck]').count()),
      `message gone ${!!off}, back ${!!twice}; changed: "${await words(page, '[data-testid=serial-find-count]')}"`);
  } finally {
    await shut(context);
  }
}

export async function bl857Filter(browser, base, bundle) {
  const G = 'find';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'nb' });
  try {
    await openLab(page);
    await page.evaluate(([id, p]) => window.__serial.hub.set('filters', { by: { [id]: [
      { id: 'f1', text: p, regex: true, caseSensitive: false, mode: 'hide', on: true }, { id: 'f2', text: 'Internal', regex: false, caseSensitive: false, mode: 'hide', on: true }] } }), [LAB, RUNAWAY]);
    const rows = () => page.$$eval('[data-testid=serial-rows] > div', (els) => els.filter((e) => !e.hidden).map((e) => e.children[2]?.textContent ?? ''));
    const hides = await waitFor(page, async () => { const r = await rows(); return r.length > 3 && r.every((x) => !/Internal/.test(x)); }, 5000);
    const log = await startLog(page);
    await startBeat(page);
    await sendLine(page, LINE);
    const [said, fl] = await Promise.all([waitFor(page, async () => { const x = await words(page, '[data-testid=serial-filter-stuck]'); return /brukte \d+ ms/.test(x) && x; }, 20_000), flow(page)]);
    const gap = await stopBeat(page);
    await shot(page, 'bl857-1440-filter');
    const quiet = !(await stalled(page)), after = await rows(), file = await wholeLog(page, log);
    const goesOn = after.some((x) => x.includes(LINE)) && after.every((x) => !/Internal/.test(x));
    const spec = await page.evaluate((id) => window.__serial.hub.get().filters.by[id][0], LAB);
    record(G, `BL857: a filter that runs away is turned off and says so (in Norwegian too), the other filter goes on, and so do the lines and a logger; longest pause under ${PAUSE_MS} ms`,
      !!hides && !!said && said.includes(LINE) && gap < PAUSE_MS && quiet && goesOn && spec.on && spec.text === RUNAWAY && fl.more >= 3 && fl.worst <= 1500 && file.whole && file.lines > 3 && file.left <= 2,
      `longest pause ${gap} ms; "${said || 'nothing said'}"; rows ${goesOn ? 'show the line, still without the other filter\'s' : 'are wrong'}; ${fl.more} lines in 4 s, longest without one ${fl.worst} ms; engine ${quiet ? 'answers' : 'does not answer'}; the log's ${file.lines} lines ${file.whole ? 'are the terminal\'s' : 'differ'}, ${file.left} later ones`);
    // changed in the bar: tried anew
    await page.click('[data-testid=serial-filter-edit]');
    await page.locator('[data-testid=serial-filter-field]').first().fill('xa+');
    const gone = await waitFor(page, async () => !(await page.locator('[data-testid=serial-filter-stuck]').count()) && !(await rows()).some((x) => x.includes(LINE)), 5000);
    record(G, 'BL857: the filter changed is tried anew, and hides the line', !!gone, `${gone ? 'the message is gone and the line hidden' : 'not so'}`);
  } finally {
    await shut(context);
  }
}

/** B-FIND's budgets with patterns that are searched in their own worker, over 1 M lines while the fire hose streams. */
export async function bl857Million(browser, base, bundle) {
  const G = 'find';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=fire-hose]');
    await waitFor(page, async () => ((await mirrorOf(page, HOSE))?.end ?? 0) >= 1_000_000, 110_000, 500);
    const type = (sel, value) => page.evaluate(([s, v]) => {
      const el = document.querySelector(s);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, [sel, value]);
    await page.press('[data-testid=serial-scroller]', 'Control+f');
    await page.click('[data-testid=serial-find-regex]');
    const runs = [];
    for (const p of ['^\\d+7 +[A-Z]', '^\\d+8 +[A-Z]+', null]) {
      // the last: one line near the oldest, so the search goes through all of them
      const text = p ?? `^${String((await mirrorOf(page, HOSE)).first + 200_000).padStart(10, '0')} +`;
      await type('[data-testid=serial-find-field]', text);
      await waitFor(page, () => page.evaluate(() => { const r = window.__serialReading.find(); return r.firstMs >= 0 && r.doneMs >= 0; }), 15_000);
      const r = await page.evaluate(() => { const x = window.__serialReading.find(); return { first: x.firstMs, done: x.doneMs, n: x.h?.matches }; });
      runs.push(r);
      await page.press('[data-testid=serial-scroller]', 'End');
    }
    record(G, 'BL857: B-FIND with a pattern searched in its own worker, in 1 M lines: the first match ≤ 100 ms, all ≤ 1 s', runs.every((r) => r.first >= 0 && r.first <= 100 && r.done <= 1000 && r.n > 0),
      runs.map((r) => `first ${f1(r.first)}, all ${f1(r.done)} ms, ${r.n} lines`).join('; '));
    await page.press('[data-testid=serial-find-field]', 'Escape');
    await page.press('[data-testid=serial-scroller]', 'Control+Shift+f');
    await page.waitForSelector('[data-testid=serial-filter-field]');
    await page.click('[data-testid=serial-filter-regex]');
    const t0 = await page.evaluate(() => performance.now());
    await type('[data-testid=serial-filter-field]', '^\\d+7 ');
    const rowsAt = await page.evaluate((t) => new Promise((done) => {
      const look = () => {
        const r = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((x) => !x.hidden).map((x) => x.children[2]?.textContent ?? '').filter(Boolean);
        if (r.length > 10 && r.every((x) => /^\d{9}7 /.test(x))) done(performance.now() - t);
        else if (performance.now() - t > 5000) done(-1);
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }), t0);
    await waitFor(page, () => page.evaluate((id) => (window.__serialReading.filter(id)?.doneMs ?? -1) >= 0, HOSE), 10_000);
    const fs = await page.evaluate((id) => window.__serialReading.filter(id), HOSE);
    record(G, 'BL857: the same for a filter: its first rows ≤ 100 ms, all ≤ 1 s', rowsAt >= 0 && rowsAt <= 100 && fs.doneMs >= 0 && fs.doneMs <= 1000, `rows at ${f1(rowsAt)} ms, all ${f1(fs?.doneMs)} ms, ${fs?.visible} lines`);
  } finally {
    await shut(context);
  }
}

const RULE = (o) => ({ id: 'c1', text: RUNAWAY, regex: true, caseSensitive: false, scope: 'line', target: 'bg', colour: '#dc2626', on: true, ...o });
const spanColours = (page, re) => page.evaluate((src) => [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((x) => !x.hidden && new RegExp(src).test(x.children[2]?.textContent ?? ''))
  .map((x) => [...x.children[2].children].map((s) => s.style.color || s.style.backgroundColor)), re);

export async function bl858Rules(browser, base, bundle) {
  const G = 'rules';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);
    await page.evaluate((list) => window.__serial.hub.set('rules', { list }), [RULE({}), RULE({ id: 'c2', text: 'T1 [\\d.]+', scope: 'match', target: 'fg', colour: '#009e73' })]);
    const green = async () => { const r = await spanColours(page, 'T1 \\d'); return r.length > 1 && r.every((x) => x.includes('rgb(0, 158, 115)')); };
    const before = await waitFor(page, green, 5000);
    await page.click('[data-testid=serial-tb-colours]');
    await page.waitForSelector('#serial-right-pane [data-testid=serial-rules]');
    const log = await startLog(page);
    await startBeat(page);
    await sendLine(page, LINE);
    const [note, fl] = await Promise.all([waitFor(page, async () => { const x = await words(page, '[data-testid=serial-rule-slow]'); return /took \d+ ms/.test(x) && x; }, 20_000), flow(page)]);
    const gap = await stopBeat(page);
    const said = await words(page, '[data-testid=serial-status-message]');
    await shot(page, 'bl858-1440-rule');
    const after = await waitFor(page, green, 2000), file = await wholeLog(page, log);
    record(G, `BL858: a colour rule that runs away on a line is turned off and told of in D727's words; the page's longest pause is under ${PAUSE_MS} ms, and the other rule, the lines and a logger go on`,
      !!before && !!note && gap < PAUSE_MS && /turned off for being slow/.test(said) && !!after && !(await stalled(page)) && fl.more >= 3 && fl.worst <= 1500 && file.whole && file.lines > 3 && file.left <= 2,
      `longest pause ${gap} ms; rule "${(note || 'nothing said').slice(0, 70)}…"; status "${said.slice(0, 80)}"; the other rule ${after ? 'colours on' : 'does not colour'}; ${fl.more} lines in 4 s, longest without one ${fl.worst} ms; the log's ${file.lines} lines ${file.whole ? 'are the terminal\'s' : 'differ'}`);
    await page.locator('[data-testid=serial-rule-text]').first().fill('xa+');
    const red = await waitFor(page, async () => (await spanColours(page, 'xaaa')).some((x) => x.length && x.every((c) => c === 'rgb(220, 38, 38)')), 5000);
    record(G, 'BL858: the rule changed is tried anew and colours the line', !!red && !(await page.locator('[data-testid=serial-rule-slow]').count()), red ? 'coloured' : 'not coloured');
  } finally {
    await shut(context);
  }
}

/** Every painted frame for `ms`: [rows with a line, rows coloured, marks of the find, the newest row's text]. */
const watchRows = (page, ms) => page.evaluate((m) => new Promise((done) => {
  const rows = document.querySelector('[data-testid=serial-rows]'), out = [], end = performance.now() + m;
  const look = () => {
    const k = [...CSS.highlights.keys()].find((x) => x.endsWith('serial-find'));
    const drawn = [...rows.children].filter((r) => !r.hidden && /^\d{10} .{20}/.test(r.children[2]?.textContent ?? ''));
    out.push([drawn.length, drawn.filter((r) => r.children[2].firstChild?.style?.color).length, (k && CSS.highlights.get(k).size) || 0, drawn.at(-1)?.children[2].textContent ?? '']);
    if (performance.now() < end) requestAnimationFrame(after);
    else done(out);
  };
  // after the frame's own callbacks, when what will be painted is there
  const ch = new MessageChannel();
  ch.port1.onmessage = look;
  const after = () => ch.port2.postMessage(0);
  requestAnimationFrame(after);
}), ms);

export async function bl856Perf(browser, base, bundle) {
  const G = 'perf';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await page.evaluate((list) => window.__serial.hub.set('rules', { list }), [RULE({ text: '^\\d+ ', scope: 'match', target: 'fg' })]);
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=fire-hose]');
    await waitFor(page, async () => ((await mirrorOf(page, HOSE))?.size ?? 0) > 20000, 15000);
    await page.press('[data-testid=serial-scroller]', 'Control+f');
    await page.click('[data-testid=serial-find-regex]');
    await page.fill('[data-testid=serial-find-field]', '[A-Z]+');
    await page.press('[data-testid=serial-find-field]', 'Enter');
    await page.waitForTimeout(1000);
    await page.press('[data-testid=serial-scroller]', 'End');
    await waitFor(page, async () => (await highlights(page, 'serial-find')) >= 10, 6000);
    await page.waitForTimeout(1500);
    const a = (await mirrorOf(page, HOSE)).end;
    await startFrames(page);
    const seen = await watchRows(page, 10_000);
    const fr = await stopFrames(page);
    const rate = ((await mirrorOf(page, HOSE)).end - a) / 10;
    const moved = seen.filter((x, i) => i > 0 && x[3] !== seen[i - 1][3]).length;
    // (the last row may be the open line, which a find does not mark)
    // (frames: two vsync intervals, as at 4×: a find marked many times in every row took 33 to 50 ms before too)
    const bare = seen.filter((x) => x[1] < x[0] - 1).length, unmarked = seen.filter((x) => x[2] < x[0] - 2).length;
    record(G, 'BL856, BL858: at 15,000 lines/s with a find and a colour rule searched in workers, the rows are painted with their marks and colours (at most 1 % of the frames without)',
      rate >= 14000 && bare <= seen.length / 100 && unmarked <= seen.length / 100 && moved > seen.length / 3 && pct(fr, 95) <= 34,
      `${bare} of ${seen.length} frames with rows not coloured, ${unmarked} with rows not marked; new lines in ${moved} of them; ${Math.round(rate)} lines/s; frames p95 ${f1(pct(fr, 95))} (≤ 34), max ${f1(Math.max(...fr))} ms`);
  } finally {
    await shut(context);
  }
}
