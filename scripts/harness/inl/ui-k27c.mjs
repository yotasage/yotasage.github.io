// K27c (docs/inl-dnl/backlog-sweep.md; BL598, BL591, BL705–BL709) on the page:
// - annotate (`k27cMarks`, BL598): on the linked-logs fixture's log D and the owner's A0/B0 (Noise), M and a click pin a
//   marker on Drift and the Auxiliary chart (a visit), Drift model (a time), Bits (a bit), Averaging (an averaging time)
//   and Noise (a code); the arrow keys step it, undo takes the step back; the chart button's figure has the same words
//   in its SVG, Python and TikZ; the session file brings them back. Saves out/k27c-mark-<chart>.png (≤ 1 000 px wide).
// - exporttab (`k27cSettling`, BL591): the settling figure of each band of the owner's A0 and of one step, next and undo, its
//   files, and the step kept by its time under a typed offset; (`k27cPooled`, BL705, BL708): Runs, Up/down and the Runs CSV
//   of the pair pooled separately, the Runs map's names in the grey palette.
// - results (`k27cTransfer`, BL707): the transfer chart with its line's name. Pictures: out/k27c-*.png.
// Called from ui.mjs by `k27cAreas`; the area `k27c` runs them alone.
import { writeFileSync } from 'node:fs';
import { chartToTab, grab, grabData, grabFigure, saveSelected, text, toAnalyser, toExport } from './ui-exports.mjs';
import { chartTab, untilOffered } from './ui-strip.mjs';
import { choiceOptions, openSection, pickChoice } from './ui-insp.mjs';

const CHART = '[data-testid=inl-chart]';

const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);
const logId = (page, name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.dataset.logId ?? null, name);
const selectLog = (page, name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.querySelector('[data-testid=inl-log-name]')?.click(), name);

const notesOf = (page) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e?.dataset.notes) return null;
    const r = e.getBoundingClientRect();
    const panels = (e.dataset.viewPanels ?? '').split(';').filter(Boolean).map((s) => {
      const [id, x, y, w, h] = s.split(',');
      return { id, x: +x, y: +y, w: +w, h: +h };
    });
    return { rect: { x: r.left, y: r.top }, panels, N: JSON.parse(e.dataset.notes), kind: e.dataset.kind, traces: e.dataset.markerTraces ?? '' };
  }, CHART);

async function until(page, pred, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const g = await notesOf(page).catch(() => null);
    if (g && pred(g)) return g;
    await page.waitForTimeout(60);
  }
  return null;
}
const marks = (g) => (g?.N.notes ?? []).filter((n) => n.kind === 'marker');

async function shot(page, file) {
  const r = await page.locator(CHART).boundingBox();
  if (r) await page.screenshot({ path: file, clip: { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(1000, r.width), height: r.height } });
}

