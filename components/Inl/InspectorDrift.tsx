/**
 * L12b: the Inspector's Drift model section (lib/inl/drift.ts: the degrees of o(t) and g(t), automatic by
 * cross-validation or typed, the reference time, the run-to-run spread before and after, the models tried); its Linked
 * logs section is InspectorLinks.tsx (K24b). "Combine runs: drift model" is the third choice of the Linearity section's Combine
 * runs. Each change is one undo entry.
 */
import type { DriftResult } from '../../lib/inl/drift';
import { useI18n } from '../../lib/ui/i18n';
import { countText, signed, stampText, voltText as volts } from './format';
import { ChoiceField, Facts, NumField } from './SettingFields';
import { driftOf, type DriftEdit } from './stageEdit';
import { commitStages } from './stageOps';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlSettings.module.css';
import { inUnitOf, unitT } from '../../lib/inl/unitWords';
import { changeWords, spreadWords } from './export/inputs/drift';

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
      <ChoiceField id="drift-runChange" label={t('inl.drift.change.head')} hint={t('inl.drift.change.hint')} value={dr.runChange ?? 'auto'} def="auto"
        choices={(['auto', 'none', 'bits'] as const).map((v) => ({ value: v, label: t(`inl.drift.change.${v}`) }))}
        onSet={(v) => {
          const { runChange: _, ...rest } = dr;
          commitStages(x, t('inl.undo.setTo', { what: t('inl.drift.change.head'), to: t(`inl.drift.change.${v}`) }), { drift: v === 'auto' ? rest : { ...rest, runChange: v } });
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
      {drift?.alias?.note && <p className={s.note} data-testid="inl-drift-alias">{t(drift.alias.note, { v: voltText(drift.alias.hiddenV, 2) })}</p>}
      {sw?.remains && <p className={s.note} data-testid="inl-drift-remains">{t('inl.drift.remains')}{dr.runChange === 'none' ? ` ${t('inl.drift.change.try')}` : ''}</p>}
      {models.length > 0 && (
        <p className={s.note} data-testid="inl-drift-models">
          {t('inl.drift.models', { list: models.map((m) => `o ${m.offsetDegree}, g ${m.gainDegree}${m.runChange ? `, ${t('inl.drift.change.per')}` : ''}: ${voltText(Math.sqrt(m.press / Math.max(1, drift!.records)), 3)}`).join(' · ') })}
          {singular > 0 ? ` ${t('inl.drift.singular', { n: singular })}` : ''}
        </p>
      )}
    </div>
  );
}
