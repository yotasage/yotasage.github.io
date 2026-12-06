// N1b-1: downloads the public test files of fixtures/public-manifest.json (pinned to a commit of each repository)
// into the git-ignored fixtures/out/public/<source id>/<path>, and checks each file's SHA-256 against the manifest.
// A missing or failed download, or a file whose hash does not match, is a SKIP with its URL, never a failure: the
// checks that use these files skip them too. `--update` writes the hashes and sizes of files the manifest has no
// hash for yet back into the manifest (run once when a file is added). Files are only read as data, never run.
//
//   npm run public            download what is missing, check every hash
//   npm run public -- --update  also fill the manifest's missing hashes

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PUBLIC_MANIFEST = join(HERE, 'public-manifest.json');
export const PUBLIC_DIR = join(HERE, 'out', 'public');
const MAX_BYTES = 64 << 20;

export function publicManifest() {
  return JSON.parse(readFileSync(PUBLIC_MANIFEST, 'utf8'));
}

export const publicUrl = (src, f) => `https://raw.githubusercontent.com/${src.repo}/${src.commit}/${f.path}`;
export const publicPath = (src, f) => join(PUBLIC_DIR, src.id, ...f.path.split('/'));
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** The format a file is expected to be detected as: its own `expect`, else its folder's. */
export function publicExpect(src, f) {
  if (f.expect) return f.expect;
  const folder = f.path.slice(0, f.path.lastIndexOf('/'));
  return src.folders[folder] ?? 'unknown';
}

/** Every listed file with its state: `ok` (present, hash matches), `missing`, or `mismatch`. */
export function publicFiles() {
  const m = publicManifest();
  const out = [];
  for (const src of m.sources) {
    for (const f of src.files) {
      const path = publicPath(src, f);
      let state = 'missing';
      if (existsSync(path)) state = f.sha256 && sha256(readFileSync(path)) !== f.sha256 ? 'mismatch' : 'ok';
      out.push({ src, f, path, url: publicUrl(src, f), expect: publicExpect(src, f), state });
    }
  }
  return out;
}

async function download(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60_000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'fixture-fetch' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const len = Number(r.headers.get('content-length') ?? 0);
    if (len > MAX_BYTES) throw new Error(`${len} bytes, over ${MAX_BYTES}`);
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > MAX_BYTES) throw new Error(`${b.length} bytes, over ${MAX_BYTES}`);
    return b;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const update = process.argv.includes('--update');
  const m = publicManifest();
  let got = 0;
  let had = 0;
  let skipped = 0;
  let bytes = 0;
  let changed = false;
  for (const src of m.sources) {
    for (const f of src.files) {
      const path = publicPath(src, f);
      const url = publicUrl(src, f);
      let b = existsSync(path) ? readFileSync(path) : null;
      if (b && f.sha256 && sha256(b) !== f.sha256) {
        rmSync(path);
        b = null;
      }
      if (b) had++;
      else {
        try {
          b = await download(url);
        } catch (e) {
          console.log(`SKIP  ${url}: ${e.message}`);
          skipped++;
          continue;
        }
        if (f.sha256 && sha256(b) !== f.sha256) {
          console.log(`SKIP  ${url}: SHA-256 differs from the manifest, not kept`);
          skipped++;
          continue;
        }
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, b);
        got++;
      }
      bytes += b.length;
      if (!f.sha256 && update) {
        f.sha256 = sha256(b);
        f.size = b.length;
        changed = true;
      }
    }
  }
  if (changed) writeFileSync(PUBLIC_MANIFEST, `${JSON.stringify(m, null, 2)}\n`);
  console.log(`public fixtures: ${got} downloaded, ${had} already here, ${skipped} skipped, ${(bytes / 1e6).toFixed(1)} MB in ${PUBLIC_DIR}${changed ? '; manifest hashes written' : ''}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
