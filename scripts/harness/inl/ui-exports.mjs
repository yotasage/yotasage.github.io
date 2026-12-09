// Area `exports` of npm run ui (step L9a of docs/inl-dnl/milestones.md): the Export menu's tables, figures, session
// file and settings link. On the example and the owner's A0.CSV and B0.CSV (read by exact path, skipped with a note
// when absent): the Codes CSV has a header and one line per code (65 for the owner's 64) and its largest |DNL| is the
// tile's; the Visits and Runs CSVs have the dock's counts per log; the levels-over-time CSV is read by the plotter's
// own reader (lib/waveforms/loaders.ts compiled here) with every row and its clock time; every chart tab, the overview
// and the settling chart export SVG (XML with text, paths and the embedded font), PNG (not blank) and PDF (%PDF with an
// embedded FontFile2); a session saved, the page opened again, the session and the files opened give the same tiles;
// a settings link opened gives the same settings on the files opened next; malformed sessions and links are refused
// with a message. P6c-2: the dialog "Figure for publication…" (ui-figexport.mjs). Called by ui.mjs with its helpers.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tab, waitBox } from './ui-compare.mjs';
import { offered } from './ui-strip.mjs';
import { figExportFlow } from './ui-figexport.mjs';

const KINDS = ['transfer', 'inl', 'dnl', 'hist', 'runs', 'drift', 'logs', 'pair', 'noise', 'updown'];

/** The plotter's reader, compiled from lib/waveforms/loaders.ts with the repo's TypeScript (once). */
let reader = null;
function plotterReader(join, ROOT) {
  if (reader) return reader;
  const build = join(ROOT, 'scripts', 'harness', 'inl', '.build-exports');
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  const cfg = join(build, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({
    compilerOptions: { lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true, resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: ROOT, typeRoots: [join(ROOT, 'node_modules', '@types')], types: ['node'] },
    files: [join(ROOT, 'lib', 'waveforms', 'loaders.ts')],
  }));
  const tsc = join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  const c = spawnSync(tsc, ['-p', cfg], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (c.status !== 0) throw new Error('lib/waveforms/loaders.ts did not compile');
  writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
  reader = createRequire(import.meta.url)(join(build, 'lib', 'waveforms', 'loaders.js'));
  return reader;
}

/** Clicks an item of a menu and returns the download it starts: its name and bytes. */
export async function grab(page, item, menu = '[data-testid=inl-export-menu]', ms = 60000) {
  const dl = page.waitForEvent('download', { timeout: ms });
  await page.click(menu);
  await page.click(item);
  const d = await dl;
  const { readFileSync } = await import('node:fs');
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
}
export const text = (d) => d.bytes.toString('utf8').replace(/^﻿/, '');
const csvLines = (d) => text(d).split(/\r\n/).filter((l, i, a) => !(i === a.length - 1 && l === ''));
/** A CSV line's cells (quoted cells with commas kept whole). */
const cells = (line, sep = ',') => {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) out.push(cur), (cur = '');
    else cur += c;
  }
  out.push(cur);
  return out;
};

export const tiles = (page, name) =>
  page.evaluate((name) => {
    const g = [...document.querySelectorAll('[data-testid=inl-summary-log], [data-testid=inl-summary-pair]')].find((q) => q.dataset.name === name);
    if (!g) return null;
    return Object.fromEntries([...g.querySelectorAll('[data-k]')].map((r) => [r.dataset.k, { ...r.dataset, text: r.querySelector('dd')?.textContent ?? r.textContent }]));
  }, name);

