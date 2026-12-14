// Keeps every logical CPU busy for N minutes (normal priority), to repeat the busy PC of the first M2 runs.
//   node burn.mjs <minutes> [threads]
import { Worker } from 'node:worker_threads';
import os from 'node:os';
const min = +(process.argv[2] || 10), n = +(process.argv[3] || os.availableParallelism());
const ws = [];
for (let i = 0; i < n; i++) ws.push(new Worker(`const end = Date.now() + ${min * 60000}; let x = 0; while (Date.now() < end) { for (let i = 0; i < 1e6; i++) x += Math.sqrt(i); }`, { eval: true }));
console.log(`burning ${n} threads for ${min} min, pid ${process.pid}`);
await Promise.all(ws.map((w) => new Promise((r) => w.on('exit', r))));
console.log('done');
