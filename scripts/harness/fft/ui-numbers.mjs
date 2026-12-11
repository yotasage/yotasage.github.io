// Area `numbers` of `npm run ui` (U4a, findings P19 and P7; milestones.md U4a "Done when"): the page's numbers come
// from one formatter (lib/fft/format.ts) and its words name the floor and the windows one way. The page's visible text
// (innerText, the figure's title, axis labels and line labels from the plot's data-*, every badge) is read in the
// states the other areas visit: each plot view and dock tab of the 12-bit example, cursors A and B with their band, a
// pinned marker, the hover, the coherent setup, Welch, CZT, Kaiser, the other examples (non-coherent, the SPICE record's
// resampling, ΔΣ, two tones, interleaved), and the spectrum in Norwegian. It fails on P19's forms (a number with a
// padded zero after the point before a unit that takes significant figures: "940.0 mVpk", "1753.0000 coherent",
// "-596.0 nV", "1.00 bins"; dB values keep their fixed decimals and are not flagged), on P7's old words ("Mean bin
// floor", a window by its id such as "blackman-harris"), and when the floor's switch and its line on the plot, or a
// Welch analysis's title, do not say the same thing. U4b-1 (P6, P17): it also fails on a developer code in the text or
// a tooltip (`DEV_CODES`: the metrics' export codes such as `snr:excl-H2..H10`, `thdn:-SNDR`, `enob:fs-corr`), read in
// the same states plus the Theory tab (each metric's convention), and when the conditions under Results do not name
// the estimator, the window, the band, the harmonics and the conventions in words, in English and Norwegian.
// U4c-1 (P18): and on a check's id (`CHECK_IDS`) in the same states. U5b-2 (BL307): those states include the Compare
// tab with every example opened, whose Checks column must have checks to word.
import { check, closeArea, idle, note, openArea, openMenu, pick, plot, stored, waitFor } from './ui-lib.mjs';
import { runTwoTone } from './ui-twotone.mjs';

const A = 'numbers';
const VIEW = { width: 1440, height: 900 };
const VIEWS = ['spectrum', 'time', 'harmonics', 'window', 'intnoise'];
const DOCK_TABS = ['harmonics', 'spurs', 'window', 'compare', 'cursors', 'markers'];
const EXAMPLES = ['Non-coherent Audio', 'SPICE Var-Step', '2nd-order ΔΣ', 'Two-Tone IMD3', '4-ch Interleaved'];
const SETTINGS = [['fft-est', 'welch', 'Welch'], ['fft-est', 'czt', 'CZT'], ['fft-window', 'kaiser', 'Kaiser']];

/**
 * P19: a number with a zero padded after the point, before a unit with an SI prefix or a count's word: 940.0 mVpk,
 * -596.0 nV, 0.0100 %, 1753.0000 coherent, 1.00 bins. The dB family (dB, dBc, dBFS, …) is left out: its decimals are
 * fixed by kind.
 */
