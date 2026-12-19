// Step K12 of docs/inl-dnl/backlog-sweep.md: what the page keeps and shares. Area memory (`areaMemoryK12`): BL284, the
// chart tab, the ±0.5 LSB guide, the dock's tab and an Inspector section come back after a reload; BL276, the session
// file keeps the chart tab, the guide and the dock tab and puts them back in a fresh browser (also the Sweep); BL283,
// the recent logs' storage line (the browser's estimate, kept or not) and the browser asked to keep them only past
// 64 MiB of recent logs, once. Area settings (`areaSettingsK12`): BL435 and BL427, a link carries the Sweep's P shown
// and a log hidden (by its key, no name) and a fresh browser opened with it shows them; BL277, "with each log's
// choices" carries a session's ranges, left-out stretches and visit edits and puts them on the same logs; the link stays
// under 4 kB on the example and on the owner's A0/B0 with settings changed. Called by ui-memory.mjs and ui-settings.mjs.
import { grab, SESSION } from './ui-exports.mjs';
import { openSection, toggleSel } from './ui-insp.mjs';
import { chartTab } from './ui-strip.mjs';

const until = async (page, f, pred, ms = 15000) => {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f(page).catch(() => null);
    if (pred(v)) return { ok: true, v };
    await page.waitForTimeout(150);
  }
  return { ok: false, v };
};
const sel = (page, id) => page.evaluate((q) => document.querySelector(`[data-testid=${q}]`)?.getAttribute('aria-selected') ?? null, id);
const viewNow = (page) => page.evaluate(() => {
  const tab = document.querySelector('[data-testid=inl-charts] [role=tab][aria-selected=true]')?.dataset.testid ?? null;
  const dock = document.querySelector('[data-testid^=inl-dock-tab-][aria-selected=true]')?.dataset.testid ?? null;
  return { tab, dock };
});
async function guide(page, on = null) {
  await page.click('[data-testid=inl-chart-show]');
  const box = page.locator('[data-testid=inl-chart-half]');
  await box.waitFor({ timeout: 5000 });
  let v = await box.isChecked();
  if (on !== null && v !== on) {
    await box.click();
    v = on;
  }
  await page.keyboard.press('Escape');
  return v;
}
const example = async (page, waitSummary) => {
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
};
const linkOf = async (page, item) => {
  await page.evaluate(() => document.querySelector('[data-testid=inl-export-msg] button')?.click());
  await page.click('[data-testid=inl-file-menu]');
  await page.click(`[data-testid=${item}]`);
  const m = await until(page, (p) => p.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null), (v) => !!v, 8000);
  return m.v;
};
const linkJson = (link) => JSON.parse(Buffer.from(link.split('#inl=')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));

