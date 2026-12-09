// The toolbar's reading group (S5b, design.md "The shell"): Find (Ctrl+F), Filter (Ctrl+Shift+F), Colours ▾ (the colour
// rules' editor, D129, with ux.md's suggestions and the shared ColorSwatchPicker), Marks ▾ (bookmarks: toggle, next,
// previous, the list, D133), Undo and Redo (D134). Colour rules' one home is the Inspector (design.md); until S5c's
// Inspector holds them, Colours ▾ is where they are edited.
import { useRef, useState, type ReactNode } from 'react';
import { newRuleId, ruleError, SUGGESTIONS, type ColorRule } from '../../lib/serial/page/colorRules';
import { BOOKMARK } from '../../lib/serial/store';
import tb from '../../styles/PlotterToolbar.module.css';
import css from '../../styles/SerialSend.module.css';
import ColorSwatchPicker from '../UI/ColorSwatchPicker';
import Popover from './Popover';
import type { Reading } from './useReading';

const Svg = ({ children }: { children: ReactNode }) => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {children}
  </svg>
);
const IconFind = () => <Svg><circle cx="7" cy="7" r="4.25" /><path d="m10.2 10.2 3.3 3.3" /></Svg>;
const IconFilter = () => <Svg><path d="M2.5 3.5h11l-4.25 5v4l-2.5 1.25V8.5Z" /></Svg>;
const IconPalette = () => <Svg><path d="M8 2.25a5.75 5.75 0 1 0 0 11.5c1 0 1.25-.75.85-1.4-.5-.8.05-1.6 1-1.6h1.4a2.5 2.5 0 0 0 2.5-2.5c0-3.3-2.6-6-5.75-6Z" /><circle cx="5.25" cy="7" r=".6" /><circle cx="8" cy="5" r=".6" /><circle cx="10.75" cy="7" r=".6" /></Svg>;
const IconMark = () => <Svg><path d="M4.5 2.5h7v11L8 11l-3.5 2.5Z" /></Svg>;
const IconUndo = () => <Svg><path d="M5.5 4 2.5 7l3 3" /><path d="M2.5 7h7a4 4 0 0 1 0 8H7" /></Svg>;
const IconRedo = () => <Svg><path d="M10.5 4l3 3-3 3" /><path d="M13.5 7h-7a4 4 0 0 0 0 8H9" /></Svg>;

export default function ReadingTools({ rd }: { rd: Reading }) {
  const { t } = rd;
  const [pop, setPop] = useState<'colours' | 'marks' | null>(null);
  const colRef = useRef<HTMLButtonElement | null>(null);
  const markRef = useRef<HTMLButtonElement | null>(null);
  const has = !!rd.active;
  const filters = rd.filterList.filter((f) => f.on && f.text).length;
  const rules = rd.settings.rules.list.filter((r) => r.on).length;
  return (
    <div className={tb.group}>
      <button type="button" className={`${tb.btn} ${rd.find.open ? tb.on : ''}`} aria-pressed={rd.find.open} disabled={!has} title={t('serialSend.tb.findTitle')} onClick={() => (rd.find.open ? rd.closeFind() : rd.openFind())} data-testid="serial-tb-find">
        <IconFind />
        {t('serialSend.tb.find')}
      </button>
      <button type="button" className={`${tb.btn} ${filters ? tb.on : ''}`} aria-pressed={rd.filterOpen} disabled={!has} title={t('serialSend.tb.filterTitle')} onClick={() => (rd.filterOpen ? rd.setFilterOpen(false) : rd.openFilter())} data-testid="serial-tb-filter">
        <IconFilter />
        {filters ? t('serialSend.tb.filterN', { n: filters }) : t('serialSend.tb.filter')}
      </button>
      <button ref={colRef} type="button" className={`${tb.btn} ${pop === 'colours' ? tb.on : ''}`} aria-haspopup="dialog" aria-expanded={pop === 'colours'} title={t('serialSend.tb.coloursTitle')} onClick={() => setPop(pop === 'colours' ? null : 'colours')} data-testid="serial-tb-colours">
        <IconPalette />
        {rules ? t('serialSend.tb.coloursN', { n: rules }) : t('serialSend.tb.colours')} ▾
      </button>
      <button ref={markRef} type="button" className={`${tb.btn} ${pop === 'marks' ? tb.on : ''}`} aria-haspopup="dialog" aria-expanded={pop === 'marks'} disabled={!has} title={t('serialSend.tb.marksTitle')} onClick={() => setPop(pop === 'marks' ? null : 'marks')} data-testid="serial-tb-marks">
        <IconMark />
        {t('serialSend.tb.marks')} ▾
      </button>
      <button type="button" className={tb.btn} disabled={!rd.history.canUndo} title={rd.history.undoLabel ? t('serialSend.tb.undoWhat', { what: rd.history.undoLabel }) : t('serialSend.tb.undo')} aria-label={t('serialSend.tb.undo')} onClick={rd.undo} data-testid="serial-undo">
        <IconUndo />
      </button>
      <button type="button" className={tb.btn} disabled={!rd.history.canRedo} title={rd.history.redoLabel ? t('serialSend.tb.redoWhat', { what: rd.history.redoLabel }) : t('serialSend.tb.redo')} aria-label={t('serialSend.tb.redo')} onClick={rd.redo} data-testid="serial-redo">
        <IconRedo />
      </button>
      <Popover open={pop === 'colours'} label={t('serialSend.rules.title')} anchor={colRef} onClose={() => setPop(null)} wide testId="serial-rules">
        <ColourRules rd={rd} onClose={() => setPop(null)} />
      </Popover>
      <Popover open={pop === 'marks'} label={t('serialSend.marks.title')} anchor={markRef} onClose={() => setPop(null)} testId="serial-marks">
        <Marks rd={rd} onClose={() => setPop(null)} />
      </Popover>
    </div>
  );
}

