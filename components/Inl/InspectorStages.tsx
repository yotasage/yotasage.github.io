/**
 * L7a: the Inspector's sections after Steps (design.md "Inspector"): Levels and codes (D6: voltage or run order, first
 * code, code step, direction, a typed list, gaps filled), Pair (D18: matched in time or pooled separately; the clock is
 * changed in the Logs panel's chip, one home per control; swap), Linearity (D10 line with the ideal line's bits and full
 * scale, D9 combining runs, which runs count, the 95 % interval or the standard uncertainty) and Advanced. Each change
 * is one undo entry; the core reruns only the stages it affects.
 */
import { inUnitOf, unitT } from '../../lib/inl/unitWords';
import '../../lib/ui/i18nRegister/inlLater3';
import { useEffect, useState } from 'react';
import { DEFAULT_LEVEL_SETTINGS } from '../../lib/inl/levelTypes';
import type { ExpectedCodes, LevelSettings, LevelsResult } from '../../lib/inl/levelTypes';
import type { LinearityResult, PairLinearity, PairLinearitySettings } from '../../lib/inl/linearityTypes';
import { DEFAULT_STEP_SETTINGS } from '../../lib/inl/types';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { assumedNote, fsText, reasonText } from './assumedWords';
import { aheadWords, countText, voltText } from './format';
import { leftOutPair } from './LeftOut';
import { logName, shownPair } from './LogsPanel';
import { swapPair } from './pairSwap';
import { CheckField, ChoiceField, Facts, Line, NumField } from './SettingFields';
import { Row } from '../Plotter/inspector/Field';
import { driftOf, type IdealDraft, type LinearityEdit } from './stageEdit';
import LimitFields from './LimitFields';
import ScopeField, { nameOf } from './ScopeField';
import { ownWords } from './ownWords';
import PolyFacts from './InspectorPoly';
import { commitStage, commitStages, idealLsb, parseCodes, parseNumber, stageOf, withKey } from './stageOps';
import { SUGGESTED, type InlSession } from './useInlSession';
import s from '../../styles/InlSettings.module.css';

const intOf = (text: string) => (/^\s*[+−-]?\d+\s*$/.test(text) ? Number(text.replace('−', '-')) : null);
const plain = (v: number) => String(Number(v.toPrecision(9)));

function useLevelSetter(x: InlSession, log: string) {
  const { t } = useI18n();
  const lv = stageOf(x.edit, log, 'levels');
  return <K extends keyof LevelSettings>(k: K, v: LevelSettings[K] | undefined, what: string, to: string) =>
    commitStage(x, t, log, nameOf(x, log), 'levels', v === undefined ? t('inl.undo.setAuto', { what }) : t('inl.undo.setTo', { what, to }), withKey(lv, k, v));
}

/** K10 (BL257, BL240): the typed code count against what the runs show, in words. */
export function expectedText(t: TFunc, e: ExpectedCodes): string {
  if (e.found > e.codes) return t('inl.codes.expMore', { found: e.found, codes: e.codes });
  if (e.found >= e.codes) return t('inl.codes.expAll', { codes: e.codes });
  const out = [t('inl.codes.expShort', { found: e.found, codes: e.codes })];
  if (e.filled) out.push(t('inl.codes.expFilled', { n: e.filled }));
  if (e.end) out.push(t('inl.codes.expEnd', { n: e.end }));
  return out.join(' ');
}