export async function areaMemoryK12(browser, base, h) {
  const { ok, openPage, waitSummary } = h;
  // BL284: the view kept per browser comes back after a reload.
  const o = await openPage(browser, base);
  const page = o.page;
  await example(page, waitSummary);
  await chartTab(page, 'dnl');
  await guide(page, true);
  if ((await page.locator('[data-testid=inl-dock-tab-levels]').count()) === 0) await page.click('[data-testid=inl-toggle-dock]');
  await page.click('[data-testid=inl-dock-tab-levels]');
  await openSection(page, 'linearity');
  await page.waitForTimeout(600);
  await page.reload({ waitUntil: 'load' });
  await example(page, waitSummary);
  const back = await until(page, viewNow, (v) => v?.tab === 'inl-chart-tab-dnl' && v?.dock === 'inl-dock-tab-levels');
  const half = await guide(page);
  await openSection(page, 'steps');
  const lin = await page.getAttribute(toggleSel('linearity'), 'aria-expanded').catch(() => null);
  ok(back.ok && half && lin === 'true', 'K12 (BL284): after a reload the chart tab (DNL), the ±0.5 LSB guide, the dock tab (Levels) and the open Inspector section (Linearity) come back', JSON.stringify({ ...back.v, half, lin }));

  // BL276: the session file keeps them and puts them back in a fresh browser.
  const ses = await grab(page, SESSION);
  const json = JSON.parse(ses.bytes.toString('utf8').replace(/^\uFEFF/, ''));
  ok(json.view?.chart === 'dnl' && json.view?.half === true && json.view?.dock === 'levels' && !('one' in json.view), 'K12 (BL276): the session file holds the chart tab, the guide that is on and the dock tab', JSON.stringify(json.view));
  await o.context.close();
  const b = await openPage(browser, base);
  await example(b.page, waitSummary);
  const fresh = await viewNow(b.page);
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  const put = await until(b.page, viewNow, (v) => v?.tab === 'inl-chart-tab-dnl' && v?.dock === 'inl-dock-tab-levels');
  const half2 = await guide(b.page);
  ok(fresh.tab !== 'inl-chart-tab-dnl' && put.ok && half2, 'K12 (BL276): a fresh browser opening the session shows the DNL tab, the guide and the Levels dock tab', JSON.stringify({ fresh, put: put.v, half: half2 }));
  const sweep = { ...json, view: { ...json.view, chart: 'sweep' } };
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: 'sweep.inl.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sweep)) });
  const sw = await until(b.page, (p) => sel(p, 'inl-chart-tab-sweep'), (v) => v === 'true');
  ok(sw.ok, 'K12 (BL276): a session saved on the Sweep opens the Sweep');
  ok(o.rec.errors.length === 0 && b.rec.errors.length === 0, 'K12 view: no page error', [...o.rec.errors, ...b.rec.errors].slice(0, 3).join(' '));
  await b.context.close();

  // BL283: the storage line; the browser asked to keep the logs only past 64 MiB, once a visit.
  const c = await openPage(browser, base);
  await c.context.addInitScript(() => {
    window.__persistAsks = 0;
    const s = navigator.storage;
    if (s?.persist) {
      const real = s.persist.bind(s);
      s.persist = () => {
        window.__persistAsks++;
        return real();
      };
    }
  });
  await c.page.reload({ waitUntil: 'load' });
  await example(c.page, waitSummary);
  await c.page.waitForTimeout(1500);
  const keepLine = (p) => p.evaluate(() => {
    const e = document.querySelector('[data-testid=inl-data-mem-keep], [data-testid=inl-mem-keep]');
    return e ? { persisted: e.dataset.persisted, asked: e.dataset.asked, quota: e.dataset.quota ?? null, text: e.textContent, ask: !!document.querySelector('[data-testid=inl-data-mem-keep-ask], [data-testid=inl-mem-keep-ask]'), calls: window.__persistAsks } : null;
  });
  await c.page.reload({ waitUntil: 'load' });
  const small = await until(c.page, keepLine, (v) => !!v);
  ok(small.ok && small.v.asked === 'false' && small.v.calls === 0 && Number(small.v.quota) > 0, 'K12 (BL283): with a few MB of recent logs the browser\'s estimate is shown and it is not asked to keep them', JSON.stringify(small.v));
  await c.page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('yotasage_inl_v1');
    r.onsuccess = () => {
      const q = r.result.transaction('entries', 'readwrite');
      q.objectStore('entries').put({ id: 'rk12big', created: 1, at: 1, files: [{ name: 'big.csv', size: 80 * 2 ** 20, lastModified: 1, sha256: null }], session: null });
      q.oncomplete = () => res(true);
    };
    r.onerror = () => res(false);
  }));
  await c.page.reload({ waitUntil: 'load' });
  const big = await until(c.page, keepLine, (v) => v?.asked === 'true');
  const real = await c.page.evaluate(() => navigator.storage.persisted());
  const honest = big.v && (real ? /keeps them until/.test(big.v.text) && !big.v.ask : /may clear them/.test(big.v.text) && big.v.ask);
  ok(big.ok && big.v.calls === 1 && String(real) === big.v.persisted && honest, 'K12 (BL283): past 64 MiB the browser is asked once and the line says what it answered (kept, or may be cleared with "Ask to keep them")', JSON.stringify({ ...big.v, real }));
  ok(c.rec.errors.length === 0, 'K12 storage: no page error', c.rec.errors.slice(0, 3).join(' '));
  await c.context.close();
}

