/**
 * L12b: the Inspector's Drift model section (lib/inl/drift.ts: the degrees of o(t) and g(t), automatic by
 * cross-validation or typed, the reference time, the run-to-run spread before and after, the models tried) and its
 * Linked logs section (a reference log as ratio or difference with its clock offset, a code log, an auxiliary log, each
 * with what the core reported). "Combine runs: drift model" is the third choice of the Linearity section's Combine
 * runs. Each change is one undo entry.
 */
import type { DriftResult } from '../../lib/inl/drift';
import type { LevelsResult } from '../../lib/inl/levelTypes';
import type { AuxResult, ReferenceReport } from '../../lib/inl/reference';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { countText, signed, stampText, voltText as volts } from './format';
import { linkedLogs, linksOf, looksLikeCodeLog, refChip, type LogLinks } from './links';
import { logName } from './LogsPanel';
import { ChoiceField, Facts, NumField } from './SettingFields';
import { Row } from '../Plotter/inspector/Field';
import { logUnit } from './resultSources';
import { driftOf, type DriftEdit } from './stageEdit';
import { commitStages } from './stageOps';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlSettings.module.css';
import { inUnitOf, unitT, type LevelUnit } from '../../lib/inl/unitWords';
import { auxUnitText, changeWords, spreadWords } from './export/inputs/drift';

const degOf = (text: string) => (/^\s*\d\s*$/.test(text) ? Number(text) : null);

export function DriftSection({ x, drift }: { x: InlSession; drift: DriftResult | null }) {
  const { t: tv } = useI18n();
  // K24b (BL297): a ratio to a reference reads V/V.
  const u = drift?.linearity.unit;
  const t = unitT(tv, u);
  const voltText = (v: number, d?: number) => inUnitOf(u, volts(v, d));
  const st = x.edit.stages;
  const dr = driftOf(st);
  const set = (next: Partial<DriftEdit>, what: string, to: string) => commitStages(x, t('inl.undo.setTo', { what, to }), { drift: { ...dr, ...next } });
  const sw = drift ? spreadWords(t, drift) : null;
  const change = drift ? changeWords(t, drift) : null;
  const held = drift?.runTerm && drift.runTerm.heldOffset.length + drift.runTerm.heldGain.length > 0;
  const models = drift ? drift.models.filter((m) => !m.singular && Number.isFinite(m.press)).sort((p, q) => p.press - q.press).slice(0, 4) : [];
  const singular = drift ? drift.models.filter((m) => m.singular).length : 0;
  return (
    <div className={s.stack} data-testid="inl-insp-drift">
      <p className={s.note}>{t(dr.use ? 'inl.drift.shownModel' : 'inl.drift.shownPooled')}</p>
      {(['offsetDegree', 'gainDegree'] as const).map((k) => (
        <NumField key={k} id={`drift-${k}`} label={t(`inl.drift.${k}`)} hint={t('inl.drift.degreeHint')} value={dr[k] ?? undefined}
          auto={drift ? String(drift[k]) : ''} parse={degOf} valid={(v) => v >= 0 && v <= 6}
          onSet={(v) => (v === undefined
            ? commitStages(x, t('inl.undo.setAuto', { what: t(`inl.drift.${k}`) }), { drift: { ...dr, [k]: null } })
            : set({ [k]: v }, t(`inl.drift.${k}`), String(v)))} />
      ))}
      <ChoiceField id="drift-runChange" label={t('inl.drift.change.head')} hint={t('inl.drift.change.hint')} value={dr.runChange ?? 'none'} def="none"
        choices={(['none', 'auto', 'bits'] as const).map((v) => ({ value: v, label: t(`inl.drift.change.${v}`) }))}
        onSet={(v) => {
          const { runChange: _, ...rest } = dr;
          commitStages(x, t('inl.undo.setTo', { what: t('inl.drift.change.head'), to: t(`inl.drift.change.${v}`) }), { drift: v === 'none' ? rest : { ...rest, runChange: v } });
        }} />
      {!drift && <p className={s.note}>{t('inl.drift.none')}</p>}
      {drift && (
        <Facts testid="inl-drift-facts" rows={[
          [t('inl.drift.tRef'), stampText(drift.tRefMs), 'tref'],
          [t('inl.drift.oRange'), `${voltText(drift.oRangeV[0], 3)} … ${voltText(drift.oRangeV[1], 3)}`, 'orange'],
          [t('inl.drift.gRange'), `${signed(drift.gRangeV[0] * 1e6, 3)} … ${signed(drift.gRangeV[1] * 1e6, 3)} ${u ? 'µV/V' : 'µV'}`, 'grange'],
          ...(change && !drift.runLeft ? [[t('inl.drift.change.fact'), change, 'change'] as [string, string, string]] : []),
          [t('inl.drift.tau'), `${voltText(drift.tauNoneV, 3)} → ${voltText(drift.tauV, 3)}`, 'tau'],
          [t('inl.drift.spreadHead'), sw!.text, 'spread'],
          [t('inl.drift.records'), countText(drift.records), 'records'],
        ]} />
      )}
      {drift?.runLeft && <p className={s.note} data-testid="inl-drift-left">{change}</p>}
      {held && <p className={s.note} data-testid="inl-drift-held">{t('inl.drift.change.held')}</p>}
      {sw?.remains && <p className={s.note} data-testid="inl-drift-remains">{t('inl.drift.remains')}{!dr.runChange ? ` ${t('inl.drift.change.try')}` : ''}</p>}
      {models.length > 0 && (
        <p className={s.note} data-testid="inl-drift-models">
          {t('inl.drift.models', { list: models.map((m) => `o ${m.offsetDegree}, g ${m.gainDegree}${m.runChange ? `, ${t('inl.drift.change.per')}` : ''}: ${voltText(Math.sqrt(m.press / Math.max(1, drift!.records)), 3)}`).join(' · ') })}
          {singular > 0 ? ` ${t('inl.drift.singular', { n: singular })}` : ''}
        </p>
      )}
    </div>
  );
}

