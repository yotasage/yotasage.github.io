// The FFT tool's window view (FW2 of docs/plotter/fft-window.md), area `window` of `npm run ui` (moved in S1b from
// the plotter harness's standalone ui-fftwindow.mjs). Writes an 80 000-sample sine of 1 000.37 cycles per 65 536
// samples (amplitude 0.9, 1e-4 noise) as a float64 .npy into fixtures/out/, opens it in /fft/main at fs = 1 MHz, DFT,
// N = 65 536, Hann, and checks through the data-* attributes of the plot (data-tab, data-view, data-series,
// data-markers, data-xlim, data-title) and the figure strip: the Window tab opens on Shape, Response shows the 33
// tone-bin markers at delta = +0.370, Compare adds a series, the strip shows Hann's ENBW 1.50 bins and scalloping
// 1.42 dB, the hover readout and every export button on Response with compare, the Time tab's Windowed narrows x to the
// FFT span, Window at f0 is there for DFT and gone for CZT, Blackman-Harris gives ENBW 2.004, Welch's segments line,
// the strip at phone width, and the Norwegian page's texts. Screenshots only with UI_SHOTS=<folder>.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from './lib.mjs';
import { check, closeArea, exportFigure, npyFloat64, openArea, openMenu, openMore, openSheet, phoneView, pick, shot as shotTo, stored } from './ui-lib.mjs';

const A = 'window';
const FS = 1e6;
const ROWS = 80_000;
const N = 65_536;
const CYCLES = 1000.37;

function sine() {
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) + 0.5) / 4294967296;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const v = new Float64Array(ROWS);
  for (let i = 0; i < ROWS; i++) v[i] = 0.9 * Math.sin((2 * Math.PI * CYCLES * i) / N + 0.3) + 1e-4 * gauss();
  return v;
}

