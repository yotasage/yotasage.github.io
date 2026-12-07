// The plotter's CSS (and the INL & DNL analyser's, styles/Inl*.module.css) uses only its own tokens (docs/plotter/design.md §2, U1a): no raw colour values (hex, rgb(),
// rgba(), hsl(), hsla(), named colours) and no site `--ds-*` tokens in any plotter style module except the token
// file `styles/PlotterTokens.module.css`. Zero dependencies, so `scripts/check-repo.mjs` (npm run verify) runs it
// too; the plotter harness's `npm run check` reports it as one check. `node check-tokens.mjs` runs it alone.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const TOKEN_FILE = 'PlotterTokens.module.css';
const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/;
const NAMED_COLOUR = /:[^;{}]*\b(?:white|black|red|green|blue|gray|grey|orange|yellow|silver|navy|purple|maroon|teal|olive|lime|aqua|fuchsia)\b/i;

/** Problems as "file:line: text" strings; empty when every plotter style module keeps to the tokens. */
export function plotterCssTokenProblems() {
  const dir = join(ROOT, 'styles');
  // L6a of the INL & DNL analyser: its styles (styles/Inl*.module.css) keep to the same tokens (docs/inl-dnl/design.md).
  const files = readdirSync(dir).filter((f) => /^(?:Plotter|Inl).*\.module\.css$/.test(f) && f !== TOKEN_FILE);
  const problems = [];
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
    text.split('\n').forEach((line, i) => {
      const what = RAW_COLOUR.test(line) ? 'raw colour' : NAMED_COLOUR.test(line.replace(/--[\w-]+/g, '')) ? 'named colour' : /--ds-/.test(line) ? 'site token --ds-*' : '';
      if (what) problems.push(`styles/${f}:${i + 1}: ${what}: ${line.trim()}`);
    });
  }
  if (files.length < 3) problems.push(`expected the plotter's style modules in styles/, found ${files.length}`);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = plotterCssTokenProblems();
  for (const p of problems) console.log(p);
  console.log(problems.length ? `FAIL: ${problems.length} raw colour(s) or --ds-* use(s) outside ${TOKEN_FILE}` : `PASS: plotter CSS uses only --pl-* tokens`);
  process.exit(problems.length ? 1 : 0);
}
