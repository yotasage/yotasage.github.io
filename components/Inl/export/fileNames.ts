/**
 * E5c (D90): the name tokens of a figure's files, light enough for the Files panel's live example (FilesPanel.tsx)
 * and used by the files themselves (saving.ts): `{session}` the logs' shown names joined (as exportRun.ts `baseName`),
 * `{source}` the figure's own source (none for the Sweep and the theory's figures, whose chart says it), `{chart}` its kind, `{code}` its code,
 * `{preset}` the look's name, `{date}` today's local date. Plain TypeScript; the part `exportTab`.
 */
import type { ExportDoc, ExportFigure, FormatId, SourceRef } from '../../../lib/inl/exportTab/doc';
import { localDate, type NameValues } from '../../../lib/inl/exportTab/names';
import type { TFunc } from '../../../lib/ui/i18n';
import { logName } from '../logLook';
import type { InlSession } from '../useInlSession';

/** The session's stem: the logs' shown names joined ("inl" with none). */
export function sessionStem(x: InlSession): string {
  const logs = x.logs?.logs ?? [];
  return logs.length ? logs.map((l) => logName(x.edit, l)).join('_') : 'inl';
}

/** The look's name for `{preset}`: a look preset's, a saved one's, or Custom. */
export function presetName(doc: ExportDoc, t: TFunc): string {
  const c = doc.look.choice;
  if (c.startsWith('saved:')) return doc.presets.find((p) => `saved:${p.id}` === c)?.name ?? '';
  return t(c === 'custom' ? 'inl.xt.l.custom' : `inl.exp.preset.${c}`);
}

/** Every token's value for `fig` (`date` given for a batch, so one batch has one date). */
export function nameValues(fig: ExportFigure, doc: ExportDoc, session: string, t: TFunc, date = localDate(new Date())): NameValues {
  return {
    session,
    source: fig.parts ? [...new Set(fig.parts.map((p) => p.source.name))].join('_') : fig.source.kind === 'sweep' || fig.source.kind === 'theory' ? null : fig.source.name,
    chart: fig.parts ? fig.parts.map((p) => p.kind).join('_') : fig.kind,
    code: typeof fig.code === 'number' ? fig.code : null,
    preset: presetName(doc, t),
    date,
  };
}

/** The ending of a format's main file after the stem (the Python script saves `<stem>_matplotlib.pdf`, D88). */
export const FORMAT_END: Readonly<Record<FormatId, string>> = { pdf: '.pdf', svg: '.svg', png: '.png', jpg: '.jpg', python: '_matplotlib.py', tikz: '.tex', csv: '.csv' };
/** The formats' names in the status line and the tooltips. */
export const FORMAT_NAME: Readonly<Record<FormatId, string>> = { pdf: 'PDF', svg: 'SVG', png: 'PNG', jpg: 'JPG', python: 'Python', tikz: 'TikZ', csv: 'CSV' };
export const formatList = (fs: readonly FormatId[]): string => fs.map((f) => FORMAT_NAME[f]).join(', ');

/** A new figure's name: the Sweep's "Sweep", a theory figure's its number and title (K19c), any other "<source> ·
 *  <chart>" (ExportView.tsx; K19b: also the figures link's, which leaves such names out). */
export const autoNameWith = (t: TFunc) => (ref: SourceRef, kind: string): string =>
  ref.kind === 'sweep' ? t('inl.xt.kind.sweep') : ref.kind === 'theory' ? t(`inl.xt.kind.${kind}`) : `${ref.name} · ${t(`inl.xt.kind.${kind}`)}`;
