// Find and filter bars over the terminal (S5b, ux.md "Find" and "Filter", D37, D127, D128). Find: plain text or regex,
// case, the count of matching lines and the current one's place, next and previous (Enter, Shift+Enter), the scan's
// progress once it passes 150 ms. Filters: show only / hide, several at once, each on or off, the lines hidden; the bar
// stays while any filter exists, so a hidden line is never hidden without a word.
import { useEffect, useRef } from 'react';
import { newFilterId, type FilterSpec } from '../../lib/serial/page/readingSettings';
import css from '../../styles/SerialSend.module.css';
import type { Reading } from './useReading';
import '../../lib/ui/i18nRegister/serialReadParts';

/** What the find bar reads: the Monitor's Reading, or a Logs view tab's (U3b, useLogReading.ts). */
export type FindHost = Pick<Reading, 't' | 'find' | 'setFind' | 'findInfo' | 'findNext' | 'closeFind' | 'findFocus'>;
/** What the filter bar reads (its undo history only seals a typed run). */
export type FilterHost = Pick<Reading, 't' | 'filterList' | 'filterInfo' | 'active' | 'filterOpen' | 'setFilterOpen' | 'setFilters'> & { history: { seal(): void } };

const pctText = (x: number) => `${Math.floor(x * 100)} %`;

export function FindBar({ rd }: { rd: FindHost }) {
  const { t, find, setFind, findInfo: fi } = rd;
  const field = useRef<HTMLInputElement | null>(null);
  // U1b (D388): mounted only while open (a part loaded on first use, lazy.tsx), so it takes the focus on mount; Ctrl+F
  // while it is open focuses it again through `findFocus`
  useEffect(() => {
    const focus = () => {
      field.current?.focus();
      field.current?.select();
    };
    rd.findFocus.current = focus;
    focus();
  }, [rd.findFocus]);
  if (!find.open) return null;
  let count = '';
  if (fi?.error) count = t('serialSend.find.bad');
  else if (fi && find.text) {
    const n = fi.matches.toLocaleString();
    count = fi.matches === 0 ? (fi.done ? t('serialSend.find.none') : '') : fi.index > 0 ? t('serialSend.find.of', { i: fi.index.toLocaleString(), n }) : t('serialSend.find.n', { n });
    if (!fi.done && fi.matches > 0) count += '+';
  }
  return (
    <div className={css.bar} role="search" aria-label={t('serialSend.find.label')} data-testid="serial-find">
      <input
        ref={field}
        className={`${css.input} ${css.barField}`}
        value={find.text}
        onChange={(e) => setFind({ text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            rd.findNext(e.shiftKey ? -1 : 1);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            rd.closeFind();
          }
        }}
        placeholder={t('serialSend.find.placeholder')}
        aria-label={t('serialSend.find.label')}
        aria-invalid={!!fi?.error}
        spellCheck={false}
        data-testid="serial-find-field"
      />
      <button type="button" className={`${css.tog} ${find.caseSensitive ? css.on : ''}`} aria-pressed={find.caseSensitive} title={t('serialSend.find.case')} onClick={() => setFind({ caseSensitive: !find.caseSensitive })} data-testid="serial-find-case">Aa</button>
      <button type="button" className={`${css.tog} ${find.regex ? css.on : ''}`} aria-pressed={find.regex} title={t('serialSend.find.regex')} onClick={() => setFind({ regex: !find.regex })} data-testid="serial-find-regex">.*</button>
      <span className={fi?.error ? css.errText : css.count} role="status" aria-live="polite" title={fi?.error ?? undefined} data-testid="serial-find-count">{count}</span>
      {fi?.slow && !fi.done && (
        <span className={css.progress} data-testid="serial-find-progress">
          <span className={css.progressBar} style={{ width: pctText(fi.share) }} />
          <span>{t('serialSend.find.searching', { p: pctText(fi.share) })}</span>
        </span>
      )}
      <button type="button" className={css.icon} disabled={!fi || fi.matches === 0} title={t('serialSend.find.prev')} aria-label={t('serialSend.find.prev')} onClick={() => rd.findNext(-1)} data-testid="serial-find-prev">↑</button>
      <button type="button" className={css.icon} disabled={!fi || fi.matches === 0} title={t('serialSend.find.next')} aria-label={t('serialSend.find.next')} onClick={() => rd.findNext(1)} data-testid="serial-find-next">↓</button>
      {fi?.error && <span className={css.errText}>{fi.error}</span>}
      <button type="button" className={css.x} onClick={rd.closeFind} title={t('serialSend.find.close')} aria-label={t('serialSend.find.close')} data-testid="serial-find-close">×</button>
    </div>
  );
}

