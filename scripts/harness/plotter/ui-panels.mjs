// npm run ui, area "panels" (B1): the trace picker of Histogram and Eye mode (F15), the Calculator's chips (F18,
// F50) and the Open files button while a file opens (F46).

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, expect, section, skip } from './lib.mjs';
import { closeArea, diffBox, frames, openArea, openFiles, readState, settle, snap } from './ui-lib.mjs';

const VIEW = { width: 1440, height: 1800 };

/** F15: in `mode`, the picker of the Figure & code tab shows the trace drawn, and choosing another redraws with it. */
async function modePicker(page, mode) {
  const b = await readState(page);
  await page.locator('[data-testid=plotter-mode-select]').selectOption(mode);
  await settle(page, b, (s) => s.figure.mode === mode);
  await page.getByRole('tab', { name: 'Figure & code' }).click();
  const picker = page.locator('[data-testid=plotter-mode-trace]').first();
  await picker.waitFor({ timeout: 8000 }).catch(() => {}); // the Style panel loads on first use (P5)
  if (!(await picker.count())) { expect(`${mode}: the trace picker is shown`, ['no [data-testid=plotter-mode-trace] in the Figure & code tab']); return; }
  const opts = await picker.evaluate((el) => [...el.options].map((o) => ({ value: o.value, label: o.textContent })));
  const first = await picker.inputValue();
  const st0 = await readState(page);
  const firstVisible = st0.traces.find((t) => t.visible)?.id;
  expect(`${mode}: the picker shows the trace drawn (the first visible one by default)`, [
    opts.length < 2 ? `only ${opts.length} option(s)` : '',
    first !== firstVisible ? `shows ${first}, first visible trace is ${firstVisible}` : '',
  ], `${opts.map((o) => o.label).join(', ')}; shows ${opts.find((o) => o.value === first)?.label}`);
  await frames(page);
  await snap(page, `${mode}-first`);
  const other = opts.find((o) => o.value !== first);
  const b2 = await readState(page);
  await picker.selectOption(other.value);
  const key = mode === 'eye' ? 'eye' : 'histogram';
  const st = await settle(page, b2, (s) => s.figure[key]?.traceId === other.value);
  await frames(page);
  await snap(page, `${mode}-other`);
  const d = await diffBox(page, `${mode}-first`, `${mode}-other`);
  expect(`${mode}: choosing another trace in the picker draws that trace`, [
    st.ok ? '' : `figure.${key}.traceId is ${st.state.figure[key]?.traceId}`,
    (await picker.inputValue()) === other.value ? '' : 'the picker does not show the chosen trace',
    d.count < 200 ? `the canvas barely changed (${d.count} px)` : '',
  ], `${other.label}: figure.${key}.traceId set, ${d.count} px redrawn`);
}

/** F18, F50: chips insert at the caret, a function chip wraps the selection, and the formula is accepted. */
async function chips(page) {
  const b = await readState(page);
  await page.locator('[data-testid=plotter-mode-select]').selectOption('line');
  await settle(page, b, (s) => s.figure.mode === 'line');
  await page.getByRole('tab', { name: 'Calculator' }).click();
  const input = page.locator('[data-testid=plotter-calc-expr]');
  await input.waitFor({ timeout: 5000 });
  const chip = page.locator('[data-testid=plotter-calc-signal-chips] button').first();
  const ref = await chip.getAttribute('data-ref');
  const name = await chip.innerText();
  await input.fill('1 +  * 2');
  await input.evaluate((el) => { el.focus(); el.setSelectionRange(4, 4); });
  await chip.click();
  const v1 = await input.inputValue();
  expect('signal chip inserts at the caret', [v1 === `1 + ${ref} * 2` ? '' : `field reads "${v1}"`], `"${name}" inserted as ${ref}: "${v1}"`);
  await input.evaluate((el, n) => { el.focus(); el.setSelectionRange(4, 4 + n); }, ref.length);
  await page.locator('[data-testid=plotter-calc-function-chips] button', { hasText: /^diff\(\)$/ }).click();
  const v2 = await input.inputValue();
  expect('function chip wraps the selection', [v2 === `1 + diff(${ref}) * 2` ? '' : `field reads "${v2}"`], `"${v2}"`);
  const before = await readState(page);
  await input.press('Enter');
  const st = await settle(page, before, (s) => s.traces.some((t) => t.expression === v2), 6000);
  const err = await page.evaluate(() => (document.querySelector('section')?.innerText.match(/(Unknown signal|Unexpected|requires)[^\n]*/) ?? [null])[0]);
  expect('the formula made with the chips evaluates into a derived trace', [st.ok ? '' : 'no derived trace with that formula', err ? `error: ${err}` : ''], `trace "${st.state.traces.find((t) => t.expression === v2)?.label}"`);
}

/** F46: while a file opens, the Open files button says "Opening…", never "Exporting…". */
async function openingLabel(page) {
  const file = join(OUT, 'gen-1M-2ch.npz');
  if (!existsSync(file)) { skip('Open files label while opening', 'fixture missing: run npm run fixtures'); return; }
  await page.click('[data-testid=sidebar-tab-data]');
  await page.locator('[data-testid=plotter-data-panel]').waitFor({ timeout: 8000 }); // loads on first use (P5)
  await page.evaluate(() => {
    const panel = document.querySelector('[data-testid=plotter-data-panel]');
    const seen = (window.__openLabels = new Set());
    const take = () => panel.querySelectorAll('button').forEach((b) => { if (b.disabled) seen.add(b.innerText.trim()); });
    window.__openObserver = new MutationObserver(take);
    window.__openObserver.observe(panel, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  const r = await openFiles(page, [file], 60000);
  const labels = await page.evaluate(() => { window.__openObserver.disconnect(); return [...window.__openLabels]; });
  expect('Open files reads "Opening…" while a file opens', [
    r.done?.ok ? '' : `not opened: ${r.done ? r.done.error : 'no answer within 60 s'}`,
    labels.includes('Opening…') ? '' : `busy labels seen: ${labels.join(' | ') || 'none'}`,
    labels.some((l) => /Export/.test(l)) ? 'reads "Exporting…"' : '',
  ], `busy labels: ${labels.join(' | ')}`);
}

export async function runPanels(browser, base) {
  section('panels');
  const { context, page } = await openArea(browser, base, 'panels', { viewport: VIEW });
  try {
    await modePicker(page, 'histogram');
    await modePicker(page, 'eye');
    await chips(page);
    await openingLabel(page);
  } finally {
    await closeArea('panels', context, page);
  }
}
