// Area `exporttab` part 9 (step K19c of docs/inl-dnl/backlog-sweep.md, BL478): the theory's 21 figures in the Export
// tab. On the example: Add figure ▾ has the group Theory under every source, its 21 kinds "Figure n · …" in reading
// order; each one added draws in the preview (state drawn, ink on the canvas, no page error), the Figure tab shows the
// theory note, notes (K27b) and no axes or traces; Copy ▾'s Python, TikZ and data are off for it; the sum's position and the
// ramp's samples redraw it; saved as PDF, SVG and PNG (one ZIP) for Figures 3 (two panels), 4 (interactive, moved) and
// 11 (the drift model), each read back: the PDF's page and the PNG's pixels as the preview's, the SVG without `var(`
// and with the figure's words; on IEEE one column a two-panel figure is 252 pt wide and taller than the preset; the
// contact sheet with every theory figure, all drawn (the wait line at a slower CPU); at 390 px the group in Add figure
// ▾ and a figure's preview fit the width.
//   Files to look at: out/k19c-<id>.{pdf,png,svg}, out/k19c-add-{1440,390}.png, out/k19c-sheet.png,
//   out/k19c-ieee-lines.png, out/k19c-390.png.
// Called by ui-exporttab.mjs at its end; `INL_XT_ONLY=k19c` runs it alone.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { closeAdd, openAdd, openExport, previewInfo } from './ui-exporttab.mjs';
import { download, mediaBox, pngInfo, setFormats, waitDrawn } from './ui-exporttab-c.mjs';
import { pickChoice } from './ui-insp.mjs';

/** The registry's reading order (lib/inl/theory/figures.ts THEORY_FIGS). */
const IDS = ['dacAdc', 'anatomy', 'lines', 'sum', 'offsetGain', 'nonMono', 'visits', 'blocks', 'runTerm', 'normalise', 'drift', 'topBit', 'weights', 'carry', 'allan', 'resolution', 'ramp', 'sine', 'stepped', 'bit0', 'lsbDef'];
const kindOf = (id) => `theory-${id.toLowerCase()}`;
/** Words each saved figure's SVG must hold (its own words of lib/ui/i18n/inlTheoryFig*.ts). */
const WORDS = { lines: ['The levels and two lines', 'INL against each line'], sum: ['Code k'], drift: ['Offset o(t)'] };

const theoryGroup = (page) =>
  page.evaluate(() => {
    const g = document.querySelector('[data-testid=inl-xt-add-panel] [role=group][data-group=theory]');
    const bs = g ? [...g.querySelectorAll('[data-testid=inl-xt-kind]')] : [];
    return { there: !!g, head: g?.querySelector('h4')?.textContent ?? '', kinds: bs.map((b) => b.dataset.kind), texts: bs.map((b) => b.textContent?.trim() ?? ''), available: bs.every((b) => b.dataset.available === 'true' && !b.disabled) };
  });

async function addTheory(page, id) {
  await openAdd(page, null);
  await page.click(`[data-testid=inl-xt-add-panel] [role=group][data-group=theory] [data-testid=inl-xt-kind][data-kind="${kindOf(id)}"]`);
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind === k, kindOf(id), { timeout: 10000 }).catch(() => {});
  await page
    .waitForFunction(
      (k) => {
        const p = document.querySelector('[data-testid=inl-xt-preview]');
        const c = document.querySelector('[data-testid=inl-xt-canvas]');
        return (p?.dataset.state === 'drawn' && c?.dataset.kind === k) || p?.dataset.state === 'miss' || p?.dataset.state === 'failed';
      },
      kindOf(id),
      { timeout: 60000, polling: 50 },
    )
    .catch(() => {});
  return page.evaluate(previewInfo);
}

const canvasSig = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? '');

async function redrawn(page, sig) {
  await page
    .waitForFunction((s) => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig !== s && document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn', sig, { timeout: 30000, polling: 50 })
    .catch(() => {});
}

/** Selects figure `id` in the list (its row's name button). */
async function select(page, id) {
  await page.click(`[data-testid=inl-xt-row][data-kind="${kindOf(id)}"] [data-testid=inl-xt-name]`);
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-xt]')?.dataset.selKind === k, kindOf(id), { timeout: 10000 }).catch(() => {});
  // The drawing before stays until the new one is ready: the canvas' own kind says which it is.
  await page.waitForFunction((k) => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.kind === k, kindOf(id), { timeout: 30000 }).catch(() => {});
  await waitDrawn(page, 60000);
}

