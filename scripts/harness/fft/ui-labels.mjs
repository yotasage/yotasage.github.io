// Area `labels` of `npm run ui` (U8c-2, docs/fft/notes-U8c-2.md, D42): the callouts the visitor moves. On `tone-harm`
// (DFT, f0 at bin 2011, H3 at 6033, the spur at 5000), with the plot's `data-labels` ("id|x|y|w|h|m;…", m 1 when moved):
// - markers: H3's callout dragged by (−60, −40) lands there within 1 px, the only one marked moved, one undo entry
//   "Move label H3" (Undo and Redo); the others keep clear of it; a click on a callout neither pins nor selects; a drag
//   past the plot stays 4 px inside; Escape mid-drag leaves no entry; a reload and a new record keep it; the settings
//   link holds no callouts; a double click on it puts it back (one entry) while a double click elsewhere still fits;
//   Show ▾ "Reset label places" (shown only while one is moved, one entry); the Markers tab's ↺; a pinned marker's moved
//   callout goes with its removal and Undo brings both back; a hostile session's callouts are dropped and named;
// - export: the SVG and PDF draw the moved caption at the stored offset from its pin with a solid leader, the TikZ and
//   matplotlib files dash the automatic leaders only;
// - cursors: a press on cursor A's line over a callout drags the cursor, not the callout;
// - hover: the hand (`data-label='1'`) over a callout, none beside it;
// - touch (a touch screen at desktop size): one finger drags a callout (its first touch, while the touch part loads),
//   a long press on a callout places no cursor A, a double tap puts it back, two fingers still pinch (the first on a
//   callout: the second takes over from its drag). A finger holds a callout until it leaves the 10 px slop, so a tap
//   there is still the readout's.
import { inflateSync } from 'node:zlib';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { check, closeArea, guard, idle, openArea, openMenu, pick, plot, shell, stored, waitFor } from './ui-lib.mjs';
import { dockTab, download, openWav, pins, undoTitle } from './ui-markers.mjs';
import { wavFixture } from './fixtures/wav.mjs';
import { HARM } from './fixtures/families.mjs';

const A = 'labels';
const VIEW = { width: 1440, height: 900 };
const CANVAS = '[data-testid=fft-plot] canvas';
const SESSION = 'ys.fft.session.v1';
const CLIP = [() => {
  window.__copied = '';
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } });
}, null];

/** The callouts on the plot (canvas px) by id, and the canvas's page box. */
const labels = (page) => page.evaluate((sel) => {
  const d = document.querySelector('[data-testid=fft-plot]');
  const c = document.querySelector(sel);
  const b = c?.getBoundingClientRect();
  const out = {};
  for (const s of (d?.dataset.labels ?? '').split(';').filter(Boolean)) {
    const [id, x, y, w, h, m] = s.split('|');
    out[id] = { x: Number(x), y: Number(y), w: Number(w), h: Number(h), m: m === '1' };
  }
  return { at: out, box: b ? { x: b.left, y: b.top } : { x: 0, y: 0 }, area: (d?.dataset.area ?? '').split(',').map(Number), hand: c?.dataset.label ?? '' };
}, CANVAS);
const untilL = async (page, pred, ms = 5000) => (await waitFor(page, async () => { const l = await labels(page); return pred(l) ? l : null; }, ms)) || (await labels(page));
const centre = (l, id) => ({ x: l.box.x + l.at[id].x + l.at[id].w / 2, y: l.box.y + l.at[id].y + l.at[id].h / 2 });
const fmt = (b) => (b ? `(${b.x}, ${b.y}) ${b.w}×${b.h}${b.m ? ' moved' : ''}` : 'none');
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const storedLabels = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}')?.doc?.labels ?? null, SESSION);
const flushSave = (page) => page.evaluate(() => window.dispatchEvent(new Event('pagehide')));

async function mouseDrag(page, from, to, { steps = 8, escape = false } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps });
  await page.mouse.move(to.x, to.y, { steps });
  if (escape) await page.keyboard.press('Escape');
  await page.mouse.up();
}

