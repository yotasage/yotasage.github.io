// K14 (docs/inl-dnl/backlog-sweep.md; BL432, BL433, BL434), run by area `annotate` after V5b's checks
// (ui-annotate.mjs): notes written as the plotter's rich text (`V_{out}`, `\mu`) drawn rich on screen and in the Export
// tab's SVG, PNG and PDF; notes of several lines (Shift+Enter); the notes by keyboard on a focused chart (Tab steps,
// the arrow keys move as one undo entry, Enter edits, a marker steps its code); text boxes and arrows on the More ▾
// charts and the ADC charts (the marker tool off there, with its reason). Saves k14-notes-<theme>.png (≤ 1 000 px wide)
// and k14-xt-rich.png / .svg / .pdf, the exports of the rich note.
import { writeFileSync } from 'node:fs';
import { chartToTab, saveSelected, text, toAnalyser } from './ui-exports.mjs';
import { chartTab } from './ui-strip.mjs';
import { pickChoice } from './ui-insp.mjs';

const CHART = '[data-testid=inl-chart]';
const ADC = '[data-testid=inl-adc-chart]';
const RICH = 'V_{out} = 5 \\mu V';

const notesOf = (page, sel) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e?.dataset.notes) return null;
    const r = e.getBoundingClientRect();
    const panels = (e.dataset.viewPanels ?? '').split(';').filter(Boolean).map((s) => {
      const [id, x, y, w, h] = s.split(',');
      return { id, x: +x, y: +y, w: +w, h: +h };
    });
    return { rect: { x: r.left, y: r.top }, panels, N: JSON.parse(e.dataset.notes) };
  }, sel);

async function until(page, sel, pred, ms = 6000) {
  const t0 = Date.now();
  let g = null;
  while (Date.now() - t0 < ms) {
    g = await notesOf(page, sel);
    if (g && pred(g.N)) return g;
    await page.waitForTimeout(60);
  }
  return null;
}
const at = (g, fx, fy) => {
  const p = g.panels[0];
  return { x: g.rect.x + p.x + p.w * fx, y: g.rect.y + p.y + p.h * fy };
};
const boxOf = (N, id) => N.boxes.find((b) => b.id === id);
const undoLabel = (page) => page.locator('[data-testid=inl-undo]').getAttribute('title');
const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);

/** Places a text box with `s` at (fx, fy) of the chart's first panel; its id, or null. */
async function placeText(page, sel, s, fx, fy) {
  const g = await until(page, sel, () => true, 8000);
  if (!g) return null;
  const n0 = g.N.boxes.length;
  await page.keyboard.press('t');
  const c = at(g, fx, fy);
  await page.mouse.click(c.x, c.y);
  const input = page.locator('[data-testid=inl-ann-input]');
  if (!(await input.waitFor({ timeout: 3000 }).then(() => true, () => false))) return null;
  await input.fill(s);
  await input.press('Enter');
  const g2 = await until(page, sel, (N) => N.boxes.length === n0 + 1);
  return g2 ? g2.N.notes.find((n) => n.text === s)?.id ?? null : null;
}

async function placeArrow(page, sel, label) {
  const g = await until(page, sel, () => true, 8000);
  const n0 = g.N.boxes.length;
  await page.keyboard.press('a');
  const a = at(g, 0.55, 0.3);
  const b = at(g, 0.7, 0.6);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 6, a.y + ((b.y - a.y) * i) / 6);
  await page.mouse.up();
  const input = page.locator('[data-testid=inl-ann-input]');
  if (await input.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
    await input.fill(label);
    await input.press('Enter');
  }
  return !!(await until(page, sel, (N) => N.boxes.length === n0 + 1));
}

async function themed(h, browser, base, theme, query = '') {
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 } }, query);
  await o.page.evaluate((th) => localStorage.setItem('site.theme', th), theme);
  await o.page.reload({ waitUntil: 'load' });
  await o.page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  await o.page.waitForFunction((th) => document.documentElement.dataset.dsTheme === th, theme, { timeout: 10000 }).catch(() => {});
  return o;
}

