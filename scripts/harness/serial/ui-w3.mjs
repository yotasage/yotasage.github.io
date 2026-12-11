// W3's rows (feedback-3.md R43; D670–D679; docs/serial-monitor/notes-W3.md): several logs selected at once in the Logs
// view's file browser. Area `logs`: three logs selected with a click, a Shift-click and Ctrl-clicks, deleted with one
// question naming the count (rows and journal files gone, the next file shown); the keys (Ctrl+A, a day's checkbox,
// Delete asks for all, Escape keeps them, Escape clears back to the log shown); a log being written is left out of a
// Delete of several and the question says so. Area `phone`: 390 px, a checkbox on every line, a tap on one selects
// without leaving the list, then taps on lines add, the bar under the list with 40 px buttons, one question, no
// sideways scrolling. Shots out/serial-shots/w3-*.png.
import { record } from './lib.mjs';
import { openArea, shot, waitFor } from './ui-lib.mjs';
import { openLogs, seedFive, toMonitor } from './ui-u3a.mjs';

const LAB = 'dev-lab-board';
const DET = '[data-testid=serial-logview-details]';
const SEL = '[data-testid=serial-logsel]';
const DLG = '[data-testid=serial-logdel-dialog]';
const rowSel = (s, id) => `[data-testid=serial-log-row][data-row="${s}/${id}"]`;

/** The journal ids selected in the tree (aria-selected), in the tree's order. */
const selectedIds = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-log-row][aria-selected=true]')].map((el) => el.dataset.id));

const filesGone = (page, s, ids) => page.evaluate(async ([session, list]) => {
  const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('serial')).getDirectoryHandle(session);
  const out = [];
  for (const id of list) {
    try {
      await dir.getFileHandle(id);
      out.push(false);
    } catch {
      out.push(true);
    }
  }
  return out.every(Boolean);
}, [s, ids]);

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  return waitFor(page, () => page.evaluate((id) => (window.__serial?.client?.mirrors.get(id)?.size ?? 0) >= 3, LAB), 20000);
}