export function FilterBar({ rd }: { rd: FilterHost }) {
  const { t, filterList: list, filterInfo: fi } = rd;
  if (!rd.active || (!rd.filterOpen && list.length === 0)) return null;
  const put = (id: string, patch: Partial<FilterSpec>, label: string) => rd.setFilters(list.map((f) => (f.id === id ? { ...f, ...patch } : f)), label);
  const add = () => rd.setFilters([...list, { id: newFilterId(list), text: '', regex: false, caseSensitive: false, mode: 'show', on: true }], t('serialSend.undo.filterAdd'));
  const what = (f: FilterSpec) => f.text || t('serialSend.filter.empty');
  const hiddenText = fi && (fi.visible > 0 || fi.hidden > 0) ? t('serialSend.filter.hidden', { n: fi.hidden.toLocaleString(), v: fi.visible.toLocaleString() }) : '';
  if (!rd.filterOpen) {
    const on = list.filter((f) => f.on && f.text);
    return (
      <div className={`${css.bar} ${css.compact}`} role="group" aria-label={t('serialSend.filter.label')} data-testid="serial-filter">
        <span className={css.filterSum}>
          {on.length ? on.map((f) => `${t(f.mode === 'show' ? 'serialSend.filter.showShort' : 'serialSend.filter.hideShort')} “${f.text}”`).join(' · ') : t('serialSend.filter.allOff')}
        </span>
        <span className={css.count} role="status" aria-live="polite" data-testid="serial-filter-count">{on.length ? hiddenText : ''}</span>
        <button type="button" className={css.link} onClick={() => rd.setFilterOpen(true)} data-testid="serial-filter-edit">{t('serialSend.filter.edit')}</button>
        <button type="button" className={css.link} onClick={() => rd.setFilters([], t('serialSend.undo.filterClear'))} data-testid="serial-filter-clear">{t('serialSend.filter.clear')}</button>
      </div>
    );
  }
  return (
    <div className={`${css.bar} ${css.filters}`} role="group" aria-label={t('serialSend.filter.label')} data-testid="serial-filter">
      <div className={css.filterRows}>
        {list.map((f) => (
          <div key={f.id} className={`${css.filterRow} ${f.on ? '' : css.off}`} data-testid="serial-filter-row">
            <input type="checkbox" checked={f.on} title={t('serialSend.filter.on')} aria-label={t('serialSend.filter.on')} onChange={(e) => put(f.id, { on: e.target.checked }, t(e.target.checked ? 'serialSend.undo.filterOn' : 'serialSend.undo.filterOff', { what: what(f) }))} />
            <select className={css.sel} value={f.mode} aria-label={t('serialSend.filter.mode')} onChange={(e) => put(f.id, { mode: e.target.value as FilterSpec['mode'] }, t('serialSend.undo.filterMode', { what: what(f) }))} data-testid="serial-filter-mode">
              <option value="show">{t('serialSend.filter.show')}</option>
              <option value="hide">{t('serialSend.filter.hide')}</option>
            </select>
            <input
              className={`${css.input} ${css.barField}`}
              value={f.text}
              autoFocus={f.text === '' && rd.filterOpen}
              onChange={(e) => put(f.id, { text: e.target.value }, t('serialSend.undo.filterText', { what: e.target.value || t('serialSend.filter.empty') }))}
              onBlur={() => rd.history.seal()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  rd.setFilterOpen(false);
                  (e.currentTarget.closest('[data-testid=serial-logtab-body]') ?? document).querySelector<HTMLElement>('[data-testid=serial-scroller]')?.focus({ preventScroll: true });
                }
              }}
              placeholder={t('serialSend.filter.placeholder')}
              aria-label={t('serialSend.filter.text')}
              aria-invalid={!!fi?.errors[f.id]}
              spellCheck={false}
              data-testid="serial-filter-field"
            />
            <button type="button" className={`${css.tog} ${f.caseSensitive ? css.on : ''}`} aria-pressed={f.caseSensitive} title={t('serialSend.find.case')} onClick={() => put(f.id, { caseSensitive: !f.caseSensitive }, t('serialSend.undo.filterCase', { what: what(f) }))}>Aa</button>
            <button type="button" className={`${css.tog} ${f.regex ? css.on : ''}`} aria-pressed={f.regex} title={t('serialSend.find.regex')} onClick={() => put(f.id, { regex: !f.regex }, t('serialSend.undo.filterRegex', { what: what(f) }))} data-testid="serial-filter-regex">.*</button>
            {fi?.errors[f.id] && <span className={css.errText} title={fi.errors[f.id]}>{t('serialSend.find.bad')}</span>}
            <button type="button" className={css.x} title={t('serialSend.filter.remove')} aria-label={t('serialSend.filter.remove')} onClick={() => rd.setFilters(list.filter((x) => x.id !== f.id), t('serialSend.undo.filterRemove', { what: what(f) }))}>×</button>
          </div>
        ))}
      </div>
      <div className={css.filterSide}>
        <button type="button" className={css.link} onClick={add} data-testid="serial-filter-add">{t('serialSend.filter.add')}</button>
        <span className={css.count} role="status" aria-live="polite" data-testid="serial-filter-count">
          {hiddenText}
        </span>
        {fi?.slow && !fi.done && (
          <span className={css.progress} data-testid="serial-filter-progress">
            <span className={css.progressBar} style={{ width: pctText(fi.share) }} />
            <span>{t('serialSend.filter.working', { p: pctText(fi.share) })}</span>
          </span>
        )}
        {list.length > 0 && <button type="button" className={css.link} onClick={() => rd.setFilters([], t('serialSend.undo.filterClear'))} data-testid="serial-filter-clear">{t('serialSend.filter.clear')}</button>}
        <button type="button" className={css.x} title={t('serialSend.filter.close')} aria-label={t('serialSend.filter.close')} onClick={() => rd.setFilterOpen(false)} data-testid="serial-filter-close">×</button>
      </div>
    </div>
  );
}
