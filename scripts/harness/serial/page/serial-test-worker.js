// The harness's dedicated worker. installFakeSerial prefixes the fake to this script because it holds the marker
// string __SERIAL_WORKER__ (as the serial monitor's own worker chunk will).
/* global self, importScripts */
importScripts('/tests.js');

self.onmessage = async (e) => {
  const T = self.serialTests;
  const { heldProductId, labSlot } = e.data;
  const rows = [];
  await T.step(rows, 'worker: navigator.serial and the page\'s grants', async () => {
    T.must(self.__fakeSerial && !self.__fakeSerial.isHub, 'the fake runs in the worker as a client of the page');
    T.must(navigator.serial && typeof navigator.serial.requestPort === 'undefined', 'no requestPort in a worker');
    const ports = await navigator.serial.getPorts();
    T.must(ports.length === 7, `getPorts lists ${ports.length} ports`);
    return `getPorts lists the ${ports.length} ports the page granted, no requestPort`;
  });
  await T.step(rows, 'worker: a port open in the page is busy', async () => {
    const port = (await navigator.serial.getPorts()).find((p) => p.getInfo().usbProductId === heldProductId);
    let err = null;
    try {
      await port.open({ baudRate: 9600 });
    } catch (x) {
      err = x;
    }
    T.must(err && err.name === 'NetworkError' && err.message === 'Failed to open serial port.', `got ${err && err.name}: ${err && err.message}`);
    return 'open rejected NetworkError "Failed to open serial port."';
  });
  rows.push(...(await T.labScenario('worker', self.__fakeSerial, labSlot)));
  self.postMessage({ rows });
};
