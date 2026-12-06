// First-load JavaScript of site routes, as the plotter's B-JS measures it (perf-lib.mjs `firstLoadJs`: every
// `/_next/static/**.js` the served HTML names, gzip level 9), from `out/` of `npm run build:export`.
//   node scripts/harness/site/firstload.mjs [--detail] [route …]   (default routes: /, /text-case/main, /pdf/main, /plotter/main)
// --detail lists each script with its gzip size, largest first.

import { gzipSync } from 'node:zlib';
import { serveOut } from './serve.mjs';

const args = process.argv.slice(2);
const detail = args.includes('--detail');
const routes = args.filter((a) => !a.startsWith('--'));
if (routes.length === 0) routes.push('/', '/text-case/main', '/pdf/main', '/plotter/main');

const { base, stop } = await serveOut(3028);
try {
  for (const route of routes) {
    const html = await (await fetch(base + route)).text();
    const srcs = [...new Set([...html.matchAll(/["'](\/_next\/static\/[^"']+?\.js)["']/g)].map((m) => m[1]))];
    const rows = [];
    for (const s of srcs) {
      const buf = Buffer.from(await (await fetch(base + s)).arrayBuffer());
      rows.push({ s, raw: buf.length, gzip: gzipSync(buf, { level: 9 }).length });
    }
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    console.log(`${route.padEnd(20)} ${(sum('gzip') / 1000).toFixed(1).padStart(6)} kB gzip  ${(sum('raw') / 1000).toFixed(1).padStart(7)} kB raw  ${rows.length} scripts`);
    if (detail) for (const r of rows.sort((a, b) => b.gzip - a.gzip)) console.log(`    ${(r.gzip / 1000).toFixed(1).padStart(6)}  ${r.s}`);
  }
} finally { await stop(); }
