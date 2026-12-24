/**
 * K22 (BL401–BL404, BL444, BL445): the Test section's fields for an ADC test, only those that apply to the test shown:
 * the input and code columns of the log's own file, the bits and the lowest code, a stepped test's step tolerance, the
 * full scale and the start of the range, a histogram's input as typed (a sine's amplitude and centre or a ramp's ends,
 * each with its uncertainty) with the sine fitted in time, and under Advanced the transition level and the readings that
 * neighbouring levels share. Every one is empty or off until typed, shows what the test took by itself, and is one undo
 * entry in `AdcEdit.more` (lib/inl/adc/more.ts). The full scale and the range's start of a histogram are shown once its
 * input is typed: without it the levels are on the code scale and the two say nothing.
 */
import { useEffect, useState } from 'react';
import { goodUnit, UNIT_MAX, type AdcMore } from '../../lib/inl/adc/more';
import type { AdcResult } from '../../lib/inl/adc/types';
import type { PartInfo } from '../../lib/inl/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import type { AdcLogState } from './adcRuns';
import { histUnit } from './adcTiles';
import { CheckField, ChoiceField, Line, NumField } from './SettingFields';
import { parseIn } from './stageOps';
import s from '../../styles/InlSettings.module.css';

export type SetMore = (next: Partial<AdcMore>, what: string, to: string) => void;

const text = (v: number): string => String(Number(v.toPrecision(12)));
/** The automatic choice's value (no column has a line break in its name). */
const AUTO = '\n';

/** The columns a file offers: its measured one, whose kind is the one the others leave open, and the kept ones. */
export function columnsOf(part: PartInfo | undefined): { input: string[]; codes: string[]; all: string[] } {
  const cols = part?.columns ?? [];
  if (!part || !cols.length) return { input: [], codes: [], all: [] };
  const own = cols.some((c) => c.kind === 'code') ? 'input' : 'code';
  const all = [{ name: part.channel, kind: own }, ...cols];
  const by = (k: string) => [...all.filter((c) => c.kind === k), ...all.filter((c) => c.kind !== k)].map((c) => c.name);
  return { input: by('input'), codes: by('code'), all: all.map((c) => c.name) };
}

/** BL401: the two columns of the log's own file; the pair is typed as one, so a choice of one keeps the other's name. */
function Columns({ st, part, more, set, codeLinked }: { st: AdcLogState; part: PartInfo | undefined; more: AdcMore; set: SetMore; codeLinked: boolean }) {
  const { t } = useI18n();
  const c = columnsOf(part);
  if (c.all.length < 2) return null;
  const typed = more.columns ?? null;
  const used = st.payload?.columns ?? null;
  const auto = used && !used.typed ? used : { input: c.input[0], codes: c.codes[0] };
  const linked = codeLinked && !used ? t('inl.adc.set.colLinked') : null;
  const one = (k: 'input' | 'codes') => {
    const label = t(k === 'input' ? 'inl.adc.set.colInput' : 'inl.adc.set.colCodes');
    const other = k === 'input' ? 'codes' : 'input';
    const name = (v: string) => (v === AUTO ? t('inl.adc.set.colAuto', { name: k === 'codes' && linked ? linked : auto[k] }) : v);
    return (
      <ChoiceField<string> key={k} id={`adc-col-${k}`} label={label} hint={t('inl.adc.set.columnsHint')} value={typed?.[k] ?? AUTO} def={AUTO}
        choices={[AUTO, ...c[k]].map((v) => ({ value: v, label: name(v) }))}
        onSet={(v) => {
          if (v === AUTO) return set({ columns: null }, label, name(v));
          const keep = typed?.[other] ?? auto[other];
          // The same column cannot be both: the other end takes the one given up.
          const rest = keep === v ? (typed?.[k] ?? auto[k]) : keep;
          const next = rest === v ? c.all.find((q) => q !== v)! : rest;
          set({ columns: k === 'input' ? { input: v, codes: next } : { input: next, codes: v } }, label, v);
        }} />
    );
  };
  return <>{one('input')}{one('codes')}</>;
}

/** K32: the units offered for a histogram's typed input; any other is typed. */
const UNITS = ['V', 'mV', 'µV', 'A', 'mA', 'µA'];
/** Starts with a space, which no unit does (`goodUnit`). */
const OTHER = ' other';

