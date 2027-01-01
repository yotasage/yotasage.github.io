// V3a's rows (feedback-2.md "The builder", "Where it lives", "Examples"; D580–D589; docs/serial-monitor/notes-V3a.md):
// area `values` (on the lab board, right-click 31.25 › Capture this value opens Inspector › Capture with the steps
// "between `T1 ` and ` C`, a number", the name temp, the unit °C, the sample marked and its value, no regex typed;
// Apply adds it to the list as one undo entry and the terminal marks the value in the drawn lines; a changed step
// changes what each step leaves; Explain lists the pieces of the owner's F5; Edit makes it a regex capture and Ctrl+Z
// brings the steps back; a modifier × 1000 changes the result; an example's Use gives its stated value) and `phone`
// (at 390 px the builder works in the Inspector sheet) and `perf` (with Inspector › Capture shown and its marks in the
// terminal, the fire hose followed keeps B-RATE's frames, and a wheel scroll keeps B-SCROLL's).

import { record } from './lib.mjs';
import { f1, mirrorOf, openArea, pct, shot, startFrames, stopFrames, waitFor } from './ui-lib.mjs';

const LAB = 'dev-lab-board';
const T1 = 'T1 (?<temp>-?\\d+(?:\\.\\d+)?) C';
const STATUS = 'T1 \\d+\\.\\d\\d C$';
const CB = '[data-testid=serial-capture-builder]';

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-term-close]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, LAB))?.state === 'open', 8000);
}

/** The last drawn row wholly in sight whose text matches `src`, with a point on its character `col` (from the end when
 * negative), found by a range so wrapped rows work; a line past the view's width is scrolled sideways to it. */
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
    const x = r.children[2];
    const text = x.textContent;
    let off = c < 0 ? text.length + c : c;
    const walker = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node && off >= node.length) {
      off -= node.length;
      node = walker.nextNode();
    }
    if (!node) return null;
    const rg = document.createRange();
    rg.setStart(node, off);
    rg.setEnd(node, off + 1);
    let b = rg.getBoundingClientRect();
    if (b.right > window.innerWidth - 24 || b.left < 0) {
      const sc = document.querySelector('[data-testid=serial-scroller]');
      sc.scrollLeft += b.left - window.innerWidth / 2;
      b = rg.getBoundingClientRect();
    }
    return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, text, rows: rows.length };
  }, [src, col]);
}

const captures = (page) => page.evaluate(() => window.__serial.hub.get().captures.list);
const steps = (page) => page.$$eval(`${CB} [data-testid=serial-cb-step]`, (els) => els.map((e) => ({
  kind: e.dataset.kind,
  text: e.querySelector('[data-testid=serial-cb-text]')?.value ?? null,
  until: e.querySelector('[data-testid=serial-cb-until]')?.value ?? null,
  as: e.querySelector('[data-testid=serial-cb-as]')?.value ?? null,
  leaves: e.querySelector('[data-testid=serial-cb-leaves]')?.dataset.kept ?? null,
  ok: e.querySelector('[data-testid=serial-cb-leaves]')?.dataset.ok ?? null,
})));
const result = (page) => page.$eval(`${CB} [data-testid=serial-cb-result]`, (e) => e.textContent).catch(() => null);
// the marks' highlight, by the name the built CSS module gives it (`<hash>_serial-cap`, terminalRows.ts)
const capMarks = (page) => page.evaluate(() => {
  const k = typeof CSS !== 'undefined' && CSS.highlights ? [...CSS.highlights.keys()].find((x) => x.endsWith('serial-cap')) : null;
  return (k && CSS.highlights.get(k).size) || 0;
});
const visibleT1 = (page) => page.evaluate(() => {
  const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
  return [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => {
    if (r.hidden) return false;
    const b = r.getBoundingClientRect();
    return b.bottom > layer.top && b.top < layer.bottom && /T1 -?\d+\.\d+ C/.test(r.children[2]?.textContent ?? '');
  }).length;
});
const ctrlZ = async (page) => {
  await page.focus('[data-testid=serial-scroller]');
  await page.keyboard.press('Control+z');
};

/** Right-click the newest T1 value in sight › Capture this value; the value clicked. */
async function captureThis(page) {
  await waitFor(page, async () => ((await locate(page, STATUS, -4))?.rows ?? 0) >= 3, 15000);
  const p = await locate(page, STATUS, -4);
  const value = /T1 (\d+\.\d\d) C$/.exec(p.text)[1];
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.waitForSelector('[data-testid=serial-menu-capture-value]', { timeout: 3000 });
  const enabled = await page.$eval('[data-testid=serial-menu-capture-value]', (b) => !b.disabled);
  await page.click('[data-testid=serial-menu-capture-value]');
  await page.waitForSelector(`${CB} [data-testid=serial-cb-step]`, { timeout: 8000 });
  // BL854: the capture runs in a worker, whose first answer comes some tens of ms after the builder is there
  await waitFor(page, async () => /^= /.test((await result(page)) ?? ''), 3000, 10);
  return { value, line: p.text, enabled };
}

