// Area `link` of the serial monitor's `npm run ui` (S5d3, D33, D108, D245–D249): Save ▾ › Copy settings link puts the
// shown tab's setup (the lab board example, a recorded logger, a colour rule, a macro, a filter) in a link; opened in a
// fresh profile it shows the review with nothing running, and Open gives the same settings (deep-equal) as one undo
// entry; the link is gone from the address after the import and a reload does not ask again. A link with a runaway
// logger regex never starts it; a setup over 8000 characters is refused with its length, and so is such a link.
import { record } from './lib.mjs';
import { openArea, waitFor } from './ui-lib.mjs';

const G = 'link';
const LAB = 'dev-lab-board';

/** The lab tab's part of the setup, without ids (what a link carries). */
const labSetup = (page) => page.evaluate((lab) => {
  const s = window.__serial.hub.get();
  const loggers = s.loggers.list.filter((e) => e.port === 'device:lab-board').map((e) => e.spec);
  const names = new Set(loggers.map((l) => l.name));
  return {
    loggers,
    rules: s.rules.list.map(({ id, ...r }) => r),
    macros: (s.macros.sets['device:lab-board'] ?? []).map(({ id, ...m }) => m),
    filters: (s.filters.by[lab] ?? []).map(({ id, ...f }) => f),
    tiles: s.tiles.list.filter((t) => t.kind !== 'value' || names.has(t.logger)).map(({ id, ...t }) => t),
  };
}, LAB);

async function openLab(page) {
  if (await page.isVisible('[data-testid=serial-start]')) await page.click('[data-device=lab-board]');
  else {
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-dev-lab-board]');
  }
  return waitFor(page, () => page.evaluate((i) => (window.__serial?.client?.mirrors.get(i)?.size ?? 0) >= 3, LAB), 20000);
}

/** Goes to `url` as a fresh load and waits for the review to be ready (its trial done). */
async function loadLink(page, url) {
  await page.goto('about:blank');
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-testid=serial-review]', { state: 'visible', timeout: 15000 });
  return waitFor(page, () => page.isEnabled('[data-testid=serial-review-ok]'), 20000);
}

const message = (page) => page.textContent('[data-testid=serial-status-message]').catch(() => '');
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** A message's digits alone: the page writes a number as the browser's language does (16,318 in English, 16 318 in
 * Norwegian), so a length is looked for by its digits (BL565: the row failed on a computer whose Edge is Norwegian). */
const digits = (s) => String(s ?? '').replace(/\D/g, '');

