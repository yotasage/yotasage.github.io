// A CSS module that the pages of two tools import ties their styles together (BL755): the bundler packs CSS modules
// into files of up to about 100 kB by walking from a shared one to whatever each page imports next to it, so one small
// shared module puts other tools' styles into every page that has it (until 2026-12-24 more than half of the CSS of
// every page). Styles that tools share belong in styles/ui-kit.css or ui-fields.css, global sheets pages/_app.tsx loads
// once, or come with the part's code (components/Equations/dialogStyles.tsx). Measured by scripts/harness/site/firstcss.mjs;
// docs/hygiene/notes-first-load-css.md. Called by check-repo.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

// The shared ones there are, by the tools that import them. Take one out when it is shared no more; add one only with
// the numbers of firstcss.mjs from before and after.
const STUDIO = ['fft', 'inl-dnl', 'plotter', 'serial-monitor']; // the studio tools share the plotter's look on purpose (BL464)
const KNOWN = new Map([
  ['Calculus.module.css', ['derivative', 'integral']], // one tool on two pages
  // As a global sheet it saved the INL & DNL analyser 15 kB and the FFT tool 3 kB, but the bundler then loaded
  // the analyser's Export tab before the sheets it overrides, and the plotter's dialogs too (docs/hygiene/notes-first-load-css.md).
  ['ColorSwatchPicker.module.css', STUDIO],
  ['NotFound.module.css', ['404', 'python']],
  ['Plotter.module.css', STUDIO],
  ['PlotterClock.module.css', STUDIO],
  ['PlotterInspector.module.css', STUDIO],
  ['PlotterLoad.module.css', STUDIO],
  ['PlotterSelect.module.css', STUDIO],
  ['PlotterShell.module.css', STUDIO],
  ['PlotterStudio.module.css', STUDIO],
  ['PlotterTokens.module.css', STUDIO],
  ['PlotterToolbar.module.css', STUDIO],
]);

const EXT = ['', '.tsx', '.ts', '.mjs', '.js', '/index.tsx', '/index.ts'];

/** What is wrong, in words; an empty list when nothing is. */
export function sharedCssProblems(root) {
  const imports = new Map();
  const importsOf = (file) => {
    if (imports.has(file)) return imports.get(file);
    const out = [];
    imports.set(file, out);
    if (!/\.(tsx?|mjs|js)$/.test(file)) return out;
    const text = readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const specs = [
      ...text.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?!type\b)(?:[\w*{][^'";]*?\bfrom\s*)?['"](\.[^'"]+)['"]/g),
      ...text.matchAll(/(?<!typeof\s)\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g),
    ];
    for (const [, spec] of specs) {
      const hit = EXT.map((e) => resolve(dirname(file), spec) + e).find((p) => /\.\w+$/.test(p) && existsSync(p));
      if (hit) out.push(hit);
    }
    return out;
  };

  const usedBy = new Map();
  const visit = (page, tool) => {
    const seen = new Set([page]), todo = [page];
    while (todo.length) for (const f of importsOf(todo.pop())) if (!seen.has(f)) { seen.add(f); todo.push(f); }
    for (const f of seen) {
      if (!f.endsWith('.module.css')) continue;
      const name = relative(join(root, 'styles'), f).replace(/\\/g, '/');
      if (!usedBy.has(name)) usedBy.set(name, new Set());
      usedBy.get(name).add(tool);
    }
  };
  const walk = (dir, tool) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('_')) continue;
      if (e.isDirectory()) walk(join(dir, e.name), tool ?? e.name);
      else if (/\.tsx?$/.test(e.name)) visit(join(dir, e.name), tool ?? e.name.replace(/\.tsx?$/, ''));
    }
  };
  walk(join(root, 'pages'), null);

  const problems = [];
  for (const [name, tools] of [...usedBy].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
    const known = KNOWN.get(name) ?? [];
    if (tools.size < 2) { if (known.length) problems.push(`styles/${name} is shared by no two tools any more: take it out of KNOWN in scripts/check-shared-css.mjs`); continue; }
    const more = [...tools].filter((t) => !known.includes(t));
    if (more.length) problems.push(`styles/${name} is imported by the pages of ${[...tools].sort().join(', ')}: a CSS module two tools share puts each one's styles into the other's first load. Move what they share to styles/ui-kit.css or ui-fields.css (see the head of scripts/check-shared-css.mjs)`);
  }
  for (const name of KNOWN.keys()) if (!usedBy.has(name)) problems.push(`styles/${name} is in KNOWN of scripts/check-shared-css.mjs and no page imports it`);
  return problems;
}