export async function untilTiles(page, name, pred, ms = 30000) {
  const t0 = Date.now();
  let t = null;
  while (Date.now() - t0 < ms) {
    const busy = await page.evaluate(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false');
    t = await tiles(page, name);
    if (!busy && t && pred(t)) return { ok: true, t };
    await page.waitForTimeout(80);
  }
  return { ok: false, t };
}

async function untilMsg(page, pred, ms = 20000) {
  const t0 = Date.now();
  let m = null;
  while (Date.now() - t0 < ms) {
    m = await page.evaluate(() => {
      const e = document.querySelector('[data-testid=inl-export-msg]');
      return e ? { kind: e.dataset.kind, link: e.dataset.link ?? null, text: e.textContent } : null;
    });
    if (m && pred(m)) return { ok: true, m };
    await page.waitForTimeout(80);
  }
  return { ok: false, m };
}

/** The figure files read back in the page: SVG parsed as XML, PNG decoded and its ink counted. */
export async function figureOk(page, fmt, d) {
  if (fmt === 'pdf') {
    const s = d.bytes.toString('latin1');
    return { ok: s.startsWith('%PDF-') && /\/FontFile2/.test(s) && /\/BaseFont \/[A-Z]{6}\+/.test(s), what: `${d.bytes.length} B, FontFile2 ${/\/FontFile2/.test(s)}` };
  }
  return page.evaluate(async ({ fmt, b64 }) => {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    if (fmt === 'svg') {
      const doc = new DOMParser().parseFromString(new TextDecoder().decode(u), 'image/svg+xml');
      const err = doc.querySelector('parsererror');
      const texts = doc.querySelectorAll('text').length;
      const paths = doc.querySelectorAll('path, line, polyline, rect').length;
      const face = /@font-face/.test(doc.documentElement.outerHTML);
      return { ok: !err && texts > 3 && paths > 3 && face, what: `${texts} texts, ${paths} shapes, font ${face}` };
    }
    const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = cv.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const px = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    let ink = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] < 200 || px[i + 1] < 200 || px[i + 2] < 200) ink++;
    const share = ink / (bmp.width * bmp.height);
    return { ok: share > 0.005 && px[0] === 255 && px[1] === 255, what: `${bmp.width}×${bmp.height}, ink ${(share * 100).toFixed(1)} %` };
  }, { fmt, b64: d.bytes.toString('base64') });
}

/** Per log, the dock's visit or run count (the log chosen above the dock tabs). */
async function dockCount(page, kind, logName) {
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.click(`[data-testid=inl-dock-tab-${kind}]`);
  if (await page.locator('[data-testid=inl-dock-log]').count()) await page.selectOption('[data-testid=inl-dock-log]', `log:${logName}`).catch(() => {});
  try {
    const h = await page.waitForFunction(({ kind, id }) => {
      const e = document.querySelector(`[data-testid=inl-${kind}][data-log="${id}"]`);
      return e ? +e.dataset.count : null;
    }, { kind, id: `log:${logName}` }, { timeout: 8000 });
    return await h.jsonValue();
  } catch {
    return null;
  }
}