export async function runLink(browser, base, bundle) {
  const ctxs = [];
  try {
    // 1. The setup in profile A and its link.
    const a = await openArea(browser, base, G, { bundle });
    ctxs.push(a.context);
    const pa = a.page;
    await openLab(pa);
    await pa.click('[data-testid=serial-record]');
    await waitFor(pa, () => pa.evaluate(() => window.__serial.hub.get().loggers.list.length > 0), 5000);
    await pa.evaluate((lab) => {
      const hub = window.__serial.hub;
      const s = hub.get();
      hub.set('rules', { list: [...s.rules.list, { id: 'lk1', text: 'V=\\d', regex: true, caseSensitive: true, scope: 'match', target: 'fg', colour: '#d55e00', on: true }] }, 'rule');
      hub.set('macros', { sets: { ...s.macros.sets, 'device:lab-board': [{ id: 'm1', name: 'status', text: 'status', escapes: true, lineEnd: 'profile', key: 0, repeat: null, onConnect: false }] } }, 'macro');
      hub.set('filters', { by: { ...s.filters.by, [lab]: [{ id: 'f1', text: 'debug', regex: false, caseSensitive: false, mode: 'hide', on: false }] } }, 'filter');
    }, LAB);
    await pa.click(`[data-testid=serial-tab][data-id=${LAB}]`).catch(() => undefined);
    const want = await labSetup(pa);
    await pa.click('[data-testid=serial-save-menu]');
    await pa.click('[data-testid=serial-link-copy]');
    await waitFor(pa, async () => /\d/.test(await message(pa)), 5000);
    const copied = await pa.evaluate(() => window.__serialSession.copyLink());
    const clip = await pa.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    record(G, 'Copy settings link puts the shown tab\'s setup in a link (to the clipboard)', !!copied?.url && clip === copied.url && /#cfg=1[zj]/.test(copied.url),
      `${copied?.length ?? '?'} characters in the hash; ${want.loggers.length} loggers, ${want.rules.length} rules, ${want.macros.length} macros, ${want.filters.length} filters, ${want.tiles.length} tiles; "${(await message(pa)).slice(0, 60)}"`);

    // 2. A fresh profile opens the link: the review, nothing running before Open, then the same settings.
    const b = await openArea(browser, base, G, { bundle });
    ctxs.push(b.context);
    const pb = b.page;
    const okB = await loadLink(pb, copied.url);
    const before = await pb.evaluate(() => ({ loggers: window.__serial.hub.get().loggers.list.length, placed: window.__serialLoggers.placed().length, sources: window.__serial.sources?.length ?? 0 }));
    const auto = await pb.textContent('[data-testid=serial-review-autostart]').catch(() => '');
    await pb.click('[data-testid=serial-review-ok]');
    await waitFor(pb, () => pb.evaluate((i) => (window.__serial?.client?.mirrors.get(i)?.size ?? 0) >= 1 && window.__serial.hub.get().loggers.list.length > 0, LAB), 20000);
    await pb.waitForTimeout(500);
    const got = await labSetup(pb);
    const hash = await pb.evaluate(() => location.hash);
    const diff = ['loggers', 'rules', 'macros', 'filters', 'tiles'].filter((k) => !deepEq(want[k], got[k]));
    record(G, 'the link opened in a fresh profile shows the review with nothing running, and Open gives the same settings (deep-equal)',
      !!okB && before.loggers === 0 && before.placed === 0 && diff.length === 0,
      `before Open: ${before.loggers} loggers, ${before.placed} placed; review "${String(auto).slice(0, 60)}"; differs: ${diff.join(', ') || 'none'}`);
    const again = await pb.evaluate(() => window.__serialSession.copyLink());
    record(G, 'linked again in the fresh profile: the same link', again?.url === copied.url, `${again?.length} vs ${copied.length} characters`);
    // one undo entry
    await pb.keyboard.press('Control+z');
    await pb.waitForTimeout(300);
    const undone = await pb.evaluate(() => window.__serial.hub.get().loggers.list.length);
    await pb.keyboard.press('Control+y');
    await pb.waitForTimeout(300);
    const redone = await labSetup(pb);
    // the hash is gone and a reload does not ask again
    await pb.reload({ waitUntil: 'load' });
    await pb.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    await pb.waitForTimeout(2500);
    const asked = await pb.isVisible('[data-testid=serial-review]');
    record(G, 'the link is gone from the address after the import; a reload does not ask again; Open is one undo entry',
      !/cfg=/.test(hash) && !asked && undone === 0 && deepEq(redone.loggers, want.loggers),
      `hash after import "${hash}"; review after reload ${asked}; undo → ${undone} loggers, redo → ${redone.loggers.length}`);

    // 3. A link with a runaway regex: named in the review, never started.
    const payload = { v: 1, e: 'lab-board', l: [{ name: 'runaway', format: 'csv', capture: { kind: 'regex', pattern: '^(?<x>(.+)+Z)$' } }, { name: 'fine', format: 'text' }] };
    const bad = `${base}/serial-monitor/main#cfg=1j${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
    const c = await openArea(browser, base, G, { bundle });
    ctxs.push(c.context);
    const pc = c.page;
    const t0 = Date.now();
    const okC = await loadLink(pc, bad);
    const tried = Date.now() - t0;
    const probs = await pc.$$eval('[data-testid=serial-review-problem]', (els) => els.map((e) => `${e.dataset.part}/${e.dataset.code}: ${e.textContent}`));
    await pc.click('[data-testid=serial-review-ok]');
    await waitFor(pc, () => pc.evaluate(() => window.__serial.hub.get().loggers.list.length > 0), 10000);
    await pc.waitForTimeout(1500);
    const lc = await pc.evaluate(() => ({ names: window.__serial.hub.get().loggers.list.map((e) => e.spec.name), placed: window.__serialLoggers.placed().length }));
    record(G, 'a link with a runaway logger regex never starts it (named in the review, the rest opens)',
      !!okC && probs.some((p) => /^loggers\/regex/.test(p) && /runaway/.test(p)) && !lc.names.includes('runaway') && lc.names.includes('fine'),
      `trial ${tried} ms; ${probs.join(' | ').slice(0, 120)}; loggers ${lc.names.join(',')} (placed ${lc.placed})`);

    // 4. Too long: a setup over 8000 characters is refused with its length; so is such a link.
    await pa.evaluate(() => {
      const hub = window.__serial.hub;
      const s = hub.get();
      let seed = 7;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      const more = [];
      for (let i = 0; i < 400; i++) more.push({ id: `big${i}`, text: Array.from({ length: 40 }, () => String.fromCharCode(97 + Math.floor(rnd() * 26))).join(''), regex: false, caseSensitive: true, scope: 'match', target: 'fg', colour: '#0072b2', on: true });
      hub.set('rules', { list: [...s.rules.list, ...more] }, 'rules');
    });
    const long = await pa.evaluate(() => window.__serialSession.copyLink());
    const longMsg = await message(pa);
    const pd = c.page;
    await pd.goto(`${base}/serial-monitor/main#cfg=1j${'A'.repeat(9000)}`, { waitUntil: 'load' });
    await waitFor(pd, async () => digits(await message(pd)).includes('9002'), 8000);
    const inMsg = await message(pd);
    const reviewLong = await pd.isVisible('[data-testid=serial-review]');
    const hashLong = await pd.evaluate(() => location.hash);
    record(G, 'a setup over 8000 characters is refused with its length, and so is such a link (nothing opened, hash cleared)',
      long?.error === 'too-long' && long.length > 8000 && digits(longMsg).includes(String(long.length)) && !reviewLong && digits(inMsg).includes('9002') && hashLong === '',
      `copy: ${long?.error} ${long?.length} ("${longMsg.slice(0, 70)}"); link: "${inMsg.slice(0, 70)}", review ${reviewLong}, hash "${hashLong.slice(0, 10)}"`);
  } finally {
    for (const cx of ctxs) await cx.close().catch(() => undefined);
  }
}
