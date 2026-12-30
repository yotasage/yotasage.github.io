// The storage page (S3b): starts the worker's B-RATE stream into the journal, checks what recovery finds after the
// renderer was killed, picks the test folder (the native dialog is driven by check.mjs through Win32 messages) and
// runs the disk copy in the worker. Driven by storage.mjs through page.evaluate.
/* global self, document, navigator */
(function () {
  'use strict';
  const L = self.__serialLib.load;
  const { serialRoot } = L('logging/files');
  const { heldSessions, scanLogs, logFile } = L('logging/recover');
  const { fireHoseLine } = L('serial/devices/fireHose');
  let worker = null;

  function startWorker() {
    worker = new Worker('/storage-worker.js');
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'started') self.started = m;
      else if (m.type === 'progress') {
        self.progress = m;
        if (m.stats) self.stats = m.stats;
      } else if (m.type === 'copied') self.copied = m;
      else if (m.type === 'error') self.workerError = m.error;
    };
    worker.onerror = (e) => (self.workerError = e.message);
  }

  /** Starts the B-RATE stream through two loggers (raw and CSV) into the journal; resolves when it runs. */
  self.startStream = async () => {
    startWorker();
    worker.postMessage({ cmd: 'stream' });
    for (let i = 0; i < 200 && !self.progress && !self.workerError; i++) await new Promise((r) => setTimeout(r, 50));
    if (self.workerError) throw new Error(self.workerError);
    return self.started;
  };

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  function expected(n) {
    let s = '';
    for (let i = 0; i < n; i++) s += `${fireHoseLine(i)}\n`;
    return enc.encode(s);
  }

  /** After the kill: what recovery finds of `session`, checked line by line; then the session is deleted. */
  self.recoverCheck = async (session) => {
    const root = await serialRoot();
    const held = await heldSessions();
    const logs = (await scanLogs(root, (s) => held.has(s))).filter((l) => l.session === session);
    const out = { found: logs.map((l) => ({ logger: l.entry.logger, name: l.entry.name, status: l.status, size: l.size, keep: l.keep, pair: l.entry.pair })), heldMine: held.has(session) };
    for (const l of logs) {
      const bytes = new Uint8Array(await (await logFile(l)).slice(0, l.keep).arrayBuffer());
      if (l.entry.format === 'raw') {
        const n = Math.floor(l.keep / 67);
        const want = expected(n);
        let same = l.keep === n * 67 && bytes.length === want.length;
        for (let i = 0; same && i < want.length; i++) if (bytes[i] !== want[i]) same = false;
        out.raw = { lines: n, intact: same, keep: l.keep, size: l.size };
      } else {
        const rows = dec.decode(bytes).split('\r\n').filter((r) => r && !r.startsWith('#'));
        let ok = rows[0] === 'n';
        let k = 0;
        for (const r of rows.slice(1)) {
          if (Number(r) !== k) {
            ok = false;
            break;
          }
          k++;
        }
        out.csv = { rows: k, intact: ok, keep: l.keep, size: l.size };
      }
    }
    await root.removeEntry(session, { recursive: true });
    return out;
  };

  document.getElementById('pick').addEventListener('click', () => {
    self.picked = null;
    self.pickError = null;
    showDirectoryPicker({ mode: 'readwrite' }).then(
      (h) => (self.picked = h),
      (e) => (self.pickError = `${e.name}: ${e.message}`),
    );
  });

  /** The disk copy in the worker into the picked folder (or an OPFS stand-in when `standIn`). */
  self.runCopy = async (o) => {
    if (!worker) startWorker();
    self.copied = null;
    worker.postMessage({ cmd: 'copy', folder: o.standIn ? null : self.picked, ...o });
    for (let i = 0; i < 2400 && !self.copied && !self.workerError; i++) await new Promise((r) => setTimeout(r, 100));
    if (self.workerError) throw new Error(self.workerError);
    if (!self.copied) throw new Error('the copy did not end within 240 s');
    return self.copied;
  };
})();