function refFacts(t: TFunc, r: ReferenceReport): Array<[string, string, string]> {
  return [
    [t('inl.link.matched'), countText(r.matched), 'matched'],
    [t('inl.link.refValue'), `${volts(r.medianV, 5)} (${volts(r.minV, 4)} … ${volts(r.maxV, 4)})`, 'refv'],
  ];
}

function codeLogFacts(t: TFunc, lv: LevelsResult | null): Array<[string, string, string]> {
  const c = lv?.codeLog;
  if (!c) return [];
  return [
    [t('inl.link.assigned'), `${countText(c.assigned)} · ${t('inl.link.changed', { n: c.changed })}`, 'assigned'],
    [t('inl.link.conflicts'), String(c.conflicts.length + c.duplicates.length + c.changing.length), 'conflicts'],
    [t('inl.link.uncovered'), String(c.uncovered), 'uncovered'],
  ];
}

function auxFacts(t: TFunc, a: AuxResult, unit?: LevelUnit): Array<[string, string, string]> {
  return [
    [t('inl.link.shared'), Number.isFinite(a.slope) ? inUnitOf(unit, `${volts(a.slope, 3)} ± ${volts(a.slopeU, 2)} ${t('inl.link.perUnit', { u: auxUnitText(t, a.unit) })}`) : '–', 'slope'],
    [t('inl.link.uncovered'), String(a.uncovered), 'uncovered'],
  ];
}

