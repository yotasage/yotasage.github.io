// W2's rows (feedback-3.md R37; D660–D664; docs/serial-monitor/notes-W2.md): simulated devices have port names like
// real ones. Area `connect`: the lab board opens as SCOM1, named so in the Ports list (with the device's own name
// beside it and in the row's tooltip), the terminal's tab, the status line and the Inspector's title; the port fields
// of the logger editor list SCOM1 · Lab board (the short name); a real (fake) port keeps its USB name. Area `loggers`: a text logger
// with the template `{port}: {line}` writes `SCOM1: …` on the lab board and the real port's name on a real port, and
// the log's details in the Logs view name the port SCOM1.

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, showRight, waitFor } from './ui-lib.mjs';
import { openLogs, pickLog, toMonitor } from './ui-u3a.mjs';

const ED = '[data-testid=serial-logger-editor]';
const PICO = { vendorId: 0x2e8a, productId: 0x0009 };
const FAKE = { ports: [{ device: 'weather-station', usb: PICO }] };

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-term-close]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, 'dev-lab-board'))?.state === 'open', 8000);
}

/** Connects the fake's port 0 from the Ports panel; resolves with its source once open. */
async function connectReal(page) {
  const before = new Set(await page.evaluate(() => window.__serial.sources().map((s) => s.id)));
  await page.evaluate(() => window.__fakeSerial.choose(0));
  await page.click('[data-testid=serial-ports-connect]');
  return waitFor(page, async () => {
    const s = await page.evaluate((b) => window.__serial.sources().find((x) => x.kind === 'port' && !b.includes(x.id)) ?? null, [...before]);
    return s && (await mirrorOf(page, s.id))?.state === 'open' ? s : null;
  }, 10000);
}

const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? null, sel);
const list = (page) => page.evaluate(() => window.__serial.hub.get().loggers.list);
const filesOf = async (page, name) => (await page.evaluate(() => window.__serialLoggers.files()))[name] ?? [];

/** Waits for a closed file of `name` and reads it from OPFS (retrying while the worker releases it). */
async function closedFile(page, name) {
  const f = await waitFor(page, async () => (await filesOf(page, name)).find((x) => x.state === 'closed'), 8000);
  if (!f) return { id: null, text: '' };
  const until = Date.now() + 5000;
  for (;;) {
    const t = await page.evaluate(async (id) => {
      try {
        const root = await navigator.storage.getDirectory();
        const dir = await (await root.getDirectoryHandle('serial')).getDirectoryHandle(window.__serial.client.session);
        return await (await (await dir.getFileHandle(id)).getFile()).text();
      } catch (e) {
        return { error: String(e) };
      }
    }, f.id);
    if (typeof t === 'string') return { id: f.id, text: t };
    if (Date.now() > until) return { id: f.id, text: '' };
    await page.waitForTimeout(150);
  }
}

/** A text logger `name` with template `tpl` on port `key`, run for `ms`, stopped; its file's lines. */
async function templateLog(page, name, key, tpl, ms) {
  await page.click('[data-testid=serial-logger-new]');
  await page.waitForSelector(ED, { timeout: 8000 });
  await page.fill('[data-testid=serial-le-name]', name);
  await page.selectOption('[data-testid=serial-le-port]', key);
  await page.selectOption('[data-testid=serial-le-format]', 'text');
  await page.selectOption('[data-testid=serial-le-text-kind]', 'template');
  await page.fill('[data-testid=serial-le-template]', tpl);
  await waitFor(page, () => page.isEnabled('[data-testid=serial-le-start]'), 8000);
  const option = await page.$eval('[data-testid=serial-le-port] option:checked', (o) => o.textContent);
  await page.click('[data-testid=serial-le-start]');
  const e = await waitFor(page, async () => (await list(page)).find((x) => x.spec.name === name), 3000);
  await waitFor(page, async () => ((await page.evaluate(() => window.__serialLoggers.infos()))[e?.id]?.records ?? 0) > 0, 10000);
  await page.waitForTimeout(ms);
  await page.evaluate((id) => window.__serialLoggers.api.stop(id), e.id);
  const f = await closedFile(page, name);
  return { option, id: f.id, lines: f.text.split(/\r?\n/).filter((l) => l !== '' && !l.startsWith('#')) };
}