/** K32: the unit of a histogram's typed input: V, another common one or the visitor's own. The numbers stay as typed. */
function UnitField({ more, set }: { more: AdcMore; set: SetMore }) {
  const { t } = useI18n();
  const u = histUnit(more);
  const [asked, setAsked] = useState(false);
  const own = !UNITS.includes(u);
  const [draft, setDraft] = useState(own ? u : '');
  const [bad, setBad] = useState(false);
  const label = t('inl.adc.set.unit');
  // An undo or another log's unit: the field follows it.
  useEffect(() => {
    setDraft(UNITS.includes(u) ? '' : u);
    setAsked(false);
    setBad(false);
  }, [u]);
  const commit = () => {
    const v = draft.trim();
    if (v === (own ? u : '')) return setBad(false);
    if (!goodUnit(v)) return setBad(true);
    setBad(false);
    if (v === u) setAsked(false);
    else set({ unit: v }, label, v);
  };
  return (
    <>
      <ChoiceField<string> id="adc-unit" label={label} hint={t('inl.adc.set.unitHint')} value={own || asked ? OTHER : u} def="V"
        choices={[...UNITS, OTHER].map((v) => ({ value: v, label: v === OTHER ? t('inl.adc.set.unitOther') : v }))}
        onSet={(v) => {
          if (v === OTHER) return setAsked(true);
          setAsked(false);
          if (v !== u) set({ unit: v }, label, v);
        }} />
      {(own || asked) && (
        <Line label={t('inl.adc.set.unitOwn')} htmlFor="inl-set-adc-unit-own" title={t('inl.adc.set.unitHint')} data={{ 'data-setting': 'adc-unit-own' }} below={bad && <p className={s.bad}>{t('inl.adc.set.unitBad', { n: UNIT_MAX })}</p>}>
          <input id="inl-set-adc-unit-own" className={s.input} data-testid="inl-set-adc-unit-own" value={draft} maxLength={UNIT_MAX} autoFocus={asked} autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={bad || undefined}
            onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') setDraft(own ? u : '');
            }} />
        </Line>
      )}
    </>
  );
}

/** BL445: a ramp's ends, kept here until both are typed. */
function Ramp({ more, set }: { more: AdcMore; set: SetMore }) {
  const { t } = useI18n();
  const u = histUnit(more);
  const [draft, setDraft] = useState<{ from?: number; to?: number }>({});
  const r = more.ramp ?? null;
  const cur = { from: r?.from ?? draft.from, to: r?.to ?? draft.to };
  const end = (k: 'from' | 'to') => {
    const label = t(`inl.adc.set.${k}`);
    return (
      <NumField key={`${k} ${u}`} id={`adc-ramp-${k}`} label={label} hint={t('inl.adc.set.rangeHint')} value={cur[k]} auto="" noAuto show={(v) => `${text(v)} ${u}`} parse={(q) => parseIn(q, u)}
        onSet={(v) => {
          const next = { ...cur, [k]: v };
          const whole = next.from !== undefined && next.to !== undefined && next.to > next.from;
          setDraft(next);
          if (whole) set({ ramp: { from: next.from!, to: next.to!, u: r?.u ?? null } }, label, v === undefined ? '–' : `${text(v)} ${u}`);
          else if (r) set({ ramp: null }, label, '–');
        }} />
    );
  };
  return (
    <>
      {end('from')}
      {end('to')}
      {!r && (cur.from !== undefined || cur.to !== undefined) && <p className={s.note} data-testid="inl-adc-ramp-pair">{t('inl.adc.set.pairHint')}</p>}
    </>
  );
}

