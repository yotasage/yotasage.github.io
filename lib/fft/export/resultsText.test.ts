// E2a (notes-E2-research.md §2, §3): the results writers over the model: CSV's long table with the shown string beside
// the raw value, JSON schema 2, LaTeX and Markdown with a hostile dataset name escaped (no formula cell, no raw HTML,
// no control sequence, no broken row), a two-tone product's subscripts, and the language-free columns in Norwegian.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { type CaptionView } from './caption';
import { compareModel, resultsModel } from './reportModel';
import { compareCsv, compareLatex, CSV_COLUMNS, resultsCsv, resultsJson, resultsLatex, resultsMarkdown } from './resultsText';
import { mdText, texRich } from './escape';
import { analyseTones, pageWords } from './reportTestWords';

const VIEW: CaptionView = { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone' };
const AT = new Date('2026-12-10T12:00:00.000Z');
const HOSTILE = '=HYPERLINK("http://x")<b>&"\\%#$_^~{}\n,|*`[a](b)';

/** A minimal RFC 4180 reader (quoted cells with doubled quotes and line breaks). */
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  return rows;
}

describe('texRich and mdText (E2a)', () => {
  it('texRich: sub- and superscripts as text commands, the thin space as \\, and the specials escaped', () => {
    assert.equal(texRich('f₁ + f₂'), 'f\\textsubscript{1} + f\\textsubscript{2}');
    assert.equal(texRich('10⁻³ m²'), '10\\textsuperscript{-3} m\\textsuperscript{2}');
    assert.equal(texRich('65\u2009536'), '65\\,536');
    assert.equal(texRich('50 % & $1 #_^{}'), '50 \\% \\& \\$1 \\#\\_\\textasciicircum{}\\{\\}');
    assert.equal(texRich('a\nb\\c'), 'a b\\textbackslash{}c');
  });

  it('mdText: entities, CommonMark escapes and one line', () => {
    assert.equal(mdText('<b>a|b</b> *x* _y_ [l](u) `c` ~s~ \\'), '&lt;b&gt;a\\|b&lt;/b&gt; \\*x\\* \\_y\\_ \\[l\\](u) \\`c\\` \\~s\\~ \\\\');
    assert.equal(mdText('a\r\n  b'), 'a b');
  });
});