export function CodesSection({ x, log, levels }: { x: InlSession; /** The selected log ('' with none). */ log: string; levels: LevelsResult | null }) {
  const { t } = useI18n();
  const lv = stageOf(x.edit, log, 'levels');
  const set = useLevelSetter(x, log);
  const [codesText, setCodesText] = useState(lv.codes ? lv.codes.join(', ') : '');
  const [badCodes, setBadCodes] = useState(false);
  useEffect(() => setCodesText(lv.codes ? lv.codes.join(', ') : ''), [lv.codes]);
  const n = levels?.levels.length ?? 0;
  const missing = levels?.missing.filter((m) => m.kind === 'gap') ?? [];
  const exp = lv.expectedCodes ? (levels?.expected ?? null) : null;
  const commitCodes = () => {
    const what = t('inl.codes.list');
    if (!codesText.trim()) {
      setBadCodes(false);
      if (lv.codes) set('codes', undefined, what, '');
      return;
    }
    const c = parseCodes(codesText);
    setBadCodes(!c);
    if (c && JSON.stringify(c) !== JSON.stringify(lv.codes)) set('codes', c, what, t('inl.codes.listN', { n: c.length }));
  };
  const align = lv.align ?? 'auto';
  const dir = lv.direction ?? 'up';
  return (
    <div className={s.stack} data-testid="inl-insp-codes">
      <ScopeField x={x} log={log} stage="levels" />
      {levels && (
        <Facts rows={[
          [t('inl.codes.levels'), <span key="l" className={s.mono} data-testid="inl-codes-levels" data-n={n}>{countText(n)}</span>],
          [t('inl.codes.range'), <span key="r" className={s.mono}>{n ? `${levels.levels[0].code} … ${levels.levels[n - 1].code}` : '–'}</span>],
          [t('inl.codes.gaps'), <span key="g" className={s.mono}>{missing.length ? missing.map((m) => `${m.below}→${m.above}`).join(', ') : t('inl.codes.none')}</span>],
        ]} />
      )}
      <ChoiceField id="align" label={t('inl.codes.order')} hint={t('inl.codes.orderHint')} value={align} def="auto"
        choices={[{ value: 'auto', label: t('inl.codes.orderAuto') }, { value: 'value', label: t('inl.codes.orderValue') }, { value: 'position', label: t('inl.codes.orderRun') }]}
        onSet={(v) => set('align', v === 'auto' ? undefined : v, t('inl.codes.order'), v)} />
      <NumField id="firstCode" label={t('inl.codes.first')} value={lv.firstCode} auto={String(DEFAULT_LEVEL_SETTINGS.firstCode)} parse={intOf}
        onSet={(v) => set('firstCode', v, t('inl.codes.first'), String(v))} />
      <NumField id="codeStep" label={t('inl.codes.step')} value={lv.codeStep} auto={String(DEFAULT_LEVEL_SETTINGS.codeStep)} parse={intOf} valid={(v) => v >= 1}
        onSet={(v) => set('codeStep', v, t('inl.codes.step'), String(v))} />
      <ChoiceField id="direction" label={t('inl.codes.direction')} value={dir} def="up"
        choices={[{ value: 'up', label: t('inl.codes.dirUp') }, { value: 'down', label: t('inl.codes.dirDown') }]}
        onSet={(v) => set('direction', v === 'up' ? undefined : v, t('inl.codes.direction'), v === 'up' ? t('inl.codes.dirUp') : t('inl.codes.dirDown'))} />
      <Line label={t('inl.codes.list')} htmlFor="inl-set-codes" data={{ 'data-setting': 'codes' }}
        below={
          <>
            {lv.codes && n > 0 && lv.codes.length !== n && <p className={s.bad}>{t('inl.codes.listMismatch', { typed: lv.codes.length, n })}</p>}
            {badCodes && <p className={s.bad}>{t('inl.set.badValue')}</p>}
          </>
        }>
        <input id="inl-set-codes" className={s.input} data-testid="inl-set-codes" value={codesText} placeholder={t('inl.codes.listPh')} aria-invalid={badCodes || undefined}
          onChange={(e) => setCodesText(e.target.value)} onBlur={commitCodes} onKeyDown={(e) => e.key === 'Enter' && commitCodes()} />
        {lv.codes && <button type="button" className={s.back} onClick={() => set('codes', undefined, t('inl.codes.list'), '')}>{t('inl.set.clear')}</button>}
      </Line>
      <CheckField id="fillGaps" label={t('inl.codes.fill')} hint={t('inl.codes.fillHint')} checked={!!lv.fillGaps}
        onSet={(v) => set('fillGaps', v || undefined, t('inl.codes.fill'), v ? t('inl.set.on') : t('inl.set.off'))} />
      {/* K10 (BL257, BL240): the code count typed, and what the levels stage made of it (`LevelsResult.expected`). */}
      <NumField id="expectedCodes" label={t('inl.codes.count')} hint={t('inl.codes.countHint')} value={lv.expectedCodes ?? undefined}
        auto={n ? String(n) : ''} autoText={n ? t('inl.codes.countAuto', { n }) : undefined} parse={intOf} valid={(v) => v >= 2 && v <= 2 ** 24}
        onSet={(v) => set('expectedCodes', v, t('inl.codes.count'), t('inl.codes.countUndo', { n: v ?? 0 }))} />
      {exp && <p className={s.note} data-testid="inl-codes-expected" data-codes={exp.codes} data-found={exp.found} data-filled={exp.filled} data-end={exp.end}>{expectedText(t, exp)}</p>}
      {/* K10 (BL241): noisy visits that fill a run's hole exactly are used (levelsNoisy.ts). */}
      <CheckField id="useNoisy" label={t('inl.codes.noisy')} hint={t('inl.codes.noisyHint')} checked={!!lv.useNoisy}
        onSet={(v) => set('useNoisy', v || undefined, t('inl.codes.noisy'), v ? t('inl.set.on') : t('inl.set.off'))} />
    </div>
  );
}

