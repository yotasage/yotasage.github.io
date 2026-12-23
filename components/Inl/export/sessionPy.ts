/**
 * K18c (BL452): the Export tab's "Python script of every chart" data row: one matplotlib script (lib/inl/export/
 * pySession.ts) that draws every chart the row's source has, as the tab's own Python files draw them (a figure of that
 * kind and source already in the tab's list is taken with its view, looks, notes and size; any other is the tab's new
 * figure), and prints the source's numbers as its one-page report has them. Loaded with saving.ts, never in the first
 * load. The wait is shown in the page's wait list (inlWaits, kind `export`) while the charts are made.
 */
import { batchStems } from '../../../lib/inl/exportTab/batch';
import { catalogKind, defaultOptions, kindsFor } from '../../../lib/inl/exportTab/catalog';
import { figureLike, FIT_VIEW, newFigure, PAIR_ID, type ExportFigure, type SourceRef } from '../../../lib/inl/exportTab/doc';
import { localDate, safeStem } from '../../../lib/inl/exportTab/names';
import { sessionScript, type SessionChart, type SessionNumbers } from '../../../lib/inl/export/pySession';
import { inlWaits } from '../../../lib/inl/waits';
import { triggerDownload } from '../../../lib/plotter/exportBasics';
import { logTables } from '../exportRun';
import { reportInput } from '../reportInput';
import type { SourceEntry } from './inputs/facts';
import { takesCodes } from '../../../lib/inl/export/figCodes';
import { archOptions } from './figureInput';
import { pythonFile } from './files';
import { filesCtx, fileFigure, type SaveEnv } from './saving';

const MIME = 'text/x-python;charset=utf-8';

/** The chart kinds the source has now, in the catalogue's order (the data rows and the Sweep left out). */
export function sessionKinds(entry: SourceEntry): string[] {
  return kindsFor(entry.facts).filter((k) => k.available && catalogKind(k.kind)?.formats === 'figure' && !catalogKind(k.kind)?.composed).map((k) => k.kind);
}

/** The report's numbers of the source as plain text. */
function numbersOf(ref: SourceRef, se: SaveEnv, lang: string): SessionNumbers {
  const { x, sources, adc, t } = se.env;
  const dac = ref.kind === 'dac' ? sources.filter((s) => (ref.id === PAIR_ID ? s.id === 'pair' : s.id === ref.id)) : [];
  const a = ref.kind === 'adc' ? adc.filter((q) => q.id === ref.id) : [];
  const r = reportInput(x, dac, logTables(x), t, lang, a);
  const src = r.sources[0] ?? r.adc?.[0];
  return {
    title: r.title,
    subtitle: r.subtitle,
    url: r.url,
    source: src?.name ?? ref.name,
    files: r.files,
    setup: r.setup,
    summary: (src?.tiles ?? []).map((q) => [q.label, q.sub ? `${q.value} ${q.sub}` : q.value] as const),
    notes: src?.notes ?? [],
    interval: r.interval,
    method: r.method,
    words: { files: r.words.files, setup: r.words.setup, summary: r.words.summary, method: r.words.method, noHash: r.words.noHash },
  };
}

/** Saves the source's session script; returns its file name. */
export async function saveSessionPython(entry: SourceEntry, se: SaveEnv, lang: string): Promise<string> {
  const { t } = se;
  const ref = entry.ref;
  const name = `${safeStem(`${ref.name}_all_charts`, 'inl')}_matplotlib.py`;
  const w = inlWaits.begin({ kind: 'export', name });
  try {
    // Let the wait line draw before the charts are made.
    await new Promise<void>((r) => setTimeout(r, 0));
    const date = localDate(new Date());
    const figs: ExportFigure[] = sessionKinds(entry).map(
      (kind, i) => figureLike(se.doc, kind, ref) ?? newFigure(`session-${i}`, kind, ref, `${ref.name} · ${t(`inl.xt.kind.${kind}`)}`, { options: { ...defaultOptions(kind, entry.facts.pair), ...archOptions(kind, se.env.x.edit.stages.arch), ...(takesCodes(kind) ? { codes: 'all' } : {}) }, view: FIT_VIEW }),
    );
    const made = figs.map((f) => fileFigure(f, se, null, date)).filter((f) => f !== null);
    if (!made.length) throw new Error(t('inl.xt.dataNone'));
    const stems = batchStems(made.map((f) => ({ values: f.values, title: f.title })), se.doc.files.namePattern);
    const ctx = filesCtx(se);
    const charts: SessionChart[] = [];
    for (let i = 0; i < made.length; i++) {
      charts.push({ kind: made[i].figure.kind, title: made[i].title, file: pythonFile(made[i], ctx, stems[i]) });
      // A yield between charts keeps the page answering.
      await new Promise<void>((r) => setTimeout(r, 0));
    }
    const text = sessionScript(charts, numbersOf(ref, se, lang), name.replace(/\.py$/, ''));
    triggerDownload(new Blob([text], { type: MIME }), name, MIME);
    return name;
  } finally {
    w.end();
  }
}