describe('the results writers (E2a)', () => {
  const r = analyseTones('tone.csv');
  const hostile = { ...r, datasetName: HOSTILE, signalLabel: HOSTILE };
  const tEn = pageWords('en', new Set());
  const tNb = pageWords('nb', new Set());
  const en = resultsModel(r, VIEW, tEn, AT, 'en');
  const nb = resultsModel(r, VIEW, tNb, AT, 'nb');

  it('CSV: one long table, the shown string beside the raw value, the same ids in both languages', () => {
    const a = csvRows(resultsCsv(en));
    const b = csvRows(resultsCsv(nb));
    assert.deepEqual(a[0], [...CSV_COLUMNS]);
    assert.ok(a.every((x) => x.length === CSV_COLUMNS.length));
    // Section, Id, Field, Value and Code are the same in both languages; Label and Shown are the page's words.
    const machine = (rows: string[][]) => rows.filter((x) => x[2] !== 'language').map((x) => [x[0], x[1], x[2], x[6], x[7]]);
    assert.equal(b.find((x) => x[2] === 'language')![7], 'nb');
    assert.deepEqual(machine(b), machine(a));
    assert.notDeepEqual(b.map((x) => x[3]), a.map((x) => x[3]));
    for (const m of en.metrics.rows) {
      const row = a.find((x) => x[0] === 'metric' && x[1] === m.id && x[2] === 'value')!;
      assert.equal(row[4].replace(/^'(?=[-+=@])/, ''), m.shown);
      assert.ok(Object.is(row[6] === '' ? null : Number(row[6]), m.value), m.id);
    }
  });

  it('JSON: schema 2, the language, the time given and the model as it is', () => {
    const j = JSON.parse(resultsJson(nb));
    assert.equal(j.schemaVersion, 2);
    assert.equal(j.language, 'nb');
    assert.equal(j.at, '2026-12-10T12:00:00.000Z');
    assert.equal(j.schema, undefined);
    assert.deepEqual(j.metrics.rows.map((x: { shown: string }) => x.shown), nb.metrics.rows.map((x) => x.shown));
  });

  it('a hostile name: no formula cell, no raw HTML, no control sequence, no broken row or heading', () => {
    const m = resultsModel(hostile, VIEW, tEn, AT, 'en');
    const csv = resultsCsv(m);
    const rows = csvRows(csv);
    assert.ok(rows.every((x) => x.length === CSV_COLUMNS.length));
    assert.ok(rows.every((x) => x.every((c) => !/^[=+@]/.test(c) && !/^-[^\d.]/.test(c))), 'no cell starts a formula');
    assert.equal(rows.find((x) => x[1] === 'dataset')![4], `'${HOSTILE}`);
    const md = resultsMarkdown(m);
    assert.ok(!/<b>/.test(md), 'no raw HTML');
    const head = md.split('\n')[0];
    assert.ok(head.startsWith('# ') && !/(^|[^\\])\|/.test(head), head);
    const tex = resultsLatex(m);
    const cap = tex.split('\n').find((l) => l.startsWith('\\caption'))!;
    assert.ok(!/(^|[^\\])[%&#$_^~]/.test(cap.replace(/\\[a-z]+\{\}|\\ensuremath\{[^}]*\}/g, '')), cap);
    assert.ok(!/<|>|\|/.test(cap));
    // Every table row is one line with its cells (the name's line break is a space).
    assert.ok(tex.split('\n').every((l) => !l.includes('HYPERLINK') || !l.includes('\n')));
    const cmp = compareModel([hostile, r], tEn);
    assert.ok(!/(^|,)"?[=+@]HYPERLINK/m.test(compareCsv(cmp)));
    assert.ok(!/(^|[^\\])%/.test(compareLatex(cmp).split('\n').slice(1).join('\n')));
  });

  it("a two-tone product's subscripts in LaTeX and as the page writes them in Markdown and CSV", () => {
    const two = analyseTones('two.csv', { twoToneMode: true }, [1, 1]);
    const m = resultsModel(two, VIEW, tNb, AT, 'nb');
    assert.ok(resultsLatex(m).includes('2f\\textsubscript{1} \\ensuremath{-} f\\textsubscript{2} &'));
    assert.ok(resultsMarkdown(m).includes('| 2f₁ − f₂ | 3 |'));
    const rows = csvRows(resultsCsv(m));
    const level = rows.find((x) => x[0] === 'product' && x[1] === 'm2n-1' && x[2] === 'level')!;
    assert.equal(level[3], '2f₁ − f₂');
    assert.equal(level[7], '');
    const name = rows.find((x) => x[0] === 'product' && x[1] === 'm2n-1' && x[2] === 'order')!;
    assert.equal(name[6], '3');
  });

  it('Compare: the dock’s cells with their raw values, and booktabs LaTeX', () => {
    const b = analyseTones('b.csv', { window: 'hann' });
    const c = compareModel([r, b], tNb);
    const rows = csvRows(compareCsv(c));
    assert.equal(rows[0][0], tNb('fft.compare.dataset'));
    assert.equal(rows[0][2], 'fs:value');
    assert.equal(rows[0][6], 'window:id');
    assert.equal(rows[2][0], 'b.csv');
    assert.equal(rows[2][6], 'hann');
    assert.equal(Number(rows[2][2]), 1e6);
    const tex = compareLatex(c);
    assert.ok(tex.includes('\\toprule') && tex.includes('b.csv & 1 MS/s & 4096 &'));
  });
});