export async function w3Logs(browser, base, bundle) {
  const G = 'logs';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    const seed = await seedFive(page, 's-w3old-aaaaaa');
    const S = seed.session;
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await openLogs(page);
    await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 5, 8000);

    // 1. A click, a Shift-click and Ctrl-clicks select three; one question names the count; one click deletes them
    await page.click(rowSel(S, 'j000005'));
    await waitFor(page, async () => (await page.getAttribute(DET, 'data-key').catch(() => null)) === `${S}/j000005`, 3000);
    await page.click(rowSel(S, 'j000004'), { modifiers: ['Shift'] });
    const ranged = (await selectedIds(page)).join(' ');
    await page.click(rowSel(S, 'j000002'), { modifiers: ['Control'] });
    await page.click(rowSel(S, 'j000004'), { modifiers: ['Control'] });
    const picked = (await selectedIds(page)).join(' ');
    const count = (await page.textContent(`${SEL} [data-testid=serial-logsel-count]`).catch(() => ''))?.trim() ?? '';
    const bytes = ['j000005', 'j000003', 'j000002'].reduce((a, id) => a + seed.entries[id].bytes, 0);
    const readerHidden = !(await page.isVisible('[data-testid=serial-logtabs]'));
    await shot(page, 'w3-logs-1440-three');
    await page.click(`${SEL} [data-testid=serial-logsel-delete]`);
    const asked = await page.waitForSelector(DLG, { state: 'visible', timeout: 3000 }).then(() => true, () => false);
    const words = asked ? ((await page.textContent(DLG)) ?? '') : '';
    await shot(page, 'w3-logs-1440-ask');
    await page.click('[data-testid=serial-logdel-go]');
    const gone = await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 2, 5000);
    const fileGone = await filesGone(page, S, ['j000005', 'j000003', 'j000002']);
    const next = await waitFor(page, async () => (await page.getAttribute(DET, 'data-key').catch(() => null)) === `${S}/j000004` && !(await page.isVisible(SEL)), 3000);
    record(G, 'W3: a click, a Shift-click and Ctrl-clicks select three logs (count and size shown in the details\' place); one question names the count, one click deletes the three rows and journal files, and the next file shows',
      ranged === 'j000005 j000003 j000004' && picked === 'j000005 j000003 j000002' && count.startsWith('3 logs selected') && count.includes(`${bytes} B`) && readerHidden
        && asked && /^Delete 3 logs\?/.test(words.trim()) && /cannot be undone/.test(words) && /Delete 3 logs/.test(words.replace(/^Delete 3 logs\?/, '')) && !!gone && fileGone && !!next,
      `Shift ${ranged}; Ctrl ${picked}; "${count}" (want ${bytes} B); reader hidden ${readerHidden}; asked ${asked} "${words.replace(/\s+/g, ' ').slice(0, 110)}"; rows gone ${!!gone}; files gone ${fileGone}; next ${!!next}`);

    // 2. The keys: Ctrl+A every shown file, a day's checkbox, Delete asks for all and Escape keeps them, Escape clears
    await page.focus(`${rowSel(S, 'j000004')}`);
    await page.keyboard.press('Control+a');
    const all = (await selectedIds(page)).join(' ');
    await page.keyboard.press('Delete');
    const askedAll = await page.waitForSelector(DLG, { state: 'visible', timeout: 2000 }).then(() => true, () => false);
    const allWords = askedAll ? ((await page.textContent('#serial-logdel-title')) ?? '') : '';
    await page.keyboard.press('Escape');
    const keptAll = await waitFor(page, async () => !(await page.isVisible(DLG)) && (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 2, 2000);
    const stillPicked = (await selectedIds(page)).length;
    await page.keyboard.press('Escape');
    const cleared = await waitFor(page, async () => !(await page.isVisible(SEL)) && (await page.isVisible('[data-testid=serial-logtabs]')) && (await selectedIds(page)).join() === 'j000004', 2000);
    await page.click(`[data-testid=serial-logtree-day][data-day="${seed.yday}"] [data-testid=serial-logtree-check]`);
    const day = (await selectedIds(page)).join(' ');
    const dayState = await page.getAttribute(`[data-testid=serial-logtree-day][data-day="${seed.yday}"] [data-testid=serial-logtree-check]`, 'data-state');
    await page.click(`${SEL} [data-testid=serial-logsel-clear]`);
    const multiOff = await waitFor(page, async () => !(await page.isVisible(SEL)), 2000);
    record(G, 'W3: Ctrl+A selects every shown log, Delete asks for all and Escape keeps them, Escape ends the selection (the shown log is selected again); a day\'s checkbox selects its logs; Clear selection ends it',
      all === 'j000004 j000001' && askedAll && /^Delete 2 logs\?/.test(allWords.trim()) && !!keptAll && stillPicked === 2 && !!cleared && day === 'j000001' && dayState === 'all' && !!multiOff,
      `Ctrl+A ${all}; asked ${askedAll} "${allWords.trim()}"; kept ${!!keptAll} (${stillPicked} still selected); Escape back to the log ${!!cleared}; day box ${day} (${dayState}); cleared ${!!multiOff}`);

    // 3. A log being written: selected with the others, left out of the Delete, and the question says so
    await toMonitor(page);
    await openLab(page);
    const before = new Set((await page.evaluate(() => window.__serial.hub.get().loggers.list)).map((e) => e.id));
    await page.click('[data-testid=serial-record]');
    await waitFor(page, async () => (await page.evaluate(() => window.__serial.hub.get().loggers.list)).some((e) => !before.has(e.id)), 3000);
    await page.keyboard.press('Escape');
    await openLogs(page);
    const writing = '[data-testid=serial-log-row][data-status=writing]';
    await waitFor(page, () => page.isVisible(writing), 8000);
    await page.click(writing);
    await page.keyboard.press('Control+a');
    const n3 = (await selectedIds(page)).length;
    const note = (await page.textContent(`${SEL} [data-testid=serial-logsel-writing]`).catch(() => ''))?.trim() ?? '';
    const btn = (await page.textContent(`${SEL} [data-testid=serial-logsel-delete]`))?.trim();
    await shot(page, 'w3-logs-1440-writing');
    await page.click(`${SEL} [data-testid=serial-logsel-delete]`);
    const askedW = await page.waitForSelector(DLG, { state: 'visible', timeout: 3000 }).then(() => true, () => false);
    const wWords = askedW ? ((await page.textContent(DLG)) ?? '') : '';
    const wNote = await page.isVisible('[data-testid=serial-logdel-writing]');
    await page.click('[data-testid=serial-logdel-go]');
    const left = await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 0, 5000);
    const stays = await page.isVisible(writing);
    record(G, 'W3: a log being written is selected with the others but left out of a Delete of several: the selection and the question say so, the others go and it stays',
      n3 === 3 && /being written/.test(note) && btn === 'Delete 2 logs' && askedW && /^Delete 2 logs\?/.test(wWords.trim()) && wNote && /1 more selected is being written/.test(wWords) && !!left && stays,
      `${n3} selected; note "${note}"; button "${btn}"; asked ${askedW} (writing named ${wNote}); the two gone ${!!left}; the writing one stays ${stays}`);
  } finally {
    await context.close();
  }
}

