// F1 (docs/plotter/notes-F1.md): two leftovers fixed. Areas "specscale" and "eyelanes".
// - specscale: a 2 kHz sine (16-bit WAV, 48 kS/s, opened from memory) in Spectrogram mode, the frequency axis set to log
//   in Inspector › Figure › Mode: the figure keeps `yLeftScale` linear and `spectrogram.freqScale` log, the drawn lane is log; "Back to the
//   time plot" gives a linear time plot (the shown frame's Y range takes the sine's negative half); entering Spectrogram
//   mode again shows the log frequency axis again; Ctrl+Z goes back to the linear time plot.
// - eyelanes: two square waves in Eye mode (a: 20 µs, 0–1 V; b: 8 µs, 0.5–2.5 V), a lane each side by side: the pointer
//   in lane b gives an X badge with lane b's own time (not lane a's) under lane b and a Y badge with lane b's own value;
//   Shift+H there makes an H cursor in lane b at its own value, dragged within lane b it stays there with lane b's value;
//   Ctrl+Shift+wheel over lane b zooms lane b's Y only.
import { expect, guard, note, section } from './lib.mjs';
import { trapezoid } from './ui-edges.mjs';
import { CANVAS, choose, closeArea, frames, openArea, openFiles, readState, settle, showFigure, valueOf, waitFor, whenIdle } from './ui-lib.mjs';

const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const domains = (page) => page.evaluate(() => window.__plotter?.domains() ?? null);
const badges = (page) => page.locator(CANVAS).evaluate((e) => (e.dataset.badges ?? '').split(';').filter(Boolean).map((b) => { const [axis, of, text, x, y] = b.split('|'); return { axis, of, text, x: Number(x), y: Number(y) }; }));
const PREFIX = { p: 1e-12, n: 1e-9, µ: 1e-6, u: 1e-6, m: 1e-3, '': 1, k: 1e3, M: 1e6, G: 1e9 };
/** A badge's number with its SI prefix ("2.000 µs" → 2e-6; "−0.5 V" → -0.5). */
function siValue(text) {
  const m = /^([−-]?[\d.]+(?:e[+-]?\d+)?)\s*([pnµumkMG]?)/.exec((text ?? '').trim());
  return m ? Number(m[1].replace('−', '-')) * PREFIX[m[2]] : NaN;
}

async function openTab(page, id) {
  if (await page.locator(`[data-testid=plotter-tab-${id}]`).isVisible().catch(() => false)) await page.click(`[data-testid=plotter-tab-${id}]`);
  else await page.click(`[data-testid=plotter-status-tab-${id}]`);
}

async function setMode(page, mode, pred = () => true, ms = 20000) {
  const b = await readState(page);
  await choose(page.locator('[data-testid=plotter-mode-select]'), mode);
  return settle(page, b, (s) => s?.figure.mode === mode && pred(s.figure), ms);
}

async function key(page, k, pred, ms = 4000) {
  await page.evaluate(() => document.activeElement?.blur?.());
  const b = await readState(page);
  await page.keyboard.press(k);
  return settle(page, b, pred, ms);
}

function sineWav() {
  const fs = 48000;
  const n = 48000;
  const b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(fs, 24); b.writeUInt32LE(2 * fs, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * n, 40);
  const v = new Int16Array(b.buffer, b.byteOffset + 44, n);
  for (let i = 0; i < n; i++) v[i] = Math.round(20000 * Math.sin((2 * Math.PI * 2000 * i) / fs));
  return { name: 'f1-sine.wav', mimeType: 'audio/wav', buffer: b };
}

/** The spectrogram stage's lane once a complete frame is shown (its `data-ylog`), null after `ms`. */
const specLane = (page, ms = 20000) => waitFor(page, async () => {
  const d = await page.locator('[data-testid=plotter-spec-stage]').first().evaluate((e) => ({ ...e.dataset })).catch(() => null);
  return d && d.pending === 'false' && d.lane ? d : null;
}, ms, 100);

