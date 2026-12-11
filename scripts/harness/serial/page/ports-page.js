// The ports harness's page (S4a): the fake's hub, the worker that runs lib/serial/port.ts and ports.ts, and the
// page's half of Reconnect (requestPort, which exists on the page only). check.mjs calls runPorts(scenario, args).
/* global self */
(function () {
  'use strict';
  let worker = null;
  let seq = 0;
  const waiting = new Map();
  self.portErrors = [];

  function start() {
    worker = new Worker('/ports-worker.js');
    worker.onerror = (e) => {
      self.portErrors.push(`worker: ${e.message}`);
      console.error(`worker: ${e.message}`);
    };
    worker.onmessage = async ({ data: m }) => {
      if (m.req === 'requestPort') {
        let reply;
        try {
          self.__fakeSerial.choose(m.slot);
          const port = await navigator.serial.requestPort({ filters: m.filters });
          reply = { ok: true, info: port.getInfo() };
        } catch (e) {
          reply = { ok: false, error: String(e) };
        }
        worker.postMessage({ re: m.id, ...reply });
        return;
      }
      const done = waiting.get(m.id);
      if (done) {
        waiting.delete(m.id);
        done(m);
      }
    };
  }

  self.runPorts = (scenario, args) =>
    new Promise((resolve) => {
      if (!worker) start();
      const id = ++seq;
      waiting.set(id, resolve);
      worker.postMessage({ id, scenario, args });
    });
})();