async function tablesFlow(h, page, label, owner) {
  const { ok, join, ROOT } = h;
  const names = owner ? ['A', 'B'] : await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-log]')].map((l) => l.dataset.name));
  // Codes of the first log: header + one line per code, the largest |DNL| exactly the tile's.
  await page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();
  const srcId = await page.evaluate((n) => [...document.querySelectorAll('[data-testid=inl-chart-source] option')].find((o) => o.textContent === n)?.value ?? null, names[0]);
  if (srcId) await page.selectOption('[data-testid=inl-chart-source]', srcId);
  const t = await untilTiles(page, names[0], (q) => q.dnl && q.dnl.value);
  const codes = await grab(page, '[data-testid=inl-exp-codes-csv]');
  const L = csvLines(codes);
  const head = cells(L[0]);
  const di = head.indexOf('DNL (LSB)');
  const maxCsv = Math.max(...L.slice(1).map((l) => Math.abs(+cells(l)[di] || 0)));
  const tile = Math.abs(+(t.t?.dnl?.value ?? NaN));
  ok(codes.name === `${names[0]}_codes.csv` && (!owner || L.length === 65) && head[0] === 'Code' && /\(V\)/.test(head[1]), `${label}: the Codes CSV of ${names[0]} has a header with units and one line per code`, `${codes.name}: ${L.length} lines, ${head.length} columns`);
  ok(Math.abs(maxCsv - tile) < 1e-12, `${label}: the Codes CSV's largest |DNL| is the tile's, at full precision`, `${maxCsv} against ${tile}`);
  const tsv = await grab(page, '[data-testid=inl-exp-codes-tsv]');
  ok(tsv.name.endsWith('.tsv') && csvLines(tsv)[0].split('\t').length === head.length, `${label}: the Codes TSV has the same columns`, tsv.name);

  // Visits and runs: the dock's counts per log.
  const vis = await grab(page, '[data-testid=inl-exp-visits]');
  const runs = await grab(page, '[data-testid=inl-exp-runs]');
  const per = (d) => {
    const m = new Map();
    for (const l of csvLines(d).slice(1)) m.set(cells(l)[0], (m.get(cells(l)[0]) ?? 0) + 1);
    return m;
  };
  const pv = per(vis);
  const pr = per(runs);
  const vHead = cells(csvLines(vis)[0]);
  for (const n of names) {
    const dv = await dockCount(page, 'visits', n);
    const dr = await dockCount(page, 'runs', n);
    ok(dv !== null && pv.get(n) === dv && dr !== null && pr.get(n) === dr, `${label} ${n}: the Visits and Runs CSVs have the core's counts`, `visits ${pv.get(n)} (dock ${dv}), runs ${pr.get(n)} (dock ${dr})`);
  }
  const first = cells(csvLines(vis)[1]);
  ok(vHead.includes('Clock') && (!owner || (/Z$/.test(first[4]) && Number.isFinite(Date.parse(first[4])))), `${label}: visit times in ISO 8601 with the clock stated`, `${first[4]} · ${first[vHead.indexOf('Clock')]}`);
  if (owner) {
    const bRow = csvLines(vis).map((l) => cells(l)).find((c) => c[0] === 'B');
    const off = bRow ? Date.parse(bRow[6]) - Date.parse(bRow[4]) : NaN;
    ok(bRow && /onto A's/.test(bRow[8]) && Number.isFinite(off), "owner B: its visits on A's clock, the offset stated", bRow && `${bRow[8]}; reference − own ${off} ms`);
  }

  // Levels over time: read by the plotter's own reader.
  const lv = await grab(page, '[data-testid=inl-exp-levels]');
  const R = plotterReader(join, ROOT);
  const ds = R.parseWaveformText(text(lv), lv.name);
  const rows = csvLines(lv).length - 1;
  const firstT = cells(csvLines(lv)[1])[0];
  const clockOk = owner ? ds.timeOrigin !== undefined && Math.abs(ds.timeOrigin * 1000 - Date.parse(firstT)) < 1 : true;
  ok(ds.x.length === rows && ds.channels.length >= names.length && clockOk, `${label}: the levels-over-time CSV opens in the plotter's reader with every row${owner ? ' and its clock time' : ''}`, `${rows} rows → ${ds.x.length} points; columns ${ds.channels.map((c) => c.name).join(', ')}; first ${firstT}`);
}

async function figuresFlow(h, page, label, all) {
  const { ok } = h;
  await page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();
  const kinds = all ? KINDS : ['inl'];
  for (const k of kinds) {
    if (!(await offered(page, k))) {
      console.log(`NOTE ${label}: no ${k} tab`);
      continue;
    }
    await tab(page, k);
    await waitBox(page, (c) => c.kind === k);
    const res = [];
    for (const fmt of all ? ['svg', 'png', 'pdf'] : ['pdf']) {
      const d = await grab(page, `[data-testid=inl-chart-export-${fmt}]`, '[data-testid=inl-chart-export]');
      const r = await figureOk(page, fmt, d);
      writeFileSync(h.join(h.OUT, `exports-${label}-${d.name}`), d.bytes);
      res.push({ fmt, name: d.name, ...r });
    }
    ok(res.every((r) => r.ok), `${label}: the ${k} chart exports ${res.map((r) => r.fmt.toUpperCase()).join(', ')}`, res.map((r) => `${r.name}: ${r.what}`).join('; '));
  }
  for (const slot of all ? ['overview', 'settling'] : ['overview']) {
    if (!(await page.click('[data-testid=inl-export-menu]').then(() => page.locator(`[data-testid=inl-exp-fig-${slot}-svg]`).count()))) {
      await page.keyboard.press('Escape');
      ok(false, `${label}: the ${slot} is in the Export menu`);
      continue;
    }
    await page.keyboard.press('Escape');
    const res = [];
    for (const fmt of all ? ['svg', 'png', 'pdf'] : ['pdf']) {
      const d = await grab(page, `[data-testid=inl-exp-fig-${slot}-${fmt}]`);
      res.push({ fmt, name: d.name, ...(await figureOk(page, fmt, d)) });
    }
    ok(res.every((r) => r.ok), `${label}: the ${slot} exports ${res.map((r) => r.fmt.toUpperCase()).join(', ')}`, res.map((r) => `${r.name}: ${r.what}`).join('; '));
  }
}