export async function v3aValues(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);
    const pick = await captureThis(page);
    const tab = await page.getAttribute('[data-testid=serial-rt-capture]', 'aria-selected').catch(() => null);
    const st = await steps(page);
    const name = await page.inputValue(`${CB} [data-testid=serial-cb-name]`);
    const unit = await page.inputValue(`${CB} [data-testid=serial-cb-unit]`);
    const marked = await page.$eval(`${CB} [data-testid=serial-cb-mark]`, (e) => e.textContent).catch(() => null);
    const sampleText = await page.$eval(`${CB} [data-testid=serial-cb-sample]`, (e) => e.textContent).catch(() => null);
    const res = await result(page);
    const typedRegex = await page.$(`${CB} [data-testid=serial-cb-pattern]`);
    const okSteps = st.length === 2 && st[0].kind === 'between' && st[0].text === 'T1 ' && st[0].until === ' C' && st[1].kind === 'read' && st[1].as === 'number';
    record(G, 'V3a: right-click 31.25 › Capture this value opens Inspector › Capture with between "T1 " and " C", a number; temp in °C; the sample marked; = value °C; no regex typed',
      pick.enabled && tab === 'true' && okSteps && name === 'temp' && unit === '°C' && marked === pick.value && sampleText === pick.line && res === `= ${pick.value} °C` && !typedRegex && (await captures(page)).length === 0,
      `tab ${tab}; steps ${JSON.stringify(st.map((x) => [x.kind, x.text, x.until, x.as]))}; ${name} ${unit}; marked "${marked}" of "${sampleText}"; ${res}`);
    await shot(page, 'v3a-1440-builder');

    // Apply: in the list, one undo entry; the terminal marks the value in the drawn lines it matches
    const undoBefore = await page.getAttribute('[data-testid=serial-undo]', 'title').catch(() => null);
    await page.click(`${CB} [data-testid=serial-cb-apply]`);
    const listed = await waitFor(page, async () => { const l = await captures(page); return l.length === 1 && l[0].kind === 'steps' && l[0].name === 'temp' ? l : false; }, 3000);
    const undoAfter = await page.getAttribute('[data-testid=serial-undo]', 'title').catch(() => null);
    const marks = await waitFor(page, async () => { const n = await capMarks(page); const v = await visibleT1(page); return n > 0 && n >= v - 1 ? { n, v } : false; }, 3000);
    const applyNow = await page.textContent(`${CB} [data-testid=serial-cb-apply]`);
    record(G, 'V3a: Apply adds it to the list as one undo entry, and the terminal marks the value in every drawn line it matches',
      !!listed && undoAfter !== undoBefore && /temp/.test(undoAfter ?? '') && !!marks && applyNow === 'Apply',
      `list ${JSON.stringify(listed?.[0]?.steps)}; undo "${undoBefore}" → "${undoAfter}"; marks ${marks ? `${marks.n} in ${marks.v} T1 rows` : 'none'}`);

    // a changed step changes what each step leaves: between → after "T1 " leaves "31.25 C", which reads as no number
    const before = await steps(page);
    await page.selectOption(`${CB} [data-testid=serial-cb-step]:nth-child(1) [data-testid=serial-cb-kind]`, 'after');
    const after = await waitFor(page, async () => { const s = await steps(page); return s[0].kind === 'after' && s[1].ok === 'no' ? s : false; }, 2000);
    const resAfter = await waitFor(page, async () => { const r = await result(page); return /No value/.test(r ?? '') && r; }, 2000, 10);
    record(G, 'V3a: changing a step changes what each step leaves (between → after leaves the value and " C"; the read then finds nothing)',
      before[0].leaves === pick.value && before[1].leaves === pick.value && !!after && /^\d+\.\d\d C$/.test(after[0].leaves ?? '') && after[1].ok === 'no' && /No value/.test(resAfter ?? ''),
      `before ${JSON.stringify(before.map((x) => x.leaves))}; after ${JSON.stringify(after && after.map((x) => [x.leaves, x.ok]))}; ${resAfter}`);
    await page.click(`${CB} [data-testid=serial-cb-revert]`);
    await waitFor(page, async () => (await steps(page))[0].kind === 'between', 2000);

    // Explain on the compiled regex: the owner's F5
    await page.click(`${CB} [data-testid=serial-cb-regex-head]`);
    const rx = await page.textContent(`${CB} [data-testid=serial-cb-regex]`);
    await page.click(`${CB} [data-testid=serial-cb-explain]`);
    const pieces = await waitFor(page, async () => { const k = await page.$$eval(`${CB} [data-testid=serial-cb-piece]`, (els) => els.map((e) => e.dataset.key.replace('serialCapture.x.', ''))); return k.length ? k : false; }, 4000);
    await page.hover(`${CB} [data-testid=serial-cb-piece]:nth-child(2)`);
    const lit = await page.$eval(`${CB} [data-testid=serial-cb-regex] mark`, (e) => e.textContent).catch(() => null);
    record(G, 'V3a: Explain on the compiled regex lists F5\'s pieces (T1 , the value named temp, an optional minus, digits, an optional decimal part, " C"), each marked in the regex',
      rx === T1 && JSON.stringify(pieces) === JSON.stringify(['text', 'value', 'optionalMinus', 'digits', 'decimalPart', 'text']) && lit === '(?<temp>-?\\d+(?:\\.\\d+)?)',
      `${rx}; ${JSON.stringify(pieces)}; marked "${lit}"`);
    await shot(page, 'v3a-1440-explain');

    // Edit: a regex capture of the list; Ctrl+Z brings the steps back
    await page.click(`${CB} [data-testid=serial-cb-edit]`);
    const asRegex = await waitFor(page, async () => { const l = await captures(page); return l.length === 1 && l[0].kind === 'regex' ? l[0] : false; }, 3000);
    const field = await waitFor(page, () => page.inputValue(`${CB} [data-testid=serial-cb-pattern]`).catch(() => false), 3000);
    await ctrlZ(page);
    const back = await waitFor(page, async () => { const l = await captures(page); return l.length === 1 && l[0].kind === 'steps' ? l[0] : false; }, 3000);
    const stBack = back ? await waitFor(page, async () => { const s = await steps(page); return s.length === 2 ? s : false; }, 3000) : null;
    record(G, 'V3a: Edit turns the capture into a regex capture of the list; Ctrl+Z brings the steps back (in the list and the builder)',
      !!asRegex && asRegex.pattern === T1 && asRegex.id === listed?.[0]?.id && field === T1 && !!back && !!stBack && stBack[0].kind === 'between',
      `regex ${asRegex?.pattern} (${asRegex?.id}); field "${field}"; after Ctrl+Z ${back?.kind} ${JSON.stringify(stBack && stBack.map((x) => x.kind))}`);

    // a modifier: × 1000
    await page.selectOption(`${CB} [data-testid=serial-cb-addmod]`, 'scale');
    await page.fill(`${CB} [data-testid=serial-cb-factor]`, '1000');
    const scaled = await waitFor(page, async () => { const r = await result(page); return r && !r.includes(`= ${pick.value} `) ? r : false; }, 3000);
    const sv = await page.$eval(`${CB} [data-testid=serial-cb-mark]`, (e) => e.textContent).catch(() => null);
    const want = sv ? String(Number(sv) * 1000) : '';
    record(G, 'V3a: a modifier (× 1000) changes the result as the worker runs it', !!scaled && scaled === `= ${want} °C`, `${scaled} for ${sv}`);
    await page.click(`${CB} [data-testid=serial-cb-revert]`);

    // an example's Use (a new capture from the Captures section's +) fills the steps and gives its stated value
    await page.click('[data-testid=serial-capture-new]');
    await waitFor(page, () => page.isVisible(`${CB}[aria-label] [data-testid=serial-cb-examples]`).catch(() => false), 5000);
    await page.click(`${CB} [data-example=labelValue] [data-testid=serial-cb-use]`);
    const ex = await waitFor(page, async () => { const s = await steps(page); return s.length === 2 && s[0].kind === 'wordAfter' ? s : false; }, 3000);
    const exRes = await waitFor(page, async () => { const r = await result(page); return /^= /.test(r ?? '') && r; }, 3000, 10);
    const exSample = await page.$eval(`${CB} [data-testid=serial-cb-sample]`, (e) => e.textContent).catch(() => null);
    await page.click(`${CB} [data-testid=serial-cb-apply]`);
    const two = await waitFor(page, async () => { const l = await captures(page); return l.length === 2 ? l : false; }, 3000);
    record(G, 'V3a: an example\'s Use fills the steps and gives its stated value (Label and value: = 3.71 V on its own sample), and Apply adds it',
      !!ex && ex[0].text === 'Vbat:' && exRes === '= 3.71 V' && exSample === 'Vbat: 3.71 V' && !!two && two[1].name === 'vbat',
      `${JSON.stringify(ex && ex.map((x) => [x.kind, x.text]))}; ${exRes} on "${exSample}"; list ${two ? two.map((c) => c.name ?? c.kind).join(', ') : '—'}`);

    // the terminal's marks go when the builder is not shown
    await page.click('[data-testid=serial-rt-port]');
    const gone = await waitFor(page, async () => (await capMarks(page)) === 0, 3000);
    record(G, 'V3a: the terminal\'s marks are there only while Inspector › Capture is shown', !!gone, gone ? 'none with the Port tab shown' : `${await capMarks(page)} left`);
  } finally {
    await shut(context);
  }
}

