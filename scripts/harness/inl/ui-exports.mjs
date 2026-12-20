// Area `exports` of npm run ui (step L9a of docs/inl-dnl/milestones.md; E6 of milestones-7.md): the tables, figures,
// session file and settings link. E6: tables, report and script from the Export tab's Data and documents
// (`grabData`), figures from each chart's button into the Export tab and its Save ▾ (`grabFigure`, `chartToTab`,
// `saveSelected`), the session and the link from File ▾. On the example and the owner's A0.CSV and B0.CSV (read by
// exact path, skipped with a note when absent): the Codes CSV has a header and one line per code (65 for the owner's
// 64) and its largest |DNL| is the tile's; the Visits and Runs CSVs have the dock's counts per log; the levels-over-time
// CSV is read by the plotter's own reader (lib/waveforms/loaders.ts compiled here) with every row and its clock time;
// every chart tab and the Sweep (their buttons) and the settling chart (added in the tab; K18b: also Python and TikZ, and its Offsets shown field) save SVG (XML with text,
// paths and the embedded font), PNG (not blank) and PDF (%PDF with an embedded FontFile2), the INL also JPG, Python and
// TikZ; a session saved, the page opened again, the session and the files opened give the same tiles; a settings link
// opened gives the same settings on the files opened next; malformed sessions and links are refused with a message.
// E6 (`chartButtons`): every chart button opens the tab on a figure of its kind and source with the Analyser's zoom,
// looks and notes; a second press selects it and offers Replace. Called by ui.mjs with its helpers.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tab, waitBox } from './ui-compare.mjs';
import { chartTab, offered, stripKinds } from './ui-strip.mjs';
import { openSection, openTraces, pickChoice } from './ui-insp.mjs';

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

/** Clicks an item of a menu (File ▾ by default) and returns the download it starts: its name and bytes. */
export async function grab(page, item, menu = '[data-testid=inl-file-menu]', ms = 60000) {
  const dl = page.waitForEvent('download', { timeout: ms });
  if (menu) await page.click(menu);
  await page.click(item);
  const d = await dl;
  const { readFileSync } = await import('node:fs');
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
}

/** E6: File ▾'s Save session file. */
export const SESSION = '[data-testid=inl-menu-session-save]';
/** E6: File ▾'s Copy settings link (its message `inl-export-msg` carries `data-link`). */
export async function copyLink(page) {
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
}

const XT = '[data-testid=inl-export-view] [data-testid=inl-xt]';
/** E6: the Export tab opened by the toolbar's Export button (Ctrl+E), its content loaded. */
export async function toExport(page, ms = 30000) {
  if (!(await page.locator(XT).count())) await page.click('[data-testid=inl-export-open]');
  await page.waitForSelector(XT, { timeout: ms });
}
/** E6: back to the Analyser tab. */
export async function toAnalyser(page) {
  if (!(await page.locator('[data-testid=inl-export-view]').count())) return;
  await page.click('[data-testid=inl-ws-analyser]');
  await page.waitForFunction(() => !document.querySelector('[data-testid=inl-export-view]'), null, { timeout: 10000 });
}

/** A file of the Export tab's Data and documents (E5c's rows, DataRows.tsx: `inl-xt-data-row` with `data-kind`, its
 *  own source `inl-xt-data-source` and Save `inl-xt-data-save`; `<kind>-tsv`, e.g. `codes-csv-tsv`, the row's TSV
 *  `inl-xt-data-save-tsv`), of the row's first source unless `source` (`<kind>:<id>`, or `*` for every log) is given;
 *  back to the Analyser after. */
export async function grabData(page, kind, { source = null, ms = 60000, stay = false } = {}) {
  await toExport(page);
  const tsv = kind.endsWith('-tsv');
  const row = `[data-testid=inl-xt-data-row][data-kind="${tsv ? kind.slice(0, -4) : kind}"]`;
  await page.waitForSelector(row, { timeout: ms });
  if (source && (await page.locator(`${row} [data-testid=inl-xt-data-source]`).count()) && (await page.getAttribute(row, 'data-pick')) !== source) {
    await page.click(`${row} [data-testid=inl-xt-data-source]`);
    await page.click(`[data-testid=inl-xt-data-source-list] [role=option][data-value="${source}"]`);
    await page.waitForFunction(([r, v]) => document.querySelector(r)?.dataset.pick === v, [row, source], { timeout: 5000 });
  }
  const btn = `${row} [data-testid=inl-xt-data-save${tsv ? '-tsv' : ''}]:not([disabled])`;
  await page.locator(btn).waitFor({ timeout: ms });
  const d = await grab(page, btn, null, ms);
  if (!stay) await toAnalyser(page);
  return d;
}

