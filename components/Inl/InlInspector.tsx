/**
 * L6a: the Inspector (design.md "Inspector, right", the pattern of components/Plotter/Inspector.tsx with its fixed
 * section order): Data, Test (L11b: InspectorAdc.tsx), Steps, Levels and codes, Pair, Linearity, Advanced, each collapsible. Data shows the selected
 * log (its files, readings, flags, times, the meter). L7a: the stage sections hold every stage setting (its one home,
 * InspectorSteps.tsx and InspectorStages.tsx), with the selected log's automatic values and results beside them.
 * P5b (D52): at the top, while a trace is opened (plotLooks.ts' `openTrace`), the section Trace, its body the part `look`
 * (TraceInspector.tsx).
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { listPref, setViewPref, viewPrefs } from '../../lib/inl/memory/prefs';
import { useI18n } from '../../lib/ui/i18n';
import { countText, stampText } from './format';
import { logName, shownPair } from './LogsPanel';
import type * as InspectorPartsModule from './InspectorParts';
import { LOOK } from './lookPart';
import { useTraceTarget } from './plotLooks';
import { part, PartLoading, usePart } from './lazyPart';
import TestSection from './InspectorAdc';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlPanels.module.css';

export const INSPECTOR_SECTIONS = ['data', 'test', 'links', 'steps', 'levels', 'pair', 'linearity', 'drift', 'advanced'] as const;

const SECTIONS = INSPECTOR_SECTIONS;
type SectionId = (typeof SECTIONS)[number];
// V6d (B-JS): the stage sections load when one is first open (or with the other parts while the first files are read).
// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const SETUP = part('setup', () => import('./InspectorParts') as Promise<typeof InspectorPartsModule>);
const EAGER: readonly string[] = ['data', 'test'];

/** P5b: the section Trace while a trace is opened; its wait in its place until the part `look` is there. */
function TraceSection({ x }: { x: InlSession }) {
  const tg = useTraceTarget();
  const look = usePart(LOOK, !!tg);
  if (!tg) return null;
  const P = look.mod;
  return P ? <P.default key={tg.seq} x={x} target={tg} /> : (
    <section className={s.inspSection} data-testid="inl-trace-inspector" data-trace={tg.id} aria-busy="true">
      <div className={s.inspBody}><PartLoading name="look" failed={look.failed} /></div>
    </section>
  );
}
const OpenCtx = createContext<{ open: readonly string[]; toggle(id: SectionId, on: boolean): void }>({ open: ['data'], toggle: () => {} });

function Section({ id, title, children }: { id: SectionId; title: string; children: ReactNode }) {
  const c = useContext(OpenCtx);
  return (
    <details className={s.inspSection} open={c.open.includes(id)} onToggle={(e) => c.toggle(id, e.currentTarget.open)} data-section={id}>
      <summary className={s.inspSummary}>{title}</summary>
      <div className={s.inspBody}>{children}</div>
    </details>
  );
}

export default function InlInspector({ x, selected, reveal, onShowLogs }: { x: InlSession; selected: string | null; reveal?: { id: SectionId | null; seq: number }; onShowLogs(): void }) {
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
  const logs = x.logs?.logs ?? [];
  const log = logs.find((l) => l.id === selected) ?? logs[0] ?? null;
  const first = log ? x.logs?.parts.find((p) => p.id === log.parts[0]) : undefined;
  const la = log ? x.result?.logs.find((a) => a.log === log.id) : undefined;
  const sp = shownPair(x);
  // A pair's linearity is P's and N's own (each run list is the side's); a single log's is its own.
  const lin = la?.linearity.value?.linearity ?? null;
  const setup = usePart(SETUP, open.some((id) => !EAGER.includes(id)));
  const P = setup.mod;
  const wait = <PartLoading name="setup" failed={setup.failed} />;
  return (
    <OpenCtx.Provider value={ctx}>
    <aside className={s.panel} data-testid="inl-inspector" aria-label={t('inl.insp.title')}>
      <div className={s.panelHead}>
        <h2 className={s.panelTitle}>{t('inl.insp.title')}</h2>
      </div>
      <div className={s.panelBody} style={{ padding: 0 }}>
        <TraceSection x={x} />
        <Section id="data" title={t('inl.insp.data')}>
          {log ? (
            <dl className={s.facts}>
              <dt>{t('inl.insp.log')}</dt>
              <dd>{logName(x.edit, log)}</dd>
              <dt>{t('inl.insp.files')}</dt>
              <dd className={s.mono}>{log.parts.map((id) => x.logs?.parts.find((p) => p.id === id)?.fileName ?? id).join(', ')}</dd>
              <dt>{t('inl.insp.readings')}</dt>
              <dd className={s.mono}>{countText(log.n)}</dd>
              <dt>{t('inl.insp.flagged')}</dt>
              <dd className={s.mono}>{countText(log.flagged)}</dd>
              <dt>{t('inl.insp.from')}</dt>
              <dd className={s.mono}>{stampText(log.startMs)}</dd>
              <dt>{t('inl.insp.to')}</dt>
              <dd className={s.mono}>{stampText(log.endMs)}</dd>
              {first && (
                <>
                  <dt>{t('inl.insp.channel')}</dt>
                  <dd className={s.mono}>{`${first.channel} [${first.unit}]`}</dd>
                  <dt>{t('inl.insp.interval')}</dt>
                  <dd className={s.mono}>{`${first.intervalS} s`}</dd>
                  {first.source.instrument && (
                    <>
                      <dt>{t('inl.insp.meter')}</dt>
                      <dd>{first.source.instrument}</dd>
                    </>
                  )}
                </>
              )}
            </dl>
          ) : (
            <p className={s.muted}>{t('inl.logs.empty')}</p>
          )}
        </Section>
        <Section id="test" title={t('inl.insp.test')}>
          <TestSection x={x} log={log} />
        </Section>
        <Section id="links" title={t('inl.insp.links')}>
          {P ? <P.LinksSection x={x} log={log} levels={la?.levels.value ?? null} reference={la?.reference ?? null} aux={la?.linearity.value?.aux ?? null} /> : wait}
        </Section>
        <Section id="steps" title={t('inl.insp.steps')}>
          {log && (P ? <P.StepsSection x={x} logId={log.id} sr={la?.steps.value ?? null} intervalMs={(first?.intervalS ?? 1) * 1000} /> : wait)}
        </Section>
        <Section id="levels" title={t('inl.insp.levels')}>
          {P ? <P.CodesSection x={x} levels={la?.levels.value ?? null} /> : wait}
        </Section>
        <Section id="pair" title={t('inl.insp.pair')}>
          {P ? <P.PairSection x={x} onShowLogs={onShowLogs} /> : wait}
        </Section>
        <Section id="linearity" title={t('inl.insp.linearity')}>
          {P ? <P.LinearitySection x={x} lin={lin} paired={!!sp} pairLin={sp?.pa.linearity.value?.linearity ?? null} /> : wait}
        </Section>
        <Section id="drift" title={t('inl.insp.drift')}>
          {P ? <P.DriftSection x={x} drift={la?.linearity.value?.drift ?? (sp && log && sp.p.id === log.id ? sp.pa.linearity.value?.drift ?? null : null)} /> : wait}
        </Section>
        <Section id="advanced" title={t('inl.insp.advanced')}>
          {P ? <P.AdvancedSection x={x} /> : wait}
        </Section>
      </div>
    </aside>
    </OpenCtx.Provider>
  );
}