export const PADDED = /(?<![\w.])[-−]?\d+\.\d*0(?=\s?(?:[TGMkmµunpf]?(?:Vpk|Vrms|V|Hz|S\/s|s|W|B|J\/step)(?![A-Za-z])|%|coherent\b|cyc\b|cycles\b|bins?\b|samples\b))/g;
/** P7: the old words: the floor's second name, a window by its id where a label names it (prose may say "the rectangular window"). */
export const OLD_WORDS = /Mean bin floor|Snittgulv per bin|\b(?:blackman-harris|flattop)\b|(?:[·(:,]|—)\s*(?:rectangular|hann|hamming|blackman|nuttall|kaiser|chebyshev|gaussian|tukey|bartlett)\b/g;

/**
 * U4b-1 (P6): a developer code: a lowercase token with a colon and no space after it (`snr:excl-…`, `thd:H2..H10:neg`,
 * `worst:H3`, `bins:12–16`, `band:…`), `..H<n>`, or one of the metrics' hyphenated codes. Links (`https://`) and
 * times do not match, nor the site footer's content hash (`sha256:…`, the site's, not the tool's).
 * lib/fft/resultsWords.test.ts uses the same pattern on every metric's words.
 */
export const DEV_CODES = /\b(?!sha256:)[a-z][a-z0-9]*(?:-[a-z0-9]+)*:[^\s/]|\.\.H\d|\bH2\.\.Hn\b|\b(?:excl|incl)-|\bfs-corr\b|\bnon-harm\b|\bfolded-bins\b|log-of-mean-power|all-noise-as-jitter|-SNDR\b/g;

/**
 * U4c-1 (P18): a check's id (C1–C15, or a code such as C-LEAK) and the checks' old English-only header ("3 item(s)").
 * The ids stay in `data-check` and in the results exports.
 */
export const CHECK_IDS = /\bC(?:1[0-5]|[1-9])\b|\bC-[A-Z]{2,}\b|\b\d+ item\(s\)/g;

/** The page's visible text and the plot's words that are drawn on the canvas (title, axis labels, lines, badges). */
const pageText = () => {
  const parts = [document.body.innerText];
  const p = document.querySelector('[data-testid=fft-plot]');
  if (p) parts.push(p.dataset.title ?? '', p.dataset.xlabel ?? '', p.dataset.ylabel ?? '', ...(p.dataset.lines ?? '').split('|'));
  for (const e of document.querySelectorAll('[data-badges]')) for (const b of (e.dataset.badges ?? '').split(';')) parts.push(b.split('|')[2] ?? '');
  // U4b-1: the tooltips (a Results row's convention) are text the visitor reads too.
  for (const e of document.querySelectorAll('[data-testid=fft-shell] [title]')) if (e.getClientRects().length > 0) parts.push(e.getAttribute('title'));
  return parts.join('\n');
};

/** Every match of `re` in the collected texts, as "state: …match…" with a little context. */
function finds(texts, re) {
  const out = [];
  for (const [state, text] of texts) {
    for (const m of text.matchAll(re)) {
      const from = Math.max(0, m.index - 24);
      out.push(`${state}: "${text.slice(from, m.index + m[0].length + 16).replace(/\s+/g, ' ').trim()}"`);
    }
  }
  return [...new Set(out)];
}

async function undo(page) {
  await page.locator('[data-testid=fft-undo]').click();
  await idle(page);
}

async function openDock(page) {
  if (!(await page.evaluate(() => document.querySelector('[data-testid=fft-shell]').hasAttribute('data-dock-open')))) await page.locator('[data-testid=fft-toggle-dock]').click();
}

async function dockTab(page, d) {
  await page.locator(`[data-testid=fft-dock-tab-${d}]`).click();
  await waitFor(page, () => page.evaluate((t) => document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab === t, d), 3000);
  await page.waitForTimeout(150);
}

/** Cursors A and B over the spectrum (C, then Shift+C), a pinned marker (M) and the hover left on the plot. */
async function marks(page) {
  const box = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
  const at = (fx) => [box.x + box.width * fx, box.y + box.height * 0.5];
  await page.mouse.move(...at(0.3));
  await page.waitForTimeout(120);
  await page.keyboard.press('c');
  await page.mouse.move(...at(0.55));
  await page.waitForTimeout(120);
  await page.keyboard.press('Shift+C');
  await page.mouse.move(...at(0.42));
  await page.waitForTimeout(120);
  await page.keyboard.press('m');
  await page.mouse.move(...at(0.47));
  await page.waitForTimeout(200);
}

async function walk(page, texts) {
  const take = async (state) => texts.push([state, await page.evaluate(pageText)]);
  await openDock(page);
  for (const v of VIEWS) {
    await page.locator(`[data-testid=fft-plot-tab-${v}]`).click();
    await page.waitForTimeout(200);
    await take(`view ${v}`);
  }
  await page.locator('[data-testid=fft-plot-tab-spectrum]').click();
  await idle(page);
  await marks(page);
  for (const d of DOCK_TABS) {
    await dockTab(page, d);
    await take(`12-bit, dock ${d}, cursors, marker, hover`);
  }
  await page.mouse.move(0, 0);
  // U4b-1: the Theory, with each metric's convention (U7: the Theory tab; the conditions are read before it hides them).
  texts.conditions = await conditionsText(page);
  await page.locator('[data-testid=fft-ws-tab-theory]').click();
  await page.waitForSelector('[data-testid=fft-theory-content]', { timeout: 15_000 });
  await take('Theory tab');
  await page.keyboard.press('Escape');
  await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-theory]')), 3000);
  await page.locator('[data-testid=fft-open-coherent]').first().click();
  await page.waitForSelector('[data-testid=fft-coherent]');
  await page.waitForFunction(() => document.querySelector('[data-testid=fft-coh-f0]')?.dataset.f0 !== '');
  await waitFor(page, () => page.locator('[data-testid=fft-coh-table] tbody tr').count(), 15_000);
  await take('coherent setup');
  await page.locator('[data-testid=fft-coh-cancel]').click();
  for (const [id, value, what] of SETTINGS) {
    await pick(page, id, value);
    await idle(page);
    for (const v of ['spectrum', 'window', 'time']) {
      await page.locator(`[data-testid=fft-plot-tab-${v}]`).click();
      await page.waitForTimeout(200);
      await take(`${what}, view ${v}`);
    }
    await page.locator('[data-testid=fft-plot-tab-spectrum]').click();
    if (value === 'welch') {
      texts.welchTitle = (await plot(page)).title;
      texts.welchConditions = await conditionsText(page);
    }
    await undo(page);
  }
  for (const name of EXAMPLES) {
    await page.getByRole('button', { name, exact: true }).click();
    await idle(page);
    await dockTab(page, 'harmonics');
    await take(`example ${name}`);
    await dockTab(page, 'spurs');
    await take(`example ${name}, spurs`);
  }
  // U5b-2 (BL307): the Compare tab with every example opened (each a dataset, several with checks), its Checks column.
  await dockTab(page, 'compare');
  await waitFor(page, () => page.evaluate(() => { const r = [...document.querySelectorAll('[data-testid=fft-compare-row]')]; return r.length > 2 && r.every((x) => x.dataset.state === 'done'); }), 60_000);
  texts.compareChecks = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-compare-checks]')].map((c) => +c.dataset.checks));
  await take('Compare tab with every example');
}