function ColourRules({ rd, onClose }: { rd: Reading; onClose: () => void }) {
  const { t, hub } = rd;
  const list = rd.settings.rules.list;
  const set = (next: ColorRule[], label: string) => hub.set('rules', { list: next }, label);
  const put = (id: string, patch: Partial<ColorRule>, label: string) => set(list.map((r) => (r.id === id ? { ...r, ...patch } : r)), label);
  const what = (r: Pick<ColorRule, 'text'>) => r.text || t('serialSend.filter.empty');
  const missing = SUGGESTIONS.filter((s) => !list.some((r) => r.text === s.text));
  return (
    <>
      <div className={css.popHead}>
        <strong>{t('serialSend.rules.title')}</strong>
        <button type="button" className={css.x} data-close onClick={onClose} aria-label={t('serialSend.close')}>×</button>
      </div>
      <p className={css.note}>{t('serialSend.rules.lead')}</p>
      {list.length === 0 && <p className={css.dim}>{t('serialSend.rules.none')}</p>}
      <ol className={css.ruleList}>
        {list.map((r, i) => {
          const err = r.text ? ruleError(r) : null;
          return (
            <li key={r.id} className={`${css.rule} ${r.on ? '' : css.off}`} data-testid="serial-rule">
              <input type="checkbox" checked={r.on} aria-label={t('serialSend.rules.on')} title={t('serialSend.rules.on')} onChange={(e) => put(r.id, { on: e.target.checked }, t(e.target.checked ? 'serialSend.undo.ruleOn' : 'serialSend.undo.ruleOff', { what: what(r) }))} />
              <input className={`${css.input} ${css.mono} ${css.grow}`} value={r.text} aria-label={t('serialSend.rules.text')} aria-invalid={!!err} spellCheck={false} placeholder={t('serialSend.rules.placeholder')}
                onChange={(e) => put(r.id, { text: e.target.value }, t('serialSend.undo.ruleText', { what: e.target.value || t('serialSend.filter.empty') }))} onBlur={() => rd.history.seal()} data-testid="serial-rule-text" />
              <button type="button" className={`${css.tog} ${r.caseSensitive ? css.on : ''}`} aria-pressed={r.caseSensitive} title={t('serialSend.find.case')} onClick={() => put(r.id, { caseSensitive: !r.caseSensitive }, t('serialSend.undo.ruleCase', { what: what(r) }))}>Aa</button>
              <button type="button" className={`${css.tog} ${r.regex ? css.on : ''}`} aria-pressed={r.regex} title={t('serialSend.find.regex')} onClick={() => put(r.id, { regex: !r.regex }, t('serialSend.undo.ruleRegex', { what: what(r) }))} data-testid="serial-rule-regex">.*</button>
              <select className={css.sel} value={r.scope} aria-label={t('serialSend.rules.scope')} onChange={(e) => put(r.id, { scope: e.target.value as ColorRule['scope'] }, t('serialSend.undo.ruleScope', { what: what(r) }))} data-testid="serial-rule-scope">
                <option value="line">{t('serialSend.rules.line')}</option>
                <option value="match">{t('serialSend.rules.match')}</option>
              </select>
              <select className={css.sel} value={r.target} aria-label={t('serialSend.rules.target')} onChange={(e) => put(r.id, { target: e.target.value as ColorRule['target'] }, t('serialSend.undo.ruleTarget', { what: what(r) }))} data-testid="serial-rule-target">
                <option value="fg">{t('serialSend.rules.fg')}</option>
                <option value="bg">{t('serialSend.rules.bg')}</option>
              </select>
              <span data-popover-keep>
                <ColorSwatchPicker value={r.colour} ariaLabel={t('serialSend.rules.colour', { what: what(r) })} onChange={(hex) => put(r.id, { colour: hex.toLowerCase() }, t('serialSend.undo.ruleColour', { what: what(r) }))} testId="serial-rule-colour" />
              </span>
              <button type="button" className={css.icon} disabled={i === 0} title={t('serialSend.rules.up')} aria-label={t('serialSend.rules.up')} onClick={() => {
                const next = [...list];
                [next[i - 1], next[i]] = [next[i], next[i - 1]];
                set(next, t('serialSend.undo.ruleUp', { what: what(r) }));
              }}>↑</button>
              <button type="button" className={css.x} title={t('serialSend.rules.remove')} aria-label={t('serialSend.rules.remove')} onClick={() => set(list.filter((x) => x.id !== r.id), t('serialSend.undo.ruleRemove', { what: what(r) }))} data-testid="serial-rule-remove">×</button>
              {err && <span className={css.err}>{err}</span>}
            </li>
          );
        })}
      </ol>
      <div className={css.popFoot}>
        <button type="button" className={css.link} onClick={() => set([...list, { id: newRuleId(list), text: '', regex: false, caseSensitive: false, scope: 'line', target: 'fg', colour: '#dc2626', on: true }], t('serialSend.undo.ruleAdd'))} data-testid="serial-rule-add">
          {t('serialSend.rules.add')}
        </button>
        {missing.map((s) => (
          <button key={s.text} type="button" className={css.suggest} onClick={() => set([...list, { ...s, id: newRuleId(list), on: true }], t('serialSend.undo.ruleSuggest', { what: s.text }))} data-testid="serial-rule-suggest">
            <span className={css.swatch} style={{ background: s.colour }} aria-hidden="true" />+ {t(`serialSend.rules.sugg.${SUGGESTIONS.indexOf(s)}`)}
          </button>
        ))}
      </div>
    </>
  );
}