/** A screenshot of the chart area at most 1 000 px wide. */
async function shot(page, sel, file) {
  const r = await page.locator(sel).boundingBox();
  if (!r) return;
  const clip = { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8), width: Math.min(1000, r.width + 16), height: r.height + 16 };
  await page.screenshot({ path: file, clip });
}

export async function areaAnnotateK14(browser, base, flags, h) {
  console.log('\n=== area annotate (K14)');
  const { ok, OUT, join } = h;
  const o = await themed(h, browser, base, 'light');
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  await idle(page);
  await chartTab(page, 'inl');

  // BL432: rich text, drawn rich and measured by its runs.
  const rid = await placeText(page, CHART, RICH, 0.15, 0.2);
  const pid = await placeText(page, CHART, 'V_out = 5 mu V', 0.15, 0.75);
  const g = await until(page, CHART, (N) => !!rid && !!pid && !!boxOf(N, rid) && !!boxOf(N, pid));
  const wr = g ? boxOf(g.N, rid).rect.w : 0;
  const wp = g ? boxOf(g.N, pid).rect.w : 0;
  ok(!!g && wr > 40 && wr < wp, 'BL432: a note typed as rich text (V_{out} = 5 \\mu V) is laid out by its runs: narrower than the typed characters drawn plain', `rich ${wr.toFixed(1)} px, plain "V_out = 5 mu V" ${wp.toFixed(1)} px`);

  // The Export tab's files of that chart draw the note rich.
  const f = await chartToTab(page, 'inl-chart-export');
  const svg = text(await saveSelected(page, 'svg'));
  const png = await saveSelected(page, 'png');
  const pdf = await saveSelected(page, 'pdf');
  await toAnalyser(page);
  writeFileSync(join(OUT, 'k14-xt-rich.svg'), svg);
  writeFileSync(join(OUT, 'k14-xt-rich.png'), png.bytes);
  writeFileSync(join(OUT, 'k14-xt-rich.pdf'), pdf.bytes);
  const runs = /V<tspan dy="[\d.]+" font-size="[\d.]+">out<\/tspan><tspan dy="-[\d.]+"> = 5 µ V<\/tspan>/.test(svg);
  ok(f.notes >= 2 && runs && !svg.includes('\\mu') && png.bytes.length > 1000 && pdf.bytes.slice(0, 5).toString() === '%PDF-',
    "BL432: the Export tab's SVG draws the rich note as the screen does (\"out\" lowered and smaller, \\mu as µ); its PNG and PDF are written from the same list", `${f.notes} notes, runs ${runs}, png ${png.bytes.length} B, pdf ${pdf.bytes.length} B`);

  // BL434: the notes by keyboard. Focus the box; Tab selects the first note, Tab the next.
  await page.focus(CHART);
  await page.keyboard.press('Tab');
  const s1 = await until(page, CHART, (N) => N.selected === rid, 3000);
  const said = await page.waitForFunction(() => document.querySelector('[data-testid=inl-ann-said]')?.textContent || null, null, { timeout: 3000 }).then((r) => r.jsonValue(), () => '');
  await page.keyboard.press('Tab');
  const s2 = await until(page, CHART, (N) => N.selected === pid, 3000);
  ok(!!s1 && !!s2 && /1 (of|av) 2/.test(said ?? ''), 'BL434: on the focused chart, Tab selects the first note and Tab the next; the live region says which and what the keys do', `said "${said}"`);
  // Arrow keys: Right held for three steps (the key's repeat, one burst) and one Shift+Down → two undo entries "move text".
  const b0 = boxOf(s2.N, pid).rect;
  for (let i = 0; i < 3; i++) await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  const mv = await until(page, CHART, (N) => Math.abs(boxOf(N, pid).rect.x - b0.x - 3) < 0.6, 3000);
  const ml = await undoLabel(page);
  await page.keyboard.press('Shift+ArrowDown');
  const mv2 = await until(page, CHART, (N) => Math.abs(boxOf(N, pid).rect.y - b0.y - 10) < 0.6, 3000);
  const pick = await page.getAttribute(CHART, 'data-pick');
  ok(!!mv && !!mv2 && /move text|flytt tekst/.test(ml ?? ''), 'BL434: the arrow keys move the selected note a pixel (Shift: 10 px), each burst one undo entry ("move text"); the chart\'s code pick is left alone', `x +${mv ? (boxOf(mv.N, pid).rect.x - b0.x).toFixed(1) : '?'}, y +${mv2 ? (boxOf(mv2.N, pid).rect.y - b0.y).toFixed(1) : '?'}, undo "${ml}", pick "${pick}"`);
  await page.click('[data-testid=inl-undo]');
  const back1 = await until(page, CHART, (N) => Math.abs(boxOf(N, pid).rect.y - b0.y) < 0.6 && Math.abs(boxOf(N, pid).rect.x - b0.x - 3) < 0.6, 3000);
  await page.click('[data-testid=inl-undo]');
  const back2 = await until(page, CHART, (N) => Math.abs(boxOf(N, pid).rect.x - b0.x) < 0.6, 3000);
  ok(!!back1 && !!back2, 'BL434: undo takes the Shift+Down move back, then the held Right (three steps) as one entry');

  // Enter edits; Shift+Enter starts a line; the box grows a line.
  const h0 = boxOf((await notesOf(page, CHART)).N, pid).rect.h;
  // The focus went to Undo: back on the box, Tab twice selects the second note again.
  await page.focus(CHART);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await until(page, CHART, (N) => N.selected === pid, 3000);
  await page.keyboard.press('Enter');
  const input = page.locator('[data-testid=inl-ann-input]');
  const opened = await input.waitFor({ timeout: 3000 }).then(() => true, () => false);
  const tag = opened ? await input.evaluate((e) => e.tagName) : '';
  if (opened) {
    await input.press('End');
    await input.press('Shift+Enter');
    await input.type('second line');
    await input.press('Enter');
  }
  const ml2 = await until(page, CHART, (N) => N.notes.find((n) => n.id === pid)?.text === 'V_out = 5 mu V\nsecond line', 3000);
  const h1 = ml2 ? boxOf(ml2.N, pid).rect.h : 0;
  ok(opened && tag === 'TEXTAREA' && !!ml2 && h1 > h0 * 1.5, 'BL434: Enter opens the editor on the selected note; Shift+Enter starts a line, Enter keeps; the box grows a line', `editor ${tag}, height ${h0.toFixed(1)} → ${h1.toFixed(1)} px`);

  // A marker steps along its codes with Left and Right.
  const gm = await until(page, CHART, () => true);
  await page.keyboard.press('m');
  const mc = at(gm, 0.5, 0.5);
  await page.mouse.click(mc.x, mc.y);
  const gk = await until(page, CHART, (N) => N.notes.some((n) => n.kind === 'marker'), 4000);
  const mk = gk?.N.notes.find((n) => n.kind === 'marker');
  await page.focus(CHART);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  const selM = await until(page, CHART, (N) => N.selected === mk?.id, 3000);
  await page.keyboard.press('ArrowRight');
  const stepped = await until(page, CHART, (N) => N.notes.find((n) => n.id === mk?.id)?.code === mk.code + 1, 3000);
  await page.keyboard.press('Shift+ArrowLeft');
  const stepped10 = await until(page, CHART, (N) => N.notes.find((n) => n.id === mk?.id)?.code === mk.code - 9, 3000);
  ok(!!mk && !!selM && !!stepped && !!stepped10, 'BL434: a selected marker steps to the next code with Right and ten codes back with Shift+Left', mk ? `code ${mk.code} → ${mk.code + 1} → ${mk.code - 9}` : 'no marker');
  // Tab past the last note leaves the box (to the note's popover).
  await page.keyboard.press('Tab');
  const left = await page.evaluate(() => document.activeElement?.closest('[data-testid=inl-chart]') === null);
  ok(left, 'BL434: Tab after the last note leaves the chart box');
  await page.keyboard.press('Escape');

  // Screenshots of the rich and two-line notes in the three themes (the light page first).
  await shot(page, CHART, join(OUT, 'k14-notes-light.png'));

  // BL433: the More ▾ charts and the ADC charts take text boxes and arrows.
  const more = [];
  for (const k of ['runs', 'updown', 'drift', 'noise', 'pair', 'logs', 'bits', 'allan', 'model', 'aux']) {
    if (!(await chartTab(page, k).catch(() => false))) continue;
    await page.waitForFunction((k) => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === k || document.querySelector('[data-testid=inl-chart]')?.dataset.kind?.startsWith(k), k, { timeout: 15000 }).catch(() => {});
    const id = await placeText(page, CHART, `${k} note`, 0.3, 0.3);
    more.push(`${k}:${id ? 'yes' : 'no'}`);
  }
  ok(more.length >= 5 && more.every((s) => s.endsWith('yes')), 'BL433: every More ▾ chart offered takes a text box (T and a click)', more.join(' '));
  await chartTab(page, 'runs');
  const arrow = await placeArrow(page, CHART, 'runs arrow');
  await page.click('[data-testid=inl-tool-notes]');
  const mBtn = page.locator('[data-testid=inl-tool-m]');
  const mOff = await mBtn.isDisabled({ timeout: 3000 }).catch(() => false);
  const mTitle = (await mBtn.getAttribute('title').catch(() => '')) ?? '';
  const tOff = await page.locator('[data-testid=inl-tool-t]').isDisabled().catch(() => true);
  await page.keyboard.press('Escape');
  const fr = await chartToTab(page, 'inl-chart-export');
  const rsvg = text(await saveSelected(page, 'svg'));
  await toAnalyser(page);
  // K25a (BL433): Runs takes code markers now (ui-k25a.mjs checks them and the reason on a chart without codes).
  ok(arrow && !tOff && !mOff && fr.kind === 'runs' && fr.notes >= 2 && rsvg.includes('runs note') && rsvg.includes('runs arrow'),
    'BL433: Runs takes an arrow too; Text and Marker are on; the chart button\'s figure carries both notes and its SVG draws them', `${fr.kind} ${fr.notes} notes; M "${mTitle}"`);
  ok(o.rec.errors.length === 0, 'annotate K14: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // The ADC chart: a text box, kept in its figure.
  const a = await h.openPage(browser, base, {}, '?inlFixture=adc');
  const ap = a.page;
  const v = await ap.waitForFunction(() => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean)[0] ?? null, null, { timeout: 60000 }).then((r) => r.jsonValue(), () => null);
  if (v) await pickChoice(ap, 'inl-chart-source', v).catch(() => {});
  await ap.waitForSelector(ADC, { timeout: 60000 }).catch(() => {});
  const aid = await placeText(ap, ADC, 'ADC R_{in} note', 0.3, 0.3);
  const fa = aid ? await chartToTab(ap, 'inl-adc-export').catch(() => null) : null;
  const asvg = fa ? text(await saveSelected(ap, 'svg')) : '';
  ok(!!aid && !!fa && fa.notes >= 1 && /R<tspan[^>]*>in<\/tspan>/.test(asvg), 'BL433: the ADC chart takes a text box (rich), and its export button\'s figure carries and draws it', fa ? `${fa.kind}, ${fa.notes} notes` : 'none');
  ok(a.rec.errors.length === 0, 'annotate K14 (ADC): no page error', a.rec.errors.slice(0, 3).join(' '));
  await a.context.close();

  // Dark and HC: the same notes from a session-less page (placed again) for the screenshots.
  for (const theme of ['dark', 'hc']) {
    const t = await themed(h, browser, base, theme);
    await t.page.click('[data-testid=inl-start-example]');
    await h.waitSummary(t.page, { logs: 2, chip: false });
    await idle(t.page);
    await chartTab(t.page, 'inl');
    await placeText(t.page, CHART, RICH, 0.15, 0.2);
    const id2 = await placeText(t.page, CHART, 'two', 0.15, 0.75);
    if (id2) {
      await t.page.focus(CHART);
      await t.page.keyboard.press('Tab');
      await t.page.keyboard.press('Tab');
      await t.page.keyboard.press('Enter');
      const inp = t.page.locator('[data-testid=inl-ann-input]');
      if (await inp.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
        await inp.press('End');
        await inp.press('Shift+Enter');
        await inp.type('x^2 lines');
        await inp.press('Enter');
      }
    }
    await t.page.waitForTimeout(300);
    await shot(t.page, CHART, join(OUT, `k14-notes-${theme}.png`));
    await t.context.close();
  }
}
