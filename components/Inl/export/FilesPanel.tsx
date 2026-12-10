/**
 * E5c (D81, D88, D90): the Export tab's Files settings (the third tab beside Figure and Look): the formats Save and
 * Save all write (one at least), the PNG and JPG DPI over the page's (the 8192 px cap said) and the JPG quality, the
 * points written inside a Python or TikZ file before they go to a file beside it, the CSV's shape, the file name
 * pattern with a live example for the chosen figure and the tokens it does not know, and the ZIP's layout. Each change
 * is one `files` edit (one undo entry). In the plotter's `Section` and `Field` rows, as LookPanel.tsx.
 */
import { useState } from 'react';
import { DEFAULT_PATTERN, FILES_RANGE, FORMAT_IDS, type CsvShape, type ExportDoc, type ExportFigure, type FormatId, type ZipLayout } from '../../../lib/inl/exportTab/doc';
import { fileStem, NAME_TOKENS, unknownTokens } from '../../../lib/inl/exportTab/names';
import { PNG_MAX_SIDE } from '../../../lib/plotter/exportPresets';
import { useI18n } from '../../../lib/ui/i18n';
import { Section } from '../../Plotter/inspector/Field';
import s from '../../../styles/InlSettings.module.css';
import css from '../../../styles/InlExportTab.module.css';
import { CheckField, ChoiceField, NumField, TextField } from './fields';
import { FORMAT_END, nameValues } from './fileNames';
import type { EditFn } from './FigurePanel';

export default function FilesPanel({ doc, fig, session, edit }: { doc: ExportDoc; fig: ExportFigure | undefined; session: string; edit: EditFn }) {
  const { t } = useI18n();
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const sec = (id: string) => ({ id, open: !shut.has(id), testId: 'inl-xt', title: t(`inl.xt.sec.${id}`), onToggle: () => setShut((o) => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n; }) });
  const f = doc.files;
  const set = (patch: Partial<typeof f>) => edit({ kind: 'files', patch });
  const toggle = (id: FormatId, on: boolean) => {
    const next = FORMAT_IDS.filter((q) => (q === id ? on : f.formats.includes(q)));
    if (next.length) set({ formats: next });
  };
  const unknown = unknownTokens(f.namePattern);
  const example = fig ? `${fileStem(f.namePattern, nameValues(fig, doc, session, t))}${FORMAT_END[f.formats[0] ?? 'pdf']}` : '';
  return (
    <div className={css.panelBody} data-testid="inl-xt-files-panel" data-formats={f.formats.join(',')}>
      <Section {...sec('formats')}>
        {FORMAT_IDS.map((id) => {
          const on = f.formats.includes(id);
          const last = on && f.formats.length === 1;
          return <CheckField key={id} label={t(`inl.xt.x.fmt.${id}`)} checked={on} onChange={(v) => toggle(id, v)} disabled={last} hint={last ? t('inl.xt.x.lastFormat') : undefined} testId={`inl-xt-x-fmt-${id}`} />;
        })}
      </Section>
      <Section {...sec('images')}>
        <NumField label={t('inl.xt.x.dpi')} value={f.dpi} placeholder={t('inl.xt.x.dpiPage')} nullable min={FILES_RANGE.dpi[0]} max={FILES_RANGE.dpi[1]} step={1} unit="dpi" onCommit={(v) => set({ dpi: v === null ? null : Math.round(v) })} testId="inl-xt-x-dpi" />
        <p className={s.note}>{t('inl.xt.x.dpiHint', { max: PNG_MAX_SIDE })}</p>
        <NumField label={t('inl.xt.x.jpgq')} value={Math.round(f.jpgQuality * 100)} min={FILES_RANGE.jpgQuality[0] * 100} max={100} step={1} unit="%" onCommit={(v) => v !== null && set({ jpgQuality: v / 100 })} testId="inl-xt-x-jpgq" />
      </Section>
      <Section {...sec('codeData')}>
        <NumField label={t('inl.xt.x.embed')} value={f.embedPoints} min={FILES_RANGE.embedPoints[0]} max={FILES_RANGE.embedPoints[1]} step={1000} unit={t('inl.xt.x.points')} onCommit={(v) => v !== null && set({ embedPoints: Math.round(v) })} testId="inl-xt-x-embed" />
        <p className={s.note}>{t('inl.xt.x.embedHint')}</p>
        <ChoiceField<CsvShape> label={t('inl.xt.x.csv')} value={f.csv} options={(['wide', 'long'] as const).map((v) => [v, t(`inl.xt.x.csv.${v}`)] as const)} onChange={(v) => set({ csv: v })} testId="inl-xt-x-csv" />
        <p className={s.note}>{t('inl.xt.x.csvHint')}</p>
      </Section>
      <Section {...sec('names')}>
        <TextField label={t('inl.xt.x.pattern')} value={f.namePattern} placeholder={DEFAULT_PATTERN} onCommit={(v) => set({ namePattern: v.trim() || DEFAULT_PATTERN })} testId="inl-xt-x-pattern" />
        <p className={s.note}>{t('inl.xt.x.tokens', { tokens: NAME_TOKENS.map((k) => `{${k}}`).join(' ') })}</p>
        {example && (
          <p className={`${s.note} ${css.example}`} data-testid="inl-xt-x-example" data-name={example}>
            {t('inl.xt.x.example', { name: fig?.name ?? '', file: example })}
          </p>
        )}
        {unknown.length > 0 && (
          <p className={`${s.note} ${css.warn}`} data-testid="inl-xt-x-unknown">
            {t('inl.xt.x.unknown', { tokens: unknown.map((k) => `{${k}}`).join(' ') })}
          </p>
        )}
        <ChoiceField<ZipLayout> label={t('inl.xt.x.zip')} value={f.zip} options={(['folders', 'flat'] as const).map((v) => [v, t(`inl.xt.x.zip.${v}`)] as const)} onChange={(v) => set({ zip: v })} testId="inl-xt-x-zip" />
        <p className={s.note}>{t('inl.xt.x.zipHint')}</p>
      </Section>
    </div>
  );
}