export async function areaSettingsK12(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  // BL435, BL427: the Sweep's P shown and a log hidden, set as kept looks, go in the link; a fresh browser shows them.
  const o = await openPage(browser, base);
  await example(o.page, waitSummary);
  const logs = await o.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-log]')].map((e) => e.dataset.logId));
  const hideId = logs[1];
  await o.page.evaluate((id) => localStorage.setItem('inl.plots.v1', JSON.stringify({ v: 1, looks: { sweep: { traces: { p: { shown: true } } }, '*': { traces: { [`log:${id}`]: { hidden: true } } } } })), hideId);
  await o.page.reload({ waitUntil: 'load' });
  await example(o.page, waitSummary);
  const link = await linkOf(o.page, 'inl-menu-link');
  const j = link && linkJson(link);
  const star = j?.p?.['*']?.h ?? [];
  ok(!!j && JSON.stringify(j.p?.sweep) === '{"s":["p"]}' && star.length === 1 && /^log:k[0-9a-z]+$/.test(star[0]) && !link.includes(encodeURIComponent(hideId)) && !JSON.stringify(j).includes(hideId), 'K12 (BL435, BL427): the link carries the Sweep\'s P shown and the hidden log by its key, naming no log', JSON.stringify(j?.p));
  ok(link.length <= 4096, `K12: the example's link is ${link.length} characters (≤ 4096)`);
  await o.context.close();
  const b = await openPage(browser, base, {}, '#' + link.split('#')[1]);
  await example(b.page, waitSummary);
  const hidden = await until(b.page, (p) => p.evaluate((id) => document.querySelector(`[data-testid=inl-log][data-log-id="${id}"] [data-testid=inl-log-swatch]`)?.hasAttribute('data-hidden') ?? null, hideId), (v) => v === true);
  const ses = JSON.parse((await grab(b.page, SESSION)).bytes.toString('utf8').replace(/^\uFEFF/, ''));
  ok(hidden.ok && ses.plots?.looks?.sweep?.traces?.p?.shown === true && ses.plots?.looks?.['*']?.traces?.[`log:${hideId}`]?.hidden === true, 'K12 (BL435, BL427): a fresh browser opened with the link shows P on the Sweep and hides that log', JSON.stringify(ses.plots?.looks));
  ok(b.rec.errors.length === 0, 'K12 looks link: no page error', b.rec.errors.slice(0, 3).join(' '));
  await b.context.close();

  // BL277: a session's ranges and visit edits, copied "with each log's choices", put on the same logs in a fresh browser.
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const owner = existsSync(a0p) && existsSync(b0p);
  if (!owner) console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: K12's link check runs on the example only`);
  const files = owner ? [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64'), lastModified: 1_765_000_000_000 }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64'), lastModified: 1_765_000_000_000 }] : null;
  const open = async (page) => {
    if (files) {
      await dropFiles(page, files);
      await waitSummary(page, { logs: 2, ms: 120000 });
    } else await example(page, waitSummary);
  };
  const c = await openPage(browser, base);
  await open(c.page);
  const s0 = JSON.parse((await grab(c.page, SESSION)).bytes.toString('utf8').replace(/^\uFEFF/, ''));
  const ids = s0.logs.map((l) => l.id);
  // Times on the first log's clock from the Sweep's drawn bands (its visits): a range from the 2nd visit to the
  // last but one, the middle visit left out, the visit a third in excluded; a line and limits changed too.
  await chartTab(c.page, 'sweep');
  const v = await until(c.page, (p) => p.evaluate((id) => {
    const o = window.__inlOverview;
    if (!o) return null;
    const i = Math.max(0, o.ids.indexOf(id));
    const b = o.lanes[i]?.bands;
    return b && b.startMs.length > 6 ? { s: [...b.startMs], e: [...b.endMs] } : null;
  }, ids[0]), (x) => !!x, 20000);
  const n = v.v?.s.length ?? 0;
  const k = Math.floor(n / 3);
  const m = Math.floor(n / 2);
  const choice = n ? { fromMs: v.v.s[1], toMs: v.v.e[n - 2], exclusions: [[v.v.s[m], v.v.e[m]]] } : { fromMs: null, toMs: null, exclusions: [] };
  const visit = n ? (v.v.s[k] + v.v.e[k]) / 2 : 0;
  const edited = { ...s0, edit: { ...s0.edit, selections: { [ids[0]]: choice }, visitEdits: { [ids[0]]: [{ kind: 'exclude', atMs: visit }] }, stages: { ...s0.edit.stages, linearity: { ...s0.edit.stages.linearity, line: 'best' }, limits: { inl: 0.5, dnl: 0.15 } } } };
  await c.page.setInputFiles('[data-testid=inl-session-input]', { name: 'k12.inl.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(edited)) });
  await until(c.page, (p) => p.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.textContent ?? ''), (v) => /applied|brukt/i.test(v), 20000);
  await waitSummary(c.page, { logs: 2, ms: 120000 });
  const plainLink = await linkOf(c.page, 'inl-menu-link');
  const logsLink = await linkOf(c.page, 'inl-menu-link-logs');
  const lj = logsLink && linkJson(logsLink);
  const gKeys = Object.keys(lj?.g ?? {});
  ok(!!plainLink && !('g' in linkJson(plainLink)) && gKeys.length === 1 && !ids.some((id) => JSON.stringify(lj).includes(id)), `K12 (BL277): "Copy settings link with each log's choices" adds the first log's range, stretch and visit edit by key (the plain link has none; no log named)`, JSON.stringify(lj?.g)?.slice(0, 200));
  ok(plainLink.length <= 4096 && logsLink.length <= 4096, `K12: on ${owner ? 'A0/B0' : 'the example'} with settings changed the links are ${plainLink.length} and ${logsLink.length} characters (≤ 4096)`);
  ok(c.rec.errors.length === 0, 'K12 logs link (sender): no page error', c.rec.errors.slice(0, 3).join(' '));
  await c.context.close();
  const d = await openPage(browser, base, {}, '#' + logsLink.split('#')[1]);
  await open(d.page);
  const msg = await until(d.page, (p) => p.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.textContent ?? ''), (v) => /applied|brukt/i.test(v), 20000);
  await waitSummary(d.page, { logs: 2, ms: 120000 });
  const s1 = JSON.parse((await grab(d.page, SESSION)).bytes.toString('utf8').replace(/^\uFEFF/, ''));
  ok(msg.ok && JSON.stringify(s1.edit.selections?.[ids[0]]) === JSON.stringify(choice) && s1.edit.visitEdits?.[ids[0]]?.length === 1 && s1.edit.stages?.linearity?.line === 'best', 'K12 (BL277): a fresh browser opened with that link and the same files gets the first log\'s range, stretch and visit edit and the line', JSON.stringify({ msg: msg.v, sel: s1.edit.selections, visits: s1.edit.visitEdits }).slice(0, 300));
  ok(d.rec.errors.length === 0, 'K12 logs link (receiver): no page error', d.rec.errors.slice(0, 3).join(' '));
  await d.context.close();
}
