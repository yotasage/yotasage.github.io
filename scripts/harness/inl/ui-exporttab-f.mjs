// Area `exporttab` part 6 (step K18c of docs/inl-dnl/backlog-sweep.md, BL452): the data row "Python script of every
// chart, with the numbers" saves one script per source: on the example with the pair accepted for log A and for the
// pair, and on the ADC fixture for its log. Each script is run in Python (scripts/harness/inl/py-util.mjs, as check-py)
// with INL_PY_CHECK=1: it exits 0, prints the report's numbers (its title, the files read, the summary), lists every chart
// with --list, draws every chart listed (one check line each) and saves each one's PDF and PNG beside it.
// Called by ui-exporttab.mjs at its end. Skipped with a note without Python, numpy or matplotlib.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { acceptPair, openExport } from './ui-exporttab.mjs';
import { download, text } from './ui-exporttab-c.mjs';
import { findPython, runPy } from './py-util.mjs';

const ROW = '[data-testid=inl-xt-data-row][data-kind="session-python"]';

/** The row's source options (value, label). */
async function sourcesOf(page) {
  const sel = `${ROW} [data-testid=inl-xt-data-source]`;
  if (!(await page.locator(sel).count())) return [{ v: await page.getAttribute(ROW, 'data-pick'), l: await page.evaluate((r) => document.querySelector(`${r} [class*=src]`)?.textContent ?? '', ROW) }];
  // K28: as saveFor, the row in view first (a scroll by the click closes the list), and the list there before it is read.
  await page.locator(ROW).scrollIntoViewIfNeeded();
  await page.click(sel);
  await page.waitForSelector('[data-testid=inl-xt-data-source-list] [role=option]', { timeout: 5000 }).catch(() => {});
  const opts = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-data-source-list] [role=option]')].map((e) => ({ v: e.dataset.value, l: e.textContent.trim() })));
  await page.keyboard.press('Escape');
  return opts;
}

async function saveFor(page, v) {
  const sel = `${ROW} [data-testid=inl-xt-data-source]`;
  if (await page.locator(sel).count()) {
    // K25a: the row in view first, so its list opens where it stays (a row added above moved it to the fold).
    await page.locator(ROW).scrollIntoViewIfNeeded();
    await page.click(sel);
    await page.click(`[data-testid=inl-xt-data-source-list] [role=option][data-value="${v}"]`);
  }
  await page.locator(ROW).scrollIntoViewIfNeeded();
  return download(page, () => page.click(`${ROW} [data-testid=inl-xt-data-save]`), 120000);
}

/** Runs a saved script: its listed charts, its check lines, its files. */
async function runScript(python, dir, d) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const file = join(dir, d.name);
  writeFileSync(file, d.bytes);
  const list = await runPy(python, file, dir, {}, 60000, ['--list']);
  const charts = list.out.split(/\r?\n/).filter((l) => /^[a-z-]+: /.test(l)).map((l) => l.split(':')[0]);
  const r = await runPy(python, file, dir, { INL_PY_CHECK: '1' }, 600000);
  const checks = r.out.split(/\r?\n/).filter((l) => l.startsWith('INL_PY_CHECK '));
  const src = text(d.bytes);
  const stems = [...src.matchAll(/fig\.savefig\(os\.path\.join\(HERE, "([^"]+)\.pdf"\)\)/g)].map((m) => m[1]);
  const files = stems.every((s) => existsSync(join(dir, `${s}.pdf`)) && existsSync(join(dir, `${s}.png`)));
  return { code: r.code, err: r.err.trim().split('\n').slice(-2).join(' | '), charts, checks, files, stems, out: r.out, src };
}

export async function exportK18cChecks(browser, base, h) {
  const { openPage, waitSummary, OUT } = h;
  // ui.mjs' ok returns nothing: this one returns the condition.
  const ok = (cond, what, detail = '') => {
    h.ok(cond, what, detail);
    return !!cond;
  };
  console.log('  -- K18c: the session\'s Python script of every chart');
  const python = findPython();
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await acceptPair(page, waitSummary);
  await openExport(page);
  await page.waitForSelector(ROW, { timeout: 20000 });
  const opts = await sourcesOf(page);
  ok(opts.length >= 3 && !opts.some((q) => q.v === '*'), 'the session script row offers each source on its own (A, B, the pair), no "every source"', JSON.stringify(opts));
  const words = await page.evaluate((r) => document.querySelector(`${r} span`)?.textContent ?? '', ROW);
  ok(words === 'Python script of every chart, with the numbers', 'the row is named in English', words);
  const runs = [];
  for (const q of opts.filter((x) => x.v === 'dac:log:A' || x.v === 'dac:pair')) {
    const d = await saveFor(page, q.v);
    if (!ok(!!d && d.name.endsWith('_all_charts_matplotlib.py'), `${q.l}: the script is saved`, d?.name ?? 'no download')) continue;
    if (!python) continue;
    const r = await runScript(python, join(OUT, 'session', q.v.replace(/\W+/g, '_')), d);
    runs.push([q.l, r]);
  }
  await o.context.close();

  const ad = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=adc');
  await ad.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3 && document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 90000 }).catch(() => {});
  await ad.page.waitForTimeout(500);
  await openExport(ad.page);
  await ad.page.waitForSelector(ROW, { timeout: 20000 });
  const aopts = await sourcesOf(ad.page);
  const adc = aopts.find((q) => q.v?.startsWith('adc:'));
  if (ok(!!adc, 'the ADC fixture offers the session script of an ADC log', JSON.stringify(aopts))) {
    const d = await saveFor(ad.page, adc.v);
    if (ok(!!d, `${adc.l}: the script is saved`) && python) runs.push([adc.l, await runScript(python, join(OUT, 'session', 'adc'), d)]);
  }
  await ad.context.close();

  if (!python) {
    console.log('  NOTE Python with numpy and matplotlib not found: the session scripts are not run');
    return;
  }
  for (const [name, r] of runs) {
    const dac = !/adc/i.test(r.charts.join(','));
    ok(r.code === 0, `${name}: the script runs`, r.err);
    ok(r.charts.length >= (dac ? 8 : 2) && r.checks.length === r.charts.length && r.stems.length === r.charts.length && r.files,
      `${name}: --list names ${r.charts.length} charts (${r.charts.join(', ')}), ${r.checks.length} drawn, each one's PDF and PNG saved`, `${r.stems.length} stems, files ${r.files}`);
    ok(r.out.includes('SHA-256') && /\n[^\n]+\n {2}\S/.test(r.out) && r.src.includes('REPORT = {') && r.src.includes('"summary": [\n        ('), `${name}: the report's numbers are printed (the files with their SHA-256, the summary)`, r.out.split('\n').slice(0, 6).join(' | '));
  }
}