/** A point of the plot area (fractions) under no callout, in page px. */
function free(l, fx = 0.5, fy = 0.15) {
  const [ax, ay, aw, ah] = l.area;
  for (let i = 0; i < 40; i++) {
    const x = ax + aw * ((fx + i * 0.07) % 0.9 + 0.05);
    const y = ay + ah * fy;
    if (!Object.values(l.at).some((b) => x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6)) return { x: l.box.x + x, y: l.box.y + y };
  }
  return { x: l.box.x + ax + aw / 2, y: l.box.y + ay + 4 };
}

async function start(page) {
  await openWav(page, 'tone-harm');
  await pick(page, 'fft-est', 'dft');
  await idle(page, 30_000, (d) => d.estimator === 'dft');
  await page.waitForTimeout(300);
}

const num = '(-?[\\d.]+(?:e-?\\d+)?)';

/** The SVG's caption starting "<name> (" and its leader: the pin, the caption's x and y, whether the leader is dashed. */
function svgCaption(svg, name) {
  const lines = svg.split(/(?=<)/);
  const at = lines.findIndex((l) => new RegExp(`^<text [^>]*>${name} \\(`).test(l));
  if (at < 0) return null;
  const tx = Number(new RegExp(`x="${num}"`).exec(lines[at])?.[1]);
  const ty = Number(new RegExp(`y="${num}"`).exec(lines[at])?.[1]);
  const paths = lines.slice(0, at).filter((l) => l.startsWith('<path'));
  const leader = paths[paths.length - 2] ?? '';
  const pin = new RegExp(`d="M\\s*${num}[ ,]${num}`).exec(leader);
  return { tx, ty, px: Number(pin?.[1]), py: Number(pin?.[2]), dashed: leader.includes('stroke-dasharray') };
}

/** The PDF's caption "<name> (": its text matrix's x and y and the leader's start (the segment before the box's). */
function pdfCaption(bytes, name) {
  const s = bytes.toString('latin1');
  for (const m of s.matchAll(/stream\r?\n/g)) {
    const startAt = m.index + m[0].length;
    const end = s.indexOf('endstream', startAt);
    if (end < 0) continue;
    let body;
    try { body = inflateSync(bytes.subarray(startAt, end)).toString('latin1'); } catch { continue; }
    for (const t of body.matchAll(/<([0-9A-Fa-f\s]*)>\s*Tj/g)) {
      const hex = t[1].replace(/\s+/g, '');
      let str = '';
      for (let i = 0; i + 1 < hex.length; i += 2) str += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      if (!str.startsWith(`${name} (`)) continue;
      const before = body.slice(0, t.index);
      const tm = [...before.matchAll(new RegExp(`${num} ${num} Tm`, 'g'))].pop();
      // The leader: the last stroked two-point path before the caption (`x y m x y l S`; the box after it is filled).
      const tx = Number(tm?.[1]);
      const ty = Number(tm?.[2]);
      const leader = [...before.matchAll(new RegExp(`${num}\\s+${num}\\s+m\\s+${num}\\s+${num}\\s+l\\s+S`, 'g'))].pop();
      return { tx, ty, px: Number(leader?.[1]), py: Number(leader?.[2]) };
    }
  }
  return null;
}

