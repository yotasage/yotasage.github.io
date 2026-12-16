// E2b (notes-E2-research.md §4): what the report's PDF (reportPdf.ts, laid out by reportLayout.ts) and HTML
// (reportHtml.ts) share: the paper sizes, the tool's address, the export's time as the report prints it, the figure's
// setup at the report's size, and the split of a string into plain, subscript and superscript runs (the PDF's fonts
// have no Unicode sub- or superscript digits, so `f₁` is drawn as `f` and a lowered `1`). Framework-free.

import type { ExportSetup } from '../../plotter/exportPresets';

export type ReportPaper = 'a4' | 'letter';
export const REPORT_PAPERS: readonly ReportPaper[] = ['a4', 'letter'];

/** Page sizes in points, and the CSS `@page` size. */
export const PAPER: Readonly<Record<ReportPaper, { w: number; h: number; css: string }>> = {
  a4: { w: 595.28, h: 841.89, css: 'A4' },
  letter: { w: 612, h: 792, css: 'letter' },
};

/** The page's margin in points (A4: 515 pt of text width). */
export const REPORT_MARGIN = 40;

/** The tool's address, printed in the report's footer (plain text, never a link that is fetched). */
export const REPORT_URL = 'https://yotasage.github.io/fft/main';

/** The figure's height over the text width: as tall as it may be, and the least it shrinks to (§4.3). */
export const FIGURE_RATIO = 0.5;
export const FIGURE_RATIO_MIN = 0.35;
/** The figure's text size in points (the figures' floor). */
export const FIGURE_TEXT_PT = 8;

const pad = (v: number): string => String(v).padStart(2, '0');

/**
 * The export's time as the report prints it: local date and time to the minute with the offset from UTC
 * (`2026-12-10 13:00 UTC+01:00`), the same in every language. `iso` is the model's `at` (given by the caller).
 */
export function reportTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  const off = -d.getTimezoneOffset();
  const sign = off < 0 ? '−' : '+';
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())} UTC${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** The figure's export setup at the report's size: the dialog's look, line width and publication font (STIX Two when
 *  it has none, so every face of the report is embedded), `widthPt` × `heightPt`, text at the 8 pt floor. */
export function reportFigureSetup(setup: ExportSetup, widthPt: number, heightPt: number): ExportSetup {
  return { ...setup, preset: 'custom', widthPt, heightPt, textPt: FIGURE_TEXT_PT, pubFont: setup.pubFont || 'stix' };
}

/** A run of text: plain, or Unicode sub- or superscript characters written as their plain forms. */
export interface ScriptRun {
  text: string;
  script: 'normal' | 'sub' | 'sup';
}

const SUB_FROM = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼ';
const SUB_TO = '0123456789+-=()aeoxhklmnpstij';
const SUP_FROM = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ';
const SUP_TO = '0123456789+-=()ni';
const SCRIPT = new Map<string, [string, 'sub' | 'sup']>([
  ...[...SUB_FROM].map((c, i): [string, [string, 'sub']] => [c, [[...SUB_TO][i], 'sub']]),
  ...[...SUP_FROM].map((c, i): [string, [string, 'sup']] => [c, [[...SUP_TO][i], 'sup']]),
]);

/** `text` as runs; a string without sub- or superscripts is one plain run. */
export function scriptRuns(text: string): ScriptRun[] {
  const out: ScriptRun[] = [];
  for (const ch of text) {
    const s = SCRIPT.get(ch);
    const script = s ? s[1] : 'normal';
    const c = s ? s[0] : ch;
    const last = out[out.length - 1];
    if (last && last.script === script) last.text += c;
    else out.push({ text: c, script });
  }
  return out;
}