/** Session saved with changed settings; a new page, the session and the files: the same tiles. */
async function sessionFlow(h, browser, base, label, open) {
  const { ok, openPage } = h;
  const a = await openPage(browser, base);
  await open(a.page);
  const logName = await a.page.evaluate(() => document.querySelector('[data-testid=inl-log]')?.dataset.name ?? 'A');
  await a.page.click('[data-testid=inl-pair-accept]');
  await h.waitSummary(a.page, { pair: true });
  await a.page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click()); // V2b (D30): accepting shows the sweep once; back to INL
  const insp = '[data-testid=inl-inspector] [data-section=linearity]';
  if (!(await a.page.evaluate((s) => document.querySelector(s)?.open ?? false, insp))) await a.page.click(`${insp} summary`);
  await a.page.selectOption('[data-testid=inl-set-line]', 'best');
  const lim = a.page.locator('[data-testid=inl-set-limit-dnl]');
  await lim.scrollIntoViewIfNeeded();
  await lim.fill('0.15');
  await lim.press('Enter');
  await lim.blur();
  const before = await untilTiles(a.page, logName, (t) => t.limits && t.dnl?.value);
  const ses = await grab(a.page, '[data-testid=inl-exp-session-save]');
  const json = JSON.parse(text(ses));
  ok(ses.name.endsWith('.inl.json') && json.kind === 'inl-dnl-session' && json.edit.stages.limits.dnl === 0.15 && json.edit.stages.linearity.line === 'best' && !/"(readings|values|data)"/.test(text(ses)), `${label}: the session file holds the settings and names, no data`, `${ses.name}, ${ses.bytes.length} B, ${json.files.length} files, ${json.edit.pairs.length} pair`);
  // The settings link of the same page.
  await a.page.click('[data-testid=inl-export-menu]');
  await a.page.click('[data-testid=inl-exp-link]');
  const lm = await untilMsg(a.page, (m) => !!m.link);
  await a.context.close();

  // A new page: the session first (it asks for its files), then the files.
  const b = await openPage(browser, base);
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  const ask = await untilMsg(b.page, (m) => m.kind === 'info' && json.files.every((f) => m.text.includes(f.name)));
  ok(ask.ok, `${label}: the session alone asks for its files`, ask.m?.text);
  await open(b.page);
  const after = await untilTiles(b.page, logName, (t) => t.limits && t.dnl?.value === before.t?.dnl?.value);
  const same = ['dnl', 'inl', 'limits', 'lsb'].every((k) => (after.t?.[k]?.text ?? null) === (before.t?.[k]?.text ?? null));
  ok(before.ok && after.ok && same, `${label}: session saved, page opened again, files and session opened: the same tiles`, `${logName}: DNL ${before.t?.dnl?.text} → ${after.t?.dnl?.text}; INL ${before.t?.inl?.text} → ${after.t?.inl?.text}; limits ${before.t?.limits?.text} → ${after.t?.limits?.text}`);
  const pair = await b.page.locator('[data-testid=inl-summary-pair]').count();
  ok(pair > 0, `${label}: the session's accepted pair is back`);
  await b.context.close();

  // The settings link: opened, then the files; the same settings.
  ok(lm.ok && lm.m.link.length < 4096 && /#inl=/.test(lm.m.link), `${label}: the settings link is under 4 kB`, lm.m && `${lm.m.link.length} characters`);
  if (lm.ok) {
    const c = await openPage(browser, base, {}, lm.m.link.slice(lm.m.link.indexOf('#')));
    const wait = await untilMsg(c.page, (m) => m.kind === 'info');
    await open(c.page);
    const lt = await untilTiles(c.page, logName, (t) => t.limits && t.dnl?.value);
    const line = await c.page.evaluate(() => document.querySelector('[data-testid=inl-chart]')?.dataset.line ?? null);
    ok(wait.ok && lt.ok && lt.t.limits.text === before.t?.limits?.text && line === 'best', `${label}: the settings link applies the line and the limits to the files opened next`, `${wait.m?.text}; limits ${lt.t?.limits?.text}; line ${line}`);
    await c.context.close();
  }
}