/** The conditions under Results, one line each. */
const conditionsText = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-conditions] li')].map((l) => l.textContent.trim()));

/** The floor's switch in the Show menu and its line on the plot, in the page's language. */
async function floorWords(page) {
  await page.locator('[data-testid=fft-plot-tab-spectrum]').click();
  await idle(page);
  await openMenu(page, 'fft-show-menu');
  const sw = (await page.locator('[data-testid=fft-noise-floor]').locator('xpath=..').innerText()).trim();
  await page.keyboard.press('Escape');
  const lines = ((await plot(page)).lines ?? '').split('|');
  return { sw, line: lines.find((l) => l.startsWith(sw)) ?? lines.join(' | ') };
}

export async function runNumbers(browser, base) {
  const texts = [];
  let { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  let en;
  try {
    en = await floorWords(page);
    await walk(page, texts);
  } finally {
    await closeArea(A, context, page);
  }
  ({ context, page } = await openArea(browser, base, `${A}-nb`, { viewport: VIEW, init: [stored('site.lang', 'nb')] }));
  let nb;
  try {
    await page.waitForFunction(() => document.documentElement.lang === 'nb');
    nb = await floorWords(page);
    texts.push(['nb spectrum', await page.evaluate(pageText)]);
    texts.nbConditions = await conditionsText(page);
    await openDock(page);
    await marks(page);
    await dockTab(page, 'cursors');
    texts.push(['nb dock cursors, hover', await page.evaluate(pageText)]);
  } finally {
    await closeArea(`${A}-nb`, context, page);
  }
  note(A, 'states read', `${texts.length} (${texts.map(([s]) => s).slice(0, 4).join('; ')}; …)`);
  const padded = finds(texts, PADDED);
  check(A, 'no number with padded zeros before a unit that takes significant figures (P19)', padded.length === 0, padded.slice(0, 6).join('; ') || `none in ${texts.length} states`);
  const old = finds(texts, OLD_WORDS);
  check(A, 'no old word: "Mean bin floor", a window by its id (P7)', old.length === 0, old.slice(0, 6).join('; ') || 'none');
  check(A, 'the floor has one name in the switch and on the plot, EN and NB (P7)',
    en.sw === 'Mean floor' && en.line.startsWith('Mean floor (') && nb.sw === 'Snittgulv' && nb.line.startsWith('Snittgulv ('),
    `EN switch "${en.sw}", line "${en.line}"; NB switch "${nb.sw}", line "${nb.line}"`);
  const dev = finds(texts, DEV_CODES);
  check(A, 'no developer code in the page\'s text or tooltips, the Theory tab included (P6)', dev.length === 0, dev.slice(0, 6).join('; ') || `none in ${texts.length} states`);
  const ids = finds(texts, CHECK_IDS);
  const cmp = texts.compareChecks ?? [];
  check(A, 'no check id (C1–C15, C-LEAK) or "N item(s)" header on the page, the checks of every example included, in Results and in the Compare tab’s Checks column (P18, BL307)',
    ids.length === 0 && cmp.length > 2 && cmp.some((n) => n > 0), ids.slice(0, 6).join('; ') || `none in ${texts.length} states; Compare rows with ${cmp.join(', ')} checks`);
  const c = texts.conditions ?? [];
  const w = texts.welchConditions ?? [];
  const nbc = texts.nbConditions ?? [];
  const has = (lines, re) => lines.some((l) => re.test(l));
  const condOk = has(c, /^Single DFT, N = [\d  ]+, fs = \S+ \S*Hz$/) && has(c, /^Window: [^,]+(, chosen by Auto)?$/) && !c.some((l) => /ENBW/.test(l)) && has(c, /^Band: /) &&
    has(c, /^SNR (leaves out|counts) H2–H\d+/) && has(c, /^THD sums H2–H\d+/) && has(c, /^ENOB /) && has(c, /^Noise under DC/) &&
    has(w, /^Welch: \d+ segments of [\d  ]+ with [\d.]+ % overlap \(N = /) &&
    has(nbc, /^Én DFT, N = /) && has(nbc, /^Vindu: [^,]+(, valgt av Auto)?$/) && !nbc.some((l) => /ENBW/.test(l)) && has(nbc, /^Bånd: /) && has(nbc, /^SNR (utelater|regner) H2–H\d+/);
  // U4b-2 (D36, P59): the window line names the window and who chose it; its ENBW is the dock's Window figures' alone.
  check(A, 'the conditions under Results say in words the estimator (DFT; Welch with segments and overlap), window (its ENBW only in the Window figures, D36), band, harmonics and conventions, EN and NB (P17)',
    condOk, `EN: ${c.join(' | ')}; Welch: ${w[1] ?? 'none'}; NB: ${nbc.slice(1, 4).join(' | ')}`);
  const wt = texts.welchTitle ?? '';
  check(A, 'a Welch analysis is titled Welch with its window and segments (P7)', /— Welch, [^,]+, \d+ segments of [\d ]+$/.test(wt), `"${wt}"`);
  // U7h-2 (D45): a two-tone record's products, rail and words (ui-twotone.mjs).
  await runTwoTone(browser, base);
}
