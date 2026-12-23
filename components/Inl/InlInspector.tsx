/**
 * L6a: the Inspector (design.md "Inspector, right", the pattern of components/Plotter/Inspector.tsx with its fixed
 * section order): Data, Test (L11b: InspectorAdc.tsx), Steps, Levels and codes, Pair, Linearity, Advanced, each collapsible. Data shows the selected
 * log (its files, readings, flags, times, the meter). L7a: the stage sections hold every stage setting (its one home,
 * InspectorSteps.tsx and InspectorStages.tsx), with the selected log's automatic values and results beside them.
 * P5b (D52): at the top, while a trace is opened (plotLooks.ts' `openTrace`), the section Trace, its body the part `look`
 * (TraceInspector.tsx).
 * W4b-1 (D61): in the right panel's Inspector tab, drawn in the plotter's InspectorFrame (components/Plotter/inspector/
 * Frame.tsx): a head naming what is opened ("Log · A", "Pair · A − B", "Trace · INL (INL)", else "Analysis") with its
 * colour dot and × back to Analysis (with nothing opened × hides the panel); the target's own sections first (a log:
 * Trace, Data, Test, Links; the pair: Pair, Trace; a chart's trace: Trace), then the analysis-wide ones (Steps, Levels
 * and codes, Linearity, Drift, Advanced), whose open state is kept as before.
 * W4b-2 (D64, BL466): this module is the part `inspector` (inspectorPart.ts), loaded when the Inspector tab first shows;
 * its sections are the plotter's `Section` (components/Plotter/inspector/Field.tsx: `inl-inspector-section-<id>`, its
 * head `inl-inspector-toggle-<id>` with `aria-expanded`), the Trace section among them with no head of its own. A closed
 * section's body is not drawn.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Section as PlSection } from '../Plotter/inspector/Field';
import { listPref, setViewPref, viewPrefs } from '../../lib/inl/memory/prefs';
import { useI18n } from '../../lib/ui/i18n';
import { countText, stampText } from './format';
import { logName, shownPair } from './LogsPanel';
import { pairsOf } from './logLook';
import { logColour } from './logLook';
import { InspectorFrame } from '../Plotter/inspector/Frame';
import { LOOK } from './lookPart';
import { closeTrace, shownTrace, useTraceTarget } from './plotLooks';
import { chartName } from './chartName';
import '../../lib/ui/i18nRegister/inlLater';
import { PartLoading, usePart } from './lazyPart';
import { SETUP } from './inspectorPart';
import type { InlSession } from './useInlSession';
import type { InlPick } from './warnings';
import { shownIntervalS } from '../../lib/inl/timeCorrection';
import TimeFields from './TimeFields';
import s from '../../styles/InlPanels.module.css';
import ins from '../../styles/PlotterInspector.module.css';

export const INSPECTOR_SECTIONS = ['data', 'test', 'links', 'steps', 'levels', 'pair', 'linearity', 'drift', 'advanced'] as const;

const SECTIONS = INSPECTOR_SECTIONS;
type SectionId = (typeof SECTIONS)[number];
// V6d (B-JS): the stage sections (the part `setup`, inspectorPart.ts) load when one is first open (or with the other
// parts while the first files are read).
const EAGER: readonly string[] = ['data'];
/** W4b-1: the sections shown only with their target opened (a log's, the pair's). */
const OWN: readonly string[] = ['data', 'test', 'links', 'pair'];

/** P5b: the section Trace while a trace is opened; its wait in its place until the part `look` is there. */
function TraceSection({ x }: { x: InlSession }) {
  const { t } = useI18n();
  const tg = useTraceTarget();
  const look = usePart(LOOK, !!tg);
  if (!tg) return null;
  const P = look.mod;
  return P ? <P.default key={tg.seq} x={x} target={tg} /> : (
    <div data-testid="inl-trace-inspector" data-trace={tg.id} aria-busy="true">
      <PlSection id="trace" title={t('inl.shell.kindTrace')} testId="inl-inspector" open onToggle={() => {}}>
        <PartLoading name="look" failed={look.failed} />
      </PlSection>
    </div>
  );
}
const OpenCtx = createContext<{ open: readonly string[]; toggle(id: SectionId, on: boolean): void }>({ open: ['data'], toggle: () => {} });

