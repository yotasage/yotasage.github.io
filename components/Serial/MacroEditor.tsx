// Inspector › Macro (S6d2, D323; design.md "One home per control"): a macro's one home, opened by the macro row's `+`,
// a right-click (or a long press) on a macro: name, text with escapes, line end, F-key, repeat, send on connect,
// Remove and Done (S5b, ux.md "Macros", D103, D130–D132). Was a popover beside the macro row until S6d2; loaded on
// first use (lazy.tsx, B-JS). Every change is one undo entry; a typed name or text joins its keystrokes until the field
// is left (D134).
import { encodeSend } from '../../lib/serial/page/escapes';
import { assignKey, KEY_NOTES, MAX_MACRO_NAME, MAX_MACRO_TEXT, MAX_REPEAT_MS, MIN_REPEAT_MS, type Macro } from '../../lib/serial/page/macros';
import '../../lib/ui/i18nRegister/serialMacro';
import css from '../../styles/SerialSend.module.css';
import ic from '../../styles/SerialInspect.module.css';
import InspectorFrame from './InspectorFrame';
import { REPEATS } from './MacroRow';
import type { Reading } from './useReading';

const ENDS = ['profile', 'none', 'cr', 'lf', 'crlf'] as const;

export default function MacroEditor({ rd, m, open, onOpen }: { rd: Reading; m: Macro; open: boolean; onOpen: (open: boolean) => void }) {
  const onClose = () => rd.setMacroEdit(null);
  const { t, macros } = rd;
  const put = (patch: Partial<Macro>, label: string) => rd.setMacros(macros.map((x) => (x.id === m.id ? { ...x, ...patch } : x)), label);
  const name = m.name || m.text || t('serialSend.macro.unnamed');
  const bad = m.escapes ? encodeSend(m.text, true, 'none').error : undefined;
  const owner = (k: number) => macros.find((x) => x.key === k && x.id !== m.id);
  const isPort = rd.entry?.kind === 'port';
  return (
    <InspectorFrame t={t} open={open} onOpen={onOpen} onClose={onClose} title={name} kind={t('serialSend.macro.kind')} closeLabel={t('serialSend.macro.close')} testId="serial-macro-editor">
      <div className={ic.stack}>
      <label className={ic.field}>
        <span>{t('serialSend.macro.name')}</span>
        <input className={css.input} value={m.name} maxLength={MAX_MACRO_NAME} onChange={(e) => put({ name: e.target.value }, t('serialSend.undo.macroName', { name: e.target.value }))} onBlur={() => rd.history.seal()} data-testid="serial-macro-name" data-autofocus />
      </label>
      <label className={ic.field}>
        <span>{t('serialSend.macro.text')}</span>
        <input className={`${css.input} ${css.mono}`} value={m.text} maxLength={MAX_MACRO_TEXT} aria-invalid={!!bad} spellCheck={false} onChange={(e) => put({ text: e.target.value }, t('serialSend.undo.macroText', { name }))} onBlur={() => rd.history.seal()} data-testid="serial-macro-text" />
      </label>
      {bad && <p className={css.err}>{t(`serialSend.esc.${bad.code}`, { esc: m.text.slice(bad.at, bad.end), col: bad.at + 1 })}</p>}
      <div className={ic.wrap}>
        <label className={css.check}>
          <input type="checkbox" checked={m.escapes} onChange={(e) => put({ escapes: e.target.checked }, t('serialSend.undo.macroEscapes', { name }))} />
          {t('serialSend.macro.escapes')}
        </label>
        <label className={css.inline}>
          <span>{t('serialSend.end.label')}</span>
          <select className={css.sel} value={m.lineEnd} onChange={(e) => put({ lineEnd: e.target.value as Macro['lineEnd'] }, t('serialSend.undo.macroEnd', { name }))} data-testid="serial-macro-end">
            {ENDS.map((e) => <option key={e} value={e}>{e === 'profile' ? t('serialSend.end.profile', { end: t(`serialSend.end.${rd.sendEnd}`) }) : t(`serialSend.end.${e}`)}</option>)}
          </select>
        </label>
        <label className={css.inline}>
          <span>{t('serialSend.macro.key')}</span>
          <select
            className={css.sel}
            value={m.key}
            onChange={(e) => {
              const r = assignKey(macros, m.id, Number(e.target.value));
              rd.setMacros(r.list, r.took ? t('serialSend.undo.macroKeyTook', { key: `F${e.target.value}`, name, from: r.took.name || r.took.text }) : t('serialSend.undo.macroKey', { name }));
            }}
            data-testid="serial-macro-key"
          >
            <option value={0}>{t('serialSend.macro.noKey')}</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((k) => {
              const o = owner(k);
              return <option key={k} value={k}>{`F${k}${o ? ` · ${o.name || o.text}` : ''}`}</option>;
            })}
          </select>
        </label>
      </div>
      {m.key > 0 && KEY_NOTES[m.key] && <p className={css.note}>{t(`serialSend.macro.keyNote.${KEY_NOTES[m.key]}`, { key: `F${m.key}` })}</p>}
      {REPEATS && (
        <div className={ic.wrap}>
          <label className={css.check}>
            <input type="checkbox" checked={!!m.repeat} onChange={(e) => put({ repeat: e.target.checked ? { every: 1000, count: 0 } : null }, t('serialSend.undo.macroRepeat', { name }))} data-testid="serial-macro-repeat" />
            {t('serialSend.macro.repeat')}
          </label>
          {m.repeat && (
            <>
              <label className={css.inline}>
                <input className={`${css.input} ${css.num}`} type="number" min={MIN_REPEAT_MS} max={MAX_REPEAT_MS} step={10} value={m.repeat.every}
                  onChange={(e) => put({ repeat: { ...m.repeat!, every: Math.min(MAX_REPEAT_MS, Math.max(MIN_REPEAT_MS, Math.round(Number(e.target.value) || MIN_REPEAT_MS))) } }, t('serialSend.undo.macroRepeat', { name }))} data-testid="serial-macro-every" />
                <span>{t('serialSend.macro.ms')}</span>
              </label>
              <label className={css.inline}>
                <input className={`${css.input} ${css.num}`} type="number" min={0} step={1} value={m.repeat.count}
                  onChange={(e) => put({ repeat: { ...m.repeat!, count: Math.max(0, Math.round(Number(e.target.value) || 0)) } }, t('serialSend.undo.macroRepeat', { name }))} data-testid="serial-macro-times" />
                <span>{t('serialSend.macro.times')}</span>
              </label>
            </>
          )}
        </div>
      )}
      <label className={css.check}>
        <input type="checkbox" checked={m.onConnect} onChange={(e) => put({ onConnect: e.target.checked }, t('serialSend.undo.macroConnect', { name }))} data-testid="serial-macro-connect" />
        {t('serialSend.macro.onConnect')}
      </label>
      <p className={css.note}>{isPort ? t('serialSend.macro.onConnectNote') : t('serialSend.macro.onConnectDevice')}</p>
      <div className={ic.actions}>
        <button type="button" className={css.danger} onClick={() => {
          onClose();
          rd.setMacros(macros.filter((x) => x.id !== m.id), t('serialSend.undo.macroRemove', { name }));
        }} data-testid="serial-macro-remove">
          {t('serialSend.macro.remove')}
        </button>
        <button type="button" className={css.primary} onClick={onClose}>{t('serialSend.done')}</button>
      </div>
      </div>
    </InspectorFrame>
  );
}
