// F2 fix (docs/plotter/notes-F2.md): one current trace. Area "current": a fresh CSV of time and two value columns
// (`a` within ±1, `b` within ±2) opened before any trace is chosen. Every part that names "the trace" must name the
// same one (lib/plotter/currentTrace.ts): the trace list's highlighted row (`plotter-trace-row` with `data-current`),
// the status line's points tip, the Inspector opened from that row, and in Histogram the Inspector's "Histogram of"
// list against the trace the plot draws (its X range from `window.__plotter.domains()`: a's within ±1, b's beyond).
// Then the same after hiding that trace, after removing it, and after Undo.
import { expect, section } from './lib.mjs';
import { choose, closeArea, openArea, openFiles, readState, settle, showFigure, valueOf, waitFor, whenIdle } from './ui-lib.mjs';

function csv() {
  const NL = String.fromCharCode(10);
  const rows = ['time,a,b'];
  for (let i = 0; i < 400; i++) rows.push([i * 1e-3, Math.sin(i / 10), 2 * Math.cos(i / 7)].map((v) => v.toFixed(6)).join(','));
  return Buffer.from(rows.join(NL) + NL);
}

/** What each part names: ids, labels mapped to ids through the autosave's traces. */
async function names(page, traces) {
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  const raw = await page.evaluate(() => {
    const ins = document.querySelector('[data-testid=plotter-right-inspector]');
    return {
      list: document.querySelector('[data-testid=plotter-trace-row][data-current=true]')?.getAttribute('data-trace-id') ?? null,
      status: /\(([^)]*)\)/.exec(document.querySelector('[data-testid=plotter-status-points]')?.getAttribute('title') ?? '')?.[1] ?? null,
      inspector: ins?.getAttribute('data-target') === 'trace' ? (document.querySelector('[data-testid=plotter-inspector-title]')?.getAttribute('title') ?? '').replace(/^.*? · /, '') : null,
    };
  });
  const id = (label) => traces.find((t) => t.label === label)?.id ?? (label === null ? null : `?${label}`);
  return { list: raw.list, status: id(raw.status), inspector: raw.inspector === null ? null : id(raw.inspector) };
}

const agree = (n, want, withInspector) => [
  n.list === want ? '' : `trace list ${n.list}`,
  n.status === want ? '' : `status line ${n.status}`,
  !withInspector || n.inspector === want ? '' : `Inspector ${n.inspector}`,
];

async function waitNames(page, traces, want, withInspector) {
  let n = null;
  await waitFor(page, async () => { n = await names(page, traces); return agree(n, want, withInspector).every((p) => !p); }, 8000, 100);
  return n;
}

async function setMode(page, mode) {
  const b = await readState(page);
  await choose(page.locator('[data-testid=plotter-mode-select]'), mode);
  await settle(page, b, (s) => s?.figure.mode === mode, 15000);
  await whenIdle(page);
}

/** Histogram: the trace the Inspector's list names and the trace the plot draws (by its X range). */
async function histogram(page, A, B) {
  await setMode(page, 'histogram');
  await showFigure(page);
  const sel = page.locator('[data-testid=plotter-mode-trace]');
  await sel.waitFor({ state: 'visible', timeout: 8000 });
  let out = null;
  await waitFor(page, async () => {
    const listed = await valueOf(sel);
    const x = (await page.evaluate(() => window.__plotter.domains()))?.x ?? null;
    const drawn = !x ? null : Math.max(Math.abs(x[0]), Math.abs(x[1])) <= 1.05 ? A.id : Math.max(Math.abs(x[0]), Math.abs(x[1])) >= 1.5 ? B.id : null;
    out = { listed, drawn, x };
    return listed !== null && listed === drawn;
  }, 8000, 100);
  await setMode(page, 'line');
  return out;
}

