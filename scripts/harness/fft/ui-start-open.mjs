// Area `start`, X1b-2 (ux.md §6; components/Fft/useOpenAnywhere.ts): opening data from anywhere on the page. A drop
// with a DataTransfer on the page's body, on the plot, on Data & Setup's drop box and on the start screen's drop zone
// opens the file once; the overlay shows on a dragover outside a drop zone and goes on dragleave and drop; Ctrl+O opens
// the page's file chooser (and its default is prevented), not in a text field; a paste with text or with a file opens
// it, not in a text field; Paste data with the clipboard granted opens what it holds, denied or missing opens the text
// box with no error; Norwegian words and the overlay and a drop at 390 px.
import { check, closeArea, idle, openArea, shell, stored, waitFor } from './ui-lib.mjs';

const A = 'start';
const OVERLAY = '[data-testid=fft-drop-all]';

function csvText(cycles) {
  const rows = ['t,v'];
  for (let i = 0; i < 4096; i++) rows.push(`${(i * 1e-6).toExponential(6)},${Math.sin((2 * Math.PI * cycles * i) / 4096).toFixed(6)}`);
  return rows.join('\n');
}
const names = (page) => page.locator('[data-testid=fft-dataset-name]').allTextContents();
const count = async (page, name) => (await names(page)).filter((n) => n === name).length;
const overlayShown = (page) => page.evaluate((s) => { const o = document.querySelector(s); return !!o && !o.hidden && getComputedStyle(o).display !== 'none'; }, OVERLAY);

/** Dispatches dragenter, dragover and (unless `drop` is false) drop with a file on `sel`; the overlay seen after the dragover. */
function drag(page, sel, name, text, drop = true) {
  return page.evaluate(({ sel, name, text, drop, ov }) => {
    const el = sel === 'datasets' ? document.querySelector('[data-testid=fft-file-input]')?.parentElement : document.querySelector(sel);
    if (!el) return { missing: true };
    const dt = new DataTransfer();
    dt.items.add(new File([text], name, { type: 'text/csv' }));
    const r = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
    el.dispatchEvent(new DragEvent('dragenter', o));
    const over = new DragEvent('dragover', o);
    el.dispatchEvent(over);
    const shown = !document.querySelector(ov).hidden;
    let prevented = null;
    if (drop) {
      const d = new DragEvent('drop', o);
      el.dispatchEvent(d);
      prevented = d.defaultPrevented;
    }
    return { shown, overPrevented: over.defaultPrevented, prevented, after: !document.querySelector(ov).hidden };
  }, { sel, name, text, drop, ov: OVERLAY });
}

/** Dispatches a paste with `text` or a file on `sel` (the focused field when 'focus'); whether its default was prevented. */
function paste(page, sel, { text, file }) {
  return page.evaluate(({ sel, text, file }) => {
    const dt = new DataTransfer();
    if (file) dt.items.add(new File([file.text], file.name, { type: 'text/csv' }));
    else dt.setData('text/plain', text);
    const el = sel === 'focus' ? document.activeElement : document.querySelector(sel);
    const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true });
    el.dispatchEvent(e);
    return e.defaultPrevented;
  }, { sel, text, file });
}

/** Opens Data & Setup's paste text box (a field the keyboard types into) and focuses it; whether it has the focus. */
const focusField = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new Event('fft-paste-open')));
  return waitFor(page, () => page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA' && !!document.activeElement.closest('[data-testid=fft-left-pane]')), 4000);
};

