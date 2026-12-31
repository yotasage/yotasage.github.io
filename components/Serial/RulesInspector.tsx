// Inspector › Colour rules (S6d2, D323; design.md "One home per control"): the colour rules' one home, moved from the
// toolbar's Colours ▾ popover (S5b, D129), which now opens this section. Each rule is a card of two rows (its on
// switch, text, case and regex; then line or match, text or background, its colour from the shared ColorSwatchPicker,
// up and remove), so it fits the Inspector's 280–400 px; the theme's suggestions follow the list. Every change is one
// undo entry through the settings hub, a typed text joining its keystrokes until the field is left (D134).
import { newRuleId, ruleError, SUGGESTIONS, type ColorRule } from '../../lib/serial/page/colorRules';
import '../../lib/ui/i18nRegister/serialRules';
import css from '../../styles/SerialSend.module.css';
import ic from '../../styles/SerialInspect.module.css';
import ColorSwatchPicker from '../UI/ColorSwatchPicker';
import InspectorFrame from '../Logging/InspectorFrame';
import type { Reading } from './useReading';
import '../../lib/ui/i18nRegister/serialReadParts';

export default function RulesInspector({ rd, open }: { rd: Reading; open: boolean }) {
  const { t, hub } = rd;
  const list = rd.settings.rules.list;
  const set = (next: ColorRule[], label: string) => hub.set('rules', { list: next }, label);
  const put = (id: string, patch: Partial<ColorRule>, label: string) => set(list.map((r) => (r.id === id ? { ...r, ...patch } : r)), label);
  const what = (r: Pick<ColorRule, 'text'>) => r.text || t('serialSend.filter.empty');
  const missing = SUGGESTIONS.filter((s) => !list.some((r) => r.text === s.text));
  const on = list.filter((r) => r.on).length;
  return (
    <InspectorFrame open={open} onClose={() => rd.setRulesOpen(false)} title={t('serialSend.rules.title')} kind={t('serialSend.rules.kind', { n: on })} closeLabel={t('serialSend.rules.close')} testId="serial-rules">
      <div className={ic.stack}>
        <p className={css.note}>{t('serialSend.rules.lead')}</p>
        {list.length === 0 && <p className={css.dim}>{t('serialSend.rules.none')}</p>}
        <ol className={css.ruleList}>
          {list.map((r, i) => {
            const err = r.text ? ruleError(r) : null;
            const slow = r.on ? rd.slowRules.get(r.id) : undefined;
            return (
              <li key={r.id} className={`${css.rule} ${ic.rule} ${r.on ? '' : css.off}`} data-testid="serial-rule">
                <div className={ic.ruleTop}>
                  <input type="checkbox" checked={r.on} aria-label={t('serialSend.rules.on')} title={t('serialSend.rules.on')} onChange={(e) => put(r.id, { on: e.target.checked }, t(e.target.checked ? 'serialSend.undo.ruleOn' : 'serialSend.undo.ruleOff', { what: what(r) }))} />
                  <input className={`${css.input} ${css.mono} ${ic.grow}`} value={r.text} aria-label={t('serialSend.rules.text')} aria-invalid={!!err} spellCheck={false} placeholder={t('serialSend.rules.placeholder')}
                    onChange={(e) => put(r.id, { text: e.target.value }, t('serialSend.undo.ruleText', { what: e.target.value || t('serialSend.filter.empty') }))} onBlur={() => rd.history.seal()} data-testid="serial-rule-text" />
                  <button type="button" className={`${css.tog} ${r.caseSensitive ? css.on : ''}`} aria-pressed={r.caseSensitive} title={t('serialSend.find.case')} aria-label={t('serialSend.find.case')} onClick={() => put(r.id, { caseSensitive: !r.caseSensitive }, t('serialSend.undo.ruleCase', { what: what(r) }))}>Aa</button>
                  <button type="button" className={`${css.tog} ${r.regex ? css.on : ''}`} aria-pressed={r.regex} title={t('serialSend.find.regex')} aria-label={t('serialSend.find.regex')} onClick={() => put(r.id, { regex: !r.regex }, t('serialSend.undo.ruleRegex', { what: what(r) }))} data-testid="serial-rule-regex">.*</button>
                </div>
                <div className={ic.ruleBottom}>
                  <select className={css.sel} value={r.scope} aria-label={t('serialSend.rules.scope')} onChange={(e) => put(r.id, { scope: e.target.value as ColorRule['scope'] }, t('serialSend.undo.ruleScope', { what: what(r) }))} data-testid="serial-rule-scope">
                    <option value="line">{t('serialSend.rules.line')}</option>
                    <option value="match">{t('serialSend.rules.match')}</option>
                  </select>
                  <select className={css.sel} value={r.target} aria-label={t('serialSend.rules.target')} onChange={(e) => put(r.id, { target: e.target.value as ColorRule['target'] }, t('serialSend.undo.ruleTarget', { what: what(r) }))} data-testid="serial-rule-target">
                    <option value="fg">{t('serialSend.rules.fg')}</option>
                    <option value="bg">{t('serialSend.rules.bg')}</option>
                  </select>
                  <span className={ic.picker}>
                    <ColorSwatchPicker value={r.colour} ariaLabel={t('serialSend.rules.colour', { what: what(r) })} onChange={(hex) => put(r.id, { colour: hex.toLowerCase() }, t('serialSend.undo.ruleColour', { what: what(r) }))} testId="serial-rule-colour" />
                  </span>
                  <button type="button" className={css.icon} disabled={i === 0} title={t('serialSend.rules.up')} aria-label={t('serialSend.rules.up')} onClick={() => {
                    const next = [...list];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    set(next, t('serialSend.undo.ruleUp', { what: what(r) }));
                  }}>↑</button>
                  <button type="button" className={css.x} title={t('serialSend.rules.remove')} aria-label={t('serialSend.rules.remove')} onClick={() => set(list.filter((x) => x.id !== r.id), t('serialSend.undo.ruleRemove', { what: what(r) }))} data-testid="serial-rule-remove">×</button>
                </div>
                {err && <span className={css.err}>{err}</span>}
                {/* BL668 (D727): a rule the terminal turned off as too slow (D721) says so, with its way back */}
                {slow !== undefined && (
                  <span className={css.err} role="status" data-testid="serial-rule-slow">
                    {t('serialSend.rules.slow', { ms: Math.round(slow) })}{' '}
                    <button type="button" className={css.link} onClick={() => rd.resumeRule(r.id)} data-testid="serial-rule-resume">{t('serialSend.rules.resume')}</button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <div className={ic.foot}>
          <button type="button" className={css.link} onClick={() => set([...list, { id: newRuleId(list), text: '', regex: false, caseSensitive: false, scope: 'line', target: 'fg', colour: '#dc2626', on: true }], t('serialSend.undo.ruleAdd'))} data-testid="serial-rule-add">
            {t('serialSend.rules.add')}
          </button>
          {missing.map((s) => (
            <button key={s.text} type="button" className={css.suggest} onClick={() => set([...list, { ...s, id: newRuleId(list), on: true }], t('serialSend.undo.ruleSuggest', { what: s.text }))} data-testid="serial-rule-suggest">
              <span className={css.swatch} style={{ background: s.colour }} aria-hidden="true" />+ {t(`serialSend.rules.sugg.${SUGGESTIONS.indexOf(s)}`)}
            </button>
          ))}
        </div>
      </div>
    </InspectorFrame>
  );
}
