/**
 * The settling part of the Inspector's Steps section (InspectorSteps.tsx): the trims suggested and used, the bands of
 * visit lengths (K10, BL582) and the settling chart (lib/inl/chart/settling.ts, drawn by the plotter's canvas writer).
 * K27a (BL591): "Settling of" chooses what is shown: every visit (or, with visits of two dwells or more, each band of
 * lengths, the one with the most readings first) or one step, a visit's own edges, asked of the core for that visit
 * (`settling` request). The visit starts at the one picked in the Sweep or the tables. It changes only this chart.
 */
import '../../lib/ui/i18nRegister/inlLater3';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { settlingList } from '../../lib/inl/chart/settling';
import { trimsAt } from '../../lib/inl/settlingBands';
import type { SettlingProfile, StepsResult } from '../../lib/inl/types';
import type { SettlingPayload } from '../../lib/inl/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import { clockText, countText, voltText } from './format';
import { chartTheme } from './overviewLanes';
import { settlingWords } from './export/inputs/settling';
import { Facts, Line, NumField, Pick } from './SettingFields';
import { useDsTheme } from './useDsTheme';
import type { InlSession } from './useInlSession';
import type { InlPick } from './warnings';
import s from '../../styles/InlSettings.module.css';

function SettlingChart({ profile, lead, trail, shown }: { profile: SettlingProfile; lead: number; trail: number; shown: string }) {
  const { t } = useI18n();
  const dsTheme = useDsTheme();
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    const draw = () => {
      const w = Math.max(120, Math.floor(el.clientWidth));
      const h = 170;
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      const list = settlingList({ width: w, height: h, profile, usedLead: lead, usedTrail: trail, theme: chartTheme(el), words: settlingWords(t) });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawDisplayList(ctx, list);
      el.dataset.drawn = String(list.items.length);
      el.dataset.width = String(w);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [profile, lead, trail, t, dsTheme]);
  return (
    <div ref={wrap} className={s.chart} data-testid="inl-settling" data-shown={shown} data-lead={lead} data-trail={trail} data-suggested={`${profile.leadTrim},${profile.trailTrim}`}
      data-visits={`${profile.lead.visits},${profile.trail.visits}`} data-first={`${profile.lead.median[0]},${profile.trail.median[0]}`} data-j={profile.J}>
      <canvas ref={canvas} role="img" aria-label={t('inl.steps.chartAria', { lead, trail, sLead: profile.leadTrim, sTrail: profile.trailTrim })} />
    </div>
  );
}