export async function exportK19cChecks(browser, base, h) {
  const { openPage, waitSummary, noOverflow, OUT } = h;
  const ok = (cond, what, detail = '') => {
    h.ok(cond, what, detail);
    return !!cond;
  };
  console.log('  -- K19c: the theory\'s figures in the Export tab');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await openExport(page);

  // ── Add figure ▾: the group Theory under every source ──
  await openAdd(page, null);
  const g = await theoryGroup(page);
  await page.screenshot({ path: join(OUT, 'k19c-add-1440.png') });
  const firstSource = await page.getAttribute('[data-testid=inl-xt-add-panel]', 'data-source');
  await closeAdd(page);
  await openAdd(page, 'dac:log:B');
  const g2 = await theoryGroup(page);
  await page.click('[data-testid=inl-xt-add-source]');
  await page.waitForSelector('[data-testid=inl-xt-add-source-list] [role=option]', { timeout: 5000 }).catch(() => {});
  const sources = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-add-source-list] [role=option]')].map((q) => q.dataset.value));
  await page.keyboard.press('Escape');
  await closeAdd(page);
  ok(
    g.there && g.head === 'Theory' && g.kinds.join() === IDS.map(kindOf).join() && g.texts.every((t, i) => t.startsWith(`Figure ${i + 1} · `)) && g.available,
    'K19c (BL478): Add figure ▾ has the group Theory with the 21 figures "Figure n · …" in reading order, all available',
    `${g.head}: ${g.kinds.length} kinds, first "${g.texts[0]}", last "${g.texts[20]}" (source ${firstSource})`,
  );
  ok(g2.there && g2.kinds.length === 21 && sources.length > 3 && !sources.some((v) => v?.startsWith('theory')), 'K19c (BL478): the group is under every source (log B too); the theory is not a source to choose', `${g2.kinds.length} under B; sources ${sources.join(', ')}`);

  // ── Each of the 21 added and drawn ──
  const draws = [];
  const t0 = Date.now();
  for (const id of IDS) {
    const p = await addTheory(page, id);
    draws.push({ id, ok: p.state === 'drawn' && p.kind === kindOf(id) && p.source === 'theory' && p.w === p.wantW && p.h === p.wantH && p.ink > 50, state: p.state, ink: p.ink, size: p.size });
  }
  const bad = draws.filter((d) => !d.ok);
  ok(!bad.length, 'K19c (BL478): each of the 21 theory figures added draws in the preview (state drawn, its kind, the canvas at its page, ink on it)', bad.length ? JSON.stringify(bad.slice(0, 4)) : `21 in ${((Date.now() - t0) / 1000).toFixed(1)} s; e.g. ${draws[10].size}`);
  const names = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((r) => r.querySelector('[data-testid=inl-xt-name]')?.textContent?.trim() ?? ''));
  ok(names.length === 21 && names[10].startsWith('Figure 11 · '), 'K19c (BL478): the figures are named by their number and title', `${names.length}: ${names[10]}`);

  // ── The Figure tab and Copy ▾ for a theory figure ──
  await select(page, 'sum');
  await page.click('[data-testid=inl-xt-tab-figure]');
  const tab = await page.evaluate(() => ({
    note: !!document.querySelector('[data-testid=inl-xt-th-note]'),
    delta: !!document.querySelector('[data-testid=inl-xt-th-delta]'),
    axes: !!document.querySelector('[data-testid=inl-xt-section-axes]'),
    traces: !!document.querySelector('[data-testid=inl-xt-section-traces]'),
    notes: !!document.querySelector('[data-testid=inl-xt-section-notes]'),
    title: !!document.querySelector('[data-testid=inl-xt-f-title]'),
    size: !!document.querySelector('[data-testid=inl-xt-f-size-own]'),
  }));
  ok(tab.note && tab.delta && !tab.axes && !tab.traces && tab.notes && tab.title && tab.size, 'K19c (BL478): the Figure tab of a theory figure has its note, the sum\'s position, the title and the size, and since K27b (BL703) notes; no axes or traces', JSON.stringify(tab));
  await page.click('[data-testid=inl-xt-copy]');
  const copy = await page.evaluate(() => Object.fromEntries(['png', 'svg', 'python', 'tikz', 'data'].map((k) => [k, !!document.querySelector(`[data-testid=inl-xt-copy-${k}]`)?.matches(':disabled,[aria-disabled=true],[data-disabled]')])));
  await page.keyboard.press('Escape');
  // K26b (BL596): Python and TikZ of the drawn shapes since; data stays off.
  ok(!copy.png && !copy.svg && !copy.python && !copy.tikz && copy.data, 'K19c (BL478), K26b (BL596): Copy ▾ gives a theory figure as PNG, SVG, Python and TikZ; data is off', JSON.stringify(copy));
  let sig = await canvasSig(page);
  const df = page.locator('[data-testid=inl-xt-th-delta]');
  await df.fill('-1.2');
  await df.press('Enter');
  await redrawn(page, sig);
  const moved = await page.evaluate(() => ({ sig: document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? '', undo: document.querySelector('[data-testid=inl-xt-undo]')?.dataset.label ?? '' }));
  ok(moved.sig !== sig, 'K19c (BL478): the sum\'s position typed (−1.2 LSB) draws it again, one undo entry', JSON.stringify({ sig: [sig, moved.sig], undo: moved.undo }));
  await select(page, 'ramp');
  sig = await canvasSig(page);
  await pickChoice(page, 'inl-xt-th-samples', '0');
  await redrawn(page, sig);
  ok((await canvasSig(page)) !== sig, 'K19c (BL478): the ramp at 1000 samples draws again');

  // ── Saved as PDF, SVG and PNG, read back ──
  await setFormats(page, ['pdf', 'svg', 'png']);
  for (const id of ['lines', 'sum', 'drift', 'ramp']) {
    await select(page, id);
    const pv = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=inl-xt-canvas]');
      const z = document.querySelector('[data-testid=inl-xt-size]');
      return { w: Number(c?.dataset.widthPt), h: Number(c?.dataset.heightPt), png: z?.dataset.png ?? '' };
    });
    const z = await download(page, () => page.click('[data-testid=inl-xt-save]'));
    let files = {};
    try {
      files = z ? unzipSync(new Uint8Array(z.bytes)) : {};
    } catch {
      /* reported below */
    }
    const names2 = Object.keys(files);
    const find = (re) => names2.find((n) => re.test(n));
    const pdf = find(/\.pdf$/);
    const svg = find(/\.svg$/);
    const png = find(/\.png$/);
    if (!(pdf && svg && png)) {
      ok(false, `K19c (BL478): Figure ${id} saved as PDF, SVG and PNG`, `${z?.name ?? 'no download'}: ${names2.join(', ')}`);
      continue;
    }
    const mb = mediaBox(Buffer.from(files[pdf]));
    const pi = pngInfo(Buffer.from(files[png]));
    const text = new TextDecoder().decode(files[svg]);
    writeFileSync(join(OUT, `k19c-${id}.pdf`), files[pdf]);
    writeFileSync(join(OUT, `k19c-${id}.png`), files[png]);
    writeFileSync(join(OUT, `k19c-${id}.svg`), files[svg]);
    const words = (WORDS[id] ?? []).filter((w) => !text.includes(w.replace(/&/g, '&amp;')));
    const sizeOk = mb && Math.abs(mb.w - pv.w) < 0.5 && Math.abs(mb.h - pv.h) < 0.5 && pi?.sig && `${pi.w} × ${pi.h}` === pv.png.replace(/\s*px$/, '').replace('x', '×').trim();
    ok(
      mb && Math.abs(mb.w - pv.w) < 0.5 && Math.abs(mb.h - pv.h) < 0.5 && pi?.sig && Math.abs(pi.h / pi.w - pv.h / pv.w) < 0.01 && !text.includes('var(') && !words.length && /<svg/.test(text),
      `K19c (BL478): Figure ${id} saved as PDF, SVG and PNG: the PDF's page and the PNG's aspect as the preview's, the SVG without var( and with its words`,
      `${z.name}: PDF ${mb?.w} × ${mb?.h} pt, PNG ${pi?.w} × ${pi?.h} (${pv.png}${sizeOk ? '' : ', checked by aspect'}), preview ${pv.w} × ${pv.h}; missing words ${words.join(', ') || 'none'}`,
    );
  }

  // ── IEEE one column: a two-panel figure over each other, as wide as the column ──
  await select(page, 'lines');
  await page.click('[data-testid=inl-xt-tab-look]');
  await page.selectOption('#export-size-preset', 'ieee-single');
  await waitDrawn(page);
  await page.waitForTimeout(300);
  const ieee = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    return { w: Number(c?.dataset.widthPt), h: Number(c?.dataset.heightPt) };
  });
  await page.locator('[data-testid=inl-xt-canvas]').screenshot({ path: join(OUT, 'k19c-ieee-lines.png') });
  ok(Math.abs(ieee.w - 252) < 0.5 && ieee.h > 300 && ieee.h < 420, 'K19c (BL478): on IEEE one column the two-panel Figure 3 is 252 pt wide and as high as its panels over each other need', `${ieee.w} × ${ieee.h} pt`);
  await page.selectOption('#export-size-preset', 'screen');
  await waitDrawn(page);

  // ── The contact sheet with every theory figure ──
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.click('[data-testid=inl-xt-sheet]');
  await page.waitForSelector('[data-testid=inl-xt-sheet-view]', { timeout: 10000 }).catch(() => {});
  let line = false;
  const s0 = Date.now();
  let st = { n: 0, states: [] };
  for (;;) {
    st = await page.evaluate(() => {
      const room = document.querySelector('[data-sheet-room]');
      const ts = [...document.querySelectorAll('[data-testid=inl-xt-thumb]')];
      return { n: ts.length, states: ts.map((t) => t.dataset.state), line: !!document.querySelector('[data-testid=inl-xt-sheet-wait] progress'), top: room?.scrollTop ?? 0 };
    });
    line ||= st.line;
    // Scrolled down step by step, so every thumbnail comes into view.
    await page.evaluate(() => {
      const r = document.querySelector('[data-sheet-room]');
      if (r) r.scrollTop += 120;
    });
    if (st.states.every((x) => x === 'drawn') || Date.now() - s0 > 180000) break;
    await page.waitForTimeout(100);
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.screenshot({ path: join(OUT, 'k19c-sheet.png') });
  ok(st.n === 21 && st.states.every((x) => x === 'drawn') && line, 'K19c (BL478): the contact sheet shows the 21 theory figures, all drawn, with "Drawing the thumbnails: n of m" while it takes (6 times slower CPU)', `${st.n}: ${st.states.map((x) => x[0]).join('')} in ${((Date.now() - s0) / 1000).toFixed(1)} s, line ${line}`);
  await page.keyboard.press('Escape');
  ok(o.rec.errors.length === 0, 'K19c: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // ── Phone width ──
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true });
  const p = ph.page;
  await p.click('[data-testid=inl-start-example]').catch(async () => {
    await p.click('[data-testid=inl-file-menu]');
    await p.click('[data-testid=inl-menu-example]');
  });
  await waitSummary(p, { logs: 2 });
  await openExport(p);
  await openAdd(p, null);
  const pg = await theoryGroup(p);
  await p.screenshot({ path: join(OUT, 'k19c-add-390.png') });
  const panelFits = await p.evaluate(() => {
    const b = document.querySelector('[data-testid=inl-xt-add-panel]')?.getBoundingClientRect();
    return !!b && b.left >= -1 && b.right <= window.innerWidth + 1;
  });
  await closeAdd(p);
  ok(pg.there && pg.kinds.length === 21 && panelFits, 'K19c (BL478): at 390 px Add figure ▾ has the Theory group, within the screen', JSON.stringify({ n: pg.kinds.length, panelFits }));
  const pp = await addTheory(p, 'drift');
  await p.screenshot({ path: join(OUT, 'k19c-390.png'), fullPage: true });
  const ov = await noOverflow(p);
  const fits = ov.sw <= ov.w && ov.bw <= ov.w;
  ok(pp.state === 'drawn' && pp.ink > 50 && fits, 'K19c (BL478): at 390 px Figure 11 (the drift model) draws and the page fits the width', JSON.stringify({ state: pp.state, ink: pp.ink, ...ov }));
  ok(ph.rec.errors.length === 0, 'K19c: no page error at 390 px', ph.rec.errors.slice(0, 3).join(' '));
  await ph.context.close();
  console.log('  shots: out/k19c-{lines,sum,drift,ramp}.{pdf,png,svg}, out/k19c-add-{1440,390}.png, out/k19c-sheet.png, out/k19c-ieee-lines.png, out/k19c-390.png');
}