/** The mouse rows: drag, undo, clamp, click, Escape, reload, a new record, the link, double click, resets, a pin. */
async function mouse(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored('site.theme', 'light'), CLIP], downloads: true });
  let saved = null;
  try {
    await start(page);
    const sh = await shell(page);
    const df = Number(sh.df);
    let l0 = await labels(page);
    const h3 = l0.at.H3;
    const names = Object.keys(l0.at).join(', ');
    check(A, 'markers: the plot lists its callouts (data-labels), none moved', !!h3 && !!l0.at.f0 && Object.values(l0.at).every((b) => !b.m), names);
    if (!h3) return;

    // hover: the hand over a callout, none beside it.
    const c0 = centre(l0, 'H3');
    await page.mouse.move(c0.x, c0.y);
    const over = await untilL(page, (l) => l.hand === '1', 2000);
    const f = free(l0);
    await page.mouse.move(f.x, f.y);
    const beside = await untilL(page, (l) => l.hand === '', 2000);
    check(A, 'hover: the hand (data-label 1) over a callout, none beside it', over.hand === '1' && beside.hand === '', `over "${over.hand}", beside "${beside.hand}"`);

    // A click on a callout: no pin, no selection, no entry.
    const t0 = await undoTitle(page);
    await page.mouse.click(c0.x, c0.y);
    await page.waitForTimeout(300);
    const pc = await pins(page);
    check(A, 'markers: a click on a callout neither pins nor selects, and adds no undo entry', pc.list.length === 0 && pc.selected === '' && (await undoTitle(page)) === t0, `pins ${pc.ids || 'none'}, selected "${pc.selected}", undo "${await undoTitle(page)}"`);

    // 1. Drag H3 by (−60, −40).
    await mouseDrag(page, c0, { x: c0.x - 60, y: c0.y - 40 });
    let l1 = await untilL(page, (l) => l.at.H3?.m);
    const t1 = await undoTitle(page);
    const d1 = [l1.at.H3.x - h3.x, l1.at.H3.y - h3.y];
    check(A, 'markers: H3\'s callout dragged by (−60, −40) lands there within 1 px, one undo entry "Move label H3"',
      Math.abs(d1[0] + 60) <= 1 && Math.abs(d1[1] + 40) <= 1 && t1 === 'Undo Move label H3', `moved by (${d1.map((v) => v.toFixed(1)).join(', ')}); undo "${t1}"`);
    const others = Object.entries(l1.at).filter(([id]) => id !== 'H3');
    check(A, 'markers: only the moved callout is marked moved (its leader solid, the others dashed)', l1.at.H3.m && others.every(([, b]) => !b.m), others.map(([id, b]) => `${id}${b.m ? ' moved' : ''}`).join(', '));
    const hits = others.filter(([, b]) => overlap(b, l1.at.H3)).map(([id]) => id);
    check(A, 'markers: the automatic callouts keep clear of the moved one', hits.length === 0, `overlapping ${hits.join(', ') || 'none'}; H3 ${fmt(l1.at.H3)}`);
    const pd = await pins(page);
    check(A, 'markers: the drag pinned nothing', pd.list.length === 0, pd.ids || 'none');

    // Undo and Redo.
    await page.locator('[data-testid=fft-undo]').click();
    const lu = await untilL(page, (l) => l.at.H3 && !l.at.H3.m);
    await page.locator('[data-testid=fft-redo]').click();
    const lr = await untilL(page, (l) => l.at.H3?.m);
    check(A, 'markers: Undo puts H3 back in its automatic place, Redo moves it again',
      !lu.at.H3.m && Math.abs(lu.at.H3.x - h3.x) <= 1 && Math.abs(lu.at.H3.y - h3.y) <= 1 && lr.at.H3.m && Math.abs(lr.at.H3.x - l1.at.H3.x) <= 1 && Math.abs(lr.at.H3.y - l1.at.H3.y) <= 1,
      `undone ${fmt(lu.at.H3)}, redone ${fmt(lr.at.H3)}`);

    // Escape mid-drag: no entry, the place unchanged.
    const tEsc = await undoTitle(page);
    const cEsc = centre(lr, 'H3');
    await mouseDrag(page, cEsc, { x: cEsc.x + 80, y: cEsc.y + 50 }, { escape: true });
    await page.waitForTimeout(300);
    const le = await labels(page);
    check(A, 'markers: Escape mid-drag leaves no entry and the callout where it was', (await undoTitle(page)) === tEsc && Math.abs(le.at.H3.x - lr.at.H3.x) <= 0.5 && Math.abs(le.at.H3.y - lr.at.H3.y) <= 0.5 && le.hand !== 'drag',
      `undo "${await undoTitle(page)}"; H3 ${fmt(le.at.H3)}; hand "${le.hand}"`);

    // The clamp: far past the plot's upper right, then undone.
    await mouseDrag(page, cEsc, { x: cEsc.x + 3000, y: cEsc.y - 3000 }, { steps: 4 });
    const lc = await untilL(page, (l) => Math.abs(l.at.H3.x - lr.at.H3.x) > 2);
    const [ax, ay, aw] = lc.area;
    const b = lc.at.H3;
    check(A, 'markers: a drag past the plot\'s edge keeps the callout 4 px inside it', Math.abs(b.x + b.w - (ax + aw - 4)) <= 1 && Math.abs(b.y - (ay + 4)) <= 1, `H3 ${fmt(b)}; area ${lc.area.join(', ')}`);
    await page.locator('[data-testid=fft-undo]').click();
    await untilL(page, (l) => Math.abs(l.at.H3.x - lr.at.H3.x) <= 1);

    // export: SVG, PDF, TikZ and matplotlib of the moved H3.
    await flushSave(page);
    const off = (await storedLabels(page))?.spectrum?.H3;
    await guard(A, 'export: the moved callout in the files', async () => {
      const svg = (await download(page, 'SVG')).bytes.toString('utf8');
      const sc = svgCaption(svg, 'H3');
      const h2 = svgCaption(svg, 'H2') ?? svgCaption(svg, 'f0');
      check(A, 'export: the SVG draws H3\'s caption at the stored offset from its pin (within 1 unit), its leader solid, an automatic one dashed',
        !!off && !!sc && Math.abs(sc.tx - 6 - sc.px - off[0]) <= 1 && Math.abs(sc.ty - 10 - sc.py - off[1]) <= 1 && !sc.dashed && !!h2?.dashed,
        `offset ${off?.join(', ')}; caption (${sc?.tx}, ${sc?.ty}), pin (${sc?.px}, ${sc?.py}), dashed ${sc?.dashed}; other dashed ${h2?.dashed}`);
      const pc2 = pdfCaption((await download(page, 'Vector PDF')).bytes, 'H3');
      check(A, 'export: the PDF draws H3\'s caption at the stored offset from its pin (x within 1 unit, y inside the box)',
        !!off && !!pc2 && Math.abs(pc2.tx - 6 - pc2.px - off[0]) <= 1 && pc2.ty - pc2.py - off[1] >= 0 && pc2.ty - pc2.py - off[1] <= 20,
        `offset ${off?.join(', ')}; text at (${pc2?.tx}, ${pc2?.ty}), pin (${pc2?.px}, ${pc2?.py})`);
      const tex = (await download(page, 'TikZ (.tex)')).bytes.toString('utf8');
      const draws = [...tex.matchAll(/\\draw\[([^\]]*)\] \(axis cs:[^)]*\) -- \(mk(\d+)\);/g)];
      const solid = draws.filter((d) => !d[1].includes('dash pattern=on'));
      check(A, 'export: the TikZ file dashes every leader but the moved one', draws.length >= 2 && solid.length === 1, `${draws.length} leaders, ${solid.length} solid`);
      const zip = unzipSync(new Uint8Array((await download(page, 'Matplotlib (.zip)')).bytes));
      const py = strFromU8(zip[Object.keys(zip).find((k) => k.endsWith('.py'))]);
      const notes = py.split('\n').filter((x) => x.includes('.annotate(') && x.includes('arrowstyle="-"'));
      const h3n = notes.filter((x) => x.includes('"H3" + " ('));
      check(A, 'export: the matplotlib script dashes the automatic leaders (ls=(0, (3, 2))) and not the moved one',
        h3n.length === 1 && !h3n[0].includes('ls=(0, (3, 2))') && notes.filter((x) => x.includes('ls=(0, (3, 2))')).length === draws.length - 1,
        `${notes.length} notes, ${notes.filter((x) => x.includes('ls=(0, (3, 2))')).length} dashed, H3's ${h3n.length}`);
    });

    // The settings link holds no callouts.
    await page.getByRole('button', { name: 'Copy settings link' }).first().click();
    const link = await waitFor(page, () => page.evaluate(() => window.__copied || null), 4000);
    let linkDoc = null;
    try { linkDoc = JSON.parse(Buffer.from(String(link).split('#s=')[1] ?? '', 'base64url').toString('utf8')); } catch { /* reported below */ }
    check(A, 'markers: the settings link holds no callouts', !!linkDoc && !JSON.stringify(linkDoc).includes('"labels"') && !JSON.stringify(linkDoc).includes('H3'), linkDoc ? Object.keys(linkDoc).join(', ') : `no link (${String(link).slice(0, 60)})`);

    // A reload keeps it.
    await flushSave(page);
    saved = await page.evaluate((k) => localStorage.getItem(k), SESSION);
    const preload = await labels(page);
    await page.reload();
    await idle(page, 60_000, (d) => d.estimator === 'dft');
    const lrl = await untilL(page, (l) => l.at.H3?.m, 15_000);
    const offAfter = (await storedLabels(page))?.spectrum?.H3;
    const sameArea = lrl.area.join() === preload.area.join();
    check(A, 'markers: a reload keeps the moved callout (the stored offset, and the box when the plot keeps its size)',
      lrl.at.H3?.m && JSON.stringify(offAfter) === JSON.stringify(off) && (!sameArea || (Math.abs(lrl.at.H3.x - preload.at.H3.x) <= 1 && Math.abs(lrl.at.H3.y - preload.at.H3.y) <= 1)),
      `H3 ${fmt(preload.at.H3)} → ${fmt(lrl.at.H3)}; offset ${off?.join(', ')} → ${offAfter?.join(', ')}; area ${preload.area.join(',')} → ${lrl.area.join(',')}`);

    // A new record (the same tone under another name) keeps it.
    const w = wavFixture('tone-harm');
    const dir = mkdtempSync(join(tmpdir(), 'fft-labels-'));
    const other = join(dir, 'tone-harm-again.wav');
    copyFileSync(w.file, other);
    await page.locator('input[type=file]').first().setInputFiles(other);
    await idle(page, 120_000, (d) => d.result.includes('again'));
    await page.waitForTimeout(800);
    const ln = await untilL(page, (l) => l.at.H3?.m, 8000);
    check(A, 'markers: a new record keeps H3\'s moved callout', ln.at.H3?.m && Math.abs(ln.at.H3.x - l1.at.H3.x) <= 1 && Math.abs(ln.at.H3.y - l1.at.H3.y) <= 1, `H3 ${fmt(ln.at.H3)}`);

    // Double click: on the moved callout it goes back (one entry); elsewhere it still fits.
    const cd = centre(ln, 'H3');
    await page.mouse.dblclick(cd.x, cd.y);
    const ld = await untilL(page, (l) => l.at.H3 && !l.at.H3.m);
    const td = await undoTitle(page);
    await page.locator('[data-testid=fft-view-tone]').click();
    const zoomed = await waitFor(page, async () => (await plot(page)).zoomed === '1', 4000);
    const lz = await labels(page);
    const fz = free(lz, 0.3, 0.1);
    await page.mouse.dblclick(fz.x, fz.y);
    const fitted = await waitFor(page, async () => (await plot(page)).zoomed === '0', 4000);
    check(A, 'markers: a double click on a moved callout puts it back as one entry "Reset label H3"; elsewhere it still fits',
      !ld.at.H3.m && Math.abs(ld.at.H3.x - h3.x) <= 1 && td === 'Undo Reset label H3' && !!zoomed && !!fitted, `H3 ${fmt(ld.at.H3)}; undo "${td}"; zoomed ${!!zoomed}, fitted ${!!fitted}`);

    // Show ▾ "Reset label places": shown only while one is moved; one entry.
    await openMenu(page, 'fft-show-menu');
    const before = await page.locator('[data-testid=fft-labels-reset]').count();
    await page.keyboard.press('Escape');
    let l2 = await labels(page);
    let c2 = centre(l2, 'H3');
    await mouseDrag(page, c2, { x: c2.x - 50, y: c2.y - 30 });
    l2 = await untilL(page, (l) => l.at.H3?.m);
    await openMenu(page, 'fft-show-menu');
    const shown = await page.locator('[data-testid=fft-labels-reset]').count();
    if (shown) await page.locator('[data-testid=fft-labels-reset]').click();
    const ls = await untilL(page, (l) => l.at.H3 && !l.at.H3.m);
    const ts = await undoTitle(page);
    await openMenu(page, 'fft-show-menu');
    const after = await page.locator('[data-testid=fft-labels-reset]').count();
    await page.keyboard.press('Escape');
    check(A, 'markers: Show ▾ "Reset label places" shows only while a callout is moved and puts them back as one entry',
      before === 0 && shown === 1 && after === 0 && !ls.at.H3.m && ts === 'Undo Reset label places', `before ${before}, moved ${shown}, after ${after}; H3 ${fmt(ls.at.H3)}; undo "${ts}"`);

    // The Markers tab's ↺.
    c2 = centre(ls, 'H3');
    await mouseDrag(page, c2, { x: c2.x - 50, y: c2.y - 30 });
    await untilL(page, (l) => l.at.H3?.m);
    await dockTab(page, 'markers');
    const btn = page.locator('[data-testid=fft-marker-label-reset-H3]');
    await btn.waitFor({ timeout: 8000 }).catch(() => {});
    const had = await btn.count();
    const others0 = await page.locator('[data-testid^=fft-marker-label-reset-]').count();
    if (had) await btn.click();
    const lt = await untilL(page, (l) => l.at.H3 && !l.at.H3.m);
    const tt = await undoTitle(page);
    check(A, 'markers: the Markers tab\'s ↺ on H3\'s row (only on moved rows) puts its callout back as one entry',
      had === 1 && others0 === 1 && !lt.at.H3.m && tt === 'Undo Reset label H3' && (await btn.count()) === 0, `↺ ${had} (${others0} in all); H3 ${fmt(lt.at.H3)}; undo "${tt}"`);

    // A pinned marker's moved callout goes with its removal; Undo brings both back.
    const g = await plot(page);
    const [px, , pw] = g.area.split(',').map(Number);
    const [x0, x1] = g.xdomain.split(',').map(Number);
    const lp = await labels(page);
    const spurX = lp.box.x + px + ((HARM.spurBin * df - x0) / (x1 - x0)) * pw;
    await page.mouse.move(spurX + 2, lp.box.y + lp.area[1] + lp.area[3] * 0.6);
    await page.waitForTimeout(150);
    await page.keyboard.press('m');
    const pinL = await untilL(page, (l) => Object.keys(l.at).some((id) => id.startsWith('pin-')));
    const pid = Object.keys(pinL.at).find((id) => id.startsWith('pin-'));
    if (!pid) {
      check(A, 'markers: a pinned marker\'s moved callout goes with its removal and Undo brings both back', false, `no pinned callout: ${Object.keys(pinL.at).join(', ')}`);
    } else {
      const cp = centre(pinL, pid);
      await mouseDrag(page, cp, { x: cp.x + 40, y: cp.y - 60 });
      const lm = await untilL(page, (l) => l.at[pid]?.m);
      await page.locator(`[data-testid=fft-marker-remove-${pid.slice(4)}]`).click();
      const lx = await untilL(page, (l) => !l.at[pid]);
      await flushSave(page);
      const st = await storedLabels(page);
      const tr = await undoTitle(page);
      await page.locator('[data-testid=fft-undo]').click();
      const lb = await untilL(page, (l) => l.at[pid]?.m);
      check(A, 'markers: a pinned marker\'s moved callout goes with its removal (one entry) and Undo brings both back',
        !!lm.at[pid]?.m && !lx.at[pid] && !JSON.stringify(st ?? {}).includes(pid) && /^Undo Remove marker/.test(tr) && !!lb.at[pid]?.m && Math.abs(lb.at[pid].x - lm.at[pid].x) <= 1,
        `moved ${fmt(lm.at[pid])}; removed ${!lx.at[pid]}, stored ${JSON.stringify(st)}; undo "${tr}"; back ${fmt(lb.at[pid])}`);
    }

    // cursors: a press on cursor A's line over a callout drags the cursor, not the callout.
    await guard(A, 'cursors: the cursor line over a callout', async () => {
      const la = await labels(page);
      const fa = free(la, 0.62, 0.5);
      await page.mouse.move(fa.x, fa.y);
      await page.waitForTimeout(150);
      await page.keyboard.press('c');
      const cur = await waitFor(page, () => page.evaluate(() => { const o = document.querySelector('[data-testid=fft-cursors]'); return o && o.dataset.a !== '' && Number.isFinite(Number(o.dataset.pa)) ? { a: o.dataset.a, pa: Number(o.dataset.pa) } : null; }), 4000);
      if (!cur) { check(A, 'cursors: a press on cursor A\'s line over a callout drags the cursor, not the callout', false, 'cursor A was not placed'); return; }
      // f0's callout moved so its box spans A's line.
      const lf = await labels(page);
      const cf = centre(lf, 'f0');
      const target = { x: lf.box.x + cur.pa, y: lf.box.y + lf.area[1] + lf.area[3] * 0.45 };
      await mouseDrag(page, cf, target);
      const lo = await untilL(page, (l) => l.at.f0?.m);
      const fb = lo.at.f0;
      const spans = cur.pa > fb.x + 2 && cur.pa < fb.x + fb.w - 2;
      const press = { x: lo.box.x + cur.pa, y: lo.box.y + fb.y + fb.h / 2 };
      await mouseDrag(page, press, { x: press.x + 60, y: press.y });
      const moved = await waitFor(page, () => page.evaluate((a0) => { const o = document.querySelector('[data-testid=fft-cursors]'); return o && o.dataset.a !== a0 ? o.dataset.a : null; }, cur.a), 4000);
      const l3 = await labels(page);
      check(A, 'cursors: a press on cursor A\'s line over a callout drags the cursor, not the callout',
        spans && !!moved && Math.abs(l3.at.f0.x - fb.x) <= 0.5 && Math.abs(l3.at.f0.y - fb.y) <= 0.5,
        `A at ${cur.pa.toFixed(1)} px (${cur.a} → ${moved}); f0 ${fmt(fb)} spans it ${spans}; after ${fmt(l3.at.f0)}`);
    });
  } finally {
    await closeArea(A, context, page);
  }
  return saved;
}

