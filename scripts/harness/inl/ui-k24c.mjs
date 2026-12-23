// K24c (docs/inl-dnl/backlog-sweep.md; BL256, BL255, BL251), on the page, with four logs made here (two DACs, A and B,
// C and D: lib/inl/k24cFixture.ts) as HMC8012 files:
// - compare, results, exports (`k24cPairs`, BL251): two pairs, each with the numbers it has opened alone (rail, charts,
//   Codes and visits CSV, clock); the suggestion among the logs left over; swap, unpair, a log removed, undo; the session
//   file in a fresh browser.
// - settings, memory (`k24cOwn`, BL256): one log's own Levels settings: its numbers change, the other logs' do not; the
//   way back, undo, the session file, the link and a reload.
// - overview (`k24cRange`, BL255): a log's own range by Ctrl+drag and typed, the shared one leaving it alone, the pair's
//   words, the way back, undo, the session file and the link.
// Saves k24c-*.png (at most 1000 px wide).
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chartTab } from './ui-strip.mjs';
import { openSection, pickChoice, showLogs, showResults } from './ui-insp.mjs';
import { grab, grabData, SESSION, text } from './ui-exports.mjs';
import { ROOT } from './ui-site.mjs';

let files = null;
/** The four logs' files. */
function fourLogs(join) {
  if (files) return files;
  const build = join(ROOT, 'scripts', 'harness', 'inl', '.build-k24c');
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  const cfg = join(build, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({
    compilerOptions: { lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true, resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: ROOT, typeRoots: [join(ROOT, 'node_modules', '@types')], types: ['node'] },
    files: [join(ROOT, 'lib', 'inl', 'k24cFixture.ts')],
  }));
  const c = spawnSync(join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc'), ['-p', cfg], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (c.status !== 0) throw new Error('the fixture did not compile');
  writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
  const { twoDacs } = createRequire(import.meta.url)(join(build, 'lib', 'inl', 'k24cFixture.js'));
  files = twoDacs().logs.flatMap((l) => l.files).map((f) => ({ name: f.name, b64: Buffer.from(f.text).toString('base64') }));
  return files;
}

async function until(page, f, pred = (v) => !!v, ms = 20000) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f().catch(() => null);
    if (v !== null && pred(v)) return v;
    await page.waitForTimeout(80);
  }
  return null;
}
const guarded = (name, f) => (browser, base, flags, h) => f(browser, base, flags, h).catch((e) => h.ok(false, `K24c ${name} ran to its end`, String(e?.stack ?? e).slice(0, 600)));