/** The selected figure of the Export tab as its root tells (E6's `data-sel-*`). */
export const selFigure = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('[data-testid=inl-xt]');
    if (!r) return null;
    const j = (v) => (v === undefined ? null : JSON.parse(v));
    const d = r.dataset;
    return { figures: +d.figures, kind: d.selKind ?? null, source: d.selSource ?? null, code: d.selCode ?? null, view: j(d.selView), looks: j(d.selLooks), notes: d.selNotes === undefined ? null : +d.selNotes, legend: j(d.selLegend), replace: !!document.querySelector('[data-testid=inl-xt-replace]') };
  });

/** The preview's state: `drawn` once its canvas shows the selected figure's kind and source with no preview job
 *  running, else `miss`, `failed`, `drawing` or `none`. Its `data-state` is not waited for: after a drawing it turns
 *  to "drawing" and stays (a page fault reported in E6), so the canvas and the status line's wait tell instead. */
const previewState = () => {
  const p = document.querySelector('[data-testid=inl-xt-preview]');
  const c = document.querySelector('[data-testid=inl-xt-canvas]');
  const r = document.querySelector('[data-testid=inl-xt]');
  const w = document.querySelector('[data-testid=inl-wait]');
  const st = p?.dataset.state ?? 'none';
  if (st === 'miss' || st === 'failed') return st;
  const job = !!w && w.dataset.kind === 'preview';
  const same = !!c && !!r && c.width > 1 && c.dataset.kind === r.dataset.selKind && c.dataset.source === r.dataset.selSource;
  return same && !job && st !== 'none' ? 'drawn' : st;
};

/** Waits for the tab's preview to be drawn (or to say why not); its state. */
async function drawnPreview(page, ms) {
  await page.waitForTimeout(150);
  await page.waitForFunction(`(${previewState})() !== 'drawing' && (${previewState})() !== 'none'`, null, { timeout: ms, polling: 50 }).catch(() => {});
  return page.evaluate(previewState);
}

/** Whether the preview's `data-state` stays "drawing" with no preview job running (E6's page fault), and its text. */
export const stuckDrawing = (page) =>
  page.evaluate(() => {
    const p = document.querySelector('[data-testid=inl-xt-preview]');
    const w = document.querySelector('[data-testid=inl-wait]');
    return { state: p?.dataset.state ?? 'none', job: !!w && w.dataset.kind === 'preview', text: document.querySelector('[data-testid=inl-xt-drawing]')?.textContent ?? null };
  });

/** E6: presses a chart's export button (`inl-chart-export`, `inl-sweep-export`, `inl-adc-export`) and waits for the
 *  Export tab, its selected figure and its drawn preview. A like figure already in the list is selected and the note
 *  offers Replace; with `replace` (default) it is pressed, so the figure takes the Analyser's view as it is now.
 *  Returns the selected figure (`selFigure`), `twin` when a like figure was selected, and the preview's state. */
export async function chartToTab(page, button = 'inl-chart-export', { replace = true, ms = 60000 } = {}) {
  await page.click(`[data-testid=${button}]`);
  await page.waitForSelector(XT, { timeout: ms });
  // The tab takes the ask in an effect after its first render: let it settle.
  await page.waitForTimeout(300);
  let state = await drawnPreview(page, ms);
  const before = await selFigure(page);
  const twin = before.replace;
  if (twin && replace) {
    await page.click('[data-testid=inl-xt-replace]');
    await page.waitForTimeout(500);
    state = await drawnPreview(page, ms);
  }
  return { ...(await selFigure(page)), twin, state };
}