/** A section in the plotter's look, its open state kept (prefs `sections`). */
function Section({ id, title, children }: { id: SectionId; title: string; children: ReactNode }) {
  const c = useContext(OpenCtx);
  const on = c.open.includes(id);
  return (
    <PlSection id={id} title={title} testId="inl-inspector" open={on} onToggle={() => c.toggle(id, !on)}>
      {children}
    </PlSection>
  );
}

/** What the Inspector shows (its head and its first sections): `data-target` on the frame. */
export type InspectorWhat = 'analysis' | 'log' | 'pair' | 'trace';

export default function InlInspector({ x, selected, pick, reveal, pairSeq, sweepKey, onShowLogs, onHide }: { x: InlSession; selected: string | null; /** K27a: the picked visit, for the settling of one step. */ pick: InlPick | null; reveal?: { id: SectionId | null; seq: number }; pairSeq: number | null; /** Overview.tsx' SWEEP_KEY, passed in so this part does not import the overview (B-JS: chunks by who imports a module). */ sweepKey: string; onShowLogs(): void; onHide(): void }) {
  const { t } = useI18n();
  // L10: the open sections kept per browser (lib/inl/memory/prefs.ts).
  const [open, setOpen] = useState<readonly string[]>(['data', 'test']);
  useEffect(() => {
    const kept = listPref(viewPrefs().sections, SECTIONS);
    if (kept) setOpen(kept);
  }, []);
  const ctx = useMemo(() => ({
    open,
    toggle: (id: SectionId, on: boolean) => setOpen((cur) => {
      if (cur.includes(id) === on) return cur;
      const next = on ? [...cur, id] : cur.filter((q) => q !== id);
      setViewPref('sections', next);
      return next;
    }),
  }), [open]);
  // W2 (D58): a press in Logs opens its section (the pair's box: Pair), as if the visitor had opened it.
  const revealSeq = reveal?.seq ?? 0;
  useEffect(() => {
    if (reveal?.id) ctx.toggle(reveal.id, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealSeq]);
  const tg = useTraceTarget();
  const logs = x.logs?.logs ?? [];
  const what: InspectorWhat = !tg ? 'analysis' : tg.key === null && tg.id.startsWith('log:') ? 'log' : tg.seq === pairSeq ? 'pair' : 'trace';
  const log = logs.find((l) => l.id === selected) ?? logs[0] ?? null;
  const first = log ? x.logs?.parts.find((p) => p.id === log.parts[0]) : undefined;
  const la = log ? x.result?.logs.find((a) => a.log === log.id) : undefined;
  // K24c (BL251): the pair whose box was pressed (its A − B trace on the Sweep), else the selected log's, else the first.
  const pairs = pairsOf(x);
  const at = what === 'pair' && tg ? Number(tg.id.split(':')[1] ?? 1) - 1 : Math.max(0, pairs.findIndex((q) => !!log && q.key.split('|').includes(log.id)));
  const pairId = pairs[at]?.id ?? '';
  const sp = shownPair(x, pairId);
  // A pair's linearity is P's and N's own (each run list is the side's); a single log's is its own.
  const lin = la?.linearity.value?.linearity ?? null;
  // The stage sections' part when one of the sections shown for this target is open (W4b-1: a log's Test and Links, the pair's Pair only with them).
  const own: readonly string[] = what === 'log' ? ['test', 'links'] : what === 'pair' ? ['pair'] : [];
  const setup = usePart(SETUP, open.some((id) => !EAGER.includes(id) && (own.includes(id) || !OWN.includes(id))));
  const P = setup.mod;
  const wait = <PartLoading name="setup" failed={setup.failed} />;
  // W4b-1: the head, by what is opened.
  const tgLog = what === 'log' && tg ? logs.findIndex((l) => l.id === tg.id.slice(4)) : -1;
  const head = what === 'log' && tgLog >= 0
    ? { kind: t('inl.shell.kindLog'), name: logName(x.edit, logs[tgLog]), colour: logColour(x.edit, logs[tgLog], tgLog) }
    : what === 'pair'
      ? { kind: t('inl.shell.kindPair'), name: sp ? `${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}` : tg?.name ?? '', colour: shownTrace(sweepKey, tg?.id ?? 'diff')?.colour ?? null }
      : tg
        ? { kind: t('inl.shell.kindTrace'), name: tg.kind === '*' ? tg.name : `${tg.name} (${chartName(t, tg.kind)})`, colour: shownTrace(tg.key, tg.id)?.colour ?? null }
        : { kind: t('inl.shell.analysis'), name: '', colour: null };
  const pairSection = (
    <Section id="pair" title={t('inl.insp.pair')}>
      {P ? <P.PairSection x={x} id={pairId} onShowLogs={onShowLogs} /> : wait}
    </Section>
  );
  return (
    <OpenCtx.Provider value={ctx}>
    <InspectorFrame
      collapsed={false}
      onToggle={tg ? closeTrace : onHide}
      label={t('inl.insp.title')}
      hideLabel={t(tg ? 'inl.shell.backToAnalysis' : 'inl.shell.hideRight')}
      head={head}
      openIcon={null}
      hideIcon={<span aria-hidden="true">×</span>}
      testIds={{ frame: 'inl-inspector', title: 'inl-inspector-title', dot: 'inl-inspector-dot', hide: 'inl-inspector-back' }}
      target={what}
    >
        {what === 'pair' && pairSection}
        <TraceSection x={x} />
        {what === 'log' && (
          <>
        <Section id="data" title={t('inl.insp.data')}>
          {log ? (
            <>
            <dl className={s.facts}>
              {(
                [
                  [t('inl.insp.log'), logName(x.edit, log)],
                  [t('inl.insp.files'), log.parts.map((id) => x.logs?.parts.find((p) => p.id === id)?.fileName ?? id).join(', ')],
                  [t('inl.insp.readings'), countText(log.n)],
                  [t('inl.insp.flagged'), countText(log.flagged)],
                  [t('inl.insp.from'), stampText(log.startMs)],
                  [t('inl.insp.to'), stampText(log.endMs)],
                  ...(first
                    ? [
                        [t('inl.insp.channel'), `${first.channel} [${first.unit}]`],
                        [t('inl.insp.interval'), `${Number(shownIntervalS(first.intervalS, log).toPrecision(7))} s`],
                        ...(first.source.instrument ? [[t('inl.insp.meter'), first.source.instrument]] : []),
                      ]
                    : []),
                ] as Array<[string, string]>
              ).map(([k, v]) => (
                // W4c (BL467): the plotter's info rows, as SettingFields.tsx's Facts.
                <div key={k} className={ins.field}>
                  <dt className={ins.label}>{k}</dt>
                  <dd className={`${ins.readout} ${s.factVal}`}>{v}</dd>
                </div>
              ))}
            </dl>
            <TimeFields x={x} log={log} />
            </>
          ) : (
            <p className={s.muted}>{t('inl.logs.empty')}</p>
          )}
        </Section>
        <Section id="test" title={t('inl.insp.test')}>
          {P ? <P.TestSection x={x} log={log} /> : wait}
        </Section>
        <Section id="links" title={t('inl.insp.links')}>
          {P ? <P.LinksSection x={x} log={log} levels={la?.levels.value ?? null} reference={la?.reference ?? null} aux={la?.linearity.value?.aux ?? null} /> : wait}
        </Section>
          </>
        )}
        <Section id="steps" title={t('inl.insp.steps')}>
          {log && (P ? <P.StepsSection x={x} logId={log.id} sr={la?.steps.value ?? null} stepsKey={la?.steps.key ?? ''} timed={log.startMs !== null} pick={pick} intervalMs={shownIntervalS(first?.intervalS ?? 1, log) * 1000} /> : wait)}
        </Section>
        <Section id="levels" title={t('inl.insp.levels')}>
          {P ? <P.CodesSection x={x} log={log?.id ?? ''} levels={la?.levels.value ?? null} /> : wait}
        </Section>
        <Section id="linearity" title={t('inl.insp.linearity')}>
          {P ? <P.LinearitySection x={x} lin={lin} pair={sp ? pairId : null} pairLin={sp?.pa.linearity.value?.linearity ?? null} /> : wait}
        </Section>
        <Section id="drift" title={t('inl.insp.drift')}>
          {P ? <P.DriftSection x={x} drift={la?.linearity.value?.drift ?? (sp && log && sp.p.id === log.id ? sp.pa.linearity.value?.drift ?? null : null)} /> : wait}
        </Section>
        <Section id="advanced" title={t('inl.insp.advanced')}>
          {P ? <P.AdvancedSection x={x} log={log?.id ?? ''} /> : wait}
        </Section>
    </InspectorFrame>
    </OpenCtx.Provider>
  );
}
