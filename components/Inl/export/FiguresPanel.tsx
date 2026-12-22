/**
 * E5a (D81): the Export tab's Figures panel: the doc's figures as rows in the plotter's trace-row look
 * (Plotter.module.css `traceList`, `traceRow`, `traceRowSelected`, `iconBtn`, `traceLabel`, `runMeta`): the check box
 * (in Save all or not), a mark of the chart's group, the name over its source, a chip when the figure has its own size,
 * and ⋯ (Duplicate, Rename, Move up, Move down, Remove). A row's press, or its name's button, chooses it for the
 * preview; Delete or Backspace on a row removes the chosen figure (one edit). Rename edits the name in place (Enter
 * keeps it, Escape leaves it). Under the rows, Data and documents lists the catalogue's files for the sources at hand
 * (DataRows.tsx since E5c, each row saving with its own source). Rows `inl-xt-row` with `data-id`, `data-kind`, `data-source`, `data-selected`.
 */
import { useState } from 'react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { CATALOG } from '../../../lib/inl/exportTab/catalog';
import CombineForm from './CombineForm';
import type { ExportDoc, ExportEdit, ExportFigure } from '../../../lib/inl/exportTab/doc';
import { useI18n } from '../../../lib/ui/i18n';
import ToolbarMenu, { MenuItem, MenuSeparator } from '../../Plotter/ToolbarMenu';
import { IconMore } from '../InlIcons';
import pl from '../../../styles/Plotter.module.css';
import css from '../../../styles/InlExportTab.module.css';

const GROUP_MARK: Readonly<Record<string, string>> = { results: 'R', compare: 'C', arch: 'A', drift: 'D', adc: 'ADC', sweep: 'S', settling: 'St' };
const groupOf = (kind: string) => CATALOG.find((k) => k.kind === kind)?.group ?? 'results';

/** A press on the row's box (not a control inside it) chooses the figure. */
const onBox = (e: MouseEvent) => !(e.target as Element).closest('button, input, a, [role=menu]');

export interface FiguresPanelProps {
  doc: ExportDoc;
  edit(e: ExportEdit): void;
  /** The source's name as the page shows it (the Sweep's in the page's words). */
  sourceName(f: ExportFigure): string;
  /** K18b (BL498): true when the figure's source is no longer in the session. */
  gone?(f: ExportFigure): boolean;
  /** Data kinds the sources at hand give, each with its file extension. */
  /** E5c: the Data and documents rows (DataRows.tsx). */
  dataRows: ReactNode;
  /** K27b (BL593): the two figures chosen under the rows made one new figure. */
  onCombine(a: ExportFigure, b: ExportFigure): void;
  empty: ReactNode;
}

