// BL504/BL505: pure-Node checks of the network fail-closed rules (docs/python/security.md §2.2, §2.4).
// - lib/python/workerClient.ts: the W7 run gate fails closed when the worker sent no security status.
// - public/python/coi-sw.js: ?net= is honoured only for a top-level window; nested frames get Off.
// Run by unit-checks.mjs (Part A of `npm run check`).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { buildPageCsp, buildWorkerCsp } from '../../../lib/python/network.ts';
import { PythonWorkerClient } from '../../../lib/python/workerClient.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../..');
const ORIGIN = 'http://localhost:3023';

const READY = {
  type: 'ready',
  pyodideVersion: '0.29.0',
  pythonVersion: '3.13.2',
  tier: 2,
  crossOriginIsolated: false,
  canRunSync: true,
};

/**
 * A stand-in for /python/python-worker.js: answers init with the given security status (or none),
 * then ready; answers run and repl.push at once. Records every message the client posts.
 */
function makeFakeWorker(status) {
  const posted = [];
  class FakeWorker {
    constructor() {
      this.onmessage = null;
      this.onerror = null;
      this.onmessageerror = null;
    }
    postMessage(msg) {
      posted.push(msg);
      const reply = (data) => queueMicrotask(() => this.onmessage?.({ data }));
      if (msg.type === 'init') {
        if (status) reply({ type: 'security.status', status });
        reply({ ...READY, id: msg.id });
      } else if (msg.type === 'run') {
        reply({ type: 'run.end', id: msg.id, ok: true, exitCode: 0, interrupted: false, durationMs: 1 });
      } else if (msg.type === 'repl.push') {
        reply({ type: 'repl.result', id: msg.id, status: 'complete' });
      }
    }
    terminate() {}
  }
  return { FakeWorker, posted };
}

/** Boots a client against the fake worker; restores globalThis.Worker afterwards. */
async function withClient(networkMode, status, fn) {
  const { FakeWorker, posted } = makeFakeWorker(status);
  const saved = globalThis.Worker;
  globalThis.Worker = FakeWorker;
  const client = new PythonWorkerClient({ networkMode });
  try {
    await client.start();
    await fn(client, posted);
  } finally {
    client.dispose();
    if (saved === undefined) delete globalThis.Worker;
    else globalThis.Worker = saved;
  }
}

const runs = (posted) => posted.filter((m) => m.type === 'run' || m.type === 'repl.push').length;

/** Loads coi-sw.js in a sandbox whose clients.get answers with `client` and whose fetch returns 200. */
function loadServiceWorker(client) {
  const swPath = resolve(repoRoot, 'public/python/coi-sw.js');
  const source = readFileSync(swPath, 'utf8');
  const sandbox = {
    self: {
      location: { origin: ORIGIN },
      addEventListener() {},
      clients: { get: async () => client },
    },
    URL,
    Headers,
    Request,
    Response,
    fetch: async () => new Response('ok', { status: 200 }),
  };
  vm.runInContext(
    `${source}\n;globalThis.__sw = { resolveWorkerPolicy, handleSameOriginFetch };`,
    vm.createContext(sandbox),
    { filename: swPath },
  );
  return sandbox.__sw;
}

export async function runGateUnitChecks(check) {
  await check('workerClient.ts: W7 gate fails closed when no security status arrived (BL504)', async () => {
    // Off mode, the worker sent no status: blocked exactly as an unconfirmed one.
    await withClient('off', null, async (client, posted) => {
      assert.equal(client.securityStatus, null);
      assert.equal(client.isFailClosedBlocked, true, 'missing status must block in Off mode');
      assert.equal(client.state, 'blocked');
      await assert.rejects(client.run('print(1)'), /fail-closed/);
      await assert.rejects(client.replPush('1'), /fail-closed/);
      assert.equal(runs(posted), 0, 'nothing may reach the worker while blocked');
      // A status arriving after ready is refused, so it cannot unblock the gate.
      const internal = /** @type {any} */ (client);
      internal.handleRawMessage({
        type: 'security.status',
        status: { cspConfirmed: true, mode: 'off', violationDirective: 'connect-src' },
      });
      assert.equal(client.isFailClosedBlocked, true, 'a late status must not unblock');
      // The explicit W7 "run anyway" option keeps working.
      const res = await client.run('print(1)', { allowUnconfirmed: true });
      assert.equal(res.ok, true);
      assert.equal(client.state, 'blocked');
      const line = await client.replPush('1', { allowUnconfirmed: true });
      assert.equal(line.status, 'complete');
      assert.equal(runs(posted), 2);
    });

    // Off mode, unconfirmed status: blocked (unchanged).
    await withClient(
      'off',
      { cspConfirmed: false, mode: 'off', violationDirective: null, reason: 'no csp' },
      async (client, posted) => {
        assert.equal(client.isFailClosedBlocked, true);
        assert.equal(client.state, 'blocked');
        await assert.rejects(client.run('print(1)'), /fail-closed/);
        assert.equal(runs(posted), 0);
      },
    );

    // Off mode, confirmed status: normal runs work.
    await withClient(
      'off',
      { cspConfirmed: true, mode: 'off', violationDirective: 'connect-src' },
      async (client, posted) => {
        assert.equal(client.isFailClosedBlocked, false);
        assert.equal(client.state, 'ready');
        assert.equal((await client.run('print(1)')).ok, true);
        assert.equal((await client.replPush('1')).status, 'complete');
        assert.equal(runs(posted), 2);
      },
    );

    // The gate guards Off only: a mode the visitor opened is not blocked by a missing status.
    await withClient('all', null, async (client) => {
      assert.equal(client.isFailClosedBlocked, false);
      assert.equal((await client.run('print(1)')).ok, true);
    });
  });

  await check('coi-sw.js: ?net= honoured only for a top-level window; nested frames get Off (BL505)', async () => {
    const off = { mode: 'off', hosts: [] };
    const all = { mode: 'all', hosts: [] };
    const url = `${ORIGIN}/python/harness?net=all`;
    const policyFor = async (client) =>
      JSON.parse(JSON.stringify(await loadServiceWorker(client).resolveWorkerPolicy({ clientId: 'c1' })));

    // Worker script requested by a window: only a top-level one carries its ?net= mode.
    assert.deepEqual(await policyFor({ type: 'window', frameType: 'top-level', url }), all);
    assert.deepEqual(await policyFor({ type: 'window', frameType: 'nested', url }), off);
    assert.deepEqual(await policyFor({ type: 'window', frameType: 'auxiliary', url }), off, 'a script-opened window is not top-level');
    assert.deepEqual(await policyFor({ type: 'window', url }), off, 'unknown frameType must fail closed');
    assert.deepEqual(await policyFor({ type: 'worker', frameType: 'none', url }), off);
    assert.deepEqual(await policyFor(null), off);

    // The page itself: a top-level document gets its mode, an iframe navigation always Off.
    const sw = loadServiceWorker(null);
    const nav = async (destination) => {
      const req = { url, mode: 'navigate', destination, cache: 'default' };
      const res = await sw.handleSameOriginFetch({ clientId: '' }, req, new URL(url));
      return res.headers.get('Content-Security-Policy');
    };
    assert.equal(await nav('document'), buildPageCsp(all));
    assert.equal(await nav('iframe'), buildPageCsp(off));
    assert.equal(await nav('frame'), buildPageCsp(off));
    // Sanity: the two policies really differ, so the checks above can fail.
    assert.notEqual(buildPageCsp(all), buildPageCsp(off));
    assert.notEqual(buildWorkerCsp(all), buildWorkerCsp(off));
  });
}
