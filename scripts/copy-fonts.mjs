// Copies self-hosted variable fonts (Inter + JetBrains Mono, latin & latin-ext) into public/fonts,
// so the site renders modern typography locally with zero CDN requests. Runs on `npm install` / `npm ci`.
//
// Both fonts are licensed under the SIL Open Font License 1.1 (listed on /licenses).
//
// E3a: the plotter's publication fonts (D40), CMU Serif and STIX Two Text (SIL OFL 1.1), as the WOFF 1.0 files the
// exporters read and embed (lib/plotter/fonts/registry.ts lists them); fetched only when one is chosen in the Export
// dialog.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dest = join(root, 'public', 'fonts');

const FONT_FILES = [
  ['@fontsource-variable/inter', 'files/inter-latin-wght-normal.woff2'],
  ['@fontsource-variable/inter', 'files/inter-latin-ext-wght-normal.woff2'],
  ['@fontsource-variable/inter', 'files/inter-latin-wght-italic.woff2'],
  ['@fontsource-variable/jetbrains-mono', 'files/jetbrains-mono-latin-wght-normal.woff2'],
  ['@fontsource-variable/jetbrains-mono', 'files/jetbrains-mono-latin-ext-wght-normal.woff2'],
  ['@fontsource/stix-two-text', 'files/stix-two-text-latin-400-normal.woff'],
  ['@fontsource/stix-two-text', 'files/stix-two-text-greek-400-normal.woff'],
  ['@fontsource/stix-two-text', 'files/stix-two-text-latin-700-normal.woff'],
  ['@fontsource/stix-two-text', 'files/stix-two-text-greek-700-normal.woff'],
  ['@fontsource/cmu-serif', 'files/cmu-serif-latin-500-normal.woff'],
  ['@fontsource/cmu-serif', 'files/cmu-serif-latin-700-normal.woff'],
];

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });

let copied = 0;
for (const [pkg, rel] of FONT_FILES) {
  const src = join(root, 'node_modules', ...pkg.split('/'), ...rel.split('/'));
  const filename = rel.split('/').pop();
  if (!existsSync(src)) {
    console.warn(`copy-fonts: ${pkg}/${rel} is not installed; skipped.`);
    continue;
  }
  cpSync(src, join(dest, filename));
  copied++;
}

console.log(`Copied ${copied} self-hosted font files to public/fonts.`);