export function LinksSection({ x, log, levels, reference, aux }: { x: InlSession; log: LogInfo | null; levels: LevelsResult | null; reference: ReferenceReport | null; aux: AuxResult | null }) {
  const { t } = useI18n();
  const e = x.edit;
  const logs = x.logs?.logs ?? [];
  if (!log) return <p className={s.note}>{t('inl.link.noLog')}</p>;
  const ids = new Set(logs.map((l) => l.id));
  const used = linkedLogs(e.links, ids);
  const name = logName(e, log);
  const commit = (label: string, next: LogLinks) => x.commit(label, { ...e, links: { ...e.links, [log.id]: next } });
  const mine = used.get(log.id);
  if (mine) {
    const by = logs.find((l) => l.id === mine.by);
    const byName = by ? logName(e, by) : mine.by;
    const cur = linksOf(e.links, mine.by);
    return (
      <div className={s.stack} data-testid="inl-insp-links" data-used={mine.kind}>
        <p className={s.note}>{t(`inl.link.usedAs.${mine.kind}`, { name: byName })}</p>
        <Row>
          <button type="button" className={s.back} data-testid="inl-link-unuse"
            onClick={() => x.commit(t('inl.link.undoRemove', { what: t(`inl.link.${mine.kind}`), name: byName }), { ...e, links: { ...e.links, [mine.by]: { ...cur, [mine.kind]: null } } })}>
            {t('inl.link.remove')}
          </button>
        </Row>
      </div>
    );
  }
  const cur = linksOf(e.links, log.id);
  const others = logs.filter((l) => l.id !== log.id);
  const nameOf = (id: string) => {
    const l = logs.find((q) => q.id === id);
    return l ? logName(e, l) : id;
  };
  const analysed = (id: string) => x.result?.logs.find((a) => a.log === id)?.levels.value ?? null;
  // L11b: a log of whole numbers is detected as an ADC histogram and not analysed as a DAC; its detection says it holds codes.
  const codeLike = others.filter((l) => !used.has(l.id) && (looksLikeCodeLog(analysed(l.id)) || x.adc.logs[l.id]?.payload?.detected.mode === 'adc-histogram'));
  const choices = (none: string) => [{ value: '', label: none }, ...others.map((l) => ({ value: l.id, label: logName(e, l) + (codeLike.includes(l) ? ` ${t('inl.link.codeLike')}` : '') }))];
  const setLink = (k: 'codeLog' | 'auxiliary', v: string) => commit(
    v ? t('inl.undo.setTo', { what: t(`inl.link.${k}`), to: nameOf(v) }) : t('inl.link.undoRemove', { what: t(`inl.link.${k}`), name }),
    { ...cur, [k]: v || null });
  const ref = cur.reference;
  const setRef = (next: LogLinks['reference'], to: string) => commit(next ? t('inl.undo.setTo', { what: t('inl.link.reference'), to }) : t('inl.link.undoRemove', { what: t('inl.link.reference'), name }), { ...cur, reference: next });
  return (
    <div className={s.stack} data-testid="inl-insp-links">
      <ChoiceField id="link-reference" label={t('inl.link.reference')} hint={t('inl.link.referenceHint')} value={ref?.log ?? ''} def=""
        choices={choices(t('inl.link.none'))} onSet={(v) => setRef(v ? { log: v, mode: ref?.mode ?? 'ratio', offsetMs: ref?.offsetMs ?? 0 } : null, v ? refChip(name, nameOf(v), ref?.mode ?? 'ratio') : '')} />
      {ref && (
        <>
          <ChoiceField id="link-mode" label={t('inl.link.mode')} value={ref.mode} def="ratio"
            choices={[{ value: 'ratio', label: t('inl.link.ratio') }, { value: 'difference', label: t('inl.link.difference') }]}
            onSet={(v) => setRef({ ...ref, mode: v }, refChip(name, nameOf(ref.log), v))} />
          <NumField id="link-offset" label={t('inl.link.offset')} hint={t('inl.link.offsetHint')} value={ref.offsetMs ? ref.offsetMs / 1000 : undefined} auto="0 s"
            parse={(text) => { const v = Number(text.replace(',', '.').replace('−', '-').replace(/s\s*$/, '')); return Number.isFinite(v) ? v : null; }}
            onSet={(v) => setRef({ ...ref, offsetMs: v === undefined ? 0 : Math.round(v * 1000) }, `${v ?? 0} s`)} />
          <p className={s.note} data-testid="inl-link-chip">{refChip(name, nameOf(ref.log), ref.mode)}</p>
          {reference && <Facts testid="inl-link-ref-facts" rows={refFacts(t, reference)} />}
          {x.error && <p className={s.note} role="alert" data-testid="inl-link-error">{x.error}</p>}
        </>
      )}
      <ChoiceField id="link-codeLog" label={t('inl.link.codeLog')} hint={t('inl.link.codeLogHint')} value={cur.codeLog ?? ''} def="" choices={choices(t('inl.link.inferred'))} onSet={(v) => setLink('codeLog', v)} />
      {!cur.codeLog && codeLike.length > 0 && (
        <Row>
          <button type="button" className={s.back} data-testid="inl-link-codelike" onClick={() => setLink('codeLog', codeLike[0].id)}>
            {t('inl.link.useCodeLog', { name: logName(e, codeLike[0]) })}
          </button>
        </Row>
      )}
      {cur.codeLog && <Facts testid="inl-link-code-facts" rows={codeLogFacts(t, levels)} />}
      <ChoiceField id="link-auxiliary" label={t('inl.link.auxiliary')} hint={t('inl.link.auxiliaryHint')} value={cur.auxiliary ?? ''} def="" choices={choices(t('inl.link.none'))} onSet={(v) => setLink('auxiliary', v)} />
      {cur.auxiliary && aux && <Facts testid="inl-link-aux-facts" rows={auxFacts(t, aux, logUnit(x, log.id))} />}
    </div>
  );
}
