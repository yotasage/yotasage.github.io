// Translation keys that nothing uses (BL731):  node scripts/check-i18n-unused.mjs [--list]
//
// A key of lib/ui/i18n/*.ts counts as used when the sources (components, pages, lib outside lib/ui/i18n, scripts)
// hold, in quotes or backticks:
//   - the key itself;
//   - a head it begins with, of a template or a concatenation: `fft.checks.${id}`, 'ts.error.' + code, and any quoted
//     string of two parts or more that ends in a dot;
//   - a dotted stem of it, two parts or more, as a string of its own ('home.tool.qrreader' with `${key}.title`);
//   - a tail it ends with, after an interpolation or as a string that begins with a dot (`${stem}.label`, '.desc').
// That errs on the side of "used": a key is listed only when none of these is found, and KEPT names the ones left in
// the tables anyway, each with its reason. The INL & DNL analyser's and Instrument control's tables (inl*, bench*)
// are not looked at: their sessions add words before the code that shows them.
// Exit code 1 when a key is unused and not in KEPT, or when KEPT names a key that is used or gone. Not part of
// `npm run check:repo`: a session that adds its words a step before its code would stop every other session's verify.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const I18N = join(ROOT, 'lib', 'ui', 'i18n');
const SELF = fileURLToPath(import.meta.url); // KEPT's own keys are not a use
const SKIP_TABLES = /^(inl|bench)/;
const KEPT = {
  'fft.worker.lost': 'named in docs/fft/findings.md and notes-P1a.md as the words of a planned note (2026-12-23)',
  'serialPhone.loading': 'beside `serialPhone.loading.${part}` in components/Serial/lazy.tsx (2026-12-23)',
  'em.wav.side.bottom': 'the EM simulation\'s tables were another session\'s on 2026-12-23: left for it',
  'em.wav.side.top': 'the EM simulation\'s tables were another session\'s on 2026-12-23: left for it',
};

const keys = new Map(); // key -> the tables that define it
for (const file of readdirSync(I18N).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).sort()) {
  const text = readFileSync(join(I18N, file), 'utf8');
  for (const m of text.matchAll(/^\s*(?:'((?:[^'\\\n]|\\.)+)'|"((?:[^"\\\n]|\\.)+)")\s*:/gm)) {
    const key = m[1] ?? m[2];
    if (!key.includes('.')) continue;
    if (!keys.has(key)) keys.set(key, new Set());
    keys.get(key).add(file);
  }
}

const exact = new Set();
const heads = new Set();
const tails = new Set();
const Q = '[\'"`]';
const W = '[\\w-]+';
const RULES = [
  [new RegExp(`${Q}(${W}(?:\\.${W})+)${Q}`, 'g'), exact],
  [new RegExp(`${Q}(${W}(?:\\.${W})*\\.?)\\$\\{`, 'g'), heads],
  [new RegExp(`${Q}(${W}(?:\\.${W})*\\.)${Q}\\s*\\+`, 'g'), heads],
  [new RegExp(`${Q}(${W}(?:\\.${W})+\\.)${Q}`, 'g'), heads],
  [new RegExp(`\\}(\\.[\\w.-]+)${Q}`, 'g'), tails],
  [new RegExp(`${Q}(\\.${W}(?:\\.${W})*)${Q}`, 'g'), tails],
];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (['node_modules', '.next', 'out', 'generated', '.git'].includes(e.name) || full === I18N) continue;
      walk(full);
    } else if (/\.(tsx?|mjs|js|json)$/.test(e.name) && !e.name.endsWith('.d.ts') && full !== SELF) {
      const text = readFileSync(full, 'utf8');
      for (const [pattern, into] of RULES) for (const m of text.matchAll(pattern)) into.add(m[1]);
    }
  }
};
for (const dir of ['components', 'pages', 'lib', 'scripts']) walk(join(ROOT, dir));
const dottedHeads = [...heads].filter((h) => h.includes('.'));

function used(key) {
  if (exact.has(key)) return true;
  const parts = key.split('.');
  for (let i = 2; i < parts.length; i++) if (exact.has(parts.slice(0, i).join('.'))) return true;
  return dottedHeads.some((h) => key.startsWith(h)) || [...tails].some((t) => key.endsWith(t));
}

const unused = [...keys].filter(([key, files]) => ![...files].every((f) => SKIP_TABLES.test(f)) && !used(key)).map(([key, files]) => ({ key, file: [...files][0] }));
const bad = unused.filter((u) => !KEPT[u.key]);
const stale = Object.keys(KEPT).filter((key) => !unused.some((u) => u.key === key));
console.log(`${keys.size} keys; ${unused.length} that nothing uses, ${unused.length - bad.length} of them kept with a reason`);
if (process.argv.includes('--list')) for (const u of unused) console.log(`  ${u.key}  (${u.file})${KEPT[u.key] ? `  kept: ${KEPT[u.key]}` : ''}`);
for (const u of bad) console.log(`FAIL  ${u.key} (lib/ui/i18n/${u.file}) is used nowhere: take it out in English and Norwegian, or name it in KEPT with the reason`);
for (const key of stale) console.log(`FAIL  KEPT names ${key}, which is ${keys.has(key) ? 'used now' : 'gone'}: take it out of KEPT`);
if (keys.size < 1000) console.log(`FAIL  only ${keys.size} keys were found in lib/ui/i18n: the tables were not read`);
process.exit(bad.length || stale.length || keys.size < 1000 ? 1 : 0);
