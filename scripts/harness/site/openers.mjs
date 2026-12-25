// The dialogs, panels and tabs that hold number fields a page does not show as it opens, for the row `fields` of
// routes.mjs (fields.mjs, BL745): { route: [[name, open], …] }. The openers run one after the other on the page as the
// row finds it (each of the header's workspaces has been opened, the first one is open), each after the one before it
// was typed into and its dialog closed; `open(page)` does what a visitor does to get there, and must bring at least one
// number field the row has not typed into yet: one that brings none fails the row, so the list cannot rot in silence.
//
// How the list was found: a crawler pressed every button and tab of the 36 pages that have number fields in their
// source and wrote down which presses brought fields out (2026-12-24, docs/testing/notes-T6.md). A new dialog with a
// number field gets a line here.

import { click, key, waitFor } from '../kit/index.mjs';
import { pdf, png, stlBox, text } from './files.mjs';
import { choose, TASKS } from './tasks.mjs';

const id = (testId) => `[data-testid="${testId}"]`;
const button = (name) => (page) => click(page, page.getByRole('button', { name }).first());
const tab = (name) => (page) => click(page, page.getByRole('tab', { name }).first());
const press = (selector) => (page) => click(page, page.locator(selector).first());
/** Chooses `value` in the select that has it (the first one shown), as with the arrow keys. */
const select = (value, scope = 'main') => (page) => page.locator(`${scope} select:visible:has(option[value="${value}"])`).first().selectOption(value);
/** Chooses `value` in the select with this test id. */
const pick = (testId, value) => async (page) => { await waitFor(`${testId} shown`, () => page.locator(id(testId)).first().isVisible(), { timeout: 10_000 }); await page.locator(id(testId)).first().selectOption(value); };
const all = (...steps) => async (page) => { for (const s of steps) await s(page); };
/** A radio button or checkbox by its label's words. */
const tick = (words) => (page) => click(page, page.locator('main label:visible', { hasText: words }).first());
/** The task of tasks.mjs that opens the tool's file (or does its first step). */
const task = (route) => (page) => TASKS[route].run(page);

const TWO_PAGES = pdf('two.pdf', ['First of two', 'Second of two']);
/** A PDF tool with its file: the options beside the pages are shown only then. */
const pdfFile = async (page) => { await choose(page, page.locator('main button:visible', { hasText: /^Select (a )?PDF/ }).first(), TWO_PAGES); };

// The smallest board a pick-and-place file can be laid over: two pads on a copper layer (RS-274X) and their placement.
const GERBER = text('board-F_Cu.gtl', 'G04 two pads*\n%FSLAX46Y46*%\n%MOMM*%\n%TF.FileFunction,Copper,L1,Top*%\n%ADD10R,1.000000X1.000000*%\nD10*\nX10000000Y10000000D03*\nX20000000Y10000000D03*\nM02*\n');
const PLACEMENT = text('board-top-pos.csv', 'Ref,Val,Package,PosX,PosY,Rot,Side\n"R1","1k","R_0603",10.0,10.0,0.0,top\n"R2","1k","R_0603",20.0,10.0,90.0,top\n', 'text/csv');

