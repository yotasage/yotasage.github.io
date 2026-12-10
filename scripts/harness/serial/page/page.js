// The page's scenarios (run by check.mjs through page.evaluate): the chooser, open checks, the lab board scenario,
// a NetworkError without an unplug, every device streaming, the fire hose's rate, then the same lab board scenario in
// a dedicated worker while the page holds another port open.
/* global self */
(function () {
  'use strict';
  const T = self.serialTests;
  const { step, must, rejects, TextReader, enc } = T;
  const ctl = () => self.__fakeSerial;

  async function grantAll(state) {
    const ports = [];
    for (const s of state) {
      ctl().choose(s.slot);
      ports[s.slot] = await navigator.serial.requestPort({ filters: [{ usbVendorId: s.usb.vendorId, usbProductId: s.usb.productId }] });
    }
    return ports;
  }

  async function runPage() {
    const rows = [];
    const serial = navigator.serial;
    const state = await ctl().state();
    const slotOf = (id) => state.find((s) => s.device === id).slot;
    await step(rows, 'page: requestPort and getPorts', async () => {
      must((await serial.getPorts()).length === 0, 'no port granted at start');
      const problems = [
        await rejects(serial.requestPort({ filters: [{ usbProductId: 1 }] }), 'TypeError'),
        await rejects(serial.requestPort({ filters: [{}] }), 'TypeError'),
        await rejects(serial.requestPort({ filters: [{ usbVendorId: 0x9999 }] }), 'NotFoundError'),
        (ctl().choose(null), await rejects(serial.requestPort(), 'NotFoundError')),
      ].filter(Boolean);
      must(problems.length === 0, problems.join('; '));
      const port = await serial.requestPort({ filters: [T.LAB] });
      const info = port.getInfo();
      must(info.usbVendorId === 0x1209 && info.usbProductId === 0x5e01 && Object.keys(info).length === 2, `getInfo ${JSON.stringify(info)}`);
      const granted = await serial.getPorts();
      must(granted.length === 1 && granted[0] === port, 'getPorts has the chosen port, the same object');
      must(typeof serial.requestPort === 'function', 'requestPort in the page');
      return 'filters checked (TypeError, NotFoundError, a cancelled chooser), the lab board granted with its USB IDs';
    });
    const ports = await grantAll(state);
    await step(rows, 'page: open option checks', async () => {
      const port = ports[slotOf('weather-station')];
      const bad = [
        {},
        { baudRate: 0 },
        { baudRate: -1 },
        { baudRate: 9600, dataBits: 6 },
        { baudRate: 9600, stopBits: 3 },
        { baudRate: 9600, parity: 'mark' },
        { baudRate: 9600, flowControl: 'xon' },
        { baudRate: 9600, bufferSize: 0 },
        { baudRate: 9600, bufferSize: 16 * 1024 * 1024 + 1 },
      ];
      const problems = [];
      for (const o of bad) {
        const p = await rejects(port.open(o), 'TypeError');
        if (p) problems.push(`${JSON.stringify(o)}: ${p}`);
      }
      must(problems.length === 0, problems.join('; '));
      must(port.readable === null, 'still closed');
      must((await rejects(port.close(), 'InvalidStateError')) === null, 'close of a closed port');
      return `${bad.length} bad option sets rejected with TypeError; close of a closed port InvalidStateError`;
    });
    rows.push(...(await T.labScenario('page', ctl(), slotOf('lab-board'))));
    await step(rows, 'page: NetworkError without unplug', async () => {
      const port = ports[slotOf('weather-station')];
      await port.open({ baudRate: 9600 });
      let reader = new TextReader(port);
      await reader.until((t) => t.includes('temp='), 3000, 'a weather line');
      ctl().inject(slotOf('weather-station'), 'NetworkError');
      const e = await reader.error(2000);
      must(e && e.name === 'NetworkError', `got ${e && e.name}`);
      must(port.readable === null, 'readable null until closed');
      must((await serial.getPorts()).includes(port), 'still in getPorts');
      reader.release();
      await port.close();
      await port.open({ baudRate: 9600 });
      reader = new TextReader(port);
      await reader.until((t) => t.includes('temp='), 3000, 'a weather line after reopening');
      await reader.cancel();
      await port.close();
      return 'readable null, port kept; closed and opened again, reading again';
    });
    await step(rows, 'page: every device streams', async () => {
      const want = {
        'lab-board': (t) => T.STATUS.test(t),
        'weather-station': (t) => /temp=-?\d+\.\d,hum=\d+\.\d,press=\d+\.\d\n/.test(t),
        'gps-receiver': (t) => /\$GPVTG[^\r]*\r\n/.test(t),
        'booting-gadget': (t) => t.includes('Booting...'),
        'command-console': (t) => /pong \d ms\n/.test(t),
        'flaky-sensor': (t) => t.includes('sensor ready\n') && t.includes('temp='),
        'fire-hose': (t) => t.includes('0000000149 '),
      };
      const current = await serial.getPorts(); // the lab board's port is a new object since its replug
      const firsts = await Promise.all(
        state.filter((s) => want[s.device] && s.plugged).map(async (s) => {
          const port = current.find((p) => p.getInfo().usbProductId === s.usb.productId);
          const entry = ctl().devices.deviceById(s.device);
          const t0 = performance.now();
          await port.open({ ...entry.settings, bufferSize: 65536 });
          const reader = new TextReader(port);
          if (s.device === 'command-console') {
            const w = port.writable.getWriter();
            await w.write(enc.encode('ping\n'));
            w.releaseLock();
          }
          await reader.until(want[s.device], 4000, s.device);
          const ms = Math.round(performance.now() - t0);
          await reader.cancel();
          await port.close();
          return `${s.device} ${ms} ms`;
        }),
      );
      must(firsts.length === 7, `${firsts.length} devices`);
      return `first output of each: ${firsts.join(', ')}`;
    });
    await step(rows, 'page: fire hose at 1 MB/s without a gap', async () => {
      const port = ports[slotOf('fire-hose')];
      await port.open({ baudRate: 12000000, bufferSize: 1 << 20 });
      const reader = port.readable.getReader();
      const dec = new TextDecoder();
      let rest = '';
      let seq = 0;
      let bytes = 0;
      let chunks = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < 2000) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        chunks++;
        const lines = (rest + dec.decode(value, { stream: true })).split('\n');
        rest = lines.pop();
        for (const line of lines) {
          if (line.length !== 66 || Number(line.slice(0, 10)) !== seq) throw new Error(`line ${seq}: ${line.slice(0, 20)}`);
          seq++;
        }
      }
      const s = (performance.now() - t0) / 1000;
      await reader.cancel();
      reader.releaseLock();
      await port.close();
      must(bytes / s > 0.9e6, `${Math.round(bytes / s)} B/s`);
      return `${(bytes / s / 1e6).toFixed(3)} MB/s, ${seq} lines in order (${Math.round(seq / s)} lines/s), ${chunks} chunks`;
    });
    return rows;
  }

  async function runWorker() {
    const rows = [];
    const state = await ctl().state();
    const weather = state.find((s) => s.device === 'weather-station');
    const held = (await navigator.serial.getPorts()).find((p) => p.getInfo().usbProductId === weather.usb.productId);
    await held.open({ baudRate: 9600 });
    const worker = new Worker('/serial-test-worker.js');
    try {
      const reply = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('the worker did not answer within 60 s')), 60000);
        worker.onmessage = (e) => {
          clearTimeout(timer);
          resolve(e.data);
        };
        worker.onerror = (e) => {
          clearTimeout(timer);
          reject(new Error(`worker error: ${e.message}`));
        };
        worker.postMessage({ heldProductId: weather.usb.productId, labSlot: state.find((s) => s.device === 'lab-board').slot });
      });
      rows.push(...reply.rows);
    } catch (e) {
      rows.push({ row: 'worker: scenario', ok: false, detail: String(e) });
    } finally {
      worker.terminate();
      await held.close();
    }
    return rows;
  }

  self.runPage = runPage;
  self.runWorker = runWorker;
})();
