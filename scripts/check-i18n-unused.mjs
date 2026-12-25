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
// Exit code 1 when a key is unused and not in KEPT, or when KEPT names a key that is used or gone.
//
// Part of `npm run check:repo` since 2026-12-24 (BL745). A session that adds its words a step before its code would
// stop every other session's verify, so there an unused key of a table with uncommitted changes is named and does not
// fail; once the table is committed the key must be used, or named in KEPT.

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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

/** The scan: how many keys there are, the unused ones ({ key, file }) and the entries of KEPT that are out of date. */
export function scanUnusedKeys() {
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
  const stale = Object.keys(KEPT).filter((key) => !unused.some((u) => u.key === key)).map((key) => `KEPT names ${key}, which is ${keys.has(key) ? 'used now' : 'gone'}: take it out of KEPT in scripts/check-i18n-unused.mjs`);
  return { count: keys.size, unused, stale };
}

/** What is wrong, one line each. `open`: tables whose unused keys are only named (`notes`), not failed. */
export function unusedKeyProblems({ open = new Set(), notes = [] } = {}) {
  const { count, unused, stale } = scanUnusedKeys();
  if (count < 1000) return [`only ${count} keys were found in lib/ui/i18n: the tables were not read`];
  const bad = [];
  for (const { key, file } of unused.filter((u) => !KEPT[u.key])) {
    if (open.has(file)) notes.push(`${key} (lib/ui/i18n/${file}) is used nowhere yet; its table has uncommitted changes`);
    else bad.push(`${key} (lib/ui/i18n/${file}) is used nowhere: take it out in English and Norwegian, or name it in KEPT of scripts/check-i18n-unused.mjs with the reason`);
  }
  return [...bad, ...stale];
}

/** The tables of lib/ui/i18n with changes that are not committed (none when git cannot say, as in a plain copy). */
export function uncommittedTables() {
  const git = spawnSync('git', ['status', '--porcelain', '--', 'lib/ui/i18n'], { cwd: ROOT, encoding: 'utf8' });
  if (git.status !== 0) return new Set();
  // A sentence stands in two files (loggers.ts and loggersNb.ts): a change of either opens both.
  const names = git.stdout.split('\n').map((l) => l.slice(3).trim().replace(/^.*\//, '').replace(/"$/, '')).filter((f) => f.endsWith('.ts'));
  return new Set(names.flatMap((f) => { const stem = f.replace(/(?:Nb)?\.ts$/, ''); return [`${stem}.ts`, `${stem}Nb.ts`]; }));
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  const { count, unused } = scanUnusedKeys();
  const problems = unusedKeyProblems();
  console.log(`${count} keys; ${unused.length} that nothing uses, ${unused.filter((u) => KEPT[u.key]).length} of them kept with a reason`);
  if (process.argv.includes('--list')) for (const u of unused) console.log(`  ${u.key}  (${u.file})${KEPT[u.key] ? `  kept: ${KEPT[u.key]}` : ''}`);
  for (const p of problems) console.log(`FAIL  ${p}`);
  process.exit(problems.length ? 1 : 0);
}
