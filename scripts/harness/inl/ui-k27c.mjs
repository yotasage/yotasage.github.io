// K27c (docs/inl-dnl/backlog-sweep.md; BL598, BL591, BL705–BL709) on the page:
// - annotate (`k27cMarks`, BL598): on the linked-logs fixture's log D and the owner's A0/B0 (Noise), M and a click pin a
//   marker on Drift and the Auxiliary chart (a visit), Drift model (a time), Bits (a bit), Averaging (an averaging time)
//   and Noise (a code); the arrow keys step it, undo takes the step back; the chart button's figure has the same words
//   in its SVG, Python and TikZ; the session file brings them back. Saves out/k27c-mark-<chart>.png (≤ 1 000 px wide).
// Called from ui.mjs by `k27cAreas`; the area `k27c` runs them alone.
import { writeFileSync } from 'node:fs';
import { chartToTab, grab, saveSelected, text, toAnalyser } from './ui-exports.mjs';
import { chartTab, untilOffered } from './ui-strip.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';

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

/** ui.mjs' one call: each check in the area it belongs to, all of them in `k27c`. */
export async function k27cAreas(browser, base, flags, h, want, alone) {
  for (const [a, f] of [['annotate', k27cMarks]]) if (alone || want(a)) await f(browser, base, flags, h);
}