/** A session whose callouts are hostile: dropped and named, a good one kept. */
async function hostile(browser, base, saved) {
  if (!saved) {
    check(A, 'markers: a hostile session\'s callouts are dropped and named, a good one kept', false, 'no session was saved by the first flow');
    return;
  }
  const rec = JSON.parse(saved);
  const many = Object.fromEntries(Array.from({ length: 10_000 }, (_, i) => [`H${i % 1000}x${i}`, [1, 1]]));
  rec.doc.labels = { spectrum: { H2: [-50, -30], H3: [1e9, 0], H4: ['x', 1], H5: null }, intnoise: many, bogus: { f0: [1, 1] } };
  // `__proto__` as a tab and as an id, written into the text; NaN is not JSON: a saved NaN reads as null ([null, 1]).
  const text = JSON.stringify(rec).replace('"labels":{', '"labels":{"__proto__":{"f0":[1,1]},').replace('"spectrum":{', '"spectrum":{"__proto__":[5,5],"f0":[null,1],');
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored(SESSION, text)] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  try {
    const l = await untilL(page, (x) => x.at.H2, 60_000);
    const note = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-session-note]')?.textContent || null), 8000);
    const moved = Object.entries(l.at).filter(([, b]) => b.m).map(([id]) => id);
    const polluted = await page.evaluate(() => ({}).f0 !== undefined || Object.prototype.hasOwnProperty.call(Object.prototype, 'f0'));
    check(A, 'markers: a hostile session (__proto__, 1e9, NaN, a bad tab, 10 000 ids) loads with its bad callouts dropped and named, the good one kept',
      moved.join() === 'H2' && /labels/.test(note ?? '') && !polluted && errors.length === 0, `moved ${moved.join(', ') || 'none'}; note "${(note ?? '').slice(0, 160)}"; errors ${errors.join('; ') || 'none'}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** Real touches (CDP) at page coordinates. */
async function toucher(page, context) {
  const cdp = await context.newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
  return {
    start: (pts) => send('touchStart', pts),
    move: (pts) => send('touchMove', pts),
    end: () => send('touchEnd', []),
    close: () => cdp.detach().catch(() => {}),
  };
}

/** touch: one finger drags (the first touch, while the touch part loads), a long press places no A, a double tap, a pinch. */
async function touch(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, device: { hasTouch: true } });
  const T = await toucher(page, context);
  try {
    await start(page);
    const l0 = await labels(page);
    if (!l0.at.H3) { check(A, 'touch: one finger drags a callout', false, 'no H3 callout'); return; }
    const c0 = centre(l0, 'H3');
    await T.start([c0]);
    for (let i = 1; i <= 10; i++) {
      await T.move([{ x: c0.x - 5 * i, y: c0.y - 3 * i }]);
      await page.waitForTimeout(16);
    }
    await T.end();
    const l1 = await untilL(page, (l) => l.at.H3?.m);
    const d = [l1.at.H3.x - l0.at.H3.x, l1.at.H3.y - l0.at.H3.y];
    const waits = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-kind=touch]')), 6000);
    check(A, 'touch: one finger (the first touch, while the touch part loads) drags a callout by (−50, −30) within 1.5 px, one entry',
      Math.abs(d[0] + 50) <= 1.5 && Math.abs(d[1] + 30) <= 1.5 && (await undoTitle(page)) === 'Undo Move label H3' && !!waits, `moved by (${d.map((v) => v.toFixed(1)).join(', ')}); undo "${await undoTitle(page)}"; touch wait gone ${!!waits}`);

    // A long press on a callout places no cursor A and moves nothing.
    const t1 = await undoTitle(page);
    const c1 = centre(l1, 'H3');
    await T.start([c1]);
    await page.waitForTimeout(800);
    await T.end();
    await page.waitForTimeout(300);
    const a = await page.evaluate(() => document.querySelector('[data-testid=fft-cursors]')?.dataset.a ?? '');
    const l2 = await labels(page);
    check(A, 'touch: a long press on a callout places no cursor A and adds no entry', a === '' && (await undoTitle(page)) === t1 && Math.abs(l2.at.H3.x - l1.at.H3.x) <= 0.5,
      `A "${a}"; undo "${await undoTitle(page)}"; H3 ${fmt(l2.at.H3)}`);

    // A double tap on the moved callout puts it back.
    for (let i = 0; i < 2; i++) {
      await T.start([c1]);
      await page.waitForTimeout(40);
      await T.end();
      await page.waitForTimeout(90);
    }
    const l3 = await untilL(page, (l) => l.at.H3 && !l.at.H3.m);
    check(A, 'touch: a double tap on a moved callout puts it back as one entry', !l3.at.H3.m && (await undoTitle(page)) === 'Undo Reset label H3', `H3 ${fmt(l3.at.H3)}; undo "${await undoTitle(page)}"`);

    // Two fingers still pinch, the first one on a callout (the second takes over from its drag).
    const before = await plot(page);
    const mid = centre(l3, 'H3');
    const from = [{ x: mid.x - 40, y: mid.y }, { x: mid.x + 40, y: mid.y }];
    const to = [{ x: mid.x - 160, y: mid.y }, { x: mid.x + 160, y: mid.y }];
    await T.start(from);
    for (let i = 1; i <= 10; i++) {
      await T.move(from.map((p, k) => ({ x: p.x + ((to[k].x - p.x) * i) / 10, y: p.y })));
      await page.waitForTimeout(16);
    }
    await T.end();
    const after = await waitFor(page, async () => { const p = await plot(page); return p.xlim !== before.xlim && p.zoomed === '1' ? p : null; }, 4000);
    const l4 = await labels(page);
    check(A, 'touch: two fingers still pinch with the first on a callout (the X axis zooms in, no callout moved)', !!after && Object.values(l4.at).every((b) => !b.m),
      `xlim ${before.xlim} → ${after?.xlim ?? 'unchanged'}; moved ${Object.entries(l4.at).filter(([, b]) => b.m).map(([id]) => id).join(', ') || 'none'}`);
  } finally {
    await T.close();
    await closeArea(A, context, page);
  }
}

export async function runLabels(browser, base) {
  const saved = await mouse(browser, base);
  await hostile(browser, base, saved);
  await touch(browser, base);
}
