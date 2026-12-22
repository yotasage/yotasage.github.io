/**
 * K27c (BL591): the settling figure's "Settling of" in its settings, as the Analyser's Steps section has it
 * (InspectorSettling.tsx): every visit (or each band of visit lengths) or one step, whose visit is typed by its number
 * in the Visits table or stepped with ‹ ›. The figure keeps the visit's time (lib/inl/export/settlingOf.ts). Every
 * change is one edit of the figure, so undo takes it back.
 */
import '../../../lib/ui/i18nRegister/inlLater3';
import { useEffect, useState } from 'react';
import { allOptions, bandOptions, bandsOf, firstStep, mainBand, settlingOf, stepOptions, type SettlingOptions } from '../../../lib/inl/export/settlingOf';
import type { ExportFigure, OptionValue } from '../../../lib/inl/exportTab/doc';
import { useI18n } from '../../../lib/ui/i18n';
import { clockText, countText, voltText } from '../format';
import type { InlSession } from '../useInlSession';
import { Buttons, ChoiceField, NumField } from './fields';
import { settlingLoad, stepsOf, stepProfile, timeOf } from './inputs/settling';
import s from '../../../styles/InlSettings.module.css';

export default function SettlingFields({ x, fig, onOptions }: { x: InlSession; fig: ExportFigure; onOptions(o: Record<string, OptionValue>): void }) {
  const { t } = useI18n();
  const log = fig.source.id;
  const sr = stepsOf(x, log);
  const opts: SettlingOptions = fig.options;
  // Whether the step shown has a profile is known when the core has answered (the drawing asks for the same one).
  const [, setGot] = useState(0);
  useEffect(() => {
    let live = true;
    void settlingLoad(x, fig).then(() => live && setGot((n) => n + 1), () => {});
    return () => {
      live = false;
    };
  }, [x, fig]);
  if (!sr) return null;
  const time = timeOf(x, log);
  const of = settlingOf(sr, opts, time);
  const bands = bandsOf(sr);
  const vs = sr.visits;
  const value = of.k === 'step' ? 'step' : String(of.k === 'band' ? of.band : mainBand(sr));
  const names: Array<readonly [string, string]> = bands ? bands.map((b, k) => [String(k), t('inl.steps.band', { len: b.medianLen, n: countText(b.visits) })] as const) : [['0', t('inl.steps.ofAll', { n: countText(vs.length) })]];
  const choose = (v: string) => onOptions(v === 'step' ? stepOptions(sr, opts, firstStep(sr), time) : bands && Number(v) !== mainBand(sr) ? bandOptions(sr, opts, Number(v)) : allOptions(opts));
  const go = (i: number) => onOptions(stepOptions(sr, opts, Math.min(vs.length - 1, Math.max(0, i)), time));
  const i = of.k === 'step' ? of.visit : 0;
  const v = vs[i];
  return (
    <>
      <ChoiceField label={t('inl.steps.of')} value={value} options={[...names, ...(vs.length ? [['step', t('inl.steps.ofStep')] as const] : [])]} onChange={choose} testId="inl-xt-f-settling-of" />
      {of.k === 'step' && (
        <>
          <NumField label={t('inl.steps.visitNo')} value={i + 1} min={1} max={vs.length} step={1} onCommit={(n) => n !== null && go(Math.round(n) - 1)} testId="inl-xt-f-visit" />
          <Buttons>
            <button type="button" className={s.back} disabled={i <= 0} onClick={() => go(i - 1)} aria-label={t('inl.steps.visitPrev')} title={t('inl.steps.visitPrev')} data-testid="inl-xt-f-visit-prev">‹</button>
            <button type="button" className={s.back} disabled={i >= vs.length - 1} onClick={() => go(i + 1)} aria-label={t('inl.steps.visitNext')} title={t('inl.steps.visitNext')} data-testid="inl-xt-f-visit-next">›</button>
          </Buttons>
          <p className={s.note} data-testid="inl-xt-f-visit-is" data-visit={i}>
            {stepProfile(sr, i) === null ? t('inl.steps.visitShort') : t('inl.steps.visitIs', { from: clockText(v.startMs, (x.logs?.logs.find((l) => l.id === log)?.startMs ?? null) !== null, false), n: countText(v.end - v.start), step: Number.isFinite(v.stepIn) ? voltText(v.stepIn, 3) : '–' })}
          </p>
        </>
      )}
    </>
  );
}
