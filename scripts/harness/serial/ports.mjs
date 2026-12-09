// The port layer's rows of npm run check (S4a): lib/serial/port.ts and ports.ts in page/ports-worker.js, a dedicated
// worker of page/ports.html, over the fake Web Serial (headless Edge): open and the buffer rule, signals, every
// receive error and its counter, reconnect with one match, two matches and a lost grant, commands on connect after a
// replug, pacing against the device's receive times, two ports at once, close during a read, the 1200 guard, and the
// ports reopened after a page reload. `node check.mjs --ports` runs only these.

import { join } from 'node:path';
import { HERE, installFakeSerial, launchEdge, PORT, serve, timeLimit } from './lib.mjs';

/** Slots of the fake (ports-worker.js names them). */
export const PORTS = [
  { device: 'lab-board', granted: true },
  { device: 'lab-board', granted: true },
  { device: 'command-console', granted: true, inputSignals: { clearToSend: true, dataSetReady: true } },
  { device: 'weather-station', granted: true, persistent: false },
  { device: 'fire-hose', granted: true },
  { device: 'lab-board', granted: true, usb: { vendorId: 0x2e8a, productId: 0x0009 } },
  { device: 'gps-receiver', granted: false },
];

export async function runPorts(serialBundle, devicesBundle, record) {
  const server = await serve(join(HERE, 'page'), PORT, { '/serial-lib.js': serialBundle });
  let browser = null;
  try {
    browser = await launchEdge();
    const context = await browser.newContext();
    await installFakeSerial(context, { bundle: devicesBundle, workerGlob: '**/ports-worker.js', ports: PORTS });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const run = async (scenario, args, ms = 120_000) => {
      const r = await timeLimit(page.evaluate(([s, a]) => self.runPorts(s, a), [scenario, args]), ms, `ports ${scenario}`);
      for (const x of r.rows) record('ports', x.row, x.ok, x.detail);
      return r.data;
    };
    await page.goto(`http://127.0.0.1:${PORT}/ports.html`);
    await run('main');
    const saved = await run('save');
    await page.evaluate((json) => localStorage.setItem('serial.ports', json), saved.json);
    await page.reload();
    await run('reopen', await page.evaluate(() => localStorage.getItem('serial.ports')));
    const workerErrors = await page.evaluate(() => self.portErrors);
    record('ports', 'no page or worker errors', errors.length === 0 && workerErrors.length === 0, [...errors, ...workerErrors].slice(0, 3).join(' | '));
  } catch (e) {
    record('ports', 'scenarios', false, String(e));
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