async function specFlow(browser, base) {
  const area = 'specscale';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, [sineWav()], 30000);
    if (!r0.done?.ok) throw new Error(`the WAV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);
    await openTab(page, 'measurements');
    const s1 = await setMode(page, 'spectrogram', () => true, 8000);
    const d1 = await specLane(page);
    const b2 = await readState(page);
    // Inspector › Figure › Mode: the frequency axis.
    await showFigure(page);
    const freq = page.locator('[data-testid=plotter-spec-freq]').first();
    await freq.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await choose(freq, 'log');
    const s2 = await settle(page, b2, (s) => s?.figure.spectrogram?.freqScale === 'log', 8000);
    await whenIdle(page);
    const d2 = await waitFor(page, async () => { const d = await specLane(page, 2000); return d?.ylog === 'true' ? d : null; }, 10000, 100);
    expect(`${area}: the frequency axis set to log is the spectrogram's own; the time plot's scale stays linear`, [
      s1.ok && d1 ? '' : `no spectrogram (${s1.state?.figure.mode})`,
      s2.ok ? '' : `freqScale ${s2.state?.figure.spectrogram?.freqScale}`,
      s2.state?.figure.yLeftScale === 'linear' ? '' : `yLeftScale ${s2.state?.figure.yLeftScale}`,
      d2 ? '' : 'the drawn lane is not log',
    ], `freqScale ${s2.state?.figure.spectrogram?.freqScale}, yLeftScale ${s2.state?.figure.yLeftScale}, lane ${d2?.fmin}–${d2?.fmax} Hz`);

    // Back to the time plot: linear (the sine's negative half is on the axis).
    const b3 = await readState(page);
    await page.click('[data-testid=plotter-spec-back]');
    const s3 = await settle(page, b3, (s) => s?.figure.mode === 'line', 6000);
    await whenIdle(page);
    await frames(page);
    const y3 = (await domains(page))?.y?.[0];
    expect(`${area}: back to the time plot, its Y axis is linear (not left in log by the spectrogram)`, [
      s3.ok ? '' : `mode ${s3.state?.figure.mode}`,
      s3.state?.figure.yLeftScale === 'linear' ? '' : `yLeftScale ${s3.state?.figure.yLeftScale}`,
      y3 && y3[0] < 0 && y3[1] > 0 ? '' : `Y range ${JSON.stringify(y3)}`,
    ], `Y ${y3?.map((v) => v.toFixed(3)).join(' to ')}`);

    // Spectrogram again: its own log scale comes back; Ctrl+Z: the linear time plot again.
    const s4 = await setMode(page, 'spectrogram', () => true, 8000);
    const d4 = await waitFor(page, async () => { const d = await specLane(page, 2000); return d?.ylog === 'true' ? d : null; }, 10000, 100);
    const s5 = await key(page, 'Control+z', (s) => s?.figure.mode === 'line');
    await whenIdle(page);
    await frames(page);
    const y5 = (await domains(page))?.y?.[0];
    expect(`${area}: Spectrogram mode again shows its log frequency axis; Ctrl+Z gives the linear time plot`, [
      s4.ok && s4.state?.figure.spectrogram?.freqScale === 'log' ? '' : `state ${JSON.stringify(s4.state?.figure.spectrogram)}`,
      d4 ? '' : 'the lane is not log',
      s5.ok && s5.state?.figure.yLeftScale === 'linear' ? '' : `after undo ${s5.state?.figure.mode} ${s5.state?.figure.yLeftScale}`,
      y5 && y5[0] < 0 ? '' : `Y range ${JSON.stringify(y5)}`,
    ]);
  } finally {
    await closeArea(area, context, page);
  }
}

const FS = 20e6;
const PA = 20e-6;
const PB = 8e-6;
function squaresCsv() {
  const n = Math.round(60 * PA * FS);
  const rows = ['time,a,b'];
  for (let i = 0; i < n; i++) {
    const t = i / FS;
    rows.push(`${t.toPrecision(10)},${trapezoid(t, PA, 2e-6, 3.3e-6).toFixed(5)},${(0.5 + 2 * trapezoid(t, PB, 0.8e-6, 1.1e-6)).toFixed(5)}`);
  }
  return { name: 'f1-lanes.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}

async function eyeFlow(browser, base) {
  const area = 'eyelanes';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, [squaresCsv()], 30000);
    if (!r0.done?.ok) throw new Error(`the CSV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);
    const s0 = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.length >= 2 ? s : null; }, 8000, 100);
    if (!s0) throw new Error('no autosave with two traces');
    const A = s0.traces.find((t) => /\ba$/.test(t.label));
    const B = s0.traces.find((t) => /\bb$/.test(t.label));
    await setMode(page, 'eye', () => true, 20000);
    // a first (chosen explicitly), then b ticked under "Also show": a lane each.
    await showFigure(page);
    const sel = page.locator('[data-testid=plotter-mode-trace]');
    await sel.scrollIntoViewIfNeeded();
    if ((await valueOf(sel)) === A.id) { const b = await readState(page); await choose(sel, B.id); await settle(page, b, () => true, 8000); }
    const b1 = await readState(page);
    await choose(sel, A.id);
    await settle(page, b1, (s) => s.figure.eye.traceId === A.id, 20000);
    const b2 = await readState(page);
    const box = page.locator(`[data-testid=plotter-mode-trace-${B.id}]`);
    await box.scrollIntoViewIfNeeded();
    await box.check();
    const s2 = await settle(page, b2, (s) => s.figure.eye.lanes?.[0]?.traceId === B.id && s.figure.eye.lanes[0].uiFrom !== undefined && s.figure.eye.uiFrom !== undefined, 20000);
    await whenIdle(page, 20000);
    await frames(page);
    const d = await waitFor(page, async () => { const x = await domains(page); return x?.boxes?.length === 2 && x.xs?.[1] ? x : null; }, 10000, 100);
    if (!s2.ok || !d) throw new Error(`no two eye lanes: ${JSON.stringify(s2.state?.figure.eye)} ${JSON.stringify(d)}`);
    const [ax, ay, aw, ah] = d.boxes[0];
    const [bx, by, bw, bh] = d.boxes[1];
    const cbox = await page.locator(CANVAS).boundingBox();

    // The pointer in lane b: lane b's own X and Y.
    const hx = bx + 0.25 * bw;
    const hy = by + 0.3 * bh;
    await page.mouse.move(cbox.x + hx, cbox.y + hy);
    const bs = await waitFor(page, async () => { const g = await badges(page); return g.some((x) => x.axis === 'x' && x.of === 'hover') && g.some((x) => x.axis === 'yl' && x.of === 'hover') ? g : null; }, 4000, 50);
    const xb = bs?.find((x) => x.axis === 'x' && x.of === 'hover');
    const yb = bs?.find((x) => x.axis === 'yl' && x.of === 'hover');
    const wantX = d.xs[1][0] + 0.25 * (d.xs[1][1] - d.xs[1][0]);
    const laneAX = d.x[0] + 0.25 * (d.x[1] - d.x[0]);
    const wantY = d.y[1][0] + 0.7 * (d.y[1][1] - d.y[1][0]);
    const xv = siValue(xb?.text);
    const yv = siValue(yb?.text);
    expect(`${area}: the pointer in lane b reads lane b's own time (under lane b) and value`, [
      near(ax + aw, bx, bx) && Math.abs(ay - by) < 1 ? '' : `lanes ${JSON.stringify(d.boxes)}`,
      near(xv, wantX, Math.abs(wantX) * 0.02) ? '' : `X badge "${xb?.text}" (lane b ${wantX}, lane a would be ${laneAX})`,
      Math.abs(wantX - laneAX) > Math.abs(wantX) * 0.2 ? '' : 'the lanes\' X ranges are too alike to tell apart',
      xb && xb.x >= bx - 30 && xb.y >= by + bh - 2 ? '' : `X badge at ${xb?.x},${xb?.y}`,
      near(yv, wantY, (d.y[1][1] - d.y[1][0]) * 0.03) ? '' : `Y badge "${yb?.text}" (lane b ${wantY})`,
    ], `X ${xb?.text} (lane b ${(wantX * 1e6).toFixed(3)} µs, lane a's would be ${(laneAX * 1e6).toFixed(3)} µs); Y ${yb?.text} (${wantY.toFixed(3)})`);

    // An H cursor in lane b at its own value; dragged within lane b it stays there.
    await page.click('[data-testid=plotter-tool-cursors]').catch(() => {});
    await page.mouse.move(cbox.x + hx, cbox.y + hy);
    const c1 = await key(page, 'Shift+H', (s) => (s.cursors.extraCursors ?? []).some((c) => c.orientation === 'h'));
    const h1 = (c1.state?.cursors.extraCursors ?? []).find((c) => c.orientation === 'h');
    const y2px = hy + 0.25 * bh;
    const b4 = await readState(page);
    await page.mouse.move(cbox.x + hx + 40, cbox.y + hy);
    await page.mouse.down();
    await page.mouse.move(cbox.x + hx + 40, cbox.y + (hy + y2px) / 2, { steps: 4 });
    await page.mouse.move(cbox.x + hx + 40, cbox.y + y2px, { steps: 4 });
    await page.mouse.up();
    const c2 = await settle(page, b4, (s) => (s.cursors.extraCursors ?? []).some((c) => c.id === h1?.id && c.value !== h1.value), 6000);
    const h2 = (c2.state?.cursors.extraCursors ?? []).find((c) => c.id === h1?.id);
    const want2 = d.y[1][0] + (1 - (y2px - by) / bh) * (d.y[1][1] - d.y[1][0]);
    const tol = (d.y[1][1] - d.y[1][0]) * 0.03;
    expect(`${area}: an H cursor placed and dragged in lane b stays in lane b with lane b's values`, [
      h1 && h1.subplot === 1 && near(h1.value, wantY, tol) ? '' : `placed ${JSON.stringify(h1)} (lane b ${wantY})`,
      h2 && h2.subplot === 1 && near(h2.value, want2, tol) ? '' : `dragged ${JSON.stringify(h2)} (lane b ${want2})`,
    ], `placed ${h1?.value?.toFixed(3)} in lane ${h1?.subplot}, dragged ${h2?.value?.toFixed(3)} in lane ${h2?.subplot} (want ${want2.toFixed(3)})`);

    // Ctrl+Shift+wheel over lane b: lane b's Y only.
    await page.click('[data-testid=plotter-tool-zoom]').catch(() => {});
    await page.mouse.move(cbox.x + hx, cbox.y + hy);
    await page.keyboard.down('Control');
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Shift');
    await page.keyboard.up('Control');
    await whenIdle(page);
    const z = await waitFor(page, async () => { const x = await domains(page); return x && Math.abs((x.y[1][1] - x.y[1][0]) - (d.y[1][1] - d.y[1][0])) > 1e-6 ? x : null; }, 6000, 100);
    expect(`${area}: Ctrl+Shift+wheel over lane b zooms lane b's Y only`, [
      z && z.y[1][1] - z.y[1][0] < (d.y[1][1] - d.y[1][0]) * 0.95 ? '' : `lane b ${JSON.stringify(z?.y?.[1] ?? null)} from ${JSON.stringify(d.y[1])}`,
      z && near(z.y[0][0], d.y[0][0], 1e-9) && near(z.y[0][1], d.y[0][1], 1e-9) ? '' : `lane a ${JSON.stringify(z?.y?.[0])} from ${JSON.stringify(d.y[0])}`,
    ], z ? `lane b ${z.y[1].map((v) => v.toFixed(3)).join('–')} from ${d.y[1].map((v) => v.toFixed(3)).join('–')}` : '');
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runSpecScale(browser, base) {
  section('specscale');
  await guard('specscale: the frequency axis scale', () => specFlow(browser, base));
  note('specscale: the signal', '2 kHz sine, 48 kS/s, 1 s (WAV)');
}

export async function runEyeLanes(browser, base) {
  section('eyelanes');
  await guard('eyelanes: each lane on its own axes', () => eyeFlow(browser, base));
  note('eyelanes: the signals', `a: ${PA * 1e6} µs 0–1 V, b: ${PB * 1e6} µs 0.5–2.5 V, ${FS / 1e6} MS/s`);
}