/** The page's state: the pairs' boxes, the rail's groups with their numbers, the cards. */
const state = (page) => page.evaluate(() => {
  if (document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false') return null;
  const nums = (g) => Object.fromEntries([...g.querySelectorAll('[data-k]')].filter((e) => e.dataset.value !== undefined).map((e) => [e.dataset.k, e.dataset.value]));
  return {
    pairs: [...document.querySelectorAll('[data-testid=inl-pair]')].map((p) => ({ state: p.dataset.state, id: p.dataset.id ?? null, name: `${p.dataset.p}-${p.dataset.n}`, clock: p.querySelector('[data-testid=inl-clock-chip]')?.textContent ?? '', range: p.querySelector('[data-testid=inl-pair-ranges]')?.textContent ?? '', make: p.querySelector('[data-testid=inl-pair-make]')?.textContent ?? '' })),
    groups: [...document.querySelectorAll('[data-testid=inl-summary-pair], [data-testid=inl-summary-log]')].map((g) => ({ pair: g.dataset.testid === 'inl-summary-pair', id: g.dataset.source, name: g.dataset.name, nums: nums(g) })),
    logs: [...document.querySelectorAll('[data-testid=inl-log]')].map((l) => ({ name: l.dataset.name, id: l.dataset.logId, role: l.querySelector('[data-testid=inl-log-role]')?.textContent ?? '', own: l.querySelector('[data-testid=inl-log-own]')?.textContent ?? '' })),
    undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '',
  };
});
const accepted = (s) => (s?.pairs ?? []).filter((p) => p.state === 'accepted').map((p) => p.name).join(' ');
const group = (s, name) => s?.groups.find((g) => g.name.replace(/\s/g, '').replace('−', '-') === name) ?? null;
const same = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

async function open(h, browser, base, names, { hash = '', view = { width: 1440, height: 1000 }, accept = names.length / 2 } = {}) {
  const o = await h.openPage(browser, base, { viewport: view }, hash);
  const page = o.page;
  await h.dropFiles(page, fourLogs(h.join).filter((f) => names.includes(f.name[0])));
  await until(page, () => state(page), (s) => s.logs.length === names.length && s.groups.length >= names.length);
  for (let k = 0; k < accept; k++) {
    await showLogs(page);
    await page.locator('[data-testid=inl-pair-accept]').first().click();
    await until(page, () => state(page), (s) => s.pairs.filter((p) => p.state === 'accepted').length === k + 1);
  }
  return { ...o, s: await until(page, () => state(page)) };
}
const loadSession = (page, ses) => page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
/** A settings link; with `logs`, the logs' ranges and edits too (K12). */
async function link(page, logs = false) {
  await page.click('[data-testid=inl-file-menu]');
  await page.click(`[data-testid=inl-menu-link${logs ? '-logs' : ''}]`);
  const l = await until(page, () => page.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null));
  return l ? '#' + l.split('#')[1] : null;
}
const rows = (d) => text(d).split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
/** The rows of a visits CSV of these logs (and their pair). */
const rowsOf = (d, names) => rows(d).slice(1).filter((l) => names.some((n) => l.startsWith(`${n},`) || l.startsWith(`"${n}",`)));
const source = (page, id) => pickChoice(page, 'inl-chart-source', id);
const chart = (page) => page.evaluate(() => ({ ...document.querySelector('[data-testid=inl-chart]')?.dataset }));