export async function areaExports(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  console.log('\n=== area exports');

  // The example: every table and every chart in every format.
  const ex = await openPage(browser, base);
  await ex.page.click('[data-testid=inl-start-example]');
  await waitSummary(ex.page, { logs: 2, chip: false });
  await ex.page.click('[data-testid=inl-pair-accept]');
  await waitSummary(ex.page, { pair: true, chip: false });
  await ex.page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click()); // V2b (D30): accepting shows the sweep once; back to INL
  await tablesFlow(h, ex.page, 'example', false);
  await figuresFlow(h, ex.page, 'example', true);
  ok(ex.rec.outside.length === 0 && ex.rec.errors.length === 0, 'example: no outside request, no page error', [...ex.rec.outside, ...ex.rec.errors].slice(0, 3).join(' '));
  await ex.context.close();

  await sessionFlow(h, browser, base, 'example', async (page) => {
    await page.click('[data-testid=inl-start-example]');
    await waitSummary(page, { logs: 2, chip: false });
  });

  // Malformed session and link: refused with a message.
  const m = await openPage(browser, base, {}, '#inl=bm90LWpzb24');
  const lb = await untilMsg(m.page, (q) => q.kind === 'error');
  ok(lb.ok, 'a malformed settings link is refused with a message', lb.m?.text);
  const badSession = JSON.stringify({ kind: 'inl-dnl-session', v: 1, files: [], logs: [], edit: { stages: { limits: { dnl: -1 } } } });
  await m.page.setInputFiles('[data-testid=inl-session-input]', { name: 'bad.inl.json', mimeType: 'application/json', buffer: Buffer.from(badSession) });
  const sb = await untilMsg(m.page, (q) => q.kind === 'error' && /limits\.dnl/.test(q.text));
  ok(sb.ok, 'a session with an out-of-range limit is refused, naming the field', sb.m?.text);
  await m.page.setInputFiles('[data-testid=inl-session-input]', { name: 'junk.json', mimeType: 'application/json', buffer: Buffer.from('{"kind":') });
  const sj = await untilMsg(m.page, (q) => q.kind === 'error' && /junk\.json/.test(q.text));
  ok(sj.ok, 'a session that is not JSON is refused', sj.m?.text);
  await m.context.close();

  // P6c-2: the dialog Figure for publication… (ui-figexport.mjs).
  await figExportFlow(browser, base, { ...h, flags });

  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) {
    console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: skipped`);
    return;
  }
  const files = [
    { name: 'A0.CSV', b64: readFileSync(a0p).toString('base64'), lastModified: 1_765_000_000_000 },
    { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64'), lastModified: 1_765_000_000_000 },
  ];
  const o = await openPage(browser, base);
  await dropFiles(o.page, files);
  await waitSummary(o.page, { logs: 2 });
  await o.page.click('[data-testid=inl-pair-accept]');
  await waitSummary(o.page, { pair: true });
  await o.page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click()); // V2b (D30): accepting shows the sweep once; back to INL
  await tablesFlow(h, o.page, 'owner', true);
  await figuresFlow(h, o.page, 'owner', false);
  if (flags.shots) {
    await o.page.click('[data-testid=inl-export-menu]');
    await o.page.waitForTimeout(200);
    await o.page.screenshot({ path: join(h.OUT, 'ui-exports-menu.png') });
    await o.page.keyboard.press('Escape');
  }
  ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, 'owner: no outside request, no page error', [...o.rec.outside, ...o.rec.errors].slice(0, 3).join(' '));
  await o.context.close();
  await sessionFlow(h, browser, base, 'owner', async (page) => {
    await dropFiles(page, files);
    await waitSummary(page, { logs: 2 });
  });
}