export async function w3Phone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    const seed = await seedFive(page, 's-w3phone-aaaaaa');
    const S = seed.session;
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await openLogs(page);
    await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 5, 8000);
    // every line has its checkbox in sight, at least 30 px wide to tap
    const boxes = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-view-logs] [role=treeitem]')].map((el) => {
      const b = el.querySelector('[data-testid=serial-log-check], [data-testid=serial-logtree-check]');
      if (!b) return 0;
      const r = b.getBoundingClientRect();
      return getComputedStyle(b).opacity === '1' ? Math.round(r.width) : 0;
    }));
    await page.click(`${rowSel(S, 'j000005')} [data-testid=serial-log-check]`);
    const stayed = (await page.isVisible('[data-testid=serial-logview-browser]')) && !(await page.isVisible('[data-testid=serial-logview-detail]'));
    await page.click(rowSel(S, 'j000003'));
    await page.click(`${rowSel(S, 'j000002')} [data-testid=serial-log-check]`);
    const picked = (await selectedIds(page)).join(' ');
    const stillList = (await page.isVisible('[data-testid=serial-logview-browser]')) && !(await page.isVisible('[data-testid=serial-logview-detail]'));
    const count = (await page.textContent(`${SEL} [data-testid=serial-logsel-count]`).catch(() => ''))?.trim() ?? '';
    const btns = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-logsel] button')].filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().height)));
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    await shot(page, 'w3-logs-390-three');
    await page.click(`${SEL} [data-testid=serial-logsel-delete]`);
    const asked = await page.waitForSelector(DLG, { state: 'visible', timeout: 3000 }).then(() => true, () => false);
    const words = asked ? ((await page.textContent('#serial-logdel-title')) ?? '') : '';
    await page.click('[data-testid=serial-logdel-go]');
    const gone = await waitFor(page, async () => (await page.locator(`[data-testid=serial-log-row][data-row^="${S}/"]`).count()) === 2, 5000);
    const listAfter = (await page.isVisible('[data-testid=serial-logview-browser]')) && !(await page.isVisible(SEL));
    record(G, 'W3: 390 px: a checkbox on every line; a tap on one selects without leaving the list, then taps on lines add; the bar under the list (40 px buttons) deletes the three with one question; no sideways scrolling',
      boxes.length >= 9 && boxes.every((w) => w >= 30) && stayed && picked === 'j000005 j000003 j000002' && stillList && count.startsWith('3 logs selected') && btns.length >= 3 && btns.every((h) => h >= 40) && sw <= 390 && asked && /^Delete 3 logs\?/.test(words.trim()) && !!gone && listAfter,
      `${boxes.length} lines, boxes ${Math.min(...boxes)}–${Math.max(...boxes)} px; list stayed ${stayed}/${stillList}; ${picked}; "${count}"; bar buttons ${btns.join(', ')} px; page ${sw} px; asked ${asked} "${words.trim()}"; gone ${!!gone}; list after ${listAfter}`);
  } finally {
    await context.close();
  }
}