export default function InspectorSettling({ x, log, sr, stepsKey, timed, pick }: { x: InlSession; log: string; sr: StepsResult; stepsKey: string; timed: boolean; pick: InlPick | null }) {
  const { t } = useI18n();
  const r = sr.resolved;
  const vs = sr.visits;
  const bands = r.bands && r.bands.length > 1 ? r.bands : null;
  const dom = bands ? Math.max(0, sr.settlingBands?.indexOf(sr.settling) ?? 0) : 0;
  const [choice, setChoice] = useState<string>('');
  // The visit typed or stepped to; null: the one picked, else the first of the usual length with an edge at both ends.
  const [typed, setTyped] = useState<number | null>(null);
  const picked = pick && pick.log === log && pick.visitMs !== null ? vs.findIndex((v) => v.startMs <= pick.visitMs! && pick.visitMs! <= v.endMs) : -1;
  const pickSeq = pick?.seq ?? 0;
  useEffect(() => setTyped(null), [pickSeq, log]);
  const one = choice === 'step' && vs.length > 0;
  const k = bands && /^\d+$/.test(choice) && Number(choice) < bands.length ? Number(choice) : dom;
  const usual = bands ? bands[dom].medianLen / 2 : 0;
  const first = Math.max(0, vs.findIndex((v, i) => i > 0 && i + 1 < vs.length && v.end - v.start >= usual && Number.isFinite(v.stepIn) && Number.isFinite(vs[i + 1].stepIn)));
  const i = Math.min(vs.length - 1, typed ?? (picked >= 0 ? picked : first));

  // One step's profile from the core (it has the readings); shown while it is the visit and the result asked about.
  const [got, setGot] = useState<{ at: string; p: SettlingPayload['profile'] } | null>(null);
  const at = `${stepsKey} ${i}`;
  useEffect(() => {
    if (!one) return undefined;
    let live = true;
    void x.core()?.then((c) => c.settling(log, stepsKey, i).result).then((p) => live && setGot({ at, p: p.profile }), () => live && setGot({ at, p: null }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [one, at, log]);
  const mine = one && got?.at === at ? got : null;
  const v = vs[i];
  const [lead, trail] = one ? trimsAt(r, v.end - v.start) : bands ? [bands[k].lead, bands[k].trail] : [r.leadTrim, r.trailTrim];
  const profile = one ? mine?.p ?? null : bands ? sr.settlingBands?.[k] ?? sr.settling : sr.settling;
  const bandName = (b: number) => t('inl.steps.band', { len: bands![b].medianLen, n: countText(bands![b].visits) });
  const options: Array<[string, string]> = [...(bands ? bands.map((_, b): [string, string] => [String(b), bandName(b)]) : [['0', t('inl.steps.ofAll', { n: countText(vs.length) })] as [string, string]]), ['step', t('inl.steps.ofStep')]];
  const go = (d: number) => setTyped(Math.min(vs.length - 1, Math.max(0, i + d)));
  return (
    <>
      <Line label={t('inl.steps.of')} htmlFor="inl-settling-of" title={t('inl.steps.ofHint')}>
        <Pick id="inl-settling-of" label={t('inl.steps.of')} value={one ? 'step' : String(bands ? k : 0)} options={options} onChange={setChoice} />
      </Line>
      {one && (
        <>
          <NumField id="settleVisit" label={t('inl.steps.visitNo')} hint={t('inl.steps.visitNoHint', { n: vs.length })} noAuto auto="" value={i + 1} parse={(q) => (/^\s*\d+\s*$/.test(q) ? Number(q) : null)} valid={(n) => n >= 1 && n <= vs.length}
            onSet={(n) => setTyped(n === undefined ? null : n - 1)}
            after={
              <>
                <button type="button" className={s.back} disabled={i <= 0} onClick={() => go(-1)} aria-label={t('inl.steps.visitPrev')} title={t('inl.steps.visitPrev')} data-testid="inl-settling-prev">‹</button>
                <button type="button" className={s.back} disabled={i >= vs.length - 1} onClick={() => go(1)} aria-label={t('inl.steps.visitNext')} title={t('inl.steps.visitNext')} data-testid="inl-settling-next">›</button>
              </>
            } />
          <p className={s.note} data-testid="inl-settling-visit" data-visit={i}>
            {t('inl.steps.visitIs', { from: clockText(v.startMs, timed, false), n: countText(v.end - v.start), step: Number.isFinite(v.stepIn) ? voltText(v.stepIn, 3) : '–' })}
          </p>
        </>
      )}
      {profile && (
        <Facts
          testid="inl-steps-trims"
          rows={[
            [t('inl.steps.suggested'), <span key="s" className={s.mono}>{t('inl.steps.trims', { lead: profile.leadTrim, trail: profile.trailTrim })}{profile.tauReadings !== null ? ` · τ ≈ ${profile.tauReadings.toFixed(2)}` : ''}</span>],
            [t('inl.steps.used'), <span key="u" className={s.mono} data-testid="inl-steps-used">{t('inl.steps.trims', { lead, trail })}</span>],
          ]}
        />
      )}
      {bands && (
        <>
          <Facts
            testid="inl-steps-bands"
            rows={bands.map((b, q): [string, ReactNode, string] => [
              bandName(q),
              <span key={b.from} className={s.mono} data-from={b.from} data-lead={b.lead} data-trail={b.trail}>{t('inl.steps.trims', { lead: b.lead, trail: b.trail })}</span>,
              `band-${b.from}`,
            ])}
          />
          <p className={s.note}>{t('inl.steps.bandsNote')}</p>
        </>
      )}
      {profile ? <SettlingChart profile={profile} lead={lead} trail={trail} shown={one ? `step ${i}` : bands ? `band ${k}` : 'all'} /> : <p className={s.note} data-testid="inl-settling-none">{t(mine ? 'inl.steps.visitShort' : 'inl.set.waiting')}</p>}
    </>
  );
}