/** BL251. */
export const k24cPairs = guarded('Pairs', async (browser, base, flags, h) => {
  const { ok, OUT, join } = h;
  console.log('\n=== K24c: two pairs at a time (BL251)');
  const alone = {};
  for (const [p, n] of [['A', 'B'], ['C', 'D']]) {
    const o = await open(h, browser, base, [p, n]);
    ok(o.s.pairs.length === 1 && group(o.s, `${p}-${n}`)?.id === 'pair', `K24c (BL251): ${p} and ${n} alone: one pair, as before`, JSON.stringify(o.s.pairs));
    await showResults(o.page);
    await chartTab(o.page, 'pair');
    const pairChart = await until(o.page, () => chart(o.page), (c) => c.kind === 'pair');
    alone[`${p}-${n}`] = { s: await state(o.page), codes: rows(await grabData(o.page, 'codes-csv', { source: 'dac:pair' })), visits: rowsOf(await grabData(o.page, 'visits-csv'), [p, n, `${p} − ${n}`]), pairChart };
    ok(o.rec.errors.length === 0, `K24c pairs: no page error with ${p} and ${n} alone`, o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }
  const o = await open(h, browser, base, ['A', 'B', 'C', 'D'], { accept: 1 });
  const page = o.page;
  const s1 = await until(page, () => state(page), (s) => s.pairs.length === 2);
  ok(!!s1 && accepted(s1) === 'A-B' && s1.pairs[1].state === 'suggested' && s1.pairs[1].name === 'C-D' && s1.groups.filter((g) => g.pair).length === 1, 'K24c (BL251): with A − B a pair, C and D are suggested, and only A − B has results', JSON.stringify(s1?.pairs));
  await page.click('[data-testid=inl-pair-accept]');
  const s2 = await until(page, () => state(page), (s) => accepted(s) === 'A-B C-D' && s.groups.filter((g) => g.pair).length === 2);
  ok(!!s2 && s2.logs.map((l) => l.role).join('') === 'PNPN', 'K24c (BL251): two pairs, their logs marked P and N', JSON.stringify(s2?.logs));
  const cd = group(s2, 'C-D')?.id;
  ok(group(s2, 'A-B')?.id === 'pair' && /^pair:k\w+:k\w+$/.test(cd ?? ''), 'K24c (BL251): C − D has a source id of its own', cd);
  for (const n of ['A-B', 'C-D']) {
    const one = alone[n];
    ok(same(group(s2, n)?.nums, group(one.s, n)?.nums) && Object.keys(group(s2, n)?.nums ?? {}).length > 3, `K24c (BL251): ${n}'s results are those of the pair opened alone`, JSON.stringify(group(s2, n)?.nums).slice(0, 200));
    ok(s2.pairs.find((p) => p.name === n)?.clock === one.s.pairs[0].clock && !!one.s.pairs[0].clock, `K24c (BL251): ${n}'s clock is that of the pair opened alone`, one.s.pairs[0].clock);
  }
  const visits = await grabData(page, 'visits-csv');
  const levels = rows(await grabData(page, 'levels-csv', { ms: 15000 }).catch(() => ({ bytes: Buffer.from('') })))[0] ?? '';
  for (const [n, id] of [['A-B', 'pair'], ['C-D', cd]]) {
    const one = alone[n];
    const name = n.replace('-', ' − ');
    ok(same(rows(await grabData(page, 'codes-csv', { source: `dac:${id}` })), one.codes), `K24c (BL251): ${n}'s Codes CSV is that of the pair opened alone`, `${one.codes.length} lines`);
    ok(same(rowsOf(visits, [n[0], n[2], name]), one.visits) && one.visits.some((l) => l.includes(name)), `K24c (BL251): ${n}'s visits CSV rows are those of the pair opened alone`, `${one.visits.length} rows`);
    ok(levels.includes(name), `K24c (BL251): the levels over time have a column for ${n}`, levels.slice(0, 200));
    await source(page, id);
    await chartTab(page, 'pair');
    const c = await until(page, () => chart(page), (q) => q.kind === 'pair' && q.source === id);
    const { source: _a, ...x } = c ?? {};
    const { source: _b, ...y } = one.pairChart ?? {};
    // C and D have the third and fourth log's colours here, the first two's when alone.
    const plain = (q) => JSON.parse(JSON.stringify(q).replace(/#[0-9a-f]{6}/gi, '#'));
    const off = Object.keys({ ...x, ...y }).filter((k) => !same(plain({ v: x[k] }), plain({ v: y[k] })));
    ok(!!c && off.length === 0, `K24c (BL251): ${n}'s Pair chart is that of the pair opened alone`, off.map((k) => `${k}: ${x[k]} | ${y[k]}`).join(' ').slice(0, 900));
    for (const k of ['noise', 'drift', 'runs']) {
      if (!(await chartTab(page, k))) continue;
      ok(!!(await until(page, () => chart(page), (q) => q.kind === k && q.source === id, 8000)), `K24c (BL251): ${n} has its ${k} chart`);
    }
  }
  await chartTab(page, 'logs');
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 1000, height: 1000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, 'k24c-logs-1000.png') });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.click('[data-testid=inl-chart-tab-sweep]');
  const sweep = await until(page, () => page.evaluate(() => document.querySelector('[data-testid=inl-overview]')?.dataset.traces ?? null), (t) => t === 'diff,diff:2');
  ok(!!sweep, 'K24c (BL251): the Sweep has a lane for each pair', sweep ?? '');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, 'k24c-sweep-left.png'), clip: { x: 0, y: 0, width: 1000, height: 1000 } });
  await page.screenshot({ path: join(OUT, 'k24c-sweep-right.png'), clip: { x: 640, y: 0, width: 800, height: 1000 } });
  // C − D's box opens its own Pair section.
  await showLogs(page);
  await page.locator('[data-testid=inl-pair-open]').nth(1).click();
  const insp = await until(page, () => page.evaluate(() => ({ id: document.querySelector('[data-testid=inl-insp-pair]')?.dataset.id, head: document.querySelector('[data-testid=inl-inspector-title]')?.textContent ?? '' })), (v) => v.id !== undefined);
  ok(insp?.id === cd && /C − D/.test(insp?.head ?? ''), 'K24c (BL251): a press on C − D’s box opens its Pair section', JSON.stringify(insp));
  const ses = await grab(page, SESSION);

  // Swap, unpair, remove, each undone.
  const back = async (what) => {
    await page.click('[data-testid=inl-undo]');
    const s = await until(page, () => state(page), (q) => accepted(q) === 'A-B C-D' && same(group(q, 'C-D')?.nums, group(s2, 'C-D').nums) && same(group(q, 'A-B')?.nums, group(s2, 'A-B').nums));
    ok(!!s, `K24c (BL251): one Undo takes ${what} back`, JSON.stringify((await state(page))?.pairs));
  };
  await showLogs(page);
  await page.locator('[data-testid=inl-pair-swap]').nth(1).click();
  const sw = await until(page, () => state(page), (s) => accepted(s) === 'A-B D-C');
  ok(!!sw && same(group(sw, 'A-B')?.nums, group(s2, 'A-B').nums) && group(sw, 'D-C')?.id === cd, 'K24c (BL251): C − D swapped is D − C, A − B unchanged', accepted(sw ?? (await state(page))));
  await back('the swap');
  await page.locator('[data-testid=inl-pair-unpair]').first().click();
  const un = await until(page, () => state(page), (s) => accepted(s) === 'C-D' && s.groups.filter((g) => g.pair).length === 1);
  ok(!!un && group(un, 'C-D')?.id === cd && same(group(un, 'C-D').nums, group(s2, 'C-D').nums) && un.pairs.some((p) => /A.*B/.test(p.make)), 'K24c (BL251): A − B unpaired leaves C − D as it was, and a button to pair A and B again', JSON.stringify(un?.pairs));
  await back('the unpairing');
  await page.locator('[data-testid=inl-log][data-name=D] [data-testid=inl-log-remove]').click();
  const rm = await until(page, () => state(page), (s) => s.logs.length === 3 && accepted(s) === 'A-B');
  ok(!!rm && same(group(rm, 'A-B')?.nums, group(s2, 'A-B').nums) && !rm.groups.some((g) => g.pair && g.id !== 'pair'), 'K24c (BL251): D removed: C − D goes, A − B stays as it was', JSON.stringify(rm?.pairs));
  await back('the remove');
  ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'K24c pairs: no page error', [...o.rec.errors, ...o.rec.outside].slice(0, 3).join(' '));
  await o.context.close();

  const b = await open(h, browser, base, ['A', 'B', 'C', 'D'], { accept: 0 });
  await loadSession(b.page, ses);
  const s3 = await until(b.page, () => state(b.page), (s) => accepted(s) === 'A-B C-D' && s.groups.filter((g) => g.pair).length === 2);
  // The rail puts the shown source first, C − D when the session was saved.
  const byId = (s) => Object.fromEntries((s?.groups ?? []).map((g) => [g.id, g.nums]));
  const got = byId(s3);
  const off = Object.keys({ ...byId(s2), ...got }).filter((k) => !same(byId(s2)[k], got[k]));
  ok(!!s3 && off.length === 0 && s3.groups[0].id === cd, 'K24c (BL251): the session file brings both pairs back with their numbers, C − D shown as when it was saved', `${s3?.groups[0].id} ${off.join(' ')}`);
  await b.context.close();
  // A session of before with one pair, without the new field.
  const old = JSON.parse(text(ses));
  old.edit.pairs = [{ p: old.edit.pairs[0].p, n: old.edit.pairs[0].n }];
  old.files = old.files.filter((f) => /^[AB]/.test(f.name));
  old.logs = old.logs.filter((l) => l.parts.every((p) => /^[AB]/.test(p)));
  const c = await open(h, browser, base, ['A', 'B'], { accept: 0 });
  await loadSession(c.page, { name: 'old.inl.json', bytes: Buffer.from(JSON.stringify(old)) });
  const s4 = await until(c.page, () => state(c.page), (s) => accepted(s) === 'A-B' && !!group(s, 'A-B'));
  ok(!!s4 && same(group(s4, 'A-B')?.nums, group(alone['A-B'].s, 'A-B').nums), 'K24c (BL251): an older session with one pair reads as before');
  await c.context.close();

  // Phone width: both pairs reached, nothing wider than the screen.
  const m = await open(h, browser, base, ['A', 'B', 'C', 'D'], { view: { width: 390, height: 844 } });
  await showLogs(m.page);
  await m.page.locator('[data-testid=inl-pair]').nth(1).scrollIntoViewIfNeeded();
  await m.page.waitForTimeout(400);
  await m.page.screenshot({ path: join(OUT, 'k24c-phone-logs.png') });
  const wide = await m.page.evaluate(() => ({ doc: document.documentElement.scrollWidth, boxes: [...document.querySelectorAll('[data-testid=inl-pair]')].map((e) => e.scrollWidth - e.clientWidth) }));
  ok(wide.doc <= 390 && wide.boxes.length === 2 && wide.boxes.every((v) => v <= 0), 'K24c (BL251): nothing is wider than a 390 px screen', JSON.stringify(wide));
  await showResults(m.page);
  await m.page.waitForTimeout(400);
  await m.page.screenshot({ path: join(OUT, 'k24c-phone-results.png') });
  ok(m.rec.errors.length === 0, 'K24c pairs: no page error at phone width', m.rec.errors.slice(0, 3).join(' '));
  await m.context.close();
});