/** One chart: a marker by M and a click, a step by the arrow keys, its undo, and its words in the three files. */
async function onChart(h, page, kind, re, { fx = 0.45, fy = 0.5, files = true } = {}) {
  const { ok, OUT, join } = h;
  if (!(await untilOffered(page, kind, true))) return ok(false, `K27c (BL598): ${kind} is offered`);
  await chartTab(page, kind);
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === k, kind, { timeout: 15000 }).catch(() => {});
  await page.locator(CHART).scrollIntoViewIfNeeded();
  await page.keyboard.press('m');
  const g = await until(page, (q) => q.kind === kind && q.panels.length > 0 && q.traces !== '', 15000);
  if (!g) return ok(false, `K27c (BL598): ${kind} has traces to pin a marker to`);
  const p = g.panels[0];
  await page.mouse.click(g.rect.x + p.x + p.w * fx, g.rect.y + p.y + p.h * fy);
  const g1 = await until(page, (q) => marks(q).length === 1);
  const m = marks(g1)[0];
  const box = g1?.N.boxes.find((b) => b.id === m?.id);
  ok(!!m && Number.isSafeInteger(m.code) && box?.rect?.w > 20, `K27c (BL598): ${kind}: M and a click pin a marker with its label`, m ? `${m.trace} key ${m.code}, label ${box?.rect?.w?.toFixed(0)} px` : JSON.stringify(g1?.N ?? null));
  if (!m) return null;
  await page.keyboard.press('v');
  // Right (or, at the end, Left) steps it along the trace; one undo entry.
  await page.locator(CHART).focus();
  if (!(await until(page, (q) => q.N.selected === m.id, 1500))) await page.keyboard.press('Tab');
  let stepped = null;
  for (const key of ['ArrowRight', 'ArrowLeft']) {
    if (stepped) break;
    await page.keyboard.press(key);
    stepped = await until(page, (q) => marks(q).some((n) => n.id === m.id && n.code !== m.code), 2000);
  }
  await page.waitForTimeout(150);
  await page.click('[data-testid=inl-undo]');
  const back = await until(page, (q) => marks(q).some((n) => n.id === m.id && n.code === m.code), 4000);
  ok(!!stepped && !!back, `K27c (BL598): ${kind}: an arrow key steps the marker to the next point and undo takes it back`, `${m.code} → ${marks(stepped)[0]?.code} → ${marks(back)[0]?.code}`);
  await page.keyboard.press('Escape');
  await page.mouse.move(5, 5);
  await page.waitForTimeout(200);
  await shot(page, join(OUT, `k27c-mark-${kind}.png`));
  if (files) {
    const fig = await chartToTab(page, 'inl-chart-export');
    const svg = text(await saveSelected(page, 'svg')).replace(/&#(\d+);/g, (_, c) => String.fromCharCode(+c));
    const py = text(await saveSelected(page, 'python'));
    const tex = text(await saveSelected(page, 'tikz'));
    writeFileSync(join(OUT, `k27c-mark-${kind}-file.png`), (await saveSelected(page, 'png')).bytes);
    await toAnalyser(page);
    const words = re.exec(svg)?.[0] ?? null;
    const head = words?.split(': ')[0] ?? '@@';
    ok(fig.notes >= 1 && !!words && py.includes(head) && tex.replace(/[{}\\$]/g, '').includes(head.replace(/[{}\\$]/g, '')), `K27c (BL598): ${kind}: the chart button's figure carries the marker; SVG, Python and TikZ word it alike`, `"${words}", py ${py.includes(head)}, tikz ${tex.includes(head)}`);
  }
  return m;
}

export async function k27cMarks(browser, base, flags, h) {
  const { ok, openPage, dropFiles, ownerDir, existsSync, readFileSync, join } = h;
  console.log('\n=== K27c: markers by visit, time, bit and averaging time (BL598)');
  const o = await openPage(browser, base, {}, '?inlFixture=drift');
  const page = o.page;
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 5, null, { timeout: 30000 });
  await idle(page);
  const T = await logId(page, 'T');
  await selectLog(page, 'D');
  await openSection(page, 'linearity');
  for (const [id, v] of [['combine', 'drift'], ['link-auxiliary', T]]) {
    if (id !== 'combine') await openSection(page, 'links');
    await page.locator(`[data-testid=inl-set-${id}]`).scrollIntoViewIfNeeded();
    await pickChoice(page, `inl-set-${id}`, v);
    await page.waitForTimeout(150);
    await idle(page);
  }
  const V = '−?[\\d.]+ [µm]?V';
  const D = await logId(page, 'D');
  await pickChoice(page, 'inl-chart-source', D).catch(() => {});
  const drift = await onChart(h, page, 'drift', new RegExp(`visit at [\\d:.]+( s)?: ${V}`));
  await onChart(h, page, 'aux', new RegExp(`visit at [\\d.]+: ${V}`));
  await onChart(h, page, 'model', new RegExp(`[\\d.]+ h: ${V}`));
  await onChart(h, page, 'bits', new RegExp(`(bit|segment) \\d+: −?[\\d.e−]+ (LSB|[µm]?V)`));
  await onChart(h, page, 'allan', new RegExp(`([\\d.]+ (ms|s|min|h)|m \\d+): ${V}`));
  // Another code: the visit is not on its chart, the marker is named under it; back on the first code it stands again.
  if (drift) {
    await chartTab(page, 'drift');
    await until(page, (q) => q.kind === 'drift' && marks(q).length === 1 && !q.N.orphans.length);
    const code0 = await page.getAttribute(CHART, 'data-drift-code');
    await page.locator('[data-testid=inl-code-next]').click({ timeout: 5000 }).catch(() => {});
    const gone = await until(page, (q) => q.N.orphans.length === 1);
    const line = await page.locator('[data-testid=inl-ann-orphans]').textContent({ timeout: 3000 }).catch(() => '');
    await page.locator('[data-testid=inl-code-prev]').click({ timeout: 5000 }).catch(() => {});
    const here = await until(page, (q) => q.N.orphans.length === 0 && q.N.boxes.length === 1);
    ok(!!gone && /visit/.test(line) && !!here, 'K27c (BL598): Drift: at another code the marker is not drawn and named, at its own it stands again', `code ${code0}, "${line}"`);
  }
  // The session file.
  const ses = await grab(page, '[data-testid=inl-menu-session-save]');
  const had = Object.entries(JSON.parse(text(ses)).plots?.notes ?? {}).filter(([, l]) => l.some((n) => n.kind === 'marker')).map(([k]) => k.split(':')[0]).sort().join(' ');
  ok(had === 'allan aux bits drift model', 'K27c (BL598): the session file holds the five markers', had);
  const b = await openPage(browser, base, {}, '?inlFixture=drift');
  await b.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 5, null, { timeout: 30000 });
  await idle(b.page);
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await b.page.waitForTimeout(500);
  await idle(b.page);
  await selectLog(b.page, 'D');
  await pickChoice(b.page, 'inl-chart-source', D).catch(() => {});
  await untilOffered(b.page, 'drift', true);
  await chartTab(b.page, 'drift');
  const again = await until(b.page, (q) => q.kind === 'drift' && marks(q).length === 1, 15000);
  ok(!!drift && marks(again)[0]?.code === drift.code, 'K27c (BL598): the session file opened again has the Drift marker on its visit', `${marks(again)[0]?.code} of ${drift?.code}`);
  ok(o.rec.errors.length + b.rec.errors.length === 0, 'K27c marks: no page error', [...o.rec.errors, ...b.rec.errors].slice(0, 3).join(' '));
  await b.context.close();
  await o.context.close();

  const a0 = join(ownerDir, 'A0.CSV');
  const b0 = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0) || !existsSync(b0)) return void console.log(`SKIP K27c Noise: ${a0} or ${b0} not found`);
  const n = await openPage(browser, base);
  await dropFiles(n.page, [a0, b0].map((f) => ({ name: f.slice(-6), b64: readFileSync(f).toString('base64') })));
  await h.waitSummary(n.page, { logs: 2 });
  await onChart(h, n.page, 'noise', new RegExp(`code \\d+: ${V}`));
  ok(n.rec.errors.length === 0, 'K27c Noise: no page error', n.rec.errors.slice(0, 3).join(' '));
  await n.context.close();
}

