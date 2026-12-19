// Area `memory` of npm run ui (step L10 of docs/inl-dnl/milestones.md): what the page keeps between visits. On the
// owner's A0.CSV and B0.CSV (exact paths; the example when they are absent, with a note), in one browser context:
// the pair accepted (an edit), the best-fit line and a DNL limit typed (settings); the recent entry in IndexedDB holds
// both files and the session; after a reload "Continue where you left off" is offered; the files opened again without
// Continue get the kept settings but not the edit; a reload and Open of the first entry gives the same tiles, the
// pair, the line and one undo entry; a damaged kept settings record and view record are dropped without an error; a
// full localStorage is reported in the toolbar's message, not thrown; the storage manager lists the `inl` keys and the
// IndexedDB database with its size; Forget and Clear all empty the store. W5c, W5d (D60): the recent logs are on the
// page once, in the left panel's Data tab while it is on screen (else in the start area), and open from there. Called by
// ui.mjs with its helpers.
import { tiles, untilTiles } from './ui-exports.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';
import { areaMemoryK10 } from './ui-k10.mjs';
import { areaMemoryK12 } from './ui-k12.mjs';

const DB = 'yotasage_inl_v1';
const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

/** The recent entries as stored (IndexedDB read in the page). */
const stored = (page) =>
  page.evaluate(
    (name) =>
      new Promise((res) => {
        const r = indexedDB.open(name);
        r.onerror = () => res(null);
        r.onsuccess = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('entries')) {
            db.close();
            return res([]);
          }
          const q = db.transaction(['entries', 'files'], 'readonly');
          const get = q.objectStore('entries').getAll();
          const keys = q.objectStore('files').getAllKeys();
          q.oncomplete = () => {
            db.close();
            res(get.result.map((e) => ({ id: e.id, at: e.at, files: e.files, bytes: e.bytes, session: e.session, blobs: keys.result.filter((k) => String(k).startsWith(`${e.id}/`)).length })));
          };
        };
      }),
    DB,
  );

async function until(page, f, pred, ms = 20000) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f(page);
    if (pred(v)) return { ok: true, v };
    await page.waitForTimeout(100);
  }
  return { ok: false, v };
}

const groupTiles = async (page) => {
  const names = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-summary-log], [data-testid=inl-summary-pair]')].map((g) => g.dataset.name));
  const out = {};
  for (const n of names) {
    const t = await tiles(page, n);
    out[n] = ['lsb', 'dnl', 'inl', 'limits'].map((k) => norm(t?.[k]?.text)).join(' | ');
  }
  return out;
};
const msgOf = (page) => page.evaluate(() => {
  const e = document.querySelector('[data-testid=inl-export-msg]');
  return e ? { kind: e.dataset.kind, text: e.textContent } : null;
});

async function setLine(page) {
  await openSection(page, 'linearity');
  await pickChoice(page, 'inl-set-line', 'best');
  const lim = page.locator('[data-testid=inl-set-limit-dnl]');
  await lim.scrollIntoViewIfNeeded();
  await lim.fill('0.15');
  await lim.press('Enter');
  await lim.blur();
}

