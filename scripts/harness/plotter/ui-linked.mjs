// N3 (ux.md §7, docs/plotter/notes-N3.md): linked cursors across lanes. Area "linked": a fresh CSV of time and five
// value columns, the Stacked layout (lanes 1–3 one trace each, lane 4 two traces), A and B on. Each lane's value tags
// at A and B (the overlay's `data-lanetags`: lane|cursor|trace|value|text|x|y|w) must name every trace in its own lane
// with the value `sampleAtX` (lib/plotter/measurements.ts, run here in Node on the CSV's own numbers) gives at the
// cursor; the dock's cursor table groups the same values by lane under heads with ΔX and 1/ΔX; "Values in every lane"
// hides the tags and shows them again; the SVG export carries every tag's text; at phone width
// (390 px) the tags stay inside the plot without overlaps. "linkednb" repeats the tags and the dock in Norwegian.
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import * as measMod from '../../../lib/plotter/measurements.ts';
import { HERE, expect, section } from './lib.mjs';
import { CANVAS, closeArea, openArea, openFiles, readState, settle, waitFor, whenIdle } from './ui-lib.mjs';

const M = measMod.default ?? measMod;
const DIR = join(HERE, 'out', 'ui-downloads', 'linked');
const COLS = ['a', 'b', 'c', 'd', 'e'];
const N = 500;

/** The CSV's numbers as the page reads them (the text written), by column. */
function data() {
  const cols = { time: [] };
  for (const k of COLS) cols[k] = [];
  for (let i = 0; i < N; i++) {
    const t = i * 1e-3;
    const v = [Math.sin(i / 11), 2 * Math.cos(i / 7), 0.5 + (i / N) ** 2, 3 * Math.sin(i / 23) * Math.cos(i / 5), Math.tanh((i - 250) / 40)];
    cols.time.push(Number(t.toFixed(6)));
    COLS.forEach((k, j) => cols[k].push(Number(v[j].toFixed(6))));
  }
  const NL = String.fromCharCode(10);
  const rows = ['time,' + COLS.join(',')];
  for (let i = 0; i < N; i++) rows.push([cols.time[i], ...COLS.map((k) => cols[k][i])].join(','));
  return { cols, buffer: Buffer.from(rows.join(NL) + NL) };
}

async function laneTags(page) {
  const said = await page.locator(CANVAS).getAttribute('data-lanetags').catch(() => null);
  if (!said) return [];
  return said.split(';').map((s) => {
    const [lane, cursor, traceId, value, text, x, y, w] = s.split('|');
    return { lane: +lane, cursor, traceId, value: Number(value), text, x: +x, y: +y, w: +w };
  });
}

async function openMeasurements(page) {
  if (await page.locator('[data-testid=plotter-tab-measurements]').isVisible().catch(() => false)) await page.click('[data-testid=plotter-tab-measurements]');
  else await page.click('[data-testid=plotter-status-tab-measurements]');
  await page.waitForSelector('[data-testid=plotter-cursor-table][data-linked=true]', { timeout: 8000 });
}

const dockRows = (page) =>
  page.evaluate(() => ({
    rows: [...document.querySelectorAll('[data-testid=plotter-cursor-row]')].map((r) => ({ id: r.getAttribute('data-trace-id'), lane: Number(r.getAttribute('data-lane')), ya: Number(r.getAttribute('data-ya')), yb: Number(r.getAttribute('data-yb')), dy: Number(r.getAttribute('data-dy')) })),
    heads: [...document.querySelectorAll('[data-testid=plotter-lane-head]')].map((h) => ({ lane: Number(h.getAttribute('data-lane')), dx: Number(h.getAttribute('data-dx')), inv: Number(h.getAttribute('data-inv')), text: h.textContent.trim() })),
    toggle: document.querySelector('[data-testid=plotter-lane-values]')?.closest('label')?.textContent.trim() ?? null,
  }));

