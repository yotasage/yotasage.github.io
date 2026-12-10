/**
 * E6 (D93): Save ▾ in the Export tab's toolbar: the selected figure in one format at a time, made as the preview drew
 * it (`made`: Preview.tsx `onMade`, the Sweep's lanes in it) by E4b's file jobs (files.ts, loaded on first use) at the
 * look's page setup (Custom at the figure's own size), with the preview's legend measure; the name from the files'
 * pattern (names.ts). Every format of a look figure (PDF, SVG, PNG, JPG, Python, TikZ, CSV); a drawn-only chart (the
 * settling chart) its drawn ones. The wait shows on the status line (kind `export`); the outcome beside the menu
 * (`inl-xt-save-msg`). E5c's Files settings and Save all take over from here.
 */
import { useState } from 'react';
import { CATALOG } from '../../../lib/inl/exportTab/catalog';
import { FORMAT_IDS, type ExportFigure, type ExportFiles, type ExportLook, type FormatId } from '../../../lib/inl/exportTab/doc';
import { fileStem, localDate } from '../../../lib/inl/exportTab/names';
import { LIGHT_THEME } from '../../../lib/inl/chart/theme';
import { inlWaits } from '../../../lib/inl/waits';
import { triggerDownload } from '../../../lib/plotter/exportBasics';
import { registerCanvasFaces } from '../../../lib/plotter/fonts/load';
import { useI18n } from '../../../lib/ui/i18n';
import ToolbarMenu, { MenuItem } from '../../Plotter/ToolbarMenu';
import css from '../../../styles/InlExportTab.module.css';
import type { AnalyserLink } from '../ExportTab';
import { IconDownload } from '../InlIcons';
import { legendMeasure, legendMore } from '../plotLooks';
import type { FigureEnv, FigureMake } from './figureInput';

/** The figure the preview drew and how. */
export interface Made {
  figure: ExportFigure;
  made: FigureMake;
}

const DRAWN: readonly FormatId[] = ['pdf', 'svg', 'png', 'jpg'];
const MIME: Readonly<Record<string, string>> = { pdf: 'application/pdf', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', py: 'text/x-python;charset=utf-8', tex: 'application/x-tex', csv: 'text/csv;charset=utf-8', dat: 'text/plain;charset=utf-8' };

type FilesMod = typeof import('./files');
type FiguresMod = typeof import('../../../lib/inl/export/figures');
let mods: Promise<[FilesMod, FiguresMod]> | null = null;
// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
const load = () => (mods ??= Promise.all([import('./files') as Promise<FilesMod>, import('../../../lib/inl/export/figures') as Promise<FiguresMod>]));

/** The files of `m.figure` in `format`, downloaded; their names. */
async function saveOne(m: Made, format: FormatId, look: ExportLook, files: ExportFiles, env: FigureEnv, exportRun: AnalyserLink['exportRun']): Promise<string[]> {
  const [fm, figs] = await load();
  const f = m.figure;
  const setup = f.size ? { ...look.setup, preset: 'custom' as const, widthPt: f.size.widthPt, heightPt: f.size.heightPt } : look.setup;
  const at = { ...look, setup };
  const set = await figs.pubFont(figs.figureLayout(setup, m.made.size).font);
  await registerCanvasFaces(set);
  const measure = legendMeasure({ ...LIGHT_THEME, sans: set.css, mono: set.css });
  const chart = env.t(`inl.xt.kind.${f.kind}`);
  const mk = m.made;
  const ff = 'make' in mk ? { make: mk.make } : { plain: mk.build };
  const [job] = fm.fileJobs([{ figure: f, title: f.name, values: {}, size: m.made.size, ...ff }], { look: at, files, measure, more: legendMore() }, [format]);
  const session = (await exportRun()).baseName(env.x);
  const stem = fileStem(files.namePattern, { session, source: f.source.name, chart, code: typeof f.code === 'number' ? f.code : null, preset: setup.preset, date: localDate(new Date()) });
  const out = await job.run(stem);
  for (const o of out) triggerDownload(o.data, o.name, MIME[o.name.split('.').pop() ?? ''] ?? 'application/octet-stream');
  return out.map((o) => o.name);
}

export default function SaveMenu({ run, figure, look, files, env, made }: { run: AnalyserLink['exportRun']; figure: ExportFigure | undefined; look: ExportLook; files: ExportFiles; env: FigureEnv; made: Made | null }) {
  const { t } = useI18n();
  const [msg, setMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const formats = CATALOG.find((k) => k.kind === figure?.kind)?.formats === 'figure' ? FORMAT_IDS : DRAWN;
  const save = (format: FormatId) => {
    if (!made) return;
    setMsg(null);
    const w = inlWaits.begin({ kind: 'export', name: `${made.figure.name} (${t(`inl.xt.format.${format}`)})` });
    void saveOne(made, format, look, files, env, run)
      .then((names) => setMsg({ kind: 'info', text: t('inl.exp.saved', { name: names.join(', ') }) }))
      .catch((e: unknown) => setMsg({ kind: 'error', text: t('inl.exp.failed', { why: e instanceof Error ? e.message : String(e) }) }))
      .finally(() => w.end());
  };
  return (
    <>
      <ToolbarMenu label={t('inl.xt.save')} icon={<IconDownload />} text={t('inl.xt.save')} testId="inl-xt-save">
        {formats.map((f) => (
          <MenuItem key={f} onSelect={() => save(f)} disabled={!made} title={made ? undefined : t('inl.xt.saveNone')} testId={`inl-xt-save-${f}`}>
            {t(`inl.xt.format.${f}`)}
          </MenuItem>
        ))}
      </ToolbarMenu>
      {msg && (
        <span className={css.saveMsg} role={msg.kind === 'error' ? 'alert' : 'status'} data-testid="inl-xt-save-msg" data-kind={msg.kind} title={msg.text}>
          {msg.text}
        </span>
      )}
    </>
  );
}