function Marks({ rd, onClose }: { rd: Reading; onClose: () => void }) {
  const { t, mirror } = rd;
  void rd.marksTick;
  const lines = rd.markList(200);
  return (
    <>
      <div className={css.popHead}>
        <strong>{t('serialSend.marks.title')}</strong>
        <button type="button" className={css.x} data-close onClick={onClose} aria-label={t('serialSend.close')}>×</button>
      </div>
      <div className={css.row3}>
        <button type="button" className={css.link} onClick={() => rd.toggleMark()} data-testid="serial-mark-toggle">{t('serialSend.marks.toggle')}</button>
        <button type="button" className={css.link} onClick={() => rd.jumpMark(-1)}>{t('serialSend.marks.prev')}</button>
        <button type="button" className={css.link} onClick={() => rd.jumpMark(1)}>{t('serialSend.marks.next')}</button>
      </div>
      {lines.length === 0 ? (
        <p className={css.dim}>{t('serialSend.marks.empty')}</p>
      ) : (
        <ul className={css.markList} data-testid="serial-mark-list">
          {lines.map((n) => (
            <li key={n} className={css.markItem}>
              <button type="button" className={css.markGo} onClick={() => rd.viewRef.current?.scrollToLine(n, 'center')} data-testid="serial-mark-item">
                <span className={css.dim}>{t('serialSend.marks.line', { n: (n + 1).toLocaleString() })}</span>
                <span className={css.markText}>{mirror && mirror.has(n) ? mirror.text(n) : '…'}</span>
              </button>
              <button type="button" className={css.x} aria-label={t('serialSend.marks.remove')} title={t('serialSend.marks.remove')} onClick={() => {
                if (mirror && mirror.has(n) && mirror.flags(n) & BOOKMARK) rd.toggleMark(n);
              }}>×</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
