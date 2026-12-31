// Area `parts` of the serial monitor's `npm run ui` (steps L5a and L5b of docs/log-hub/engine-steps.md): the loggers' shared parts
// (components/Logging/) in a page that is not the serial monitor's: ../logging/parts.tsx, a second tool in small with the
// smallest host the parts take. Compiled with the repo's TypeScript (strict) and put into one script with React and the
// real stylesheets, so the list of what came along is known: nothing of lib/serial/, components/Serial/ or Instrument
// control. Then each part is used as a visitor would, and what only the serial monitor has must not show; last the list
// with the editor (../logging/tool.tsx), over loggers of the real engine that write to files in memory.
//
// Alone: UI_ONLY=parts node ui.mjs <any base URL>  (the area needs no site; without a base URL, ui.mjs builds it first).

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { record, ROOT } from './lib.mjs';
import { session, shot, waitFor } from './ui-lib.mjs';

const G = 'parts';
const posix = (p) => p.replaceAll('\\', '/');

/** The page's script, its styles and the names of the repo's files in it. */
function bundle() {
  const outDir = mkdtempSync(join(tmpdir(), 'logging-parts-'));
  try {
    const cfg = join(outDir, 'tsconfig.json');
    const compilerOptions = { lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true, isolatedModules: true, resolveJsonModule: true, jsx: 'react-jsx', skipLibCheck: true, strict: true, noEmit: false, outDir, rootDir: ROOT, typeRoots: [join(ROOT, 'node_modules', '@types')], types: ['node'] };
    writeFileSync(cfg, JSON.stringify({ compilerOptions, files: [join(ROOT, 'next-env.d.ts'), join(ROOT, 'scripts/harness/logging/parts.tsx')] }));
    const r = spawnSync(process.execPath, [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', cfg], { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`tsc failed:\n${r.stdout}${r.stderr}`);
    const defs = [], ids = new Map(), css = [];
    const add = (file) => {
      if (ids.has(file)) return ids.get(file);
      const id = ids.size;
      ids.set(file, id);
      const inOut = !relative(outDir, file).startsWith('..');
      if (file.endsWith('.css')) {
        // class names of their own per sheet, as the site's build makes them
        const sheet = file.split(/[\\/]/).pop().replace('.module.css', ''), names = {};
        css.push(readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\.([a-zA-Z_][\w-]*)/g, (_, n) => `.${(names[n] = `${sheet}_${n}`)}`));
        defs[id] = `module.exports = { __esModule: true, default: ${JSON.stringify(names)} };`;
        return id;
      }
      const code = readFileSync(file, 'utf8').replace(/process\.env\.NODE_ENV/g, '"production"');
      const req = createRequire(file), links = {};
      for (const [, spec] of code.matchAll(/\brequire\("([^"]+)"\)|\brequire\('([^']+)'\)/g).map((m) => [m[0], m[1] ?? m[2]])) {
        if (/\.development\.js$/.test(spec)) continue;
        // a stylesheet is where the source has it, not in the compiled copy
        const to = spec.endsWith('.css') ? join(ROOT, relative(outDir, resolve(dirname(file), spec))) : !spec.startsWith('.') && inOut ? createRequire(join(ROOT, 'package.json')).resolve(spec) : req.resolve(spec);
        links[spec] = add(to);
      }
      defs[id] = `const require = (s) => load(${JSON.stringify(links)}[s]);\n${code}`;
      return id;
    };
    const entry = add(join(outDir, 'scripts/harness/logging/parts.js'));
    const js = `(() => {\nconst cache = [];\nconst defs = [\n${defs.map((d) => `function (exports, module, load) {\n${d}\n}`).join(',\n')}\n];\nfunction load(i) {\n  if (cache[i]) return cache[i].exports;\n  const m = (cache[i] = { exports: {} });\n  defs[i].call(m.exports, m.exports, m, load);\n  return m.exports;\n}\nload(${entry});\n})();`;
    const files = [...ids.keys()].map((f) => posix(relative(relative(outDir, f).startsWith('..') ? ROOT : outDir, f))).filter((f) => !f.startsWith('node_modules/'));
    return { js, css: css.join('\n'), files };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

/** The studio's tokens with plain values: the parts take every colour and size from the page around them. */
function tokens() {
  const f = join(ROOT, 'styles/StudioTokens.module.css'), g = join(ROOT, 'styles/design-system.css'), u = join(ROOT, 'styles/ui-fields.css');
  return [f, g, u].filter(existsSync).map((x) => readFileSync(x, 'utf8').replace(/:global\(([^)]*\)?)\)/g, '$1')).join('\n');
}

export async function runParts(browser) {
  const b = bundle();
  const of = (re) => b.files.filter((f) => re.test(f));
  const tool = of(/^(lib\/(serial|bench|debuglog)|components\/(Serial|Bench))\//);
  const parts = of(/^components\/Logging\//);
  record(G, 'the shared parts come with nothing of the serial monitor or Instrument control', tool.length === 0 && parts.length === 7, `${b.files.length} files, ${parts.length} of components/Logging/${tool.length ? `; from a tool: ${tool.join(' ')}` : ''}`);

  const context = await browser.newContext({ viewport: { width: 390, height: 1400 } });
  try {
    const page = await context.newPage();
    const errors = [], requests = [];
    page.on('pageerror', (e) => { errors.push(String(e.message)); session.pageErrors.push({ area: G, text: String(e.message).slice(0, 300) }); });
    page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); session.consoleErrors.push({ area: G, text: m.text().slice(0, 300) }); } });
    page.on('request', (r) => requests.push(r.url()));
    await page.setContent(`<!DOCTYPE html><html data-ds-theme="light"><head><style>${tokens()}\n${b.css}\nbody{margin:0;background:var(--pl-panel);}</style></head><body><div id="root" class="studioRoot" data-ds="v2"></div></body></html>`);
    await page.addScriptTag({ content: b.js });
    await page.waitForSelector('[data-testid=dest]', { timeout: 5000 });
    const id = (x) => `[data-testid=${x}]`;
    const has = (x) => page.locator(id(x)).count();
    const st = () => page.evaluate(() => ({ e: window.__parts.state.e, own: window.__parts.state.own, calls: window.__parts.calls }));
    const cols = () => page.$$eval(id('serial-le-col'), (a) => a.map((x) => x.dataset.column).join(' '));
    await shot(page, 'parts-390-light');

    const absent = await has('serial-le-new-capture') + await has('serial-le-capture') + await has('serial-le-new-waits') + await has('serial-folder-ask-tool') + await has('serial-folder-ask');
    record(G, 'without a builder to open and with no folder to reconnect, their controls are not there', absent === 0 && (await has('serial-le-value')) === 2, `${absent} shown, ${await has('serial-le-value')} values to pick`);

    // Values and row
    await page.check(`${id('serial-le-value')}[data-value=hum]`);
    await page.selectOption(id('serial-le-col-add'), 'line');
    const c1 = await cols();
    await page.locator(id('serial-le-col-left')).last().click();
    const c2 = await cols();
    await page.fill(`${id('serial-le-col-header')}[data-column=temp]`, 'room_temp');
    await page.selectOption(id('serial-le-when'), 'all');
    let s = await st();
    record(G, 'values are picked and a CSV row is set up: columns, their order, a name in the file, when it is written', c1 === 'time temp hum line' && c2 === 'time temp line hum' && s.e.values.join() === 'temp,hum' && s.e.headers?.temp === 'room_temp' && s.e.spec.when === 'all', `${c1} → ${c2}; ${JSON.stringify(s.e.headers)}, when ${s.e.spec.when}`);
    await page.locator(id('serial-le-rename')).first().click();
    await page.fill(id('serial-le-rename-input'), 'air');
    await page.press(id('serial-le-rename-input'), 'Enter');
    await page.evaluate(() => window.__parts.format('text'));
    await page.selectOption(id('serial-le-text-kind'), 'template');
    await page.fill(id('serial-le-template'), '');
    await page.selectOption(id('serial-le-template-add'), 'hum');
    s = await st();
    record(G, 'a value is renamed through the tool, and a text row takes a template', JSON.stringify(s.calls.at(-1)) === '["rename","temp","air"]' && s.e.spec.template === '{hum}', `${JSON.stringify(s.calls.at(-1))}, template ${s.e.spec.template}`);

    // A logger's own captures
    const n0 = await page.getAttribute(id('serial-le-cap-count'), 'data-n');
    await page.fill(id('serial-le-pattern'), 'hum=(?<hum>\\d+)');
    const col = await page.getAttribute(`${id('serial-le-columns')} li`, 'data-column');
    await page.click(id('serial-le-cap-add'));
    record(G, 'a capture is typed: its columns, how many lines it matched, one more row', n0 === '2' && col === 'hum' && (await has('serial-le-cap')) === 2, `${n0} of 3 lines; column ${col}; ${await has('serial-le-cap')} rows`);

    // Saves to
    await page.click(id('serial-le-dest-folder'));
    const noted = await waitFor(page, () => page.locator(`${id('dest')} ${id('serial-folder-note')}`).count(), 3000);
    const kept = (await st()).e.dest;
    await page.evaluate(() => { window.__pick = true; });
    await page.click(id('serial-le-dest-folder'));
    const gone = await waitFor(page, async () => (await st()).e.dest === 'folder', 3000);
    record(G, 'a folder that was not picked changes nothing and says so; a picked one is used', !!noted && kept === 'browser' && gone === true && (await has('serial-folder-note')) === 0, `note ${!!noted}, kept ${kept}, then ${(await st()).e.dest}`);
    await page.evaluate(() => window.__parts.logs({ folder: { kind: 'ask', name: 'Measurements' } }));
    const asks = [await has('serial-folder-ask-tool'), await has('serial-folder-ask'), await has('serial-le-ask')].join();
    await shot(page, 'parts-390-ask');
    await page.click(id('serial-folder-ask-go'));
    await waitFor(page, async () => (await has('serial-folder-ask')) === 0, 3000);
    record(G, 'a folder that needs its permission again asks in the three places, and one click brings it back', asks === '1,1,1' && (await has('serial-le-ask')) === 0, `${asks}, then ${await has('serial-folder-ask')}`);
    await page.evaluate(() => window.__parts.logs({ canPick: false, folder: { kind: 'none' } }));
    const firefox = [await has('serial-le-dest-folder'), await has('serial-le-folder-choose'), await page.isChecked(id('serial-le-dest-download'))].join();
    record(G, 'a browser without a folder picker is offered downloads', firefox === '0,0,true', firefox);

    // Delete
    await page.evaluate(() => window.__parts.ask(1234));
    const asked = await page.locator(id('serial-remove-dialog')).evaluate((d) => d.open);
    await page.keyboard.press('Escape');
    const shut = await waitFor(page, () => page.locator(id('serial-remove-dialog')).evaluate((d) => !d.open), 3000);
    await page.evaluate(() => window.__parts.ask(1234));
    await page.click(id('serial-remove-go'));
    s = await st();
    record(G, 'the question before a logger goes: Escape keeps it, the button deletes it', asked && shut === true && JSON.stringify(s.calls.at(-1)) === '["remove","l1",true]', JSON.stringify(s.calls.at(-1)));

    await list(page);

    const raw = await page.evaluate(() => (document.body.innerHTML.match(/serial(?:Loggers|Logs|Capture)\.[\w.]+/g) ?? []));
    record(G, 'every sentence has its words, with no error and no request', raw.length === 0 && errors.length === 0 && requests.length === 0, `${raw.length} bare keys, ${errors.length} errors, ${requests.length} requests${errors.length ? `: ${errors[0]}` : ''}`);
  } finally {
    await context.close();
  }
}

