// The analysis core in a Node worker_threads worker for check-core.mjs (L5). lib/inl/worker/inl.worker.ts serves the
// core on a browser worker's `self`, which Node's workers do not have, so this wrapper serves the same compiled core
// (serve.js, the entry's only code) on `parentPort`. With `workerData.fixture` it makes that synthetic log itself (the
// 10M fixture has no text to send) and adds it as a part, then posts `{ harness: 'parts', logs }`.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

const require = createRequire(import.meta.url);
const { serveCore } = require(join(workerData.build, 'lib', 'inl', 'worker', 'serve.js'));
const port = { onmessage: null, postMessage: (m, transfer) => parentPort.postMessage(m, transfer ?? []) };
parentPort.on('message', (data) => port.onmessage?.({ data }));
const core = serveCore(port);
if (workerData.fixture) {
  const S = require(join(workerData.build, 'lib', 'inl', 'synth.js'));
  const { truth } = S.synthLog(S.fixtureSpec(workerData.fixture));
  const logs = core.addParts([S.synthPart(truth)]);
  parentPort.postMessage({ harness: 'parts', logs: logs.logs.map((l) => ({ id: l.id, name: l.name, n: l.n })) });
}