export async function runCurrent(browser, base) {
  section('current trace (F2 fix)');
  const { context, page } = await openArea(browser, base, 'current', { start: 'keep' });
  try {
    const r = await openFiles(page, [{ name: 'two-values.csv', mimeType: 'text/csv', buffer: csv() }], 30000);
    if (!r.done?.ok) throw new Error(`the CSV did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
    const s0 = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.length === 2 ? s : null; }, 8000, 100);
    if (!s0) throw new Error('no autosave with two traces');
    const A = s0.traces.find((t) => t.label === 'a');
    const B = s0.traces.find((t) => t.label === 'b');
    if (!A || !B) throw new Error(`traces ${s0.traces.map((t) => t.label).join(', ')}`);
    const traces = s0.traces;

    // 1. Nothing chosen: the list, the status line and the Histogram (list and plot) name the first visible trace.
    const n1 = await waitNames(page, traces, A.id, false);
    const h1 = await histogram(page, A, B);
    expect(
      'a fresh two-column CSV: the trace list, the status line, the Inspector\'s "Histogram of" and the histogram drawn name the same trace (a)',
      [...agree(n1, A.id, false), h1?.listed === A.id ? '' : `Histogram of ${h1?.listed}`, h1?.drawn === A.id ? '' : `drawn ${h1?.drawn} (X ${JSON.stringify(h1?.x)})`],
      `${A.id} everywhere`
    );

    // 2. The Inspector opened from the highlighted row names that trace, as the status line does.
    await page.locator(`[data-testid=plotter-trace-row][data-trace-id="${A.id}"] [data-testid=plotter-trace-inspect]`).click();
    const n2 = await waitNames(page, traces, A.id, true);
    expect('the Inspector opened on the highlighted row names the trace the status line names', agree(n2, A.id, true), `a (${A.id})`);

    // 3. Hidden: the choice stays everywhere; the Histogram list and plot both move to the first visible (b).
    const b3 = await readState(page);
    await page.locator(`[data-testid=plotter-trace-row][data-trace-id="${A.id}"] button[aria-label^="Toggle"]`).click();
    await settle(page, b3, (s) => s?.traces?.find((t) => t.id === A.id)?.visible === false, 8000);
    await whenIdle(page);
    const n3 = await waitNames(page, traces, A.id, true);
    const h3 = await histogram(page, A, B);
    expect(
      'after hiding that trace: the list, the status line and the Inspector still agree (a, the choice), and "Histogram of" names the trace the histogram draws (b)',
      [...agree(n3, A.id, true), h3?.listed === B.id ? '' : `Histogram of ${h3?.listed}`, h3?.drawn === B.id ? '' : `drawn ${h3?.drawn} (X ${JSON.stringify(h3?.x)})`],
      `a chosen, b drawn and listed`
    );

    // 4. Removed (from the Inspector): every part names the first visible trace (b); Undo brings a back everywhere.
    await page.locator(`[data-testid=plotter-trace-row][data-trace-id="${A.id}"] [data-testid=plotter-trace-inspect]`).click();
    await page.locator('[data-testid=plotter-inspector-remove-trace]').waitFor({ state: 'visible', timeout: 8000 });
    const b4 = await readState(page);
    await page.locator('[data-testid=plotter-inspector-remove-trace]').click();
    await settle(page, b4, (s) => s?.traces?.length === 1, 8000);
    await whenIdle(page);
    const n4 = await waitNames(page, traces, B.id, true);
    const b5 = await readState(page);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Control+z');
    await settle(page, b5, (s) => s?.traces?.length === 2, 8000);
    await whenIdle(page);
    const n5 = await waitNames(page, traces, A.id, true);
    expect(
      'after removing that trace every part names b, and after Undo every part names a again',
      [...agree(n4, B.id, true).map((p) => p && `removed: ${p}`), ...agree(n5, A.id, true).map((p) => p && `undone: ${p}`)],
      'b, then a'
    );
  } finally {
    await closeArea('current', context, page);
  }
}