export function PairSection({ x, id, onShowLogs }: { x: InlSession; /** The pair's source id. */ id: string; onShowLogs(): void }) {
  const { t } = useI18n();
  const sp = shownPair(x, id);
  const candidate = id === SUGGESTED;
  if (!sp) return <p className={s.note} data-testid="inl-insp-pair-none">{leftOutPair(x, t, id)?.text ?? t('inl.pairs.none')}</p>;
  const { pa, p, n } = sp;
  const pr = pa.pair.value!;
  const lin = x.edit.stages.linearity;
  const diff = lin.differential ?? 'matched';
  const pName = logName(x.edit, p);
  const nName = logName(x.edit, n);
  return (
    <div className={s.stack} data-testid="inl-insp-pair" data-id={id}>
      <p className={s.note}>{candidate ? t('inl.pairs.candidate', { p: pName, n: nName }) : t('inl.pairs.accepted', { p: pName, n: nName })}</p>
      <ChoiceField id="differential" label={t('inl.pairs.diff')} hint={t('inl.pairs.diffHint')} value={diff} def="matched"
        choices={[{ value: 'matched', label: t('inl.pairs.matched') }, { value: 'pooled', label: t('inl.pairs.pooled') }]}
        onSet={(v) => commitStages(x, t('inl.undo.setTo', { what: t('inl.pairs.diff'), to: v === 'matched' ? t('inl.pairs.matched') : t('inl.pairs.pooled') }), { linearity: withKey(lin, 'differential', v === 'matched' ? undefined : v) })} />
      <div className={s.clockRow}>
        <span className={s.mono} data-testid="inl-insp-clock">{aheadWords(t, pName, nName, -pr.clock.offsetMs)}</span>
        <button type="button" className={s.back} data-testid="inl-insp-clock-edit" onClick={onShowLogs}>{t('inl.pairs.clockEdit')}</button>
      </div>
      {!candidate && (
        <Row>
          <button type="button" className={s.back} data-testid="inl-insp-swap" onClick={() => swapPair(x, t, p, n)}>{t('inl.pairs.swap', { p: nName, n: pName })}</button>
        </Row>
      )}
    </div>
  );
}

type NDraft = NonNullable<IdealDraft['n']>;
const NO_N: NDraft = { bits: null, fullScaleV: null, zeroV: null, divisor: null };

/**
 * K10 (BL299): a pair's N side's own ideal values (in N's codes), each empty one the shared value above. A tick shows
 * the fields (an object of nulls in the draft); unticked, N's own values go (one undo entry each way).
 */
