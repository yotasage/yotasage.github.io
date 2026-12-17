import React, { useId, useMemo } from 'react';
import { choicesOf, DATE_PRESETS, FILE_SORT_KEYS, type FileFilter, type FileKind, type FileSort, type FileSortKey, filterOn, firstDesc, NO_FILTER, whoOf } from '../../lib/bench/view/fileFilter';
import type { FileView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import views from '../../styles/BenchViews.module.css';

interface Props {
  files: readonly FileView[];
  filter: FileFilter;
  onFilter: (next: FileFilter) => void;
  sort: FileSort;
  onSort: (next: FileSort) => void;
  /** The instrument's nickname by key (`<model>:<serial>`), '' when it has none. */
  nickOf: (key: string) => string;
}

/**
 * Step C9 (BL548): the Files view's search, sort and filters, above the list. Every filter is a default the visitor
 * can see is changed (`data-on` draws it in the focus colour) and "Show all" takes them all back at once. The sort
 * (kept in the bench's settings) is a key and a direction; a new key starts in its natural direction (the newest and
 * the largest first, names and instruments A to Z). The filters' choices are made from the files listed, and a choice
 * whose files are gone stays offered while it is chosen.
 */
export default function FilesBar({ files, filter, onFilter, sort, onSort, nickOf }: Props) {
  const { t } = useI18n();
  const id = useId();
  const choices = useMemo(() => choicesOf(files), [files]);
  const set = (o: Partial<FileFilter>) => onFilter({ ...filter, ...o });
  const kinds = filter.kind !== '' && !choices.kinds.includes(filter.kind) ? [...choices.kinds, filter.kind] : choices.kinds;
  const models = choices.models;
  const instruments = choices.instruments;
  const whoKnown = filter.who === '' || (filter.who.startsWith('m:') ? models.includes(filter.who.slice(2)) : instruments.some((i) => whoOf(i) === filter.who));
  const instName = (model: string, serial: string): string => {
    const nick = nickOf(`${model}:${serial}`);
    return nick !== '' ? `${nick} (${model} ${serial})` : `${model} ${serial}`;
  };
  const dir = t(`bench.ff.${sort.desc ? 'desc' : 'asc'}.${sort.by}`);
  const on = filterOn(filter);
  return (
    <div className={views.filesBar} role="search" aria-label={t('bench.ff.bar')} data-testid="bench-files-bar">
      <input
        type="search"
        className={`${styles.input} ${views.filesSearch}`}
        data-act="files-search"
        data-on={filter.text.trim() !== '' ? '' : undefined}
        aria-label={t('bench.ff.search')}
        placeholder={t('bench.ff.searchHint')}
        value={filter.text}
        onChange={(e) => set({ text: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Escape' && filter.text !== '') { e.preventDefault(); set({ text: '' }); } }}
      />
      <span className={views.filesSort}>
        <label className={views.filesLabel} htmlFor={`${id}-sort`}>{t('bench.ff.sort')}</label>
        <select id={`${id}-sort`} className={styles.select} data-act="files-sort" title={sort.by === 'size' ? t('bench.ff.sizeNote') : undefined} value={sort.by} onChange={(e) => { const by = e.target.value as FileSortKey; onSort({ by, desc: firstDesc(by) }); }}>
          {FILE_SORT_KEYS.map((k) => <option key={k} value={k}>{t(`bench.ff.by.${k}`)}</option>)}
        </select>
        <button type="button" className={styles.btnSmall} data-act="files-dir" data-desc={sort.desc ? '' : undefined} title={t('bench.ff.flip', { now: dir })} aria-label={t('bench.ff.flip', { now: dir })} onClick={() => onSort({ by: sort.by, desc: !sort.desc })}>
          <span aria-hidden="true">{sort.desc ? '↓' : '↑'}</span>
          {dir}
        </button>
      </span>
      <select className={styles.select} data-act="files-kind" data-on={filter.kind !== '' ? '' : undefined} aria-label={t('bench.ff.kind')} value={filter.kind} onChange={(e) => set({ kind: e.target.value as FileKind | '' })}>
        <option value="">{t('bench.ff.kind.all')}</option>
        {kinds.map((k) => <option key={k} value={k}>{t(`bench.ff.kind.${k}`)}</option>)}
      </select>
      <select className={styles.select} data-act="files-who" data-on={filter.who !== '' ? '' : undefined} aria-label={t('bench.ff.who')} value={filter.who} onChange={(e) => set({ who: e.target.value })}>
        <option value="">{t('bench.ff.who.all')}</option>
        {!whoKnown && <option value={filter.who}>{filter.who.slice(2).replace(':', ' ')}</option>}
        {models.length > 0 && (
          <optgroup label={t('bench.ff.models')}>
            {models.map((m) => <option key={m} value={`m:${m}`}>{t('bench.ff.model', { model: m })}</option>)}
          </optgroup>
        )}
        {instruments.length > 0 && (
          <optgroup label={t('bench.ff.instruments')}>
            {instruments.map((i) => <option key={whoOf(i)} value={whoOf(i)}>{instName(i.model, i.serial)}</option>)}
          </optgroup>
        )}
      </select>
      <select className={styles.select} data-act="files-date" data-on={filter.date !== 'all' ? '' : undefined} aria-label={t('bench.ff.date')} value={filter.date} onChange={(e) => set({ date: e.target.value as FileFilter['date'] })}>
        {DATE_PRESETS.map((d) => <option key={d} value={d}>{t(`bench.ff.date.${d}`)}</option>)}
      </select>
      {filter.date === 'range' && (
        <span className={views.filesRange}>
          <label className={views.filesLabel}>
            {t('bench.ff.from')}
            <input type="date" className={styles.input} data-act="files-from" value={filter.from} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className={views.filesLabel}>
            {t('bench.ff.to')}
            <input type="date" className={styles.input} data-act="files-to" value={filter.to} onChange={(e) => set({ to: e.target.value })} />
          </label>
        </span>
      )}
      {(on || filter.date !== 'all') && (
        <button type="button" className={styles.btnQuiet} data-act="files-clear" onClick={() => onFilter(NO_FILTER)}>{t('bench.ff.clear')}</button>
      )}
    </div>
  );
}