export async function areaMemory(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  console.log('\n=== area memory');
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const owner = existsSync(a0p) && existsSync(b0p);
  if (!owner) console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: area memory runs on the example`);
  const files = owner ? [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64'), lastModified: 1_765_000_000_000 }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64'), lastModified: 1_765_000_000_000 }] : null;
  const open = async (page) => {
    if (files) await dropFiles(page, files);
    else await page.click('[data-testid=inl-start-example]');
    await waitSummary(page, { logs: 2 });
  };

  const o = await openPage(browser, base);
  const page = o.page;
  await open(page);
  const logName = await page.evaluate(() => document.querySelector('[data-testid=inl-log]')?.dataset.name ?? 'A');
  await page.click('[data-testid=inl-pair-accept]');
  await waitSummary(page, { pair: true });
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click()); // V2b (D30): accepting shows the sweep once; back to INL
  await setLine(page);
  const before = await untilTiles(page, logName, (t) => t.limits && t.dnl?.value);
  const want = await groupTiles(page);
  const saved = await until(page, stored, (l) => l?.length === 1 && /"line": "best"/.test(l[0].session ?? '') && /"pairs": \[\s*\{/.test(l[0].session ?? ''));
  const e0 = saved.v?.[0];
  // S6 (BL512): every file with its bytes (the example's four as well as the owner's two; the example's were kept as 0 B).
  ok(saved.ok && e0.files.length === (owner ? 2 : 4) && e0.blobs === e0.files.length && e0.files.every((f) => f.size > 0 && /^[0-9a-f]{64}$/.test(f.sha256 ?? '')), 'the recent entry holds every file with its bytes, their SHA-256 and the session with the line and the pair', e0 && `${e0.files.map((f) => `${f.name} ${f.size} B ${String(f.sha256).slice(0, 12)}…`).join(', ')}; session ${e0.session?.length} chars`);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('inl.settings.v1') ?? 'null'));
  ok(kept?.stages?.linearity?.line === 'best' && kept?.stages?.limits?.dnl === 0.15 && !('pairs' in (kept ?? {})), 'the settings are kept in localStorage inl.settings.v1, without per-file edits', JSON.stringify(kept?.stages?.limits));

  // A reload: Continue offered; the files opened again without it get the settings, not the edit.
  await page.reload({ waitUntil: 'load' });
  // W5d (D60): one copy, in the Data tab while it is on screen (docked at 1440 by default).
  const cont = await page.locator('[data-testid=inl-data-mem-continue]').waitFor({ timeout: 15000 }).then(() => true, () => false);
  const names = cont ? norm(await page.locator('[data-testid=inl-data-mem-item]').first().textContent()) : '';
  const startCopy = await page.locator('[data-testid=inl-mem-continue]').count();
  ok(cont && startCopy === 0 && (owner ? names.includes('A0.CSV') : /\.csv/i.test(names)), 'after a reload the Data tab offers "Continue where you left off", the start area not (one copy)', `${names} start ${startCopy}`);
  await open(page);
  const fresh = await untilTiles(page, logName, (t) => t.limits && t.dnl?.value);
  const line = await page.evaluate(() => document.querySelector('[data-testid=inl-chart]')?.dataset.line ?? null);
  const accept = await page.locator('[data-testid=inl-pair-accept]').count();
  const undo = await page.locator('[data-testid=inl-undo]').isDisabled();
  ok(fresh.ok && fresh.t.limits.text === before.t?.limits?.text && line === 'best' && accept > 0 && undo, 'files opened again without Continue get the kept settings (line, limit) but not the accepted pair, with no undo entry', `limits ${fresh.t?.limits?.text}; line ${line}; pair offered ${accept > 0}`);

  // A reload and Open of the first entry: the same tiles, the pair, the line, one undo entry.
  await until(page, stored, (l) => l?.length === 2 && l.every((e) => e.session));
  await page.reload({ waitUntil: 'load' });
  // W5c (D60, BL470): the recent logs are also in the left panel's Data tab while nothing is open; opened from there.
  const item = page.locator(`#inl-left-panel-data [data-testid=inl-data-mem-item][data-id="${e0?.id}"] button[data-testid=inl-data-mem-open]`);
  await item.waitFor({ timeout: 15000 }).catch(() => {});
  const where = () => page.evaluate(() => {
    const ids = (sel) => [...document.querySelectorAll(sel)].map((e) => e.dataset.id).join();
    return {
      tab: ids('#inl-left-panel-data:not([hidden]) [data-testid=inl-data-mem-item]'),
      start: ids('[data-testid=inl-start] [data-testid=inl-mem-item]'),
      heads: document.querySelectorAll('#inl-mem-head').length,
      tabHeads: document.querySelectorAll('#inl-data-mem-head').length,
      labelled: document.querySelector('[data-testid=inl-data-mem]')?.getAttribute('aria-labelledby'),
    };
  });
  const inTab = await where();
  // W5d (D60): with the left panel closed the start area lists them instead; opened again, the tab.
  await page.click('[data-testid=inl-toggle-left]');
  const inStart = await until(page, where, (w) => w.heads === 1, 5000).then((r) => r.v ?? r);
  await page.click('[data-testid=inl-toggle-left]');
  const back = await until(page, where, (w) => w.tabHeads === 1, 5000).then((r) => r.v ?? r);
  ok(inTab.tab.split(',').length === 2 && inTab.start === '' && inTab.heads === 0 && inTab.tabHeads === 1 && inTab.labelled === 'inl-data-mem-head'
    && inStart.start === inTab.tab && inStart.tab === '' && inStart.heads === 1 && inStart.tabHeads === 0 && back.tab === inTab.tab && back.heads === 0,
    'W5c, W5d: with nothing open the Data tab lists the recent logs and the start area not; with the panel closed the start area lists the same, opened again the tab (one copy each time)', JSON.stringify({ inTab, inStart, back }));
  const t0 = Date.now();
  await item.click();
  await waitSummary(page, { logs: 2, pair: true, ms: 60000 });
  const after = await until(page, groupTiles, (g) => Object.keys(want).every((k) => g[k] === want[k]), 30000);
  const lineB = await page.evaluate(() => document.querySelector('[data-testid=inl-chart]')?.dataset.line ?? null);
  const undoLabel = await page.locator('[data-testid=inl-undo]').getAttribute('aria-label');
  ok(after.ok && lineB === 'best' && /Continue where you left off/.test(undoLabel ?? ''), 'Continue (Open in the list of the Data tab) gives the same tiles of every source, the accepted pair, the line and one undo entry', `${((Date.now() - t0) / 1000).toFixed(1)} s; undo "${undoLabel}"; ${Object.entries(after.v ?? {}).map(([k, v]) => `${k}: ${v}`).join('; ')}`);
  const m = await msgOf(page);
  ok(m?.kind === 'info' && /Continued with/.test(m.text), 'the toolbar says the files were continued', m?.text);

  // A full localStorage: the change is applied and the page says it could not be kept.
  await page.evaluate(() => {
    window.__setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  const lim = page.locator('[data-testid=inl-set-limit-dnl]');
  await lim.fill('0.2');
  await lim.press('Enter');
  await lim.blur();
  const q = await until(page, msgOf, (x) => x?.kind === 'error' && /storage is full/.test(x.text), 8000);
  await page.evaluate(() => {
    Storage.prototype.setItem = window.__setItem;
  });
  ok(q.ok && o.rec.errors.length === 0, 'a full localStorage is shown in the toolbar, not thrown', q.v?.text);

  // Damaged kept values: dropped, no error, defaults used.
  await page.evaluate(() => {
    localStorage.setItem('inl.settings.v1', '{"v":1,"stages":{"limits":{"dnl":-5}}}');
    localStorage.setItem('inl.view.v1', 'not json {');
  });
  const errs = o.rec.errors.length;
  await page.reload({ waitUntil: 'load' });
  await page.locator('[data-testid=inl-mem-continue]').waitFor({ timeout: 15000 }).catch(() => {});
  const gone = await until(page, (p) => p.evaluate(() => [localStorage.getItem('inl.settings.v1'), localStorage.getItem('inl.view.v1')]), (v) => v[0] === null && v[1] === null, 8000);
  await open(page);
  const def = await untilTiles(page, logName, (t) => t.dnl?.value);
  const lineD = await page.evaluate(() => document.querySelector('[data-testid=inl-chart]')?.dataset.line ?? null);
  ok(gone.ok && !def.t?.limits && lineD !== 'best' && o.rec.errors.length === errs, 'a damaged kept settings record and view record are dropped without an error; files open with the defaults', `stored after reading: ${JSON.stringify(gone.v)}; line ${lineD}; page errors ${o.rec.errors.length - errs}`);

  // The storage manager lists the inl keys and the database.
  await until(page, (p) => p.evaluate(() => localStorage.getItem('inl.settings.v1')), (v) => v !== null, 8000);
  await page.click('[data-settings-trigger]');
  await page.locator('#settings-tab-data').click({ timeout: 10000 }).catch(() => {});
  const sm = await until(page, (p) => p.evaluate(() => ({
    keys: document.querySelector('[data-testid=settings-data-group][data-group=inl]')?.dataset.keys ?? null,
    db: document.querySelector('[data-testid=settings-data-db][data-db=yotasage_inl_v1]')?.dataset.bytes ?? null,
    text: document.querySelector('[data-testid=settings-data-db]')?.textContent ?? '',
  })), (v) => v.keys !== null && v.db !== null, 10000);
  const fileBytes = (e0?.bytes ?? 0) * 2;
  ok(sm.ok && /inl\.settings\.v1/.test(sm.v.keys) && Number(sm.v.db) >= fileBytes, 'the storage manager lists the inl keys and the IndexedDB database with its size', `${sm.v?.keys}; ${norm(sm.v?.text)} (${sm.v?.db} B, files ${fileBytes} B)`);
  await page.keyboard.press('Escape');

  // Forget and Clear all, in the one copy on the page (W5d: the Data tab's at 1440, the start area's ids as fallback).
  const mem = (k) => `[data-testid=inl-data-mem${k}], [data-testid=inl-mem${k}]`;
  await page.reload({ waitUntil: 'load' });
  await page.locator(mem('-forget')).first().waitFor({ timeout: 15000 }).catch(() => {});
  const n0 = (await stored(page))?.length ?? 0;
  await page.locator(mem('-forget')).first().click();
  const f1 = await until(page, stored, (l) => l?.length === n0 - 1, 8000);
  const items = await page.locator(mem('-item')).count();
  ok(n0 >= 2 && f1.ok && items === n0 - 1, 'Forget removes one entry and its files', `${n0} → ${f1.v?.length} entries, ${items} shown`);
  await page.locator(mem('-clear')).first().click();
  const c = await until(page, stored, (l) => l?.length === 0, 8000);
  const shown = await page.locator(mem('')).count();
  const blobs = await page.evaluate((name) => new Promise((res) => {
    const r = indexedDB.open(name);
    r.onsuccess = () => {
      const q = r.result.transaction('files', 'readonly').objectStore('files').count();
      q.onsuccess = () => {
        r.result.close();
        res(q.result);
      };
    };
    r.onerror = () => res(-1);
  }), DB);
  ok(c.ok && blobs === 0 && shown === 0, 'Clear all empties the store and the page shows no recent logs', `${c.v?.length} entries, ${blobs} files`);
  ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'area memory: no page errors, no request outside the site', `${o.rec.errors.join('; ')} ${o.rec.outside.join(' ')}`);
  await o.context.close();
  // K10: the new settings (no ideal line, noisy visits) are kept and read back (ui-k10.mjs).
  await areaMemoryK10(browser, base, h);
  // K12: the view in the session file and after a reload, the storage line (ui-k12.mjs).
  await areaMemoryK12(browser, base, h);
}