/** Area `window`. */
export async function runWindow(browser, base) {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, 'fft-window-sine.npy');
  writeFileSync(file, npyFloat64(sine()));
  const report = (ok, name, detail) => check(A, name, ok, detail);
  const { context: ctx, page } = await openArea(browser, base, A, { viewport: { width: 1280, height: 900 }, downloads: true });
  try {
    const shell = () => page.evaluate(() => ({ ...document.querySelector('[data-testid=fft-shell]').dataset }));
    const plot = () => page.evaluate(() => ({ ...document.querySelector('[data-testid=fft-plot]').dataset }));
    const settled = (n, wnd) =>
      page.waitForFunction(
        ([wantN, wantW]) => {
          const d = document.querySelector('[data-testid=fft-shell]')?.dataset;
          return d && d.analysing === '0' && (wantN === null || d.n === String(wantN)) && (wantW === null || d.window === wantW);
        },
        [n ?? null, wnd ?? null],
        { timeout: 60_000 },
      );
    const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
    const fig = (id) => page.locator(`[data-testid=fft-window-figures] [data-fig=${id}]`).innerText();
    const series = async () => (await plot()).series.split(' ');

    const shot = (name) => shotTo(page, name);

    // The file, at fs = 1 MHz, DFT, N = 65 536, Hann.
    await page.locator('input[type=file]').first().setInputFiles(file);
    await page.waitForFunction(() => document.querySelector('[data-testid=fft-shell]')?.dataset.active?.includes('fft-window-sine'));
    await page.locator('#fft-fs').fill(String(FS));
    await page.locator('#fft-fs').press('Enter');
    await pick(page, 'fft-est', 'dft');
    await page.locator('#fft-n').fill(String(N));
    await page.locator('#fft-n').press('Enter');
    await pick(page, 'fft-window', 'hann');
    await settled(N, 'hann');
    let s = await shell();
    report(s.estimator === 'dft' && s.n === String(N) && s.window === 'hann', 'setup', `${s.estimator}, N ${s.n}, ${s.window}`);

    // Window tab: Shape by default.
    await tab('Window');
    let p = await plot();
    report(p.tab === 'window' && p.view === 'shape' && p.series.split(' ').includes('win-shape'), 'Window tab opens on Shape', `view ${p.view}, series ${p.series}`);
    const figs = await page.locator('[data-testid=fft-window-figures]').evaluate((e) => ({ ...e.dataset }));
    const enbwText = await fig('enbw');
    const scallopText = await fig('scallop');
    report(Math.abs(Number(figs.enbw) - 1.5) < 0.005 && /1\.5 bins/.test(enbwText), 'strip: Hann ENBW 1.5 bins (U4a: significant figures)', `${figs.enbw}, "${enbwText.replace(/\s+/g, ' ')}"`);
    report(Math.abs(Number(figs.scallop) - 1.42) < 0.005 && /1\.42 dB/.test(scallopText), 'strip: Hann scalloping 1.42 dB', `${figs.scallop}, "${scallopText.replace(/\s+/g, ' ')}"`);
    const tiles = await page.locator('[data-testid=fft-window-figures] [data-fig]').evaluateAll((els) => els.map((e) => [e.dataset.fig, e.title]));
    report(tiles.length === 10 && tiles.every(([, tip]) => tip.length > 20), 'strip: 10 tiles with tooltips (DFT)', tiles.map(([id]) => id).join(' '));
    const line = await page.locator('[data-testid=fft-window-line]').innerText();
    report(/^Hann, N = 65\s536$/.test(line.trim()), 'strip: window line', line.trim());
    const source = await page.locator('[data-testid=fft-window-figures]').innerText();
    report(/Harris/.test(source) && /1978/.test(source), 'strip: cites Harris (1978)');
    await shot('fft-window-shape-1280.png');

    // Response: the tone's bins.
    await page.locator('[data-testid=fft-win-response]').click();
    p = await plot();
    const delta = /δ = ([+−-]?\d(?:\.\d+)?)/.exec(p.title)?.[1];
    report(p.view === 'response' && Number(p.markers) >= 33 && delta === '+0.37', 'Response shows the tone-bin markers', `markers ${p.markers}, δ ${delta}, "${p.title}"`);

    // Compare with Blackman-Harris.
    const before = await series();
    await pick(page, 'fft-win-compare', 'blackman-harris');
    const after = await series();
    report(!before.includes('win-compare') && after.includes('win-compare'), 'Compare adds a series', after.join(' '));
    await page.locator('[data-testid=fft-win-shape]').click();
    report((await series()).includes('win-compare'), 'Compare on Shape too');
    await shot('fft-window-shape-compare-1280.png');
    await page.locator('[data-testid=fft-win-response]').click();
    await shot('fft-window-response-1280.png');

    // Hover readout and every export on Response with compare.
    const box = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45);
    await page.waitForTimeout(150);
    const readout = await page.locator('[data-testid=fft-readout]').innerText();
    report(/^x = .*y = /.test(readout.trim()), 'hover readout', readout.trim());
    await page.mouse.move(0, 0);
    for (const [label, ext] of [['PNG (300 dpi)', '.png'], ['SVG', '.svg'], ['Vector PDF', '.pdf'], ['TikZ (.tex)', '.tex'], ['Matplotlib (.zip)', '.zip']]) {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), exportFigure(page, label)]);
      const path = await dl.path();
      const { statSync, readFileSync } = await import('node:fs');
      const size = path ? statSync(path).size : 0;
      let extra = '';
      if (ext === '.tex') extra = readFileSync(path, 'utf8').includes('compare') ? ', has the compare series' : ', no compare series';
      report(dl.suggestedFilename().endsWith(ext) && size > 200 && !extra.includes('no '), `export ${label}`, `${dl.suggestedFilename()}, ${size} bytes${extra}`);
    }

    // Time tab: Windowed narrows x to the FFT span.
    await tab('Time domain');
    p = await plot();
    const [rx0, rx1] = p.xlim.split(',').map(Number);
    await page.locator('[data-testid=fft-windowed]').check();
    p = await plot();
    const [wx0, wx1] = p.xlim.split(',').map(Number);
    const spanEnd = (N - 1) / FS;
    report(p.series.split(' ').includes('signal-windowed') && Math.abs(wx0) < 1e-9 && Math.abs(wx1 - spanEnd) < 2e-6 && rx1 - rx0 > wx1 - wx0 + 0.01,
      'Windowed narrows x to the FFT span', `raw ${rx0}…${rx1}, windowed ${wx0}…${wx1} (span ends ${spanEnd})`);
    await shot('fft-time-windowed-1280.png');

    // Spectrum tab: Window at f0 for DFT, not for CZT.
    await tab('Spectrum');
    // U1c-2b: the spectrum's overlays sit in the toolbar's Show menu.
    await openMenu(page, 'fft-show-menu');
    const hasF0 = (await page.locator('[data-testid=fft-win-at-f0]').count()) === 1;
    await page.locator('[data-testid=fft-win-at-f0]').check();
    report(hasF0 && (await series()).includes('win-at-f0'), 'Window at f0 on the DFT spectrum');
    await shot('fft-spectrum-f0-1280.png');
    await pick(page, 'fft-est', 'czt');
    await page.waitForFunction(() => document.querySelector('[data-testid=fft-shell]')?.dataset.estimator === 'czt');
    await settled(null);
    await openMenu(page, 'fft-show-menu');
    report((await page.locator('[data-testid=fft-markers]').count()) === 1 && (await page.locator('[data-testid=fft-win-at-f0]').count()) === 0 && !(await series()).includes('win-at-f0'), 'Window at f0 hidden for CZT');
    await pick(page, 'fft-est', 'dft');
    await page.waitForFunction(() => document.querySelector('[data-testid=fft-shell]')?.dataset.estimator === 'dft');
    await settled(null);

    // Blackman-Harris updates the strip.
    await pick(page, 'fft-window', 'blackman-harris');
    await settled(N, 'blackman-harris');
    await tab('Window');
    const bh = await page.locator('[data-testid=fft-window-figures]').evaluate((e) => ({ ...e.dataset }));
    const bhText = await fig('enbw');
    report(bh.kind === 'blackman-harris' && Math.abs(Number(bh.enbw) - 2.0) < 0.005 && /2\.004 bins/.test(bhText), 'Blackman-Harris: ENBW 2.004 bins (U4a: four figures)', `${bh.enbw}, "${bhText.replace(/\s+/g, ' ')}"`);

    // Welch: the overlap in use joins the strip and the line names the segments.
    await pick(page, 'fft-est', 'welch');
    await page.waitForFunction(() => document.querySelector('[data-testid=fft-shell]')?.dataset.estimator === 'welch');
    await settled(null);
    const wl = await page.locator('[data-testid=fft-window-line]').innerText();
    const wTiles = await page.locator('[data-testid=fft-window-figures] [data-fig]').count();
    report(/each of \d+ segments of [\d\s]+ samples/.test(wl) && wTiles === 11, 'Welch: segments line and overlap in use', `"${wl.trim()}", ${wTiles} tiles`);
    await pick(page, 'fft-est', 'dft');
    await pick(page, 'fft-window', 'hann');
    await settled(N, 'hann');

    // Phone width (U5a: the views in the top bar's view menu, Shape | Response in More, the strip in the dock's sheet).
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    await phoneView(page, 'window');
    await openMore(page);
    await page.locator('[data-testid=fft-win-shape]').click();
    await openSheet(page, 'dock');
    const cols = await page.locator('[data-testid=fft-window-figures] > div').first().evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    report(cols === 2 && overflow <= 0, 'phone: strip in 2 columns, no sideways scroll', `${cols} columns, overflow ${overflow} px`);
    await shot('fft-window-shape-390.png');
    await openMore(page);
    await page.locator('[data-testid=fft-win-response]').click();
    await shot('fft-window-response-390.png');
    await phoneView(page, 'time');
    await shot('fft-time-windowed-390.png');
    await phoneView(page, 'spectrum');
    await shot('fft-spectrum-f0-390.png');

    // Norwegian.
    const { context: nbCtx, page: nb } = await openArea(browser, base, 'window-nb', { init: [stored('site.lang', 'nb')] });
    await nb.waitForFunction(() => document.documentElement.lang === 'nb');
    await nb.getByRole('tab', { name: 'Vindu', exact: true }).click();
    // P2: the Window tab's figures load on first use; read the stage once they are there.
    await nb.locator('[data-testid=fft-window-figures]').waitFor({ timeout: 30_000 });
    const nbShape = await nb.locator('[data-testid=fft-win-shape]').innerText();
    const nbResp = await nb.locator('[data-testid=fft-win-response]').innerText();
    // U1c-1: the plot's tabs and choices sit in the shell's toolbar row; U1c-2b: the figures in the dock's Window
    // figures tab, which the Window view opens.
    const stageText = async () => `${await nb.locator('[data-testid=fft-toolbar-row]').innerText()} ${await nb.locator('section[aria-label="Plot stage"]').innerText()} ${await nb.locator('[data-testid=fft-dock]').innerText()}`;
    const nbStage = await stageText();
    const nbFig = await nb.locator('[data-testid=fft-window-figures] [data-fig=scallop]').getAttribute('title');
    await nb.getByRole('tab', { name: 'Tidsdomene', exact: true }).click();
    const nbTime = await stageText();
    await nb.getByRole('tab', { name: 'Spektrum', exact: true }).click();
    await openMenu(nb, 'fft-show-menu');
    const nbSpec = await stageText();
    const okNb = nbShape === 'Form' && nbResp === 'Respons' && /Sammenlign med/.test(nbStage) && /KAMTAP|Kamtap/i.test(nbStage)
      && /bøtter/.test(nbStage) && /slik de er definert av/.test(nbStage) && /midt mellom to bøtter/.test(nbFig ?? '')
      && /Med vindu/.test(nbTime) && /Vindu ved f₀/.test(nbSpec);
    report(okNb, 'Norwegian texts', `${nbShape} | ${nbResp} | time "Med vindu" ${/Med vindu/.test(nbTime)} | spectrum "Vindu ved f₀" ${/Vindu ved f₀/.test(nbSpec)}`);
    await closeArea('window-nb', nbCtx, nb);
  } finally {
    await closeArea(A, ctx, page);
  }
}
