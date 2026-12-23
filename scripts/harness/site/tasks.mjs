// One small task per tool with an answer known beforehand (worked out by hand, by Python, from the standard named or
// from a file written out in files.mjs), for routes.mjs (`npm run check:pages`, the local export) and live.mjs
// (`npm run check:live`, the live site): enough to see that a tool loads its code and gets the right result, not a
// check of the tool (that is its own harness).
//
// A task is { run, answer, check, timeout, notLive }:
//   run(page)      does what a visitor does, with the kit's presses (the field is clicked and the text typed key by
//                  key, a button is clicked once it is shown and enabled, a file is chosen in the file dialog);
//   answer         a text or a pattern that must then show in the page or in one of its fields, and must not be there
//                  before;
//   check(page, r) for an answer the page does not show as text: gets what `run` returned, throws when it is wrong, and
//                  may return a few words for the row;
//   timeout        ms to wait for the answer (10 s unless said);
//   notLive        a reason: the task is left out of `npm run check:live` until what it needs is published.
// A new tool gets a task here, or a line in NO_TASK with the reason: routes.mjs fails a tool that has neither.

import { readFileSync } from 'node:fs';
import { click as press, ROOT, shownText, type, waitFor, waitForDownload, waitForText } from '../kit/index.mjs';
import { pdf, png, stlBox, text } from './files.mjs';

const fill = (selector, value) => (page) => type(page, selector, value);
const aria = (name) => `[aria-label="${name}"]`;
const all = (...steps) => async (page) => { for (const s of steps) await s(page); };
const click = (name) => (page) => press(page, page.getByRole('button', { name }).first());
const button = (page, name, exact = false) => page.getByRole('button', { name, exact }).first();

/** Chooses files in the dialog that a click on `target` opens, as a visitor picks them. */
async function choose(page, target, ...files) {
  const dialog = page.waitForEvent('filechooser', { timeout: 10_000 });
  dialog.catch(() => {});
  await press(page, target);
  let chooser;
  try { chooser = await dialog; } catch { throw new Error(`no file dialog opened after the click on ${target}`); }
  await chooser.setFiles(files);
}

// The tone of the plotter's and the FFT tool's tasks: 1.5 V peak at 50 Hz, 1024 samples in one second, so 50 whole
// periods. By hand (and by Python: 1.5 / sqrt(2) = 1.06066, 20·log10 of that = 0.5115): RMS 1.061 V, 0.51 dBV.
const tone = () => text('tone-50hz.csv', `time,voltage\n${Array.from({ length: 1024 }, (_, n) => `${n / 1024},${(1.5 * Math.sin((2 * Math.PI * 50 * n) / 1024)).toFixed(9)}`).join('\n')}\n`, 'text/csv');
const PICTURE = png(7, 5, (x, y) => [x * 30, y * 50, 200]);
const C0 = 0.299792458; // mm/ps, exact