function NFields({ x, pairLin }: { x: InlSession; pairLin: PairLinearity | null }) {
  const { t } = useI18n();
  const id = x.edit.stages.ideal;
  const n = id.n ?? null;
  const setN = (next: NDraft | null, what: string, to: string) => {
    const { n: _drop, ...rest } = id;
    commitStages(x, t('inl.undo.setTo', { what, to }), { ideal: next ? { ...rest, n: next } : rest });
  };
  // What N uses with nothing of its own typed: the shared typed value, else N's own guess from its levels.
  const nAuto = pairLin?.n.idealUsed?.auto ?? null;
  const shared = (k: 'bits' | 'fullScaleV' | 'zeroV'): string | null => {
    const v = id[k] ?? nAuto?.[k] ?? null;
    return v === null ? null : k === 'bits' ? String(v) : plain(v);
  };
  const autoOf = (k: 'bits' | 'fullScaleV' | 'zeroV') => {
    const v = shared(k);
    return v === null ? { auto: '', noAuto: true } : { auto: v, autoText: t('inl.lin.nUses', { v }) };
  };
  return (
    <>
      <CheckField id="nOwn" label={t('inl.lin.nOwn')} hint={t('inl.lin.nOwnHint')} checked={!!n} onSet={(v) => setN(v ? NO_N : null, t('inl.lin.nOwn'), v ? t('inl.set.on') : t('inl.set.off'))} />
      {n && (
        <>
          <div className={s.pairRow}>
            <NumField id="nBits" label={t('inl.lin.nBits')} hint={t('inl.lin.nOwnHint')} value={n.bits ?? undefined} {...autoOf('bits')} parse={intOf} valid={(v) => v >= 1 && v <= 32}
              onSet={(v) => setN({ ...n, bits: v ?? null }, t('inl.lin.nBits'), v === undefined ? '–' : String(v))} />
            <NumField id="nFullScale" label={t('inl.lin.nFs')} hint={t('inl.lin.fsHint')} value={n.fullScaleV ?? undefined} {...autoOf('fullScaleV')} show={plain} parse={parseNumber} valid={(v) => v !== 0}
              onSet={(v) => setN({ ...n, fullScaleV: v ?? null }, t('inl.lin.nFs'), v === undefined ? '–' : plain(v))} />
          </div>
          <div className={s.pairRow}>
            <NumField id="nZero" label={t('inl.lin.nZero')} hint={t('inl.lin.zeroHint')} value={n.zeroV ?? undefined} {...autoOf('zeroV')} show={plain} parse={parseNumber}
              onSet={(v) => setN({ ...n, zeroV: v ?? null }, t('inl.lin.nZero'), v === undefined ? '–' : plain(v))} />
            <ChoiceField id="nDivisor" label={t('inl.lin.nDivisor')} hint={t('inl.lin.divisorHint')} value={n.divisor ?? 'shared'} def="shared"
              choices={[{ value: 'shared', label: t('inl.lin.nShared') }, { value: 'codes', label: '2ⁿ' }, { value: 'codes-1', label: '2ⁿ − 1' }]}
              onSet={(v) => setN({ ...n, divisor: v === 'shared' ? null : v }, t('inl.lin.nDivisor'), v === 'shared' ? t('inl.lin.nShared') : v === 'codes' ? '2ⁿ' : '2ⁿ − 1')} />
          </div>
        </>
      )}
    </>
  );
}