async function drops(browser, base) {
  const area = `${A}-anywhere`;
  const { context, page } = await openArea(browser, base, area);
  try {
    // The overlay: shown on a dragover over the page, gone on dragleave; never over a drop zone of its own.
    const hidden0 = !(await overlayShown(page));
    const over = await drag(page, 'body', 'x.csv', 'x', false);
    const shownNow = await overlayShown(page);
    await page.evaluate(() => document.body.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true })));
    const goneLeave = !(await overlayShown(page));
    const zone = await drag(page, 'datasets', 'x.csv', 'x', false);
    await page.evaluate(() => document.body.dispatchEvent(new DragEvent('dragleave', { bubbles: true })));
    check(A, 'X1b-2: dragging files over the page shows the "Drop to open" overlay, which goes on dragleave; over Data & Setup\'s drop box it does not show (the box shows its own)',
      hidden0 && over.shown && shownNow && over.overPrevented && goneLeave && !zone.shown && /Drop to open/.test(await page.locator(OVERLAY).textContent()),
      `hidden at first ${hidden0}, shown ${over.shown}/${shownNow}, prevented ${over.overPrevented}, gone ${goneLeave}, over the box ${zone.shown}`);

    // A drop on the body, on the plot, on Data & Setup's box: each opens the file once, and the overlay goes on drop.
    const where = [['body', 'drop-body.csv', 31], ['[data-testid=fft-plot]', 'drop-plot.csv', 37], ['datasets', 'drop-box.csv', 41]];
    for (const [sel, name, cycles] of where) {
      const r = await drag(page, sel, name, csvText(cycles));
      const d = await idle(page, 30_000, (x) => x.result === name);
      await page.waitForTimeout(500);
      const n = await count(page, name);
      check(A, `X1b-2: a file dropped on ${sel === 'datasets' ? 'Data & Setup\'s drop box' : sel === 'body' ? 'the page\'s body' : 'the plot'} opens once, and the overlay goes on drop`,
        !!d && n === 1 && r.prevented && !r.after && !(await overlayShown(page)), `result "${d?.result ?? (await shell(page))?.result}", listed ${n}×, prevented ${r.prevented}, overlay after ${r.after}`);
    }

    // Ctrl+O: the page's chooser (its default prevented), with a picked file opened; not in a text field.
    await page.evaluate(() => {
      document.activeElement?.blur?.();
      window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'o') window.__ctrlO = e.defaultPrevented; });
    });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10_000 }).catch(() => null), page.keyboard.press('Control+o')]);
    if (chooser) await chooser.setFiles({ name: 'ctrl-o.csv', mimeType: 'text/csv', buffer: Buffer.from(csvText(43)) });
    const co = chooser ? await idle(page, 30_000, (x) => x.result === 'ctrl-o.csv') : null;
    check(A, 'X1b-2: Ctrl+O opens the page\'s file chooser (the browser\'s own Open prevented), and the picked file opens',
      !!chooser && !!co && (await page.evaluate(() => window.__ctrlO)) === true && (await count(page, 'ctrl-o.csv')) === 1,
      `chooser ${!!chooser}, prevented ${await page.evaluate(() => window.__ctrlO)}, result "${co?.result ?? ''}"`);
    const field = await focusField(page);
    const [none] = await Promise.all([page.waitForEvent('filechooser', { timeout: 1500 }).catch(() => null), page.keyboard.press('Control+o')]);
    check(A, 'X1b-2: Ctrl+O in a text field opens no chooser', !!field && !none, `field focused ${!!field}, chooser ${!!none}`);

    // Paste: in a text field nothing opens; outside, text and a file each open once.
    const before = (await names(page)).length;
    const inField = await paste(page, 'focus', { text: csvText(47) });
    await page.waitForTimeout(1500);
    check(A, 'X1b-2: a paste of data in a text field is left to the field (nothing opens)',
      !inField && (await names(page)).length === before && (await shell(page))?.result === 'ctrl-o.csv', `prevented ${inField}, datasets ${before} → ${(await names(page)).length}`);
    await page.evaluate(() => document.activeElement?.blur?.());
    const pt = await paste(page, 'body', { text: csvText(53) });
    const dt = await idle(page, 30_000, (x) => /^Pasted \(/.test(x.result));
    check(A, 'X1b-2: a paste of data-like text outside the fields opens it once (named Pasted and the time)',
      pt && !!dt && (await names(page)).filter((n) => /^Pasted \(/.test(n)).length === 1, `prevented ${pt}, result "${dt?.result ?? (await shell(page))?.result}"`);
    const pf = await paste(page, 'body', { file: { name: 'paste-file.csv', text: csvText(59) } });
    const df = await idle(page, 30_000, (x) => x.result === 'paste-file.csv');
    check(A, 'X1b-2: a paste with a file opens the file once', pf && !!df && (await count(page, 'paste-file.csv')) === 1, `prevented ${pf}, result "${df?.result ?? (await shell(page))?.result}"`);
    const word = await paste(page, 'body', { text: 'hello' });
    check(A, 'X1b-2: a paste of a word (not data) is left alone', !word);
  } finally {
    await closeArea(area, context, page);
  }
}