const FORMATS = ['pdf', 'svg', 'png', 'jpg', 'python', 'tikz', 'csv'];
/** E5c's Files tab: exactly `fmt` among the formats (it first, so one stays checked). */
async function onlyFormat(page, fmt) {
  const panel = '[data-testid=inl-xt-files-panel]';
  if (!(await page.locator(panel).count())) await page.click('[data-testid=inl-xt-tab-files]');
  await page.waitForSelector(panel, { timeout: 10000 });
  if ((await page.getAttribute(panel, 'data-formats')) === fmt) return;
  for (const on of [true, false])
    for (const id of FORMATS) {
      if ((id === fmt) !== on) continue;
      const box = page.locator(`[data-testid=inl-xt-x-fmt-${id}]`);
      if ((await box.isChecked()) !== on) await box.click();
    }
  await page.waitForFunction(([q, want]) => document.querySelector(q)?.dataset.formats === want, [panel, fmt], { timeout: 5000 });
}

/** The Export tab's selected figure saved in `fmt` (pdf, svg, png, jpg, python, tikz, csv): E5c's Files tab set to
 *  that format alone, then Save (one format downloads the file itself). */
export async function saveSelected(page, fmt, ms = 60000) {
  await drawnPreview(page, ms);
  await onlyFormat(page, fmt);
  return grab(page, '[data-testid=inl-xt-save]:not([disabled])', null, ms);
}

/** E6: the chart shown in a format: its export button, the Export tab (Replace pressed when a like figure is there),
 *  Save ▾ in `fmt`, then back to the Analyser. The download: its name and bytes. */
export async function grabFigure(page, button = 'inl-chart-export', fmt = 'svg', { replace = true, ms = 60000, stay = false } = {}) {
  await chartToTab(page, button, { replace, ms });
  const d = await saveSelected(page, fmt, ms);
  if (!stay) await toAnalyser(page);
  return d;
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
    const white = fmt === 'jpg' ? px[0] >= 250 && px[1] >= 250 : px[0] === 255 && px[1] === 255;
    return { ok: share > 0.005 && white, what: `${bmp.width}×${bmp.height}, ink ${(share * 100).toFixed(1)} %` };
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
  const codes = await grabData(page, 'codes-csv', { stay: true, source: srcId ? `dac:${srcId}` : null });
  const L = csvLines(codes);
  const head = cells(L[0]);
  const di = head.indexOf('DNL (LSB)');
  const maxCsv = Math.max(...L.slice(1).map((l) => Math.abs(+cells(l)[di] || 0)));
  const tile = Math.abs(+(t.t?.dnl?.value ?? NaN));
  ok(codes.name === `${names[0]}_codes.csv` && (!owner || L.length === 65) && head[0] === 'Code' && /\(V\)/.test(head[1]), `${label}: the Codes CSV of ${names[0]} has a header with units and one line per code`, `${codes.name}: ${L.length} lines, ${head.length} columns`);
  ok(Math.abs(maxCsv - tile) < 1e-12, `${label}: the Codes CSV's largest |DNL| is the tile's, at full precision`, `${maxCsv} against ${tile}`);
  const tsv = await grabData(page, 'codes-csv-tsv', { stay: true });
  ok(tsv.name.endsWith('.tsv') && csvLines(tsv)[0].split('\t').length === head.length, `${label}: the Codes TSV has the same columns`, tsv.name);

  // Visits and runs: the dock's counts per log.
  const vis = await grabData(page, 'visits-csv', { stay: true });
  const runs = await grabData(page, 'runs-csv');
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
  const lv = await grabData(page, 'levels-csv');
  const R = plotterReader(join, ROOT);
  const ds = R.parseWaveformText(text(lv), lv.name);
  const rows = csvLines(lv).length - 1;
  const firstT = cells(csvLines(lv)[1])[0];
  const clockOk = owner ? ds.timeOrigin !== undefined && Math.abs(ds.timeOrigin * 1000 - Date.parse(firstT)) < 1 : true;
  ok(ds.x.length === rows && ds.channels.length >= names.length && clockOk, `${label}: the levels-over-time CSV opens in the plotter's reader with every row${owner ? ' and its clock time' : ''}`, `${rows} rows → ${ds.x.length} points; columns ${ds.channels.map((c) => c.name).join(', ')}; first ${firstT}`);
}