export async function v3aPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    await waitFor(page, async () => ((await locate(page, STATUS, -4))?.rows ?? 0) >= 2, 15000);
    const p = await locate(page, STATUS, -4);
    const value = /T1 (\d+\.\d\d) C$/.exec(p.text)[1];
    // the harness's long press is the menu's: a right-click opens the same menu
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.waitForSelector('[data-testid=serial-menu-capture-value]', { timeout: 3000 });
    await page.click('[data-testid=serial-menu-capture-value]');
    const sheet = await waitFor(page, () => page.isVisible(`${CB} [data-testid=serial-cb-step]`).catch(() => false), 8000);
    const res = await waitFor(page, async () => { const r = await result(page); return /^= /.test(r ?? '') && r; }, 3000, 10);
    const wide = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      let over = 0;
      for (const x of el.querySelectorAll('input, select, button')) {
        const b = x.getBoundingClientRect();
        if (b.width > 0 && (b.right > window.innerWidth + 1 || b.left < -1)) over++;
      }
      return { w: Math.round(r.width), over };
    }, CB);
    await shot(page, 'v3a-390-builder');
    await page.click(`${CB} [data-testid=serial-cb-apply]`);
    const listed = await waitFor(page, async () => (await captures(page)).length === 1, 3000);
    record(G, 'V3a: at 390 px Capture this value opens the builder in the Inspector sheet, nothing sticks out, and Apply adds the capture',
      !!sheet && res === `= ${value} °C` && !!wide && wide.w <= 390 && wide.over === 0 && !!listed, `${res}; builder ${wide?.w} px, ${wide?.over} controls outside; listed ${!!listed}`);
  } finally {
    await shut(context);
  }
}