/** The list and the editor: a logger from its first press to its last. */
async function list(page) {
  const id = (x) => `[data-testid=${x}]`;
  const has = (x) => page.locator(id(x)).count();
  const text = async (x) => (await page.locator(id(x)).first().innerText()).replace(/\s+/g, ' ').trim();
  const row = () => page.$$eval(id('serial-logger-row'), (a) => a.map((x) => `${x.querySelector('[data-testid=serial-logger-edit]').firstElementChild.innerText.replace(/\s+/g, ' ')} ${x.dataset.state}`).join('; '));
  const feed = (...lines) => page.evaluate((l) => window.__tool.feed(l), lines);
  const files = () => page.evaluate(() => window.__tool.files());
  await page.evaluate(() => window.__parts.tool());
  const none = await text('serial-loggers');
  await page.click(id('serial-logger-new'));
  await page.fill(id('serial-le-name'), 'room');
  const formats = await page.$$eval(`${id('serial-le-format')} option`, (a) => a.map((x) => x.value).join(' '));
  const ONLY_SERIAL = ['serial-le-port', 'serial-le-ask', 'serial-le-waits', 'serial-le-filenote', 'serial-le-pin', 'serial-le-pin-every', 'serial-le-new-capture', 'serial-le-capture', 'serial-loggers-fold', 'serial-loggers-light', 'serial-logs-open', 'serial-record', 'serial-le-dest-folder'];
  const shown = async () => { const out = []; for (const x of ONLY_SERIAL) if (x !== 'serial-le-capture' ? await has(x) : await page.locator(`button${id(x)}`).count()) out.push(x); return out; };
  const extra = [...await shown()];
  record(G, 'a second tool lists its loggers and opens a new one, with no port field, raw format, pin, builder, fold or logs', /^Loggers \+ /i.test(none) && !(await has('serial-logger-row')) && formats === 'csv text json' && extra.length === 0, `"${none}"; formats ${formats}; ${extra.length} shown${extra.length ? `: ${extra.join(' ')}` : ''}`);

  // a CSV logger of a picked value, its preview, and started
  await page.selectOption(id('serial-le-format'), 'csv');
  await page.check(`${id('serial-le-value')}[data-value=temp]`);
  const seen = await text('serial-le-preview-count');
  const cols = await page.$$eval(`${id('serial-le-csv')} th`, (a) => a.map((x) => x.textContent).join('|'));
  const head = (await page.locator(id('serial-le-head')).textContent()).split('\n').at(-1);
  extra.push(...await shown());
  record(G, 'the editor previews what the logger will write as it is set up', /^Matches 2 of 3; temp: 21\.5 … 21\.7/.test(seen) && cols === 'time|temp [°C]' && head.endsWith(',21.7') && extra.length === 0, `"${seen}"; ${cols}; last row "${head}"`);
  await page.click(id('serial-le-start'));
  await feed('temp=20.5 hum=39', 'boot', 'temp=20.6 hum=39');
  const runs = [await row(), await text('serial-logger-count'), await has('serial-le-apply'), await text('serial-le-counters')];
  await page.click(id('serial-logger-stop'));
  await feed('temp=99 hum=99');
  const stopped = await row();
  await page.click(id('serial-logger-start'));
  await feed('temp=20.7 hum=39');
  const out = await files();
  const rows = out.map((x) => x.text.split('\r\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(',').at(-1)).join(' '));
  record(G, 'it starts, counts, stops and starts again, and its files hold the rows of the time it ran', runs[0] === 'room CSV running' && runs[1].startsWith('2 lines') && runs[2] === 1 && stopped === 'room CSV stopped' && (await row()) === 'room CSV running' && rows.join('; ') === 'temp [°C] 20.5 20.6; temp [°C] 20.7' && out[0].closed && !out[1].closed, `${runs.join(', ')}; then ${stopped}; files: ${rows.join('; ')}`);

  // a change to the saved one; a second one saved stopped
  await page.selectOption(id('serial-le-format'), 'json');
  const dirty = await page.isEnabled(id('serial-le-apply'));
  await page.click(id('serial-le-revert'));
  const back = await page.inputValue(id('serial-le-format'));
  await page.selectOption(id('serial-le-format'), 'json');
  await page.click(id('serial-le-apply'));
  const applied = `${await page.isEnabled(id('serial-le-apply'))}`;
  await page.click(id('serial-logger-new'));
  await page.click(id('serial-le-save'));
  const two = await row();
  record(G, 'a saved logger is changed, taken back and applied; a second one is saved without starting', dirty && back === 'csv' && applied === 'false' && two === 'room JSON running; log TEXT stopped', `back to ${back}; ${two}`);

  // how it looks, and that nothing is wider than the page
  const wide = [];
  await page.locator(id('serial-logger-edit')).first().click();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((x) => document.documentElement.setAttribute('data-ds-theme', x), theme);
    for (const width of [390, 1200]) {
      await page.setViewportSize({ width, height: 1400 });
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      if (w > width) wide.push(`${theme} ${width}: ${w}`);
      const cut = await page.$$eval(id('serial-logger-row'), (a) => { const b = a[0].closest('section').getBoundingClientRect(); return a.filter((x) => x.getBoundingClientRect().bottom > b.bottom + 1).length; });
      if (cut) wide.push(`${theme} ${width}: ${cut} rows out of the list`);
      await shot(page, `parts-tool-${width}-${theme}`);
    }
  }
  extra.push(...await shown());
  record(G, 'the list and the editor fit the page at 390 and 1200 px, light and dark', wide.length === 0 && extra.length === 0, wide.join('; ') || 'nothing wider than the page, every row in the list');

  // Escape closes the editor; a logger with lines asks before it goes, one without does not
  await page.keyboard.press('Escape');
  const shut = await has('serial-logger-editor');
  await page.locator(id('serial-logger-delete')).last().click();
  const left = await row();
  await feed('temp=20.8 hum=39');
  await page.locator(id('serial-logger-delete')).first().click();
  const asked = await page.locator(id('serial-remove-dialog')).evaluate((d) => d.open);
  await page.click(id('serial-remove-go'));
  record(G, 'Escape closes the editor, and the loggers are deleted, one with lines only after the question', shut === 0 && left === 'room JSON running' && asked && !(await has('serial-logger-row')) && (await files()).every((x) => x.closed), `${left}; asked ${asked}; ${await has('serial-logger-row')} left, every file closed`);
}