async function startDrop(browser, base) {
  const area = `${A}-anywhere-start`;
  const { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await page.locator('[data-testid=fft-start-drop]').waitFor({ state: 'visible', timeout: 30_000 });
    const r = await drag(page, '[data-testid=fft-start-drop]', 'drop-start.csv', csvText(61));
    const d = await idle(page, 30_000, (x) => x.result === 'drop-start.csv' && x.start === '0');
    await page.waitForTimeout(500);
    check(A, 'X1b-2: a drop on the start screen\'s own drop zone opens the file once (no overlay)',
      !!d && !r.shown && (await count(page, 'drop-start.csv')) === 1, `result "${d?.result ?? (await shell(page))?.result}", overlay ${r.shown}, listed ${await count(page, 'drop-start.csv')}×`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function clipboard(browser, base) {
  // Granted: Paste data opens what the clipboard holds.
  let area = `${A}-clip-granted`;
  let { context, page } = await openArea(browser, base, area, { start: 'none' });
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
    await page.locator('[data-testid=fft-start-paste]').waitFor({ state: 'visible', timeout: 30_000 });
    await page.evaluate((t) => navigator.clipboard.writeText(t), csvText(67));
    await page.locator('[data-testid=fft-start-paste]').click();
    const d = await idle(page, 30_000, (x) => /^Pasted \(/.test(x.result) && x.start === '0');
    check(A, 'X1b-2: Paste data with the clipboard allowed opens the copied data in one click (the start screen goes)',
      !!d && (await names(page)).filter((n) => /^Pasted \(/.test(n)).length === 1, `result "${d?.result ?? (await shell(page))?.result}"`);
  } finally {
    await closeArea(area, context, page);
  }
  // Not granted (headless: denied), then with no clipboard API: the text box, focused, with no error.
  area = `${A}-clip-denied`;
  ({ context, page } = await openArea(browser, base, area, { start: 'none' }));
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    for (const how of ['denied', 'missing']) {
      await page.locator('[data-testid=fft-start-paste]').waitFor({ state: 'visible', timeout: 30_000 });
      if (how === 'missing') await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.locator('[data-testid=fft-start-paste]').click();
      const box = await waitFor(page, () => page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA' && !!document.activeElement.closest('[data-testid=fft-left-pane]')), 6000);
      const s = await shell(page);
      const alerts = await page.evaluate(() => [...document.querySelectorAll('[role=alert]')].filter((e) => e.textContent.trim()).map((e) => e.textContent.trim().slice(0, 60)));
      check(A, `X1b-2: Paste data with the clipboard ${how === 'denied' ? 'not allowed' : 'API missing'} opens Data & Setup's text box, with no error shown`,
        !!box && !s?.result && s?.start === '1' && errors.length === 0 && alerts.length === 0, `box ${!!box}, result "${s?.result}", start ${s?.start}, alerts ${JSON.stringify(alerts)}, errors ${errors.join('; ') || 'none'}`);
      if (how === 'denied') await page.keyboard.press('Escape');
    }
  } finally {
    await closeArea(area, context, page);
  }
}

async function nbPhone(browser, base) {
  const area = `${A}-anywhere-nb`;
  const { context, page } = await openArea(browser, base, area, { viewport: { width: 390, height: 844 }, device: { isMobile: true, hasTouch: true }, init: [stored('site.lang', 'nb')] });
  try {
    await page.waitForFunction(() => document.documentElement.lang === 'nb', null, { timeout: 10_000 });
    await drag(page, 'body', 'x.csv', 'x', false);
    const o = await page.evaluate((s) => {
      const p = document.querySelector(`${s} p`);
      const r = p.getBoundingClientRect();
      const b = document.querySelector(s).getBoundingClientRect();
      return { text: p.textContent, left: r.left, right: r.right, w: b.width, h: b.height, page: document.documentElement.scrollWidth };
    }, OVERLAY);
    await page.evaluate(() => document.body.dispatchEvent(new DragEvent('dragleave', { bubbles: true })));
    const r = await drag(page, 'body', 'drop-nb.csv', csvText(71));
    const d = await idle(page, 30_000, (x) => x.result === 'drop-nb.csv');
    await page.locator('[data-testid=fft-start-button]').click();
    const hint = await waitFor(page, () => page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-start] p')].map((p) => p.textContent).join(' | ')), 15_000);
    check(A, 'X1b-2: Norwegian at 390 px: the overlay says "Slipp for å åpne" over the whole screen, nothing sideways, a drop opens the file; the start screen names Ctrl+O and Ctrl+V',
      o.text === 'Slipp for å åpne' && o.left >= 0 && o.right <= 390 && o.w === 390 && o.page <= 390 && r.prevented && !!d && /hvor som helst på siden/.test(hint || '') && /Ctrl\+O/.test(hint || '') && /Ctrl\+V/.test(hint || ''),
      `${JSON.stringify(o)}; drop "${d?.result ?? ''}"; ${String(hint).slice(0, 160)}`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runStartOpen(browser, base) {
  await drops(browser, base);
  await startDrop(browser, base);
  await clipboard(browser, base);
  await nbPhone(browser, base);
}