const HOSE = 'dev-fire-hose';
const frameText = (fr) => `${fr.length} frames: p50 ${f1(pct(fr, 50))}, p95 ${f1(pct(fr, 95))}, max ${f1(Math.max(...fr))} ms`;
const scrollOk = (fr) => pct(fr, 95) <= 16.7 || (pct(fr, 95) <= 17.5 && Math.max(...fr) <= 25);
const PERF_SECONDS = 20;

export async function v3aPerf(browser, base, bundle) {
  const G = 'perf';
  const { context, page } = await openArea(browser, base, G, { bundle, probe: true });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=fire-hose]');
    await waitFor(page, async () => ((await mirrorOf(page, HOSE))?.size ?? 0) > 20000, 15000);
    // Capture this value on a line's number: the builder is shown and the terminal marks every drawn line
    const p = await locate(page, '^\\d{10} ', 3);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.waitForSelector('[data-testid=serial-menu-capture-value]', { timeout: 3000 });
    await page.click('[data-testid=serial-menu-capture-value]');
    await page.waitForSelector(`${CB} [data-testid=serial-cb-step]`, { timeout: 8000 });
    const marks = await waitFor(page, async () => (await capMarks(page)) >= 10, 4000);
    const a = (await mirrorOf(page, HOSE)).end;
    await startFrames(page);
    await page.waitForTimeout(PERF_SECONDS * 1000);
    const fr = await stopFrames(page);
    const b = (await mirrorOf(page, HOSE)).end;
    const rate = (b - a) / PERF_SECONDS;
    const n = await capMarks(page);
    record(G, `V3a: B-RATE with Inspector › Capture shown and its marks in the terminal: ${PERF_SECONDS} s followed, frames ≤ 20 ms p95`,
      !!marks && n >= 10 && rate >= 14000 && pct(fr, 95) <= 20, `${frameText(fr)}; ${Math.round(rate)} lines/s; ${n} values marked in the drawn rows`);
    // B-SCROLL with the marks: the stream stopped, a wheel up through the lines
    await page.evaluate((id) => window.__serial.client.closeSource(id), HOSE);
    await page.waitForTimeout(500);
    const box = await page.locator('[data-testid=serial-scroller]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await startFrames(page);
    for (let i = 0; i < 150; i++) await page.mouse.wheel(0, -240);
    await page.waitForTimeout(300);
    const frw = await stopFrames(page);
    const n2 = await capMarks(page);
    record(G, 'V3a: B-SCROLL by wheel with Inspector › Capture shown and its marks', scrollOk(frw) && n2 >= 10, `${frameText(frw)}; ${n2} values marked after the scroll`);
  } finally {
    await shut(context);
  }
}