async function flow(browser, base, nb) {
  const area = nb ? 'linkednb' : 'linked';
  const { cols, buffer } = data();
  const { context, page } = await openArea(browser, base, area, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const r = await openFiles(page, [{ name: 'five-values.csv', mimeType: 'text/csv', buffer }], 30000);
    if (!r.done?.ok) throw new Error(`the CSV did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
    const s0 = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.length === COLS.length ? s : null; }, 8000, 100);
    if (!s0) throw new Error('no autosave with five traces');
    const idOf = Object.fromEntries(s0.traces.map((t) => [t.label, t.id]));
    const labelOf = Object.fromEntries(s0.traces.map((t) => [t.id, t.label]));

    // The Stacked layout: five traces in one lane split into lanes 0, 1, 2, 3, 3 (layout.ts, laneGroups.ts).
    if (s0.figure.subplotMode !== 'stacked') {
      await page.evaluate(() => document.querySelector('[data-testid=plotter-toggle-stacked]')?.click());
      if (!(await settle(page, s0, (s) => s?.figure?.subplotMode === 'stacked', 8000)).ok) throw new Error('not stacked');
    }
    const s1 = await readState(page);
    if (!s1.cursors.enabled) {
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.keyboard.press('c');
      if (!(await settle(page, s1, (s) => s?.cursors?.enabled === true, 8000)).ok) throw new Error('the cursors did not turn on');
    }
    await whenIdle(page);
    const tags = await waitFor(page, async () => { const t = await laneTags(page); return t.length >= 2 * COLS.length ? t : null; }, 8000, 100);
    const st = await readState(page);
    const { a, b } = st.cursors;
    const wantLane = { a: 0, b: 1, c: 2, d: 3, e: 3 };
    const p = [];
    let worst = 0;
    for (const k of COLS) {
      const range = Math.max(...cols[k]) - Math.min(...cols[k]);
      for (const [cur, x] of [['a', a], ['b', b]]) {
        const tg = (tags ?? []).filter((t) => t.traceId === idOf[k] && t.cursor === cur);
        if (tg.length !== 1) { p.push(`${k} at ${cur}: ${tg.length} tags`); continue; }
        const want = M.sampleAtX(Float64Array.from(cols.time), Float64Array.from(cols[k]), x);
        const off = Math.abs(tg[0].value - want) / range;
        worst = Math.max(worst, off);
        if (!(off <= 1e-9)) p.push(`${k} at ${cur}: ${tg[0].value} vs sampleAtX ${want}`);
        if (tg[0].lane !== wantLane[k]) p.push(`${k} in lane ${tg[0].lane}, not ${wantLane[k]}`);
      }
    }
    expect(`${area}: every lane shows each of its traces' values at A and B, equal to sampleAtX of the CSV's numbers`, p, `${tags?.length ?? 0} tags, worst ${worst.toExponential(1)} of the range (A ${a}, B ${b})`);

    // The dock: rows grouped by lane, the same values, ΔX and 1/ΔX in every lane's head; the toggle's words.
    await openMeasurements(page);
    const dock = await waitFor(page, async () => { const d = await dockRows(page); return d.rows.length === COLS.length ? d : null; }, 8000, 100);
    const q = [];
    for (const row of dock?.rows ?? []) {
      const k = labelOf[row.id];
      const ta = tags.find((t) => t.traceId === row.id && t.cursor === 'a');
      const tb = tags.find((t) => t.traceId === row.id && t.cursor === 'b');
      if (row.lane !== wantLane[k]) q.push(`${k}: dock lane ${row.lane}`);
      if (!ta || row.ya !== ta.value || !tb || row.yb !== tb.value) q.push(`${k}: dock ${row.ya}, ${row.yb} vs tags ${ta?.value}, ${tb?.value}`);
      if (Math.abs(row.dy - (row.yb - row.ya)) > 1e-12) q.push(`${k}: ΔY ${row.dy}`);
    }
    const heads = dock?.heads ?? [];
    if (heads.map((h) => h.lane).join(',') !== '0,1,2,3') q.push(`lane heads ${heads.map((h) => h.lane).join(',')}`);
    for (const h of heads) {
      if (Math.abs(h.dx - (b - a)) > 1e-15 || Math.abs(h.inv - 1 / Math.abs(b - a)) > 1e-9 / Math.abs(b - a)) q.push(`lane ${h.lane}: ΔX ${h.dx}, 1/ΔX ${h.inv}`);
      if (!h.text.startsWith(`${nb ? 'Felt' : 'Lane'} ${h.lane + 1} · ΔX`)) q.push(`head "${h.text}"`);
    }
    const word = nb ? 'Verdier i hvert felt' : 'Values in every lane';
    if (dock?.toggle !== word) q.push(`toggle "${dock?.toggle}"`);
    expect(`${area}: the dock's cursor table groups the traces by lane with each lane's ΔX and 1/ΔX and the tags' values`, q, heads.map((h) => h.text).join(' | '));

    // The toggle hides the tags and shows them again (cursor settings are view state, not undo entries: ux.md §4).
    const b0 = await readState(page);
    await page.click('[data-testid=plotter-lane-values]');
    const off = await settle(page, b0, (s) => s?.cursors?.laneValues === false, 8000);
    const gone = await waitFor(page, async () => (await laneTags(page)).length === 0, 4000, 100);
    const b1 = await readState(page);
    await page.click('[data-testid=plotter-lane-values]');
    const back = await settle(page, b1, (s) => s?.cursors?.laneValues !== false, 8000);
    const again = await waitFor(page, async () => (await laneTags(page)).length === tags.length, 4000, 100);
    expect(`${area}: "${word}" hides the lane tags and shows them again`, [off.ok ? '' : 'laneValues not off', gone ? '' : 'tags still drawn', back.ok ? '' : 'not on again', again ? '' : 'tags not back']);

    if (nb) return;
    // The SVG export shows every tag (the shared display list); the cursors are included in exports here.
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    await page.click('[data-testid=plotter-open-export]');
    await page.locator('[data-testid=plotter-export-modal]').waitFor({ timeout: 5000 });
    await page.click('[data-testid=export-fmt-svg]');
    const box = page.locator('label', { hasText: 'Include A/B cursors in export' }).locator('input');
    if (!(await box.isChecked())) await box.check();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-testid=export-download-btn]')]);
    const file = join(DIR, `${Date.now()}-${dl.suggestedFilename()}`);
    await dl.saveAs(file);
    const svg = readFileSync(file, 'utf8');
    const texts = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
    const missing = tags.filter((t) => !texts.includes(t.text)).map((t) => `${labelOf[t.traceId]}@${t.cursor} "${t.text}"`);
    expect(`${area}: the SVG export shows every lane tag`, missing.length ? [`missing ${missing.join(', ')}`] : [], `${tags.length} tags, ${svg.length} characters`);
    await page.keyboard.press('Escape');

    // Phone width: the tags stay inside the plot and apart in each lane at each cursor.
    await page.setViewportSize({ width: 390, height: 844 });
    await whenIdle(page);
    // The tags drawn for the wide window are still named until the plot is drawn at the new width, so wait for tags that
    // fit it; tags that never do are kept and fail the row below.
    let phone = null, cw = 0;
    await waitFor(page, async () => {
      const t = await laneTags(page);
      cw = await page.locator(CANVAS).evaluate((c) => c.getBoundingClientRect().width).catch(() => 0);
      phone = t.length > 0 ? t : null;
      return phone && t.every((g) => g.x >= -1 && g.x + g.w <= cw + 1);
    }, 8000, 100);
    const z = [];
    for (const t of phone || []) if (t.x < -1 || t.x + t.w > cw + 1) z.push(`${labelOf[t.traceId]}@${t.cursor} at ${t.x}+${t.w} of ${cw}`);
    const groups = new Map();
    for (const t of phone || []) groups.set(`${t.lane}${t.cursor}`, [...(groups.get(`${t.lane}${t.cursor}`) ?? []), t]);
    for (const [k, g] of groups) {
      const s = g.sort((u, v) => u.y - v.y);
      for (let i = 1; i < s.length; i++) if (s[i].y < s[i - 1].y + 16 - 1) z.push(`lane ${k}: overlap`);
    }
    expect(`${area}: at phone width (390 px) the lane tags stay inside the plot without overlaps`, phone ? z : ['no tags'], `${phone?.length ?? 0} tags in ${Math.round(cw)} px`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runLinked(browser, base) {
  section('linked cursors across lanes (N3)');
  await flow(browser, base, false);
}

export async function runLinkedNb(browser, base) {
  section('linked cursors across lanes (N3), Norwegian');
  await flow(browser, base, true);
}