async function select(page, name) {
  await showLogs(page);
  await page.click(`[data-testid=inl-log][data-name="${name}"] [data-testid=inl-log-name]`);
}
async function type(page, id, v) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.scrollIntoViewIfNeeded();
  await f.fill(v);
  await f.press('Enter');
  await f.blur();
}
const hasOwn = (s) => !!s.logs.find((l) => l.name === 'B')?.own;

/** BL256. */
export const k24cOwn = guarded('Own settings', async (browser, base, flags, h) => {
  const { ok, OUT, join } = h;
  console.log('\n=== K24c: a log\'s own Steps and Levels settings (BL256)');
  const o = await open(h, browser, base, ['A', 'B', 'C', 'D']);
  const page = o.page;
  const s0 = o.s;
  const id = (n) => s0.logs.find((l) => l.name === n).id;
  await select(page, 'B');
  await openSection(page, 'levels');
  await page.locator('[data-testid=inl-set-scope-levels]').waitFor({ timeout: 8000 });
  await page.click('[data-testid=inl-set-scope-levels]');
  await page.locator('[role=option]').nth(1).click();
  const s1 = await until(page, () => state(page), hasOwn);
  ok(!!s1 && s1.logs.filter((l) => l.own).length === 1 && same(s1.groups, s0.groups), 'K24c (BL256): B gets settings of its own, a copy of the shared ones: its card says so and no number changes', JSON.stringify(s1?.logs));
  await type(page, 'firstCode', '3');
  await page.waitForTimeout(400);
  const first = async (n) => rows(await grabData(page, 'codes-csv', { source: `dac:${id(n)}` }))[1]?.split(',')[0];
  const firsts = [await first('B'), await first('A'), await first('C')];
  ok(same(firsts, ['3', '0', '0']), 'K24c (BL256): B\'s first code is its own 3, A\'s and C\'s stay 0', firsts.join(' '));
  const s2 = await until(page, () => state(page));
  ok(['A', 'C', 'D', 'C-D'].every((n) => same(group(s2, n)?.nums, group(s0, n).nums)), 'K24c (BL256): A, C, D and C − D are as before');
  await openSection(page, 'levels');
  await page.locator('[data-testid=inl-inspector-section-levels]').screenshot({ path: join(OUT, 'k24c-own-levels.png') }).catch(() => {});
  const ses = await grab(page, SESSION);
  const l = await link(page);
  // Kept in the browser: a reload, then the same files.
  await page.waitForTimeout(600);
  await page.reload({ waitUntil: 'load' });
  await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  await h.dropFiles(page, fourLogs(join));
  const s3 = await until(page, () => state(page), (s) => s.logs.length === 4 && hasOwn(s));
  ok(!!s3, 'K24c (BL256): kept in the browser: after a reload the same file has its settings again');
  await select(page, 'B');
  await openSection(page, 'levels');
  await page.click('[data-testid=inl-set-scope-levels-reset]');
  const s4 = await until(page, () => state(page), (s) => s.logs.every((q) => !q.own));
  ok(!!s4 && ['A', 'B', 'C', 'D'].every((n) => same(group(s4, n)?.nums, group(s0, n).nums)), 'K24c (BL256): "Use the shared settings" takes them away and gives the first numbers', JSON.stringify(s4?.logs));
  await page.click('[data-testid=inl-undo]');
  ok(!!(await until(page, () => state(page), hasOwn)), 'K24c (BL256): one Undo brings them back');
  ok(o.rec.errors.length === 0, 'K24c own settings: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
  for (const [what, hash, file] of [['the session file', '', ses], ['the link', l, null]]) {
    const b = await open(h, browser, base, ['A', 'B', 'C', 'D'], { accept: 0, hash: hash ?? '' });
    if (file) await loadSession(b.page, file);
    const s = await until(b.page, () => state(b.page), hasOwn);
    await select(b.page, 'B');
    await openSection(b.page, 'levels');
    const v = await until(b.page, () => b.page.evaluate(() => document.querySelector('[data-testid=inl-set-firstCode]')?.value ?? null), (q) => q === '3');
    ok(!!s && v === '3' && s.logs.filter((r) => r.own).length === 1, `K24c (BL256): ${what} brings B's own settings back`, JSON.stringify(s?.logs));
    ok(b.rec.errors.length === 0, `K24c own settings, ${what}: no page error`, b.rec.errors.slice(0, 3).join(' '));
    await b.context.close();
  }
});

const ranges = (page) => page.evaluate(() => {
  if (document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false') return null;
  const at = (v) => (Number.isFinite(v) ? v : null);
  return {
    own: [...document.querySelectorAll('[data-testid=inl-ov-ownrange]')].map((e) => ({ name: e.dataset.name, from: e.querySelector('[data-testid=inl-ov-own-from]')?.value, to: e.querySelector('[data-testid=inl-ov-own-to]')?.value })),
    from: document.querySelector('[data-testid=inl-ov-from]')?.value ?? null,
    to: document.querySelector('[data-testid=inl-ov-to]')?.value ?? null,
    lanes: (window.__inlOverview?.lanes ?? []).map((l) => ({ id: l.id, from: at(l.range?.fromMs), to: at(l.range?.toMs) })),
    pair: document.querySelector('[data-testid=inl-pair-ranges]')?.textContent ?? '',
    undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '',
  };
});
async function drag(page, k, a, b, key) {
  const box = await page.locator('[data-testid=inl-overview-canvas]').boundingBox();
  const L = await page.evaluate(() => window.__inlOverview.layout);
  const y = box.y + L.lanes[k].y + L.lanes[k].h / 2;
  const x = (f) => box.x + L.plotX + f * L.plotW;
  await page.mouse.move(x(a), y);
  if (key) await page.keyboard.down(key);
  await page.mouse.down();
  for (let s = 1; s <= 6; s++) await page.mouse.move(x(a) + ((x(b) - x(a)) * s) / 6, y);
  await page.mouse.up();
  if (key) await page.keyboard.up(key);
}

/** BL255. */
export const k24cRange = guarded('Own range', async (browser, base, flags, h) => {
  const { ok, OUT, join } = h;
  console.log('\n=== K24c: a time range of a log\'s own (BL255)');
  // No pair accepted: a lane per log.
  const o = await open(h, browser, base, ['A', 'B'], { accept: 0 });
  const page = o.page;
  const s0 = o.s;
  await page.click('[data-testid=inl-chart-tab-sweep]');
  await until(page, () => ranges(page), (r) => r.lanes.length === 2);
  await page.waitForTimeout(400);
  await drag(page, 1, 0.3, 0.8, 'Control');
  const r1 = await until(page, () => ranges(page), (r) => r.own.length === 1);
  ok(!!r1 && r1.own[0].name === 'B' && r1.from === '' && r1.lanes[0].from === null && r1.lanes[1].from > 0 && /B/.test(r1.undo), 'K24c (BL255): Ctrl+drag on B\'s lane sets a range of B\'s own; the shared one stays open', JSON.stringify(r1 ?? (await ranges(page))));
  const s1 = await until(page, () => state(page));
  ok(same(group(s1, 'A')?.nums, group(s0, 'A').nums) && !same(group(s1, 'B')?.nums, group(s0, 'B').nums), 'K24c (BL255): only B\'s results change');
  ok(/different ranges/.test(r1?.pair ?? ''), 'K24c (BL255): the pair\'s box says what it does with two ranges', r1?.pair);
  const f = page.locator('[data-testid=inl-ov-from]');
  await f.fill('09:05:00');
  await f.press('Enter');
  const r2 = await until(page, () => ranges(page), (r) => r.lanes[0].from > 0);
  ok(!!r2 && same(r2.own, r1?.own) && Math.abs(r2.lanes[1].from - r1.lanes[1].from) < 1, 'K24c (BL255): the shared From typed reaches A and leaves B alone', JSON.stringify(r2 ?? (await ranges(page))));
  const g = page.locator('[data-testid=inl-ov-own-to]');
  await g.fill('09:50:00');
  await g.press('Enter');
  const r3 = await until(page, () => ranges(page), (r) => /09:50/.test(r.own[0]?.to ?? ''));
  ok(!!r3 && r3.own[0].from === r1?.own[0].from, 'K24c (BL255): B\'s own To typed', JSON.stringify((r3 ?? (await ranges(page)))?.own));
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, 'k24c-range-1000.png') });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const ses = await grab(page, SESSION);
  const l = await link(page, true);
  await page.click('[data-testid=inl-ov-own-back]');
  const r4 = await until(page, () => ranges(page), (r) => !r.own.length);
  ok(!!r4 && Math.abs(r4.lanes[1].from - r4.lanes[0].from) < 5 && r4.pair === '', 'K24c (BL255): "Use the shared range" puts B on the shared range', JSON.stringify(r4?.lanes));
  await page.click('[data-testid=inl-undo]');
  const r5 = await until(page, () => ranges(page), (r) => r.own.length === 1);
  ok(!!r5 && same(r5.own, r3?.own), 'K24c (BL255): one Undo brings B\'s own range back');
  ok(o.rec.errors.length === 0, 'K24c range: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
  for (const [what, hash, file] of [['the session file', '', ses], ['the link', l, null]]) {
    const b = await open(h, browser, base, ['A', 'B'], { accept: 0, hash: hash ?? '' });
    if (file) await loadSession(b.page, file);
    await b.page.click('[data-testid=inl-chart-tab-sweep]');
    const r = await until(b.page, () => ranges(b.page), (q) => q.own.length === 1);
    ok(!!r && same(r.own, r3?.own) && r.from === r3?.from, `K24c (BL255): ${what} brings both ranges back`, JSON.stringify(r ?? (await ranges(b.page))));
    ok(b.rec.errors.length === 0, `K24c range, ${what}: no page error`, b.rec.errors.slice(0, 3).join(' '));
    await b.context.close();
  }
  const m = await open(h, browser, base, ['A', 'B'], { accept: 0, view: { width: 390, height: 844 }, hash: l ?? '' });
  await m.page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-sweep]')?.click());
  await until(m.page, () => ranges(m.page), (q) => q.own.length === 1);
  await m.page.waitForTimeout(400);
  await m.page.screenshot({ path: join(OUT, 'k24c-phone-range.png') });
  ok((await m.page.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'K24c (BL255): nothing is wider than a 390 px screen');
  await m.context.close();
});

/** Each group in the areas it touches, or all three with `--area k24c`. */
export async function k24cAreas(browser, base, flags, h, want, alone) {
  if (alone || ['compare', 'results', 'exports'].some(want)) await k24cPairs(browser, base, flags, h);
  if (alone || want('settings') || want('memory')) await k24cOwn(browser, base, flags, h);
  if (alone || want('overview')) await k24cRange(browser, base, flags, h);
}