export function LinearitySection({ x, lin, pair, pairLin = null }: { x: InlSession; lin: LinearityResult | null; /** The pair shown with the log, by its source id. */ pair: string | null; pairLin?: PairLinearity | null }) {
  const paired = pair !== null;
  const { t: tv } = useI18n();
  // K24b (BL297): the ideal line of a ratio to a reference is typed as one.
  const t = unitT(tv, lin?.unit);
  const st = x.edit.stages;
  const le = st.linearity;
  const id = st.ideal;
  const setLin = <K extends keyof LinearityEdit>(k: K, v: LinearityEdit[K] | undefined, what: string, to: string) =>
    commitStages(x, v === undefined ? t('inl.undo.setAuto', { what }) : t('inl.undo.setTo', { what, to }), { linearity: withKey(le, k, v) });
  const setIdeal = <K extends keyof IdealDraft>(k: K, v: IdealDraft[K], what: string) =>
    commitStages(x, t('inl.undo.setTo', { what, to: v === null ? '–' : String(v) }), { ideal: { ...id, [k]: v } });
  const line = le.line ?? 'terminal';
  // L13c (D25): the line in use (typed values in place of the assumed ones) and the automatic values the data give.
  const sides = lin?.idealUsed ?? null;
  const diff = pairLin?.diffIdealUsed ?? null;
  const none = !!id.none;
  // K10 (BL258): the differential's line from the sides' (typed or assumed), offered to fill P − N's fields.
  const sug = paired && !none ? (pairLin?.diffIdealSuggested?.spec ?? null) : null;
  const sugSame = !!sug && id.diffFullScaleV === sug.fullScaleV && id.diffZeroV === sug.zeroV;
  const auto = sides?.auto ?? null;
  const dAuto = diff?.auto ?? null;
  const why = auto ? reasonText(t, auto) : '';
  const autoField = (v: string | null) => (v === null ? { auto: '', noAuto: true } : { auto: inUnitOf(lin?.unit, v), autoText: t('inl.fs.autoIs', { v }) });
  const runsMode = le.runs === undefined ? 'dominant' : Array.isArray(le.runs) ? 'list' : le.runs;
  const runs = lin?.runs ?? [];
  const chosen = Array.isArray(le.runs) ? le.runs : runs.filter((r) => r.included).map((r) => r.run);
  const lineName = (k: string) => t(`inl.line.${k}`);
  return (
    <div className={s.stack} data-testid="inl-insp-linearity">
      <ChoiceField id="line" label={t('inl.lin.line')} hint={t('inl.lin.lineHint')} value={line} def="terminal"
        choices={(['terminal', 'best', 'ideal'] as const).map((k) => ({ value: k, label: lineName(k) }))}
        onSet={(v) => setLin('line', v === 'terminal' ? undefined : v, t('inl.lin.line'), lineName(v))} />
      {line === 'ideal' && !sides && <p className={s.warn} data-testid="inl-ideal-note">{t('inl.lin.idealNote')}</p>}
      {/* K10 (BL400): the ideal line left out (the core's `assume: false`); the typed values are kept for its return. */}
      <ChoiceField id="idealUse" label={t('inl.lin.ideal')} hint={t('inl.lin.idealHint')} value={none ? 'none' : 'auto'} def="auto"
        choices={[{ value: 'auto', label: t('inl.lin.idealAuto') }, { value: 'none', label: t('inl.lin.idealNone') }]}
        onSet={(v) => {
          const { none: _drop, ...rest } = id;
          commitStages(x, t('inl.undo.setTo', { what: t('inl.lin.ideal'), to: v === 'none' ? t('inl.lin.idealNone') : t('inl.lin.idealAuto') }), { ideal: v === 'none' ? { ...rest, none: true } : rest });
        }} />
      {none ? <p className={s.note} data-testid="inl-ideal-none">{t('inl.lin.noneNote')}</p> : (<>
      <div className={s.pairRow}>
        <NumField id="bits" label={t('inl.lin.bits')} hint={why} value={id.bits ?? undefined} {...autoField(auto ? String(auto.bits) : null)} parse={intOf} valid={(v) => v >= 1 && v <= 32}
          onSet={(v) => setIdeal('bits', v ?? null, t('inl.lin.bits'))} />
        <NumField id="fullScale" label={t('inl.lin.fs')} hint={`${t('inl.lin.fsHint')} ${why}`.trim()} value={id.fullScaleV ?? undefined} {...autoField(auto ? plain(auto.fullScaleV) : null)} show={plain} parse={parseNumber} valid={(v) => v !== 0}
          onSet={(v) => setIdeal('fullScaleV', v ?? null, t('inl.lin.fs'))} />
      </div>
      <div className={s.pairRow}>
        <NumField id="zero" label={t('inl.lin.zero')} hint={`${t('inl.lin.zeroHint')} ${why}`.trim()} value={id.zeroV ?? undefined} {...autoField(auto ? plain(auto.zeroV) : null)} show={plain} parse={parseNumber}
          onSet={(v) => setIdeal('zeroV', v ?? null, t('inl.lin.zero'))} />
        <ChoiceField id="divisor" label={t('inl.lin.divisor')} hint={t('inl.lin.divisorHint')} value={id.divisor} def="codes"
          choices={[{ value: 'codes', label: '2ⁿ' }, { value: 'codes-1', label: '2ⁿ − 1' }]}
          onSet={(v) => setIdeal('divisor', v, t('inl.lin.divisor'))} />
      </div>
      {paired && (
        <div className={s.pairRow}>
          <NumField id="diffFullScale" label={t('inl.lin.diffFs')} hint={`${t('inl.lin.diffFsHint')} ${dAuto ? reasonText(t, dAuto) : ''}`.trim()} value={id.diffFullScaleV ?? undefined} {...autoField(dAuto ? plain(dAuto.fullScaleV) : null)} show={plain} parse={parseNumber} valid={(v) => v !== 0}
            onSet={(v) => setIdeal('diffFullScaleV', v ?? null, t('inl.lin.diffFs'))} />
          <NumField id="diffZero" label={t('inl.lin.diffZero')} hint={dAuto ? reasonText(t, dAuto) : undefined} value={id.diffZeroV ?? undefined} {...autoField(dAuto ? plain(dAuto.zeroV) : null)} show={plain} parse={parseNumber}
            onSet={(v) => setIdeal('diffZeroV', v ?? null, t('inl.lin.diffZero'))} />
        </div>
      )}
      {sug && (
        <Row>
          <button type="button" className={s.back} data-testid="inl-ideal-use-sides" disabled={sugSame} data-fs={String(sug.fullScaleV)} data-zero={String(sug.zeroV)}
            title={t('inl.lin.useSidesHint', { fs: fsText(sug.fullScaleV), zero: voltText(sug.zeroV, 7) })}
            onClick={() => commitStages(x, t('inl.lin.undoSides'), { ideal: { ...id, diffFullScaleV: sug.fullScaleV, diffZeroV: sug.zeroV } })}>{t('inl.lin.useSides')}</button>
        </Row>
      )}
      {paired && <NFields x={x} pairLin={pairLin} />}
      {sides && <p className={s.note} data-testid="inl-ideal-lsb" data-fs={String(sides.spec.fullScaleV)} data-bits={String(sides.spec.bits)} data-zero={String(sides.spec.zeroV)}>
        {t('inl.lin.idealLsb', { lsb: voltText(idealLsb(sides.spec), 4), diff: diff ? t('inl.lin.idealDiff') : '' })}{diff ? inUnitOf(lin?.unit, ` ${fsText(diff.spec.fullScaleV)}, ${voltText(idealLsb(diff.spec), 4)}.`) : ''}
      </p>}
      {assumedNote(t, sides) && <p className={s.note} data-testid="inl-ideal-assumed">{`${assumedNote(t, sides)} ${t('inl.fs.override')}`}</p>}
      {paired && assumedNote(t, diff, true) && <p className={s.note} data-testid="inl-ideal-assumed-diff" data-fs={String(diff!.spec.fullScaleV)} data-zero={String(diff!.spec.zeroV)}>{assumedNote(t, diff, true)}</p>}
      </>)}

      {/* L12b: the joint drift model as a third way of combining runs (D9); its degrees are in the Drift model section. */}
      <ChoiceField id="combine" label={t('inl.lin.combine')} hint={t('inl.lin.combineHint')} value={driftOf(st).use ? 'drift' : le.combine ?? 'pooled'} def="pooled"
        choices={[{ value: 'pooled', label: t('inl.lin.pooled') }, { value: 'normalised', label: t('inl.lin.normalised') }, { value: 'drift', label: t('inl.drift.combine') }]}
        onSet={(v) => commitStages(x, v === 'pooled' ? t('inl.undo.setAuto', { what: t('inl.lin.combine') }) : t('inl.undo.setTo', { what: t('inl.lin.combine'), to: v === 'drift' ? t('inl.drift.combine') : t('inl.lin.normalised') }),
          { linearity: withKey(le, 'combine', v === 'normalised' ? 'normalised' : undefined), drift: { ...driftOf(st), use: v === 'drift' } })} />
      <ChoiceField id="runs" label={t('inl.lin.runs')} hint={t('inl.lin.runsHint')} value={runsMode} def="dominant"
        choices={[{ value: 'dominant', label: t('inl.lin.runsLong') }, { value: 'all', label: t('inl.lin.runsAll') }, { value: 'list', label: t('inl.lin.runsList') }]}
        onSet={(v) => setLin('runs', v === 'dominant' ? undefined : v === 'all' ? 'all' : chosen, t('inl.lin.runs'), v === 'list' ? chosen.map((r) => r + 1).join(', ') : t(v === 'all' ? 'inl.lin.runsAll' : 'inl.lin.runsLong'))} />
      {runsMode === 'list' && (
        <div className={s.runList} data-testid="inl-runs-list">
          {runs.map((r) => (
            <label key={r.run} className={s.check}>
              <input type="checkbox" checked={chosen.includes(r.run)}
                onChange={(e) => {
                  const next = e.target.checked ? [...chosen, r.run].sort((a, b) => a - b) : chosen.filter((k) => k !== r.run);
                  if (next.length) setLin('runs', next, t('inl.lin.runs'), next.map((k) => k + 1).join(', '));
                }} />
              <span>{t('inl.lin.run', { k: r.run + 1, kind: r.full ? t('inl.lin.full') : t('inl.lin.partial'), cls: r.dwellClass + 1, codes: r.table.levels.length })}</span>
            </label>
          ))}
        </div>
      )}
      <ChoiceField id="interval" label={t('inl.lin.bars')} hint={t('inl.lin.barsHint')} value={st.interval} def="95"
        choices={[{ value: '95', label: t('inl.lin.bars95') }, { value: 'u', label: t('inl.lin.barsU') }]}
        onSet={(v) => commitStages(x, t('inl.undo.setTo', { what: t('inl.lin.bars'), to: v === '95' ? t('inl.lin.bars95') : t('inl.lin.barsU') }), { interval: v })} />
      {/* K15 (BL273): the limits in their unit, per code range or a curve, and the check (LimitFields.tsx). */}
      <LimitFields x={x} />
      {/* K26b (BL892): the weighted polynomial's order, χ², F and AICc per order (InspectorPoly.tsx). */}
      <PolyFacts x={x} lin={lin} pair={pair} />
      {lin && <p className={s.note}>{t('inl.lin.narrow')}</p>}
    </div>
  );
}