/** The Export tab's preview drawn anew after `sig` (its canvas' data-sig); the new one, or null. */
async function redrawn(page, sig, ms = 20000) {
  await page.waitForFunction((s) => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    const p = document.querySelector('[data-testid=inl-xt-preview]');
    return p?.dataset.state === 'drawn' && c?.dataset.sig && c.dataset.sig !== s;
  }, sig, { timeout: ms, polling: 50 }).catch(() => {});
  const now = await page.evaluate(() => (document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn' ? document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig : null) ?? null);
  return now !== sig ? now : null;
}
async function example(h, page, pair = true) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (pair && (await page.locator('[data-testid=inl-pair-accept]').count())) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await idle(page);
}
/** A figure of `kind` added from the source whose key starts with `key`. */
async function addFigure(page, key, kind) {
  await toExport(page);
  await page.click('[data-testid=inl-xt-add]');
  await page.waitForSelector('[data-testid=inl-xt-add-panel]', { timeout: 5000 });
  if (!(await page.getAttribute('[data-testid=inl-xt-add-panel]', 'data-source'))?.startsWith(key)) {
    await page.click('[data-testid=inl-xt-add-source]');
    await page.locator(`[data-testid=inl-xt-add-source-list] [role=option][data-value^="${key}"]`).first().click();
  }
  await page.waitForSelector(`[data-testid=inl-xt-add-panel][data-source^="${key}"]`, { timeout: 5000 });
  const b = page.locator(`[data-testid=inl-xt-kind][data-kind="${kind}"]`);
  const on = (await b.getAttribute('data-available', { timeout: 5000 })) === 'true';
  if (!on) {
    await page.keyboard.press('Escape');
    return null;
  }
  const sig = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? null);
  await b.click();
  return redrawn(page, sig);
}
const numbers = (csv) => csv.split(/\r?\n/).slice(1, 60).join('|');

