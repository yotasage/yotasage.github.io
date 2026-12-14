// M17: puts the temporary Next.js pages into pages/ for ONE export build, and takes them away again.
//   node setup.mjs install   writes pages/m17-{a,b,s,n,d,h}.tsx from page.tsx.txt, makes pages/_document.tsx emit a
//                            policy meta on /m17-d only, and parks an existing out/ in node_modules/.cache/
//   (npm run build:export)
//   node setup.mjs remove    deletes the pages, restores pages/_document.tsx and next-env.d.ts from git, moves the
//                            experiment's out/ to node_modules/.cache/m17-out (where run.mjs looks), puts the parked
//                            out/ back and writes the generated page list and sitemap again
// Nothing under pages/ is ever committed: after "remove", git status shows no change there.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PAGE_POLICY } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../..');
const PAGES = path.join(ROOT, 'pages');
const CACHE = path.join(ROOT, 'node_modules', '.cache');
const OUT = path.join(ROOT, 'out');
const PARKED = path.join(CACHE, 'm17-out-before');
export const KEPT = path.join(CACHE, 'm17-out');
const DOCUMENT = path.join(PAGES, '_document.tsx');

// Which page gets which policy through next/head. n and h have none in their source (the server puts the planned
// policies into their exported HTML); d gets its policy from pages/_document.tsx.
const HEAD = { a: PAGE_POLICY.A, b: PAGE_POLICY.B, s: PAGE_POLICY.S };
const NAMES = ['a', 'b', 's', 'n', 'd', 'h'];
const pageFile = (n) => path.join(PAGES, `m17-${n}.tsx`);

function replaceOnce(text, from, to) {
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`pages/_document.tsx has changed: expected exactly one "${from.split('\n')[0]}"`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}

function install() {
  if (spawnSync('git', ['diff', '--quiet', '--', 'pages'], { cwd: ROOT }).status !== 0) throw new Error('pages/ has uncommitted changes: not touching it');
  const template = fs.readFileSync(path.join(HERE, 'page.tsx.txt'), 'utf8');
  for (const n of NAMES) {
    const head = HEAD[n] ? `<Head>\n        <meta httpEquiv="Content-Security-Policy" content="${HEAD[n]}" />\n      </Head>` : `<Head>\n        <title>M17 ${n}</title>\n      </Head>`;
    fs.writeFileSync(pageFile(n), template.replaceAll('__NAME__', n).replace('__HEAD__', head));
  }
  // The site's own document, as a class so that it knows the page: one more meta, on /m17-d only.
  let doc = fs.readFileSync(DOCUMENT, 'utf8').replace(/\r\n/g, '\n');
  doc = replaceOnce(doc, "import { Head, Html, Main, NextScript } from 'next/document';", "import NextDocument, { Head, Html, Main, NextScript } from 'next/document';");
  doc = replaceOnce(doc, 'export default function Document() {\n  return (', 'export default class Document extends NextDocument {\n  render() {\n    const m17Page = this.props.__NEXT_DATA__.page;\n    return (');
  doc = replaceOnce(doc, '<Head>\n', `<Head>\n        {m17Page === '/m17-d' ? <meta httpEquiv="Content-Security-Policy" content="${PAGE_POLICY.D}" /> : null}\n`);
  doc = replaceOnce(doc, '\n  );\n}\n', '\n    );\n  }\n}\n');
  fs.writeFileSync(DOCUMENT, doc);
  if (fs.existsSync(OUT) && !fs.existsSync(PARKED)) { fs.mkdirSync(CACHE, { recursive: true }); fs.renameSync(OUT, PARKED); console.log(`parked out/ in ${path.relative(ROOT, PARKED)}`); }
  console.log(`wrote ${NAMES.length} temporary pages and the temporary pages/_document.tsx. Now: npm run build:export, then node ${path.relative(ROOT, path.join(HERE, 'setup.mjs'))} remove`);
}

function remove() {
  for (const n of NAMES) fs.rmSync(pageFile(n), { force: true });
  spawnSync('git', ['checkout', '--', 'pages/_document.tsx', 'next-env.d.ts'], { cwd: ROOT, stdio: 'inherit' });
  if (fs.existsSync(path.join(OUT, 'm17-a.html'))) {
    fs.rmSync(KEPT, { recursive: true, force: true });
    fs.mkdirSync(CACHE, { recursive: true });
    fs.renameSync(OUT, KEPT);
    console.log(`kept the experiment's export in ${path.relative(ROOT, KEPT)}`);
  }
  if (fs.existsSync(PARKED) && !fs.existsSync(OUT)) { fs.renameSync(PARKED, OUT); console.log('put the parked out/ back'); }
  for (const script of ['generate-sitemap.mjs', 'generate-page-meta.mjs']) spawnSync(process.execPath, [path.join(ROOT, 'scripts', script)], { cwd: ROOT, stdio: 'inherit' });
  const left = spawnSync('git', ['status', '--porcelain', '--', 'pages', 'next-env.d.ts'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
  console.log(left ? `STILL CHANGED:\n${left}` : 'pages/ and next-env.d.ts are as in git.');
  if (left) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  if (cmd === 'install') install();
  else if (cmd === 'remove') remove();
  else { console.error('usage: node setup.mjs install | remove'); process.exit(2); }
}