export default function InspectorAdcMore({ st, part, more, set, codeLinked, unit }: {
  st: AdcLogState;
  part: PartInfo | undefined;
  more: AdcMore;
  set: SetMore;
  codeLinked: boolean;
  /** The unit of the levels (a stepped test's input; a histogram's typed input has its own, `more.unit`). */
  unit: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(more.level === 'half' || more.correlated === false);
  const r: AdcResult | null = st.payload?.result ?? null;
  const stepped = st.mode === 'adc-stepped';
  const input = r?.histogram?.input ?? null;
  const sine = more.sine ?? null;
  const ramp = more.ramp ?? null;
  const u = stepped ? unit : histUnit(more);
  const withU = (v: number) => (u ? `${text(v)} ${u}` : text(v));
  const typedInput = stepped || (input === 'sine' ? !!sine : input === 'ramp' ? !!ramp : false);
  const num = (id: string, label: string, hint: string, value: number | null | undefined, onSet: (v: number | null) => void, o: { auto?: string; autoText?: string; unitless?: boolean; valid?: (v: number) => boolean } = {}) => (
    <NumField key={o.unitless ? id : `${id} ${u}`} id={`adc-${id}`} label={label} hint={hint} value={value ?? undefined} auto={o.auto ?? ''} autoText={o.autoText} noAuto={!o.auto} show={o.unitless ? text : withU}
      parse={(q) => parseIn(q, o.unitless ? '' : u)} valid={o.valid} onSet={(v) => onSet(v ?? null)} />
  );
  const own = (k: 'bits' | 'codeMin' | 'groupTol' | 'fullScale' | 'rangeLow', o: Parameters<typeof num>[5] = {}) => {
    const label = t(`inl.adc.set.${k}`);
    const v = more[k];
    const shown = (x: number | null) => (x === null ? t(o.auto ? 'inl.set.auto' : 'inl.adc.tile.none') : o.unitless ? text(x) : withU(x));
    return num(k, label, t(`inl.adc.set.${k}Hint`), typeof v === 'number' ? v : null, (x) => set({ [k]: x }, label, shown(x)), o);
  };
  const whole = (lo: number, hi: number) => (v: number) => Number.isInteger(v) && v >= lo && v <= hi;
  const tr = r?.transitions ?? null;
  const gain = tr?.gain;
  const assumed = gain?.kind === 'gain' && gain.from === 'assumed' ? withU(gain.fullScale) : '';
  const ofSine = (next: Partial<NonNullable<AdcMore['sine']>>, label: string, v: number | null) => sine && set({ sine: { ...sine, ...next } }, label, v === null ? '–' : withU(v));
  return (
    <div className={s.stack} data-testid="inl-adc-more">
      {stepped && <Columns st={st} part={part} more={more} set={set} codeLinked={codeLinked} />}
      {own('bits', { auto: more.bits == null && tr ? String(tr.bits) : t('inl.set.auto'), unitless: true, valid: whole(2, 24) })}
      {own('codeMin', { auto: more.codeMin == null && tr ? String(tr.codeMin) : t('inl.set.auto'), unitless: true, valid: whole(-(2 ** 31), 2 ** 31) })}
      {stepped && own('groupTol', { auto: typeof more.groupTol !== 'number' && r?.stepped ? withU(Number(r.stepped.groupTol.toPrecision(3))) : t('inl.set.auto'), valid: (v) => v >= 0 })}
      {!stepped && input && <p className={s.sub}>{t('inl.adc.set.known')}</p>}
      {!stepped && input && <UnitField more={more} set={set} />}
      {!stepped && input === 'sine' && (
        <>
          {num('amplitude', t('inl.adc.set.amplitude'), t('inl.adc.set.amplitudeHint'), sine?.amplitude, (v) => set({ sine: v === null ? null : { centre: null, u: null, ...sine, amplitude: v } }, t('inl.adc.set.amplitude'), v === null ? '–' : withU(v)), { valid: (v) => v >= 1e-12 })}
          {sine && num('sine-u', t('inl.adc.set.u'), t('inl.adc.set.uHint'), sine.u, (v) => ofSine({ u: v }, `${t('inl.adc.set.amplitude')}, ${t('inl.adc.set.u')}`, v), { valid: (v) => v >= 0 })}
          {sine && num('centre', t('inl.adc.set.centre'), t('inl.adc.set.centreHint'), sine.centre, (v) => ofSine({ centre: v }, t('inl.adc.set.centre'), v))}
        </>
      )}
      {!stepped && input === 'ramp' && (
        <>
          <Ramp more={more} set={set} />
          {ramp && num('ramp-u', t('inl.adc.set.u'), t('inl.adc.set.uHint'), ramp.u, (v) => set({ ramp: { ...ramp, u: v } }, `${t('inl.adc.set.known')}, ${t('inl.adc.set.u')}`, v === null ? '–' : withU(v)), { valid: (v) => v >= 0 })}
        </>
      )}
      {typedInput && own('fullScale', assumed ? { auto: assumed, autoText: t('inl.fs.autoIs', { v: assumed }), valid: (v) => v >= 1e-12 } : { valid: (v) => v >= 1e-12 })}
      {typedInput && own('rangeLow')}
      {!stepped && input === 'sine' && <CheckField id="adc-sineFit" label={t('inl.adc.set.sineFit')} hint={t('inl.adc.set.sineFitHint')} checked={!!more.sineFit} onSet={(v) => set({ sineFit: v }, t('inl.adc.set.sineFit'), t(v ? 'inl.adc.set.on' : 'inl.adc.set.off'))} />}
      {stepped && (
        <details className={s.limMore} open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} data-testid="inl-adc-advanced">
          <summary>{t('inl.adc.set.advanced')}</summary>
          <div className={s.stack}>
            <ChoiceField<'mean' | 'half'> id="adc-level" label={t('inl.adc.set.level')} hint={t('inl.adc.set.levelHint')} value={more.level ?? 'mean'} def="mean"
              choices={(['mean', 'half'] as const).map((v) => ({ value: v, label: t(`inl.adc.set.level.${v}`) }))} onSet={(v) => set({ level: v }, t('inl.adc.set.level'), t(`inl.adc.set.level.${v}`))} />
            <CheckField id="adc-correlated" label={t('inl.adc.set.correlated')} hint={t('inl.adc.set.correlatedHint')} checked={more.correlated ?? true} onSet={(v) => set({ correlated: v }, t('inl.adc.set.correlated'), t(v ? 'inl.adc.set.on' : 'inl.adc.set.off'))} />
          </div>
        </details>
      )}
    </div>
  );
}