export function AdvancedSection({ x, log }: { x: InlSession; log: string }) {
  const { t } = useI18n();
  const st = x.edit.stages;
  const set = useLevelSetter(x, log);
  // K24c (BL256): the steps' and levels' own settings where the selected log has them.
  const steps = stageOf(x.edit, log, 'steps');
  const lv = stageOf(x.edit, log, 'levels');
  const mine = x.edit.own?.[log];
  const num = (v: number) => String(Number(v.toPrecision(6)));
  const le = st.linearity;
  const gap = steps.gapFactor;
  const weights = le.weights ?? 'readings';
  const thr = typeof lv.threshold === 'number' ? lv.threshold : undefined;
  return (
    <div className={s.stack} data-testid="inl-insp-advanced">
      {mine && <p className={s.note} data-testid="inl-own-advanced">{t('inl.own.advanced', { log: nameOf(x, log), what: ownWords(t, mine) })}</p>}
      <NumField id="gap" label={t('inl.adv.gap')} hint={t('inl.adv.gapHint')} value={gap} auto={String(DEFAULT_STEP_SETTINGS.gapFactor)} show={num} parse={parseNumber} valid={(v) => v >= 1}
        onSet={(v) => commitStage(x, t, log, nameOf(x, log), 'steps', v === undefined ? t('inl.undo.setAuto', { what: t('inl.adv.gap') }) : t('inl.undo.setTo', { what: t('inl.adv.gap'), to: String(v) }), withKey(steps, 'gapFactor', v))} />
      <NumField id="threshold" label={t('inl.adv.threshold')} hint={t('inl.adv.thresholdHint')} value={thr} auto={t('inl.adv.naturalBreak')} show={(v) => voltText(v, 6)} parse={parseNumber} valid={(v) => v >= 0}
        onSet={(v) => set('threshold', v, t('inl.adv.threshold'), v === undefined ? '' : voltText(v, 4))} />
      <NumField id="dwellFactor" label={t('inl.adv.dwell')} hint={t('inl.adv.dwellHint')} value={lv.dwellFactor} auto={String(DEFAULT_LEVEL_SETTINGS.dwellFactor)} show={num} parse={parseNumber} valid={(v) => v >= 1 && v <= 1000}
        onSet={(v) => set('dwellFactor', v, t('inl.adv.dwell'), String(v))} />
      <CheckField id="allClasses" label={t('inl.adv.allClasses')} hint={t('inl.adv.allClassesHint')} checked={!!lv.allClasses}
        onSet={(v) => set('allClasses', v || undefined, t('inl.adv.allClasses'), v ? t('inl.set.on') : t('inl.set.off'))} />
      <ChoiceField id="weights" label={t('inl.adv.weights')} hint={t('inl.adv.weightsHint')} value={weights} def="readings"
        choices={[{ value: 'readings', label: t('inl.adv.byReadings') }, { value: 'visits', label: t('inl.adv.byVisits') }]}
        onSet={(v) => commitStages(x, t('inl.undo.setTo', { what: t('inl.adv.weights'), to: v }), { linearity: withKey(le, 'weights', (v === 'readings' ? undefined : v) as PairLinearitySettings['weights'] | undefined) })} />
    </div>
  );
}