export const TASKS = {
  // The search box narrows the cards to the one tool asked for.
  '/': { run: fill(aria('Search tools'), 'smith'), answer: /Showing 1 of \d+ tools/ },
  // 3 V / 2 kΩ = 1.5 mA
  '/calculator/main': { run: fill(aria('Calculator expression input'), '3 V / 2 kOhm'), answer: /1\.5\s*mA/ },
  // EIA-96: 68 is 499, C is × 100
  '/resistor/main': { run: fill('#resistor-input', '68C'), answer: /49\.9\s*kΩ/ },
  '/text-case/main': { run: all(fill(aria('Input'), 'hello big world'), click('snake_case')), answer: 'hello_big_world' },
  // FIPS 180-4's example "abc"
  '/hash/main': { run: fill(aria('Input 1 input'), 'abc'), answer: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' },
  '/base-converter/main': { run: fill('#base-source-input', '51966'), answer: /CAFE/i },
  '/timestamp/main': { run: fill('#ts-smart-input', '1700000000'), answer: /2023-11-14T22:13:20/ },
  // R·S + R·S' = R
  '/boolean/main': { run: all(fill('#boolean-expr-input-0', "Q = R*S + R*S'"), click(/^Simplify/)), answer: /^Q = R$/m },
  // d/dx x⁵ at 3 = 5·81
  '/derivative/main': { run: all(fill('#derivative-expr-input', 'x^5'), fill('#derivative-eval-input', '3'), click(/^Solve/)), answer: /\b405\b/ },
  '/integral/main': { run: all(fill('#integral-expr-input', 'cos(13*x)'), click(/^Solve/)), answer: /sin[^a-z]{0,4}13/ },
  '/regex/main': { run: all(fill(aria('Regular expression pattern'), 'b(\\d+)'), fill(aria('Test string input'), 'a1 b22 b333 c4')), answer: /\b2 matches/i },
  '/chmod/main': { run: all(fill('input[placeholder^="755"]', '215'), click(/^Apply/)), answer: '-w---xr-x' },
  // 0.15625 = 1.25 · 2⁻³ in binary32
  '/number-formats/main': { run: fill('#nf-float-dec', '0.15625'), answer: '3E200000' },
  // Fs = f0 · 2¹⁴ / 7
  '/simsetup/main': { run: fill('input[id$="-f0"]', '2000'), answer: '4681142.8571' },
  // 101 · 48 kHz / 4096
  '/stimulus/main': { run: fill(aria('Bin (Ncyc) 1'), '101'), answer: /1\.18359\s*kHz/ },
  '/qrcode/main': { run: fill('input[placeholder="https://example.com"]', 'https://example.org/abc'), answer: /23 characters/ },
  '/color/main': { run: all(fill(aria('R'), '255'), fill(aria('G'), '128'), fill(aria('B'), '0')), answer: /#FF8000/i },
  // Γ = (150 − 50) / (150 + 50) = 0.5
  '/smith-chart/main': { run: all(fill('#smith-f-loadR', '150'), fill('#smith-f-loadX', '0')), answer: /0\.5000\s*∠\s*0°/ },

  // 4 paragraphs of 7 words are 28 words; the paragraphs' words are counted here as well, not only read off the page.
  '/lorem-ipsum/main': {
    run: all(fill('#lorem-paragraphs', '4'), fill('#lorem-words-per-para', '7')),
    answer: /\b28 words\b[\s\S]{0,12}4 paragraphs/,
    check: async (page) => {
      const blocks = await page.evaluate(() => [...document.querySelectorAll('main p')].map((p) => p.innerText.trim()).filter((t) => /^[A-Z][a-zæøå ,]+\.$/.test(t)));
      const counts = blocks.map((b) => b.split(/\s+/).length);
      if (counts.length !== 4 || counts.some((c) => c !== 7)) throw new Error(`the text has paragraphs of ${counts.join(', ')} words, not four of 7`);
      return 'four paragraphs of 7 words counted';
    },
  },
  // 29 February 2024 was a Thursday in ISO week 9 (Python: datetime.date(2024, 2, 29).isocalendar() gives week 9, weekday 4).
  '/time-date/main': {
    run: all((page) => press(page, page.getByRole('tab', { name: 'Specific year' })), fill(aria('Select calendar year'), '2024')),
    check: (page) => waitFor('the day "Thursday, 29 February 2024, Week 9" in the year\'s calendar', () => page.locator('button[aria-label="Thursday, 29 February 2024, Week 9"]').first().isVisible(), { saw: () => page.evaluate(() => [...document.querySelectorAll('button[aria-label*="February"]')].slice(-2).map((b) => b.getAttribute('aria-label')).join('; ') || 'no day of a February') }).then(() => ''),
  },
  // A new note of five words in 30 characters (16 + the line break + 13).
  '/scratchpad/main': {
    run: async (page) => {
      await press(page, button(page, '+ New note'));
      await press(page, page.locator('main .monaco-editor').first());
      await page.keyboard.type('alpha beta gamma\ndelta epsilon');
    },
    answer: /\b2 lines\b[\s\S]{0,8}\b5 words\b[\s\S]{0,8}\b30 chars\b/,
  },
  // The picture of files.mjs is 7 × 5 pixels. (Not on the live site until the fix of 2026-12-23 is published: before
  // it the editor's own start threw away a picture opened in the page's first moment. Then take `notLive` out.)
  '/paint/main': { run: (page) => choose(page, button(page, 'Open', true), PICTURE), answer: /\b7 × 5 px\b/, notLive: 'the image editor keeps a picture opened in its first moment only from the fix of 2026-12-23 on' },
  // Base64 of the picture's bytes as Node's own encoder gives it.
  '/base64-image/main': { run: (page) => choose(page, button(page, 'Select image'), PICTURE), answer: `data:image/png;base64,${PICTURE.buffer.toString('base64')}` },
  // A box of 10 × 20 × 30 has the volume 6000 and the surface 2·(200 + 600 + 300) = 2200.
  '/3d-viewer/main': { run: (page) => choose(page, button(page, 'Select 3D file'), stlBox(10, 20, 30)), answer: /10 × 20 × 30[\s\S]{0,60}Surface area\s*2\s?200\s*Volume\s*6\s?000/, timeout: 30_000 },
  // The built-in demo board, counted in its file here: 33 footprints, 16 named nets, an outline from 100 to 156 mm
  // and from 100 to 138 mm.
  '/pcb-viewer/main': {
    run: async (page) => {
      const board = readFileSync(`${ROOT}public/samples/example-board.kicad_pcb`);
      const source = board.toString('utf8');
      const parts = (source.match(/^\s*\(footprint "/gm) ?? []).length;
      const nets = (source.match(/^\s*\(net [1-9]\d* "/gm) ?? []).length;
      await choose(page, button(page, 'Select files'), { name: 'example-board.kicad_pcb', mimeType: 'application/octet-stream', buffer: board });
      return { parts, nets };
    },
    answer: /56\.00 × 38\.00 mm/,
    timeout: 30_000,
    check: async (page, { parts, nets }) => {
      const shown = await shownText(page);
      if (parts !== 33 || nets !== 16) throw new Error(`the demo board's file has ${parts} footprints and ${nets} nets: the task was written for 33 and 16`);
      if (!new RegExp(`Components\\s*${parts}\\b`).test(shown) || !new RegExp(`Nets\\s*${nets}\\b`).test(shown)) throw new Error(`the page does not show Components ${parts} and Nets ${nets}`);
      return `${parts} components, ${nets} nets`;
    },
  },
  '/plotter/main': { run: (page) => choose(page, '[data-testid="plotter-start-open"]', tone()), answer: /Frequency\s*50 Hz[\s\S]{0,80}Duty cycle\s*50\.0\s*%/, timeout: 30_000 },
  '/fft/main': { run: (page) => choose(page, '[data-testid="fft-start-open"]', tone()), answer: /50\s*Hz\s*0\.51 dBV · 1\.5 Vpk[\s\S]*AC RMS: 1\.061 V/, timeout: 30_000 },
  // The generator's own PNG of a text, read back by ZXing-C++ (not ours): the text must come out as it went in.
  '/qr-reader/main': {
    run: async (page) => {
      const maker = await page.context().newPage();
      try {
        await maker.goto(new URL('/qrcode/main', page.url()).href, { waitUntil: 'load', timeout: 45_000 });
        await type(maker, 'input[placeholder="https://example.com"]', 'https://example.org/page-check?n=6');
        await waitForText(maker, /34 characters/);
        const file = await waitForDownload(maker, () => press(maker, button(maker, 'PNG', true)));
        await choose(page, button(page, 'Choose files'), { name: file.name, mimeType: 'image/png', buffer: file.bytes });
      } finally {
        await maker.close();
      }
    },
    answer: 'https://example.org/page-check?n=6',
    timeout: 30_000,
  },
  // A wider trace has a lower impedance, and delay = √εeff / c whatever the line (c = 0.299792458 mm/ps).
  '/em-sim/main': {
    run: async (page) => {
      await press(page, '#emsim-wb-tab-trace');
      const read = async () => { const t = await shownText(page); const m = /Z0\s*([\d.]+) ± [\d.]+ Ω[\s\S]{0,40}εeff\s*([\d.]+) ±[\s\S]{0,40}Delay\s*([\d.]+) ± [\d.]+ ps\/mm/.exec(t); return m ? { z0: +m[1], eeff: +m[2], delay: +m[3] } : null; };
      const before = await waitFor('the trace\'s Z0, εeff and delay', read, { timeout: 20_000, every: 150 });
      await type(page, page.getByRole('textbox', { name: 'Width', exact: true }).first(), '0.25');
      const after = await waitFor('new results for a width of 0.25 mm', async () => { const r = await read(); return r && r.z0 !== before.z0 ? r : null; }, { timeout: 20_000, every: 150 });
      return { before, after };
    },
    check: (page, { before, after }) => {
      if (!(after.z0 < before.z0)) throw new Error(`Z0 went from ${before.z0} to ${after.z0} Ω for a wider trace: it must fall`);
      for (const r of [before, after]) if (Math.abs(r.delay - Math.sqrt(r.eeff) / C0) > 0.006) throw new Error(`delay ${r.delay} ps/mm is not √${r.eeff} / c = ${(Math.sqrt(r.eeff) / C0).toFixed(4)}`);
      return `Z0 ${before.z0} → ${after.z0} Ω, delay = √εeff / c`;
    },
  },
  // The simulated GPS receiver: every NMEA 0183 sentence ends with the XOR of its characters between $ and *.
  '/serial-monitor/main': {
    run: click(/GPS receiver/),
    answer: /\$GPGGA,[^\s|]*\*[0-9A-F]{2}/,
    timeout: 20_000,
    check: async (page) => {
      const lines = (await shownText(page)).match(/\$GP[A-Z]{3},[^\s*]*\*[0-9A-F]{2}/g) ?? [];
      const wrong = lines.filter((l) => { let x = 0; for (const ch of l.slice(1, l.indexOf('*'))) x ^= ch.charCodeAt(0); return x.toString(16).toUpperCase().padStart(2, '0') !== l.slice(-2); });
      if (lines.length < 3 || wrong.length) throw new Error(`${wrong.length} of ${lines.length} NMEA sentences have a wrong checksum${wrong.length ? `: ${wrong[0]}` : ''}`);
      return `${lines.length} NMEA checksums right`;
    },
  },
  // The hub's search leaves the tool asked for.
  '/pdf/main': {
    run: fill(aria('Search PDF tools'), 'watermark'),
    check: (page) => waitFor('the search for "watermark" to leave Add watermark and not Merge PDF', () => page.evaluate(() => { const t = document.querySelector('main').innerText; return /Add watermark/.test(t) && !/Merge PDF/.test(t); })).then(() => ''),
  },
  // Two files written out in files.mjs, of 1 and 2 pages: the merged file has 3 pages, counted here in its bytes.
  '/pdf/merge': {
    run: async (page) => {
      await choose(page, button(page, 'Select PDF files'), pdf('one.pdf', ['First of one']), pdf('two.pdf', ['First of two', 'Second of two']));
      await waitForText(page, '2 files, 3 pages in total.');
      await press(page, page.getByRole('button', { name: 'Merge PDF', exact: true }).last());
      await waitForText(page, 'Your PDF is ready', { timeout: 30_000 });
      return waitForDownload(page, () => press(page, button(page, /^Download merged\.pdf/)));
    },
    answer: /Your PDF is ready\s*3 pages/,
    timeout: 30_000,
    check: async (page, file) => {
      const pages = await pdfPages(file.bytes);
      if (file.name !== 'merged.pdf' || pages !== 3) throw new Error(`${file.name} has ${pages} pages, not 3`);
      return 'merged.pdf read back: 3 pages';
    },
  },
  // pdf.js reads the text of a file written out by hand, and its two pages.
  '/pdf/reader': { run: (page) => choose(page, button(page, 'Select PDF file'), pdf('two.pdf', ['Quartz sphinx page one', 'Second of two'])), answer: /\/ 2\b[\s\S]*Quartz sphinx page one/, timeout: 30_000 },
};

/**
 * The pages of a PDF, counted in its bytes without the site's code: the page objects ("/Type /Page") in the file and
 * in its compressed object streams, which Node's own zlib opens.
 */
async function pdfPages(bytes) {
  const { inflateSync } = await import('node:zlib');
  const raw = bytes.toString('latin1');
  let all = raw;
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const from = m.index + m[0].length;
    const to = raw.indexOf('endstream', from);
    if (to < 0) continue;
    try { all += `\n${inflateSync(bytes.subarray(from, to)).toString('latin1')}`; } catch { /* not a deflated stream */ }
  }
  return (all.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

// Tools without a task here, each with the reason (routes.mjs prints it as a skipped row).
export const NO_TASK = {
  '/inl-dnl/main': 'its task belongs to the INL & DNL analyser\'s own session and harness (scripts/harness/inl)',
  '/instruments/main': 'its task belongs to Instrument control\'s own session and harness (scripts/harness/bench)',
  '/pdf/*': 'three PDF routes do a task here (the hub, merge, the reader); every PDF tool is checked by scripts/harness/pdf (npm run ui)',
};

const has = (shown, answer) => (typeof answer === 'string' ? shown.includes(answer) : answer.test(shown));

/**
 * Does a task on a page that is up: the answer must not show before, `run` does what a visitor does, then the
 * answer shows within the task's time, then the task's own check. Throws with what was expected and what the page
 * read; returns the few words the check gave.
 */
export async function doTask(page, task) {
  if (task.answer !== undefined && has(await shownText(page), task.answer)) throw new Error(`the answer ${task.answer} was there before the task`);
  const got = await task.run(page);
  if (task.answer !== undefined) await waitForText(page, task.answer, { timeout: task.timeout ?? 10_000 });
  return task.check ? task.check(page, got) : undefined;
}
