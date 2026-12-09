// The browser half of the serial harness: scenarios against navigator.serial (the fake), run in the page and, through
// serial-test-worker.js, in a dedicated worker. Each scenario returns rows { row, ok, detail }.
/* global self */
(function () {
  'use strict';
  const enc = new TextEncoder();
  const TIMEOUT = Symbol('timeout');
  const LAB = { usbVendorId: 0x1209, usbProductId: 0x5e01 };
  const STATUS = /Internal, 25000000 samples\/s, [^\r\n]*, clock locked, T1 [^\r\n]*\r\n/;
  const HELP_START = '\r\nCommands (type one and press Enter):\r\n';

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const count = (text, part) => text.split(part).length - 1;

  /** Reads a port's text with time limits; one read is kept pending across a timeout. */
  class TextReader {
    constructor(port) {
      this.reader = port.readable.getReader();
      this.dec = new TextDecoder();
      this.text = '';
      this.bytes = 0;
      this.chunks = 0;
      this.maxChunk = 0;
      this.pending = null;
    }
    async next(ms) {
      if (!this.pending) this.pending = this.reader.read();
      let timer;
      const r = await Promise.race([this.pending, new Promise((res) => (timer = setTimeout(() => res(TIMEOUT), ms)))]);
      clearTimeout(timer);
      if (r === TIMEOUT) return TIMEOUT;
      this.pending = null;
      return r;
    }
    async until(pred, ms, what) {
      const end = performance.now() + ms;
      while (!pred(this.text)) {
        const left = end - performance.now();
        if (left <= 0) throw new Error(`no ${what} within ${ms} ms (last: ${JSON.stringify(this.text.slice(-80))})`);
        const r = await this.next(left);
        if (r === TIMEOUT) continue;
        if (r.done) throw new Error(`stream ended before ${what}`);
        this.bytes += r.value.byteLength;
        this.chunks++;
        if (r.value.byteLength > this.maxChunk) this.maxChunk = r.value.byteLength;
        this.text += this.dec.decode(r.value, { stream: true });
      }
    }
    /** Reads (and drops) until the stream errors; returns the error. */
    async error(ms) {
      const end = performance.now() + ms;
      for (;;) {
        const left = end - performance.now();
        if (left <= 0) throw new Error(`no error within ${ms} ms`);
        let r;
        try {
          r = await this.next(left);
        } catch (e) {
          this.pending = null;
          return e;
        }
        if (r !== TIMEOUT && r.done) throw new Error('the stream ended without an error');
      }
    }
    release() {
      try {
        this.reader.releaseLock();
      } catch {}
    }
    async cancel() {
      await this.reader.cancel();
      this.release();
    }
  }

  const waitEvent = (target, type, ms) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        target.removeEventListener(type, on);
        reject(new Error(`no ${type} event within ${ms} ms`));
      }, ms);
      function on(e) {
        clearTimeout(timer);
        target.removeEventListener(type, on);
        resolve(e);
      }
      target.addEventListener(type, on);
    });

  async function rejects(promise, name) {
    try {
      await promise;
    } catch (e) {
      if (e && e.name === name) return null;
      return `${e && e.name}: ${e && e.message} (wanted ${name})`;
    }
    return `resolved (wanted ${name})`;
  }

  const sameInfo = (port, want) => {
    const i = port.getInfo();
    return i.usbVendorId === want.usbVendorId && i.usbProductId === want.usbProductId;
  };

  async function step(rows, row, fn) {
    const t0 = performance.now();
    try {
      const detail = await fn();
      rows.push({ row, ok: true, detail: `${detail} (${Math.round(performance.now() - t0)} ms)` });
      return true;
    } catch (e) {
      rows.push({ row, ok: false, detail: String(e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : e) });
      return false;
    }
  }

  const must = (cond, what) => {
    if (!cond) throw new Error(what);
  };

  /** Open, read, write, signals, the recoverable errors, unplug and replug of the lab board, in this realm. */
  async function labScenario(where, ctl, slot) {
    const rows = [];
    const serial = navigator.serial;
    let port = (await serial.getPorts()).find((p) => sameInfo(p, LAB));
    let reader = null;
    let ok = await step(rows, `${where}: open and read`, async () => {
      must(port, 'getPorts has no lab board');
      await port.open({ baudRate: 115200 });
      reader = new TextReader(port);
      await reader.until((t) => STATUS.test(t), 4000, 'status line');
      must(reader.text.startsWith(HELP_START), `help text first: ${JSON.stringify(reader.text.slice(0, 60))}`);
      must(count(reader.text, '\r\n') >= 22, 'help text and a status line');
      return `help text (${count(reader.text, '\r\n') - 1} lines) then a status line, ${reader.bytes} bytes in ${reader.chunks} chunks of at most ${reader.maxChunk}`;
    });
    if (!ok) return rows;
    await step(rows, `${where}: write`, async () => {
      const writer = port.writable.getWriter();
      await writer.write(enc.encode('status\r\n'));
      await writer.write(enc.encode('dc 7\n'));
      writer.releaseLock();
      await reader.until((t) => t.includes('> dc 7\r\nOK, dc, code 7\r\n'), 3000, 'answers');
      must(/> status\r\nInternal, [^\r\n]*\r\n/.test(reader.text), 'status answered');
      return 'status and dc 7 echoed and answered';
    });
    await step(rows, `${where}: signals and open checks`, async () => {
      const before = count(reader.text, HELP_START);
      await port.setSignals({ dataTerminalReady: false });
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
      await reader.until((t) => count(t, HELP_START) > before, 2000, 'help text after DTR on');
      const sig = await port.getSignals();
      must(!sig.dataCarrierDetect && !sig.clearToSend && !sig.ringIndicator && !sig.dataSetReady, 'input signals all false');
      const problems = [await rejects(port.setSignals({}), 'TypeError'), await rejects(port.open({ baudRate: 9600 }), 'InvalidStateError')].filter(Boolean);
      must(problems.length === 0, problems.join('; '));
      return 'DTR off and on printed the help text again; getSignals all false; setSignals({}) TypeError; a second open InvalidStateError';
    });
    await step(rows, `${where}: recoverable errors`, async () => {
      const kinds = ['BreakError', 'FramingError', 'ParityError', 'BufferOverrunError', 'UnknownError'];
      for (const kind of kinds) {
        const old = port.readable;
        ctl.inject(slot, kind);
        const e = await reader.error(2000);
        must(e && e.name === kind, `${kind}: got ${e && e.name}`);
        reader.release();
        must(port.readable && port.readable !== old, `${kind}: a new readable`);
        reader = new TextReader(port);
      }
      await reader.until((t) => STATUS.test(t), 2500, 'a status line after the errors');
      return `${kinds.join(', ')}: each errored the reader and a new readable read on`;
    });
    let lostPort = null;
    ok = await step(rows, `${where}: unplug`, async () => {
      const gone = waitEvent(serial, 'disconnect', 3000);
      const goneOnPort = waitEvent(port, 'disconnect', 3000);
      ctl.unplug(slot);
      const e = await reader.error(3000);
      must(e && e.name === 'NetworkError' && e.message === 'The device has been lost.', `read error ${e && e.name}: ${e && e.message}`);
      const ev = await gone;
      await goneOnPort;
      must(ev.target === port, 'disconnect event names the port');
      must(port.readable === null && port.writable === null && port.connected === false, 'readable and writable null, not connected');
      must(!(await serial.getPorts()).includes(port), 'getPorts without the port');
      reader.release();
      await port.close();
      lostPort = port;
      return 'read rejected NetworkError, disconnect on the port and navigator.serial, gone from getPorts, closed';
    });
    if (!ok) return rows;
    await step(rows, `${where}: replug`, async () => {
      const back = waitEvent(serial, 'connect', 3000);
      ctl.replug(slot);
      const ev = await back;
      port = ev.target;
      must(port !== lostPort && sameInfo(port, LAB), 'a new SerialPort with the same USB IDs');
      must((await serial.getPorts()).includes(port), 'getPorts has the new port');
      must((await rejects(lostPort.open({ baudRate: 115200 }), 'NetworkError')) === null, 'the old port does not open');
      await port.open({ baudRate: 115200, bufferSize: 4096 });
      reader = new TextReader(port);
      await reader.until((t) => t.startsWith(HELP_START) && STATUS.test(t), 4000, 'help text and a status line');
      await reader.cancel();
      await port.close();
      must(port.readable === null, 'closed');
      return 'connect event with a new port, reopened: help text and a status line again, closed';
    });
    return rows;
  }

  self.serialTests = { TextReader, labScenario, step, must, rejects, waitEvent, sleep, LAB, STATUS, HELP_START, enc, count };
})();
