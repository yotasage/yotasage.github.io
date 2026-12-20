/**
 * K15 (BL273): the Inspector's datasheet limits (Linearity section). The common case stays one field each, "INL limit
 * ±" and "DNL limit ±", with its unit beside it (LSB, % FS, V); behind "Per code range, curve, check" each limit's form
 * (one number, per code range, a curve) with its rows typed or pasted one per line, and whether a code passes on its
 * whole 95 % interval (the default) or its value alone. Each change is one undo entry; the limits travel in the link,
 * the kept settings and the session file with the other stage settings (lib/inl/limits.ts, notes-K15.md).
 */
import '../../lib/ui/i18nRegister/inlUnits2';
import { useEffect, useState } from 'react';
import { formOf, type LimitForm, type LimitKind, type LimitUnit, type Limits } from '../../lib/inl/limits';
import { limitRowsText, parseLimitRows, rowsSpan, LIMIT_ROWS_MAX } from '../../lib/inl/limitRows';
import { useI18n } from '../../lib/ui/i18n';
import PlSelect from '../Plotter/PlSelect';
import { limitUnitText } from './limitWords';
import { ChoiceField, Line, NumField } from './SettingFields';
import { limitsOf } from './stageEdit';
import { commitStages, parseNumber } from './stageOps';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlSettings.module.css';

type Form = 'one' | 'ranges' | 'curve';
const formKind = (f: LimitForm): Form => (f.rows === undefined ? 'one' : f.curve ? 'curve' : 'ranges');
const UNITS: ReadonlyArray<readonly ['lsb' | LimitUnit, string]> = [['lsb', 'LSB'], ['pctfs', '% FS'], ['v', 'V']];

/** `l` with the form of `k` changed by `next` (an empty form left out, so a plain limit stays as it was before K15). */
export function withForm(l: Limits, k: LimitKind, next: LimitForm): Limits {
  const key = k === 'inl' ? 'inlForm' : 'dnlForm';
  const f: LimitForm = {};
  if (next.unit) f.unit = next.unit;
  if (next.rows) f.rows = next.rows;
  if (next.rows && next.curve) f.curve = true;
  const out: Limits = { ...l };
  if (Object.keys(f).length) out[key] = f;
  else delete out[key];
  return out;
}

/** Whether anything beyond the two plain numbers in LSB is set (the disclosure opens for it). */
export const richer = (l: Limits): boolean => l.check === 'value' || formOf(l, 'inl').rows !== undefined || formOf(l, 'dnl').rows !== undefined;

function RowsField({ id, what, form, rows, onSet }: { id: string; what: string; form: Form; rows: LimitForm['rows']; onSet(text: string): void }) {
  const { t } = useI18n();
  const curve = form === 'curve';
  const shown = limitRowsText(rows ?? [], curve);
  const [text, setText] = useState(shown);
  // The visitor's own text stays while it reads as the rows kept (its unread lines stay named); an undo replaces it.
  useEffect(() => {
    setText((cur) => (limitRowsText(parseLimitRows(cur, curve).rows, curve) === shown ? cur : shown));
  }, [shown, curve]);
  const read = parseLimitRows(text, curve);
  const span = rowsSpan(read.rows);
  const status = [
    span ? t('inl.lim.read', { n: read.rows.length, a: span[0], b: span[1] }) : t('inl.lim.readNone'),
    read.bad.length ? t('inl.lim.bad', { lines: read.bad.slice(0, 6).join(', ') }) : '',
    read.cut ? t('inl.lim.cut', { n: LIMIT_ROWS_MAX }) : '',
  ].filter(Boolean).join(' ');
  const label = t('inl.lim.rows', { what });
  return (
    <Line label={label} htmlFor={`inl-set-${id}`} title={t(curve ? 'inl.lim.rowsHint.curve' : 'inl.lim.rowsHint.ranges')} data={{ 'data-setting': id, 'data-rows': String(read.rows.length), 'data-bad': read.bad.join(',') }}
      below={<p className={read.bad.length ? s.bad : s.note} data-testid={`inl-set-${id}-read`} aria-live="polite">{status}</p>}>
      <textarea id={`inl-set-${id}`} className={`${s.input} ${s.limRows}`} data-testid={`inl-set-${id}`} rows={3} value={text} spellCheck={false}
        placeholder={curve ? '0 0.5\n2048 1\n4095 0.5' : '0–63 2\n64–4031 1\n4032–4095 2'} aria-invalid={read.bad.length > 0 || undefined}
        onChange={(e) => setText(e.target.value)} onBlur={() => limitRowsText(parseLimitRows(text, curve).rows, curve) !== shown && onSet(text)} />
    </Line>
  );
}