export async function w2Connect(browser, base, bundle) {
  const G = 'connect';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', fake: FAKE });
  try {
    await openLab(page);
    const src = await page.evaluate(() => window.__serial.sources().find((s) => s.id === 'dev-lab-board'));
    const row = '[data-testid=serial-port-row][data-id=dev-lab-board]';
    const rowName = await text(page, `${row} [data-testid=serial-port-name]`);
    const rowTitle = await page.getAttribute(`${row} [title]`, 'title');
    const tab = await text(page, '[data-testid=serial-tab][data-id=dev-lab-board]');
    const status = await text(page, '[data-testid=serial-status-port] b');
    await page.click(row);
    await showRight(page);
    await page.click('[data-testid=serial-rt-port]').catch(() => undefined);
    const insp = await waitFor(page, () => text(page, '[data-testid=serial-inspector] > div:first-child'), 4000);
    await shot(page, 'w2-ports-scom1');
    record(G, 'W2 (R37): the lab board opens as port SCOM1: the Ports list row "SCOM1 · Lab board" (tooltip "SCOM1, simulated: Lab board with a temperature sensor"), the terminal\'s tab, the status line and the Inspector\'s title',
      src?.name === 'SCOM1' && rowName === 'SCOM1 · Lab board' && rowTitle === 'SCOM1, simulated: Lab board with a temperature sensor'
        && tab === 'SCOM1' && status === 'SCOM1' && /^SCOM1 · simulated: Lab board/.test(insp ?? ''),
      `source "${src?.name}"; row "${rowName}" ("${rowTitle}"); tab "${tab}"; status "${status}"; Inspector "${insp}"`);

    const real = await connectReal(page);
    const realRow = await text(page, `[data-testid=serial-port-row][data-id=${real?.id}] [data-testid=serial-port-name]`);
    await page.click('[data-testid=serial-logger-new]');
    await page.waitForSelector(ED, { timeout: 8000 });
    const options = await page.$$eval('[data-testid=serial-le-port] option', (os) => os.map((o) => `${o.value}=${o.textContent}`));
    await page.click('[data-testid=serial-le-cancel]').catch(() => undefined);
    record(G, 'W2: a real port keeps its USB name; the logger editor\'s Port lists the open lab board as "SCOM1 · Lab board" and every example by its SCOM number',
      !!real && realRow === real.name && /Raspberry Pi Pico/.test(real.name) && options.includes('device:lab-board=SCOM1 · Lab board')
        && options.includes('device:fire-hose=SCOM7 · Fire hose') && options.includes(`usb:2e8a-0009=${real.name}`),
      `real "${real?.name}" row "${realRow}"; options ${options.join(' | ')}`);
  } finally {
    await shut(context);
  }
}

export async function w2Loggers(browser, base, bundle) {
  const G = 'loggers';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', fake: FAKE });
  try {
    await openLab(page);
    const sim = await templateLog(page, 'w2sim', 'device:lab-board', '{port}: {line}', 2500);
    record(G, 'W2 (R37): a text logger with the template `{port}: {line}` on the lab board writes its port name SCOM1 on every line; the Port field shows "SCOM1 · Lab board"',
      sim.lines.length >= 2 && sim.lines.every((l) => l.startsWith('SCOM1: ')) && sim.option === 'SCOM1 · Lab board',
      `${sim.lines.length} lines; first "${sim.lines[0]}"; Port "${sim.option}"`);

    const real = await connectReal(page);
    const key = 'usb:2e8a-0009';
    const rl = real ? await templateLog(page, 'w2real', key, '{port}: {line}', 4500) : { lines: [] };
    record(G, 'W2: the same template on a real (fake) port writes the port\'s name as the Ports list shows it (it wrote the source id port-N before)',
      !!real && rl.lines.length >= 1 && rl.lines.every((l) => l.startsWith(`${real.name}: `)),
      `port "${real?.name}"; ${rl.lines.length} lines; first "${rl.lines[0]}"`);

    await openLogs(page);
    const det = sim.id ? await pickLog(page, sim.id) : null;
    const port = det ? await page.evaluate((d) => {
      const dt = [...document.querySelectorAll(`${d} dt`)].find((x) => x.textContent === 'Port');
      return dt?.nextElementSibling?.textContent ?? null;
    }, det) : null;
    await shot(page, 'w2-logs-details');
    record(G, 'W2: the Logs view\'s details of the lab board\'s log name its port SCOM1', port === 'SCOM1', `Port "${port}"`);
    await toMonitor(page);
  } finally {
    await shut(context);
  }
}