/** BL591: the settling figure of every visit, a band of visit lengths and one step. */
export async function k27cSettling(browser, base, flags, h) {
  const { ok, openPage, dropFiles, waitSummary, ownerDir, existsSync, readFileSync, OUT, join } = h;
  console.log('\n=== K27c: the settling figure of a band or one step (BL591)');
  const files = ['A0.CSV', 'B0.CSV'].map((n) => [n, join(ownerDir ?? '', n)]);
  const owner = !!ownerDir && files.every(([, p]) => existsSync(p));
  // A save goes through the Files tab; back to the figure's settings.
  const save = async (p, fmt) => {
    const d = await saveSelected(p, fmt);
    await p.click('[data-testid=inl-xt-tab-figure]');
    return d;
  };
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  if (owner) {
    await dropFiles(page, files.map(([name, p]) => ({ name, b64: readFileSync(p).toString('base64') })));
    await waitSummary(page, { logs: 2 });
  } else await example(h, page, false);
  let sig = await addFigure(page, 'settling:', 'settling');
  await page.click('[data-testid=inl-xt-tab-figure]');
  const opts = (await choiceOptions(page, 'inl-xt-f-settling-of')).map((q) => q.value);
  ok(!!sig && opts.at(-1) === 'step' && opts.length === (owner ? 3 : opts.length), 'K27c (BL591): the settling figure has Settling of: every visit or each band, and one step', opts.join());
  const png = async (n) => writeFileSync(join(OUT, `k27c-settling-${n}.png`), (await save(page, 'png')).bytes);
  const all = numbers(text(await save(page, 'csv')));
  const start = await page.getAttribute('[data-testid=inl-xt-f-settling-of]', 'data-value');
  await png('all');
  if (owner) {
    const other = opts.find((v) => v !== 'step' && v !== start);
    await pickChoice(page, 'inl-xt-f-settling-of', other);
    sig = await redrawn(page, sig);
    const band = numbers(text(await save(page, 'csv')));
    ok(!!sig && band !== all, 'K27c (BL591): the other band of visit lengths draws its own settling, in the preview and the CSV');
    await png('band');
  }
  await pickChoice(page, 'inl-xt-f-settling-of', 'step');
  sig = await redrawn(page, sig);
  const visit = () => page.evaluate(() => +(document.querySelector('[data-testid=inl-xt-f-visit-is]')?.dataset.visit ?? -1));
  const v0 = await visit();
  const one = numbers(text(await save(page, 'csv')));
  const is = await page.textContent('[data-testid=inl-xt-f-visit-is]');
  ok(!!sig && v0 >= 0 && one !== all, 'K27c (BL591): One step draws that visit alone and says which it is', `visit ${v0 + 1}: ${is}`);
  await page.click('[data-testid=inl-xt-f-visit-next]');
  const s1 = await redrawn(page, sig);
  const v1 = await visit();
  // At once: a save sets the Files tab's formats, which are steps of their own.
  await page.click('[data-testid=inl-xt-undo]');
  const s2 = await redrawn(page, s1);
  const back = await visit();
  await page.click('[data-testid=inl-xt-redo]');
  await redrawn(page, s2);
  ok(back === v0 && (await visit()) === v1, 'K27c (BL591): undo takes the step back, redo brings it again', `${v1} → ${back} → ${await visit()}`);
  const svg = text(await save(page, 'svg'));
  const py = text(await save(page, 'python'));
  const tex = text(await save(page, 'tikz'));
  const next = numbers(text(await save(page, 'csv')));
  ok(!!s1 && v1 === v0 + 1 && next !== one && svg.includes('<svg') && /matplotlib/.test(py) && /tikzpicture/.test(tex), 'K27c (BL591): › shows the next visit; SVG, Python, TikZ and CSV are written of it', `${v0} → ${v1}`);
  await png('step');
  await page.click('[data-testid=inl-xt-f-visit-prev]');
  await redrawn(page, s1);
  ok((await visit()) === v0, 'K27c (BL591): ‹ goes back to the visit before');
  // The step is kept by its time: the session file names it, and a typed offset of an hour keeps the figure on it.
  await toAnalyser(page);
  const ses = JSON.parse(text(await grab(page, '[data-testid=inl-menu-session-save]')));
  const at = JSON.stringify(ses).match(/"atMs":([-\d.e+]+)/);
  await page.locator('[data-testid=inl-log-name]').first().click();
  const off = page.locator('[data-testid=inl-set-timeOffset]');
  await off.scrollIntoViewIfNeeded();
  await off.fill('3600');
  await off.press('Enter');
  await idle(page);
  await toExport(page);
  await page.click('[data-testid=inl-xt-tab-figure]');
  await page.waitForSelector('[data-testid=inl-xt-f-visit-is]', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  const v2 = await visit();
  const moved = numbers(text(await save(page, 'csv')));
  ok(!!at && v2 === v0 && moved === one, 'K27c (BL591): the session file keeps the step by its time; with the times shifted by an hour the figure stays on it', `at ${at?.[1]}, visit ${v2}, same numbers ${moved === one}`);
  ok(o.rec.errors.length === 0, 'K27c settling: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** BL705: Runs, Up/down and the Runs CSV of a pair pooled separately; BL708: the Runs map in a palette. */
export async function k27cPooled(browser, base, flags, h) {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== K27c: the pair pooled separately in Add figure (BL705), the Runs map in a palette (BL708)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  await example(h, page);
  await openSection(page, 'pair');
  await pickChoice(page, 'inl-set-differential', 'pooled');
  await idle(page);
  const got = {};
  for (const kind of ['runs', 'updown', 'runs-updown']) got[kind] = !!(await addFigure(page, 'dac:pair', kind));
  ok(Object.values(got).every(Boolean), 'K27c (BL705): for the pair pooled separately Add figure ▾ offers and draws Runs, Up/down and Runs over Up/down', JSON.stringify(got));
  const csv = text(await grabData(page, 'runs-csv', { source: 'dac:pair', stay: true }).catch(() => ({ bytes: Buffer.from('') })));
  ok(csv.split(/\r?\n/).length > 3, 'K27c (BL705): and its Runs CSV is saved', csv.slice(0, 120).replace(/\r?\n/g, ' ⏎ '));
  let sig = await addFigure(page, 'dac:pair', 'runs');
  const colours = async () => {
    const svg = text(await saveSelected(page, 'svg'));
    // The map's row names: the texts that end at the axis; the colour is on the group.
    return [...svg.matchAll(/<g [^>]*fill="(#[0-9a-fA-F]{6})"[^>]*>\s*<text[^>]*text-anchor="end"[^>]*>(Run \d[^<]*)</g)].map((m) => [m[2], m[1].toLowerCase()]);
  };
  const a = await colours();
  await page.click('[data-testid=inl-xt-tab-look]');
  await pickChoice(page, 'inl-xt-l-palette', 'grey');
  sig = await redrawn(page, sig);
  const b = await colours();
  const grey = (c) => c.slice(1, 3) === c.slice(3, 5) && c.slice(3, 5) === c.slice(5, 7);
  writeFileSync(join(OUT, 'k27c-runs-grey.png'), (await saveSelected(page, 'png')).bytes);
  ok(a.length > 0 && b.length === a.length && a.some((q) => !grey(q[1])) && b.every((q) => grey(q[1])), 'K27c (BL708): under Grey the names of the Runs map change with the lines', JSON.stringify({ analyser: a.slice(0, 8), grey: b.slice(0, 8), greys: b.filter((q) => grey(q[1])).length }));
  ok(o.rec.errors.length === 0, 'K27c pooled: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** BL707: the transfer chart's line name on the page. */
export async function k27cTransfer(browser, base, flags, h) {
  const { ok, openPage, OUT, join } = h;
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  await example(h, o.page);
  await chartTab(o.page, 'transfer');
  await o.page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'transfer', null, { timeout: 15000 });
  await o.page.waitForTimeout(400);
  await shot(o.page, join(OUT, 'k27c-transfer.png'));
  const svg = text(await grabFigure(o.page, 'inl-chart-export', 'svg'));
  // The name ends at the plot's right edge (the legend's does not); the levels rise to the top there.
  const words = [...svg.matchAll(/<text[^>]*? y="([\d.]+)"[^>]*text-anchor="end"[^>]*>[^<]*end-point line</g)].map((m) => +m[1]);
  const H = +(/viewBox="[\d.]+ [\d.]+ [\d.]+ ([\d.]+)"/.exec(svg)?.[1] ?? 0);
  ok(words.length === 1 && words[0] > H / 2, 'K27c (BL707): the transfer chart names its line under the rising levels, not on them', `y ${words.join()} of ${H}`);
  ok(o.rec.errors.length === 0, 'K27c transfer: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** ui.mjs' one call: each check in the area it belongs to, all of them in `k27c`. */
export async function k27cAreas(browser, base, flags, h, want, alone) {
  for (const [a, f] of [['annotate', k27cMarks], ['exporttab', k27cSettling], ['exporttab', k27cPooled], ['results', k27cTransfer]]) if (alone || want(a)) await f(browser, base, flags, h);
}
