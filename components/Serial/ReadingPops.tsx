// The toolbar's Colours ▾ and Marks ▾ popovers (S5b, D129, D133), moved out of ReadingTools.tsx by S5d1 so they load
// on first use (lazy.tsx, B-JS): each is mounted with its Popover only while open, so the Popover's own focus and
// placing run once the content is there.
import type { RefObject } from 'react';
import { newRuleId, ruleError, SUGGESTIONS, type ColorRule } from '../../lib/serial/page/colorRules';
import { BOOKMARK } from '../../lib/serial/store';
import css from '../../styles/SerialSend.module.css';
import ColorSwatchPicker from '../UI/ColorSwatchPicker';
import Popover from './Popover';
import type { Reading } from './useReading';

type PopProps = { rd: Reading; anchor: RefObject<HTMLElement | null>; onClose: () => void };

export function ColoursPop({ rd, anchor, onClose }: PopProps) {
  return (
    <Popover open label={rd.t('serialSend.rules.title')} anchor={anchor} onClose={onClose} wide testId="serial-rules">
      <ColourRules rd={rd} onClose={onClose} />
    </Popover>
  );
}

export function MarksPop({ rd, anchor, onClose }: PopProps) {
  return (
    <Popover open label={rd.t('serialSend.marks.title')} anchor={anchor} onClose={onClose} testId="serial-marks">
      <Marks rd={rd} onClose={onClose} />
    </Popover>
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