export const OPENERS = {
  '/text-case/main': [
    ['the settings (every page has them)', all(press('header button[aria-label="Open site settings"]'), press('#settings-tab-math'))],
  ],
  '/base64-image/main': [
    ['a picture converted to JPEG', all((page) => choose(page, page.getByRole('button', { name: 'Select image' }).first(), png(7, 5)), select('jpeg'))],
  ],
  '/boolean/main': [
    ['Timing', all(task('/boolean/main'), press(id('analysis-tab-timing')))],
    ['Timing with a clocked output', tick(/D Flip-Flops/)],
  ],
  '/color/main': [
    ['Wheel', button('Wheel')],
    ['OKLCH', button('OKLCH')],
  ],
  '/lorem-ipsum/main': [
    ['Words', button('Words')],
    ['Sentences', button('Sentences')],
    ['List', button('List')],
    ['Characters', button('Characters')],
  ],
  '/scratchpad/main': [['the grid menu', button(/^Grid/)]],
  '/time-date/main': [['Specific year', tab('Specific year')]],
  '/paint/main': [
    ['New', button('New')],
    ['Resize', button('Resize')],
    ['Scale Down', button('Scale Down')],
    ['Canvas Size', button('Canvas Size')],
    ['Rotate / Flip', button('Rotate / Flip')],
    ['Color Styles', button('Color Styles')],
    ['Color Styles, Posterize', all(button('Color Styles'), button('Posterize'))],
    ['Adjustments', button('Adjustments')],
    ['Export as JPEG', all(button(/^Export/), button('JPEG'))],
    ['Fill Bucket', button(/^Fill Bucket/)],
    ['Text', button(/^Text \(T\)/)],
  ],
  '/resistor/main': [
    ['Bands & Export', tab('Bands & Export')],
    ['Combinations', tab('Combinations')],
    ['Design', tab('Design')],
    ['Design, parts that track', (page) => click(page, page.getByRole('radio', { name: 'Parts track' }).first())],
  ],
  '/smith-chart/main': [['the exercise E1', all(tab('Learn & Challenges'), button(/^E1/))]],
  '/stimulus/main': [
    ['PRBS', tab('PRBS')],
    ['Ramp', tab('Ramp')],
    ['levels of 6 bits', button('0…63 (6b)')],
    ['noise', tick('Additive noise')],
    ['jitter', tick('Timing jitter')],
    ['clipping', tick('Rail clamp')],
    ['CSV', tab('CSV')],
    ['WAV', tab('WAV')],
  ],
  '/qrcode/main': [['Style & Export', press('#qrgen-tab-style')]],
  '/3d-viewer/main': [['the positions of two files', (page) => choose(page, page.getByRole('button', { name: 'Select 3D file' }).first(), stlBox(10, 20, 30), stlBox(5, 5, 5))]],
  '/pcb-viewer/main': [['a pick-and-place file over Gerber', all((page) => choose(page, page.getByRole('button', { name: 'Select files' }).first(), GERBER, PLACEMENT), (page) => click(page, page.locator('main summary', { hasText: 'Columns, units and position' }).first(), { timeout: 15_000 }))]],
  '/plotter/main': [
    ['a tone, the Inspector', all(task('/plotter/main'), press('main button[aria-label="Inspector"], main button:text-is("Inspector")'))],
    ['the cursors of a measurement', press(id('plotter-chip-amp'))],
    ['the export setup', press(id('plotter-open-export'))],
    ['Send to the FFT tool, with choices', all(press(id('plotter-tb-send-advanced')), press(id('plotter-send-reduce')))],
  ],
  '/fft/main': [
    ['a tone, its settings', task('/fft/main')],
    ['the limit of a headline tile', press(id('fft-tile-menu-M-SNR'))],
    ['Coherent setup', press(id('fft-open-coherent'))],
  ],
  '/em-sim/main': [
    ['Trace', press('#emsim-wb-tab-trace')],
    ['Via', press('#emsim-wb-tab-via')],
  ],
  '/serial-monitor/main': [
    ['a macro that repeats', all(task('/serial-monitor/main'), press(id('serial-macro-add')), press(id('serial-macro-repeat')))],
    ['a capture by its word', all(press(id('serial-capture-new')), pick('serial-cb-add', 'word'))],
    ['a logger that rotates by size', all(press(id('serial-logger-new')), pick('serial-le-rotate-kind', 'size'))],
    ['a logger that rotates by time', pick('serial-le-rotate-kind', 'every')],
    ['a logger that starts after lines', pick('serial-le-start-kind', 'lines')],
    ['a logger that starts after seconds', all(pick('serial-le-start-kind', 'now'), pick('serial-le-start-kind', 'after'))],
  ],
  '/pdf/reader': [['a file', pdfFile]],
  '/pdf/compress': [['a file, Custom', all(pdfFile, tick(/^Custom/))]],
  '/pdf/crop': [['a file', pdfFile]],
  '/pdf/edit': [['a file, Text', all(pdfFile, button('Text'))]],
  '/pdf/extract-images': [['a file', pdfFile], ['Detect & crop figures', tab('Detect & crop figures')]],
  '/pdf/images-to-pdf': [['a picture', (page) => choose(page, page.locator('main button:visible', { hasText: /^Select images/ }).first(), png(7, 5))]],
  '/pdf/nup': [['a file', pdfFile], ['pages per sheet of one\'s own', select('custom')]],
  '/pdf/page-numbers': [['a file', pdfFile]],
  '/pdf/pdf-to-images': [['a file, JPEG', all(pdfFile, select('jpeg'))], ['a DPI of one\'s own', select('custom')]],
  '/pdf/redact': [['a file', pdfFile]],
  '/pdf/repair': [['a file, Visual rescue', all(pdfFile, tick(/^Visual rescue/))]],
  '/pdf/resize': [['a file', pdfFile], ['a size of one\'s own', select('custom')]],
  '/pdf/sign': [['a file, a text stamp', all(pdfFile, button(/Text stamp/))]],
  '/pdf/split': [['a file, every N pages', all(pdfFile, tick(/^Every/))], ['by size', tick(/size/i)]],
  '/pdf/watermark': [['a file', pdfFile]],
};

/** Closes the dialog an opener left open, as a visitor does: Escape, and once more for a menu inside it. */
export async function closeDialog(page) {
  const open = () => page.evaluate(() => [...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')].some((e) => e.getBoundingClientRect().width > 0));
  for (let i = 0; i < 2 && (await open()); i++) {
    await key(page, 'Escape');
    try { await waitFor('the dialog closed', async () => !(await open()), { timeout: 1500, every: 60 }); } catch { /* once more */ }
  }
  if (await open()) throw new Error('the dialog does not close with Escape');
}