export default function FiguresPanel({ doc, edit, sourceName, gone, dataRows, onCombine, empty }: FiguresPanelProps) {
  const { t } = useI18n();
  const [renaming, setRenaming] = useState<string | null>(null);
  const n = doc.figures.length;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as Element).closest('input, [role=menu]')) return;
    const row = (e.target as Element).closest<HTMLElement>('[data-testid=inl-xt-row]');
    const id = row?.dataset.id ?? doc.selected;
    if (!id) return;
    e.preventDefault();
    const i = doc.figures.findIndex((f) => f.id === id);
    edit({ kind: 'remove', id });
    // The focus to the row now in its place (or the one above), so Delete can go on.
    requestAnimationFrame(() => {
      const rows = document.querySelectorAll<HTMLElement>('[data-testid=inl-xt-row] [data-testid=inl-xt-name]');
      rows[Math.min(i, rows.length - 1)]?.focus();
    });
  };

  return (
    <div className={css.figures} data-testid="inl-xt-figures" data-count={n}>
      {n === 0 ? (
        empty
      ) : (
        <div className={pl.traceList} role="list" aria-label={t('inl.xt.listOf')} onKeyDown={onKey} title={t('inl.xt.removeKey')}>
          {doc.figures.map((f, i) => {
            const sel = f.id === doc.selected;
            const group = groupOf(f.kind);
            const lost = !!gone?.(f);
            return (
              <div
                key={f.id}
                role="listitem"
                className={`${pl.traceRow} ${css.row} ${sel ? pl.traceRowSelected : ''}`}
                onClick={(e) => {
                  if (onBox(e)) edit({ kind: 'select', id: f.id });
                }}
                data-testid="inl-xt-row"
                data-id={f.id}
                data-kind={f.kind}
                data-source={f.source.id}
                data-selected={sel ? 'true' : undefined}
                data-gone={lost ? 'true' : undefined}
              >
                <input
                  type="checkbox"
                  className={css.check}
                  checked={f.inBatch}
                  onChange={(e) => edit({ kind: 'inBatch', id: f.id, on: e.target.checked })}
                  aria-label={t('inl.xt.inBatch', { name: f.name })}
                  data-testid="inl-xt-batch"
                />
                <span className={css.mark} data-group={group} aria-hidden="true">
                  {GROUP_MARK[group] ?? ''}
                </span>
                {renaming === f.id ? (
                  <input
                    className={css.rename}
                    defaultValue={f.name}
                    aria-label={t('inl.xt.nameOf')}
                    autoFocus
                    maxLength={160}
                    data-testid="inl-xt-rename"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const v = e.currentTarget.value.trim();
                        if (v) edit({ kind: 'rename', id: f.id, name: v });
                        setRenaming(null);
                      } else if (e.key === 'Escape') {
                        e.stopPropagation();
                        setRenaming(null);
                      }
                    }}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (v && v !== f.name) edit({ kind: 'rename', id: f.id, name: v });
                      setRenaming(null);
                    }}
                  />
                ) : (
                  <button type="button" className={css.name} aria-current={sel ? 'true' : undefined} onClick={() => edit({ kind: 'select', id: f.id })} data-testid="inl-xt-name">
                    <span className={pl.traceLabel} title={f.name}>
                      {f.name}
                    </span>
                    <span className={`${pl.runMeta} ${css.src} ${lost ? css.gone : ''}`} data-testid="inl-xt-row-source" title={lost ? t('inl.xt.goneTip', { name: sourceName(f) }) : undefined}>
                      {lost ? t('inl.xt.goneSource', { name: sourceName(f) }) : sourceName(f)}
                    </span>
                  </button>
                )}
                {f.size ? <span className={css.sizeChip}>{t('inl.xt.ownSize')}</span> : null}
                <ToolbarMenu label={t('inl.xt.more', { name: f.name })} icon={<IconMore />} className={css.rowMenu} testId="inl-xt-row-menu">
                  <MenuItem onSelect={() => edit({ kind: 'duplicate', id: f.id })} testId="inl-xt-dup">{t('inl.xt.duplicate')}</MenuItem>
                  <MenuItem onSelect={() => setRenaming(f.id)} testId="inl-xt-ren">{t('inl.xt.rename')}</MenuItem>
                  <MenuItem onSelect={() => edit({ kind: 'move', id: f.id, to: i - 1 })} disabled={i === 0} testId="inl-xt-up">{t('inl.xt.up')}</MenuItem>
                  <MenuItem onSelect={() => edit({ kind: 'move', id: f.id, to: i + 1 })} disabled={i === n - 1} testId="inl-xt-down">{t('inl.xt.down')}</MenuItem>
                  <MenuSeparator />
                  <MenuItem onSelect={() => edit({ kind: 'remove', id: f.id })} keys="Delete" testId="inl-xt-remove">{t('inl.xt.remove')}</MenuItem>
                </ToolbarMenu>
              </div>
            );
          })}
        </div>
      )}
      <CombineForm doc={doc} onCombine={onCombine} />
      <h3 className={css.groupHead}>{t('inl.xt.data')}</h3>
      {dataRows}
    </div>
  );
}