export default function LimitFields({ x }: { x: InlSession }) {
  const { t } = useI18n();
  const lim = limitsOf(x.edit.stages);
  const set = (label: string, next: Limits) => commitStages(x, label, { limits: next });
  const [open, setOpen] = useState(() => richer(lim));
  useEffect(() => {
    if (richer(lim)) setOpen(true);
  }, [lim]);
  const what = (k: LimitKind) => k.toUpperCase();
  return (
    <>
      {(['inl', 'dnl'] as const).map((k) => {
        const f = formOf(lim, k);
        const name = t(`inl.lim.${k}One`);
        const ul = limitUnitText(f.unit);
        return (
          <NumField key={k} id={`limit-${k}`} label={name} hint={t('inl.lim.hint')} value={lim[k] ?? undefined} auto="" noAuto
            parse={parseNumber} valid={(v) => v > 0}
            after={
              <span className={s.limUnit}>
                <PlSelect<'lsb' | LimitUnit> value={f.unit ?? 'lsb'} options={UNITS} testId={`inl-set-limit-${k}-unit`} ariaLabel={t('inl.lim.unitOf', { what: name })}
                  onChange={(u) => set(t('inl.undo.setTo', { what: t('inl.lim.unitOf', { what: name }), to: limitUnitText(u === 'lsb' ? undefined : u) }), withForm(lim, k, { ...f, unit: u === 'lsb' ? undefined : u }))} />
              </span>
            }
            onSet={(v) => set(v === undefined ? t('inl.lim.undoClear', { what: name }) : t('inl.undo.setTo', { what: name, to: `± ${v} ${ul}` }), { ...lim, [k]: v ?? null })} />
        );
      })}
      <details className={s.limMore} open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} data-testid="inl-limits-more">
        <summary title={t('inl.lim.moreHint')}>{t('inl.lim.more')}</summary>
        <div className={s.stack}>
          <ChoiceField id="limit-check" label={t('inl.lim.check')} hint={t('inl.lim.checkHint')} value={lim.check ?? 'interval'} def="interval"
            choices={[{ value: 'interval', label: t('inl.lim.check.interval') }, { value: 'value', label: t('inl.lim.check.value') }]}
            onSet={(v) => {
              const next: Limits = { ...lim };
              if (v === 'value') next.check = 'value';
              else delete next.check;
              set(t('inl.undo.setTo', { what: t('inl.lim.check'), to: t(`inl.lim.check.${v}`) }), next);
            }} />
          {(['inl', 'dnl'] as const).map((k) => {
            const f = formOf(lim, k);
            const form = formKind(f);
            const label = t('inl.lim.form', { what: what(k) });
            return (
              <div key={k} className={s.stack}>
                <ChoiceField id={`limit-${k}-form`} label={label} value={form} def="one"
                  choices={[{ value: 'one', label: t('inl.lim.form.one') }, { value: 'ranges', label: t('inl.lim.form.ranges') }, { value: 'curve', label: t('inl.lim.form.curve') }]}
                  onSet={(v) => set(t('inl.undo.setTo', { what: label, to: t(`inl.lim.form.${v}`) }), withForm(lim, k, v === 'one' ? { unit: f.unit } : { unit: f.unit, rows: f.rows ?? [], curve: v === 'curve' }))} />
                {form !== 'one' && (
                  <RowsField id={`limit-${k}-rows`} what={what(k)} form={form} rows={f.rows}
                    onSet={(text) => set(t('inl.lim.undoRows', { what: what(k) }), withForm(lim, k, { ...f, rows: parseLimitRows(text, form === 'curve').rows }))} />
                )}
              </div>
            );
          })}
        </div>
      </details>
    </>
  );
}