/** The text of a Python or TikZ figure file, checked for its kind. */
function codeOk(fmt, d) {
  const t = text(d);
  if (fmt === 'python') return { ok: /\.py$/.test(d.name) && /import matplotlib/.test(t) && /savefig|show\(/.test(t), what: `${d.name}: ${t.length} chars` };
  return { ok: /\.tex$/.test(d.name) && /\\begin\{tikzpicture\}/.test(t) && /\\end\{tikzpicture\}/.test(t), what: `${d.name}: ${t.length} chars` };
}

/** E6: the selected figure of the Export tab saved in each format and checked; the results. */
async function saveEach(h, page, label, fmts) {
  const res = [];
  for (const fmt of fmts) {
    const d = await saveSelected(page, fmt);
    const r = fmt === 'python' || fmt === 'tikz' ? codeOk(fmt, d) : await figureOk(page, fmt, d);
    writeFileSync(h.join(h.OUT, `exports-${label}-${d.name}`), d.bytes);
    res.push({ fmt, name: d.name, ...r });
  }
  return res;
}

/** E6: every chart through its export button into the Export tab, then Save ▾ in each format; the Sweep through its
 *  button, the settling chart added in the tab (Add figure ▾). */
async function figuresFlow(h, page, label, all) {
  const { ok } = h;
  await page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();
  const kinds = all ? KINDS : ['inl'];
  const FMT = all ? ['svg', 'png', 'pdf'] : ['pdf'];
  for (const k of kinds) {
    if (!(await offered(page, k))) {
      console.log(`NOTE ${label}: no ${k} tab`);
      continue;
    }
    await tab(page, k);
    await waitBox(page, (c) => c.kind === k);
    const f = await chartToTab(page, 'inl-chart-export');
    const res = await saveEach(h, page, label, all && k === 'inl' ? [...FMT, 'jpg', 'python', 'tikz'] : FMT);
    await toAnalyser(page);
    ok(f.state === 'drawn' && res.every((r) => r.ok), `${label}: the ${k} chart, through its button and the Export tab's Save ▾, saves ${res.map((r) => r.fmt.toUpperCase()).join(', ')}`, `${f.kind} ${f.state}; ` + res.map((r) => `${r.name}: ${r.what}`).join('; '));
  }
  // The Sweep: its own button.
  if (await chartTab(page, 'sweep')) {
    await page.waitForTimeout(600);
    const f = await chartToTab(page, 'inl-sweep-export');
    const res = await saveEach(h, page, label, FMT);
    await toAnalyser(page);
    ok(f.kind === 'sweep' && f.state === 'drawn' && res.every((r) => r.ok), `${label}: the overview (Sweep), through its button and Save ▾, saves ${res.map((r) => r.fmt.toUpperCase()).join(', ')}`, `${f.kind} ${f.state}; ` + res.map((r) => `${r.name}: ${r.what}`).join('; '));
    await chartTab(page, 'inl');
  } else ok(false, `${label}: the Sweep tab is there`);
  if (!all) return;
  // The settling chart: no chart button of its own; added in the tab from its source.
  await toExport(page);
  await page.click('[data-testid=inl-xt-add]');
  await page.waitForSelector('[data-testid=inl-xt-add-panel]', { timeout: 5000 });
  await page.click('[data-testid=inl-xt-add-source]');
  const key = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-add-source-list] [role=option]')].map((o) => o.dataset.value).find((v) => v?.startsWith('settling:')) ?? null);
  if (!key) {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await toAnalyser(page);
    ok(false, `${label}: a settling source is in Add figure ▾`);
    return;
  }
  await page.click(`[data-testid=inl-xt-add-source-list] [role=option][data-value="${key}"]`);
  await page.waitForSelector(`[data-testid=inl-xt-add-panel][data-source="${key}"]`, { timeout: 5000 });
  await page.click('[data-testid=inl-xt-kind][data-kind="settling"]');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind === 'settling', null, { timeout: 10000 }).catch(() => {});
  // K18b (BL489): the settling chart is written in every figure format; Copy ▾ offers its image, SVG, Python, TikZ and data.
  const items = await page.evaluate(async () => {
    document.querySelector('[data-testid=inl-xt-copy]')?.click();
    await new Promise((r) => setTimeout(r, 200));
    const ids = [...document.querySelectorAll('[data-testid=inl-xt-copy-pop] [role=menuitem]')].filter((e) => !e.disabled && e.getAttribute('aria-disabled') !== 'true').map((e) => e.dataset.testid.slice(12));
    document.querySelector('[data-testid=inl-xt-copy]')?.click();
    return ids;
  });
  const res = await saveEach(h, page, label, [...FMT, 'python', 'tikz']);
  ok(res.every((r) => r.ok) && items.join(',') === 'png,svg,python,tikz,data', `${label}: the settling chart, added in the Export tab, saves ${res.map((r) => r.fmt.toUpperCase()).join(', ')} and Copy ▾ offers every copy`, `Copy ▾: ${items.join(',')}; ` + res.map((r) => `${r.name}: ${r.what}`).join('; '));
  // K18b (BL497): its Offsets shown field reaches the preview and the Python file's x limits.
  const code = async () => {
    await page.click('[data-testid=inl-xt-mode]');
    await page.click('[data-testid=inl-xt-mode-python]');
    await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-code]')?.dataset.state === 'text', null, { timeout: 20000 }).catch(() => {});
    const text = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-code-text]')?.textContent ?? '');
    await page.click('[data-testid=inl-xt-mode]');
    await page.click('[data-testid=inl-xt-mode-figure]');
    return /set_xlim\(([^,]+), ([^)]+)\)/.exec(text)?.slice(1).map(Number) ?? null;
  };
  const before = await code();
  const sig0 = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig);
  await page.click('[data-testid=inl-xt-tab-figure]');
  const field = page.locator('input[data-testid=inl-xt-f-offsets]');
  await field.waitFor({ timeout: 10000 }).catch(() => {});
  await field.fill('6');
  await field.press('Enter');
  await page.waitForFunction((s) => { const c = document.querySelector('[data-testid=inl-xt-canvas]'); return c?.dataset.sig && c.dataset.sig !== s; }, sig0, { timeout: 10000 }).catch(() => {});
  const after = await code();
  ok(!!before && !!after && after[0] === -0.5 && after[1] === 6.5 && before[1] !== 6.5, `${label}: the settling chart's Offsets shown (6) sets its x range in the preview and the Python file`, `x limits ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
  await toAnalyser(page);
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
  await openSection(a.page, 'linearity');
  await pickChoice(a.page, 'inl-set-line', 'best');
  const lim = a.page.locator('[data-testid=inl-set-limit-dnl]');
  await lim.scrollIntoViewIfNeeded();
  await lim.fill('0.15');
  await lim.press('Enter');
  await lim.blur();
  const before = await untilTiles(a.page, logName, (t) => t.limits && t.dnl?.value);
  const ses = await grab(a.page, SESSION);
  const json = JSON.parse(text(ses));
  ok(ses.name.endsWith('.inl.json') && json.kind === 'inl-dnl-session' && json.edit.stages.limits.dnl === 0.15 && json.edit.stages.linearity.line === 'best' && !/"(readings|values|data)"/.test(text(ses)), `${label}: the session file holds the settings and names, no data`, `${ses.name}, ${ses.bytes.length} B, ${json.files.length} files, ${json.edit.pairs.length} pair`);
  // The settings link of the same page.
  await copyLink(a.page);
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

const MAGENTA = '#ff00ff';
const sourceNow = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-chart-source]')?.value ?? null);
/** The main (else first) panel's x domain as the chart box last drew it (`data-view-panels`). */
const xDomain = (page, sel) =>
  page.evaluate((sel) => {
    let e = document.querySelector(sel);
    if (e && !e.dataset.viewPanels && e.parentElement?.dataset.viewPanels) e = e.parentElement;
    const ps = (e?.dataset.viewPanels ?? '').split(';').filter(Boolean).map((q) => {
      const [id, , , , , x0, x1] = q.split(',');
      return { id, x0: +x0, x1: +x1 };
    });
    return ps.find((p) => p.id === 'main') ?? ps[0] ?? null;
  }, sel);

/** E6 (D84, D93): every chart button opens the Export tab on a figure of the chart shown (kind and source); on INL the
 *  figure has the Analyser's zoom, a trace colour and a note; a second press selects it (no twin) and offers Replace,
 *  which takes the Analyser's view as it is then. The example's strip tabs and Sweep, then the ADC fixture's two kinds. */
async function chartButtons(h, browser, base) {
  const { ok, openPage, waitSummary } = h;
  const CH = '[data-testid=inl-chart]';
  const o = await openPage(browser, base);
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  await page.click('[data-testid=inl-pair-accept]');
  await waitSummary(page, { pair: true, chip: false });
  await chartTab(page, 'inl');
  await waitBox(page, (c) => c.kind === 'inl');
  await page.locator(CH).scrollIntoViewIfNeeded();

  // INL: zoomed (Ctrl+wheel), the INL trace in magenta (Traces tab → Inspector), a text note.
  const bx = await page.locator(CH).boundingBox();
  const d0 = await xDomain(page, CH);
  await page.mouse.move(bx.x + bx.width * 0.45, bx.y + bx.height * 0.5);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -360);
  await page.keyboard.up('Control');
  await page.waitForFunction(({ sel, x0 }) => {
    const e = document.querySelector(sel);
    return !!e && !(e.dataset.viewPanels ?? '').includes(String(x0));
  }, { sel: CH, x0: d0?.x0 }, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(800);
  await openTraces(page);
  await page.click('[data-testid="inl-trace-props-inl"]');
  await page.click('[data-testid=inl-trace-inspector] [data-testid=inl-look-colour]', { timeout: 8000 });
  await page.locator('[data-testid=inl-trace-inspector] [role=dialog] input[type=text]').fill(MAGENTA);
  await page.keyboard.press('Escape');
  await page.click('[data-testid=inl-tool-notes]');
  await page.click('[data-testid=inl-tool-t]');
  await page.mouse.click(bx.x + bx.width * 0.3, bx.y + bx.height * 0.35);
  const input = page.locator('[data-testid=inl-ann-input]');
  const wrote = await input.waitFor({ timeout: 3000 }).then(() => true, () => false);
  if (wrote) {
    await input.fill('E6 note');
    await input.press('Enter');
  }
  await page.waitForTimeout(600);
  const dz = await xDomain(page, CH);
  const src = await sourceNow(page);
  const f = await chartToTab(page, 'inl-chart-export');
  const fx = f.view?.main?.x ?? Object.values(f.view ?? {})[0]?.x ?? null;
  const close = (a, b) => Math.abs(a - b) <= Math.abs(dz.x1 - dz.x0) * 1e-6;
  const zoomOk = !!dz && !!d0 && dz.x1 - dz.x0 < (d0.x1 - d0.x0) * 0.95 && !!fx && close(fx[0], dz.x0) && close(fx[1], dz.x1);
  ok(f.kind === 'inl' && f.source === src && !f.twin && f.state === 'drawn', 'E6: the INL chart button opens the Export tab on a new INL figure of the Analyser\'s source, drawn', JSON.stringify({ kind: f.kind, source: f.source, src, twin: f.twin, state: f.state }));
  ok(zoomOk, 'E6: the figure has the Analyser\'s zoom (its x domain the chart\'s)', `chart ${dz?.x0}…${dz?.x1} (fit ${d0?.x0}…${d0?.x1}); figure ${JSON.stringify(f.view)}`);
  ok(f.looks?.inl?.colour?.toLowerCase() === MAGENTA, 'E6: the figure has the trace looks (the INL line in magenta)', JSON.stringify(f.looks));
  ok(wrote && f.notes >= 1, 'E6: the figure carries the chart\'s notes', `wrote ${wrote}, notes ${f.notes}`);
  await page.waitForTimeout(1500);
  const sd = await stuckDrawing(page);
  ok(sd.state === 'drawn' && sd.text === null, 'E6: the preview, once drawn and idle, says so (data-state drawn, no "Drawing…" left on it)', JSON.stringify(sd));
  const n1 = f.figures;
  await toAnalyser(page);
  // A second press: the like figure selected, no twin, Replace offered; Replace takes the view as it is now (fitted).
  await page.click('[data-testid=inl-fit]');
  await page.waitForTimeout(600);
  const g = await chartToTab(page, 'inl-chart-export', { replace: false });
  ok(g.twin && g.replace && g.figures === n1 && g.kind === 'inl' && g.source === src, 'E6: a second press selects the INL figure already in the list (no twin) and offers "Replace with the Analyser\'s view"', JSON.stringify({ twin: g.twin, replace: g.replace, figures: `${n1} → ${g.figures}`, kind: g.kind }));
  const zoomedBefore = JSON.stringify(g.view);
  await page.click('[data-testid=inl-xt-replace]');
  await page.waitForTimeout(500);
  const r = await selFigure(page);
  const fitted = !r.view?.main?.x;
  ok(fitted && zoomedBefore !== JSON.stringify(r.view) && r.figures === n1 && r.looks?.inl?.colour?.toLowerCase() === MAGENTA, 'E6: Replace copies the Analyser\'s view now (fitted) into the same figure, keeping its looks', `${zoomedBefore} → ${JSON.stringify(r.view)}, ${r.figures} figures`);
  await toAnalyser(page);

  // Every strip tab and the Sweep: a figure of that kind and source.
  const bad = [];
  const seen = [];
  for (const k of await stripKinds(page)) {
    if (!(await chartTab(page, k))) continue;
    const b = await waitBox(page, (c) => c.kind === k, 15000);
    if (!b.ok) {
      bad.push(`${k}: chart not shown`);
      continue;
    }
    const s0 = await sourceNow(page);
    const q = await chartToTab(page, 'inl-chart-export', { replace: false });
    seen.push(k);
    if (q.kind !== k || q.source !== s0 || q.state !== 'drawn') bad.push(`${k}: ${q.kind} of ${q.source} (${s0}) ${q.state}`);
    await toAnalyser(page);
  }
  if (await chartTab(page, 'sweep')) {
    await page.waitForTimeout(600);
    const q = await chartToTab(page, 'inl-sweep-export', { replace: false });
    seen.push('sweep');
    if (q.kind !== 'sweep' || !q.source || q.state !== 'drawn') bad.push(`sweep: ${q.kind} of ${q.source} ${q.state}`);
    await toAnalyser(page);
  } else bad.push('sweep: no tab');
  ok(bad.length === 0 && seen.length >= 5, `E6: the chart button on every chart of the example (${seen.join(', ')}) opens the tab on a figure of that kind and source`, bad.join('; '));
  ok(o.rec.errors.length === 0, 'E6: the chart buttons without a page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // The ADC fixture: the box's two kinds.
  const a = await openPage(browser, base, {}, '?inlFixture=adc');
  const ap = a.page;
  await ap.waitForSelector('[data-testid=inl-chart-source] option[data-adc]', { state: 'attached', timeout: 90000 });
  const adcId = await ap.evaluate(() => document.querySelector('[data-testid=inl-chart-source] option[data-adc]').value);
  await ap.selectOption('[data-testid=inl-chart-source]', adcId);
  const abad = [];
  for (const kind of ['hist', 'trans']) {
    const t = ap.locator(`[data-testid=inl-charts][data-adc] [data-testid=inl-adc-tab-${kind}]`);
    if (!(await t.waitFor({ timeout: 90000 }).then(() => true, () => false))) {
      abad.push(`${kind}: no tab`);
      continue;
    }
    await t.click();
    await ap.waitForFunction((kind) => document.querySelector('[data-testid=inl-adc-chart]')?.dataset.kind === kind && document.querySelector('[data-testid=inl-adc-export]')?.disabled === false, kind, { timeout: 90000 }).catch(() => {});
    await ap.waitForTimeout(300);
    const q = await chartToTab(ap, 'inl-adc-export', { replace: false });
    if (q.kind !== `adc-${kind}` || q.source !== adcId || q.state !== 'drawn') abad.push(`${kind}: ${q.kind} of ${q.source} (${adcId}) ${q.state}`);
    await toAnalyser(ap);
  }
  ok(abad.length === 0, 'E6: the ADC box\'s button opens the tab on a code histogram and a transition levels figure of the ADC log shown', abad.join('; '));
  ok(a.rec.errors.length === 0, 'E6: the ADC chart buttons without a page error', a.rec.errors.slice(0, 3).join(' '));
  await a.context.close();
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

  // E6: the chart buttons open the Export tab on the chart shown, with its view, looks and notes.
  await chartButtons(h, browser, base);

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
    await toExport(o.page);
    await o.page.waitForTimeout(300);
    await o.page.screenshot({ path: join(h.OUT, 'ui-exports-tab.png') });
    await toAnalyser(o.page);
  }
  ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, 'owner: no outside request, no page error', [...o.rec.outside, ...o.rec.errors].slice(0, 3).join(' '));
  await o.context.close();
  await sessionFlow(h, browser, base, 'owner', async (page) => {
    await dropFiles(page, files);
    await waitSummary(page, { logs: 2 });
  });
}
