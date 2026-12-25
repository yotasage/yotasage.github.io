/**
 * The Inspector's Linked logs section (L12b; its own file since K24b): a reference log as ratio or difference, a code log
 * and an auxiliary log, each with what the core reported. K24b (BL293, BL296): each linked log's clock is typed or fitted
 * (lib/inl/linkClock.ts) with how it was found, its uncertainty, or why there is no fit; the reference's match and largest
 * gap; and logs of whole numbers are marked as they are opened (lib/inl/codeKind.ts): offered as the code log when they
 * fit the log, else left to the visitor. BL825: a reference for every log, which one log can leave (another, or none) and
 * follow again. Each change is one undo entry.
 */
import { codeKind } from '../../lib/inl/codeKind';
import type { LevelsResult } from '../../lib/inl/levelTypes';
import type { LinkClockReport } from '../../lib/inl/linkClock';
import type { AuxResult, ReferenceReport } from '../../lib/inl/reference';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import { inUnitOf, type LevelUnit } from '../../lib/inl/unitWords';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { auxUnitText } from './export/inputs/drift';
import { countText, durationText, signed, voltText as volts } from './format';
import { EVERY, linkedLogs, linksOf, looksLikeCodeLog, NO_LINKS, ownLinks, refChip, withLink, type LinkClock, type LinkKind, type LogLinks, type RefLink } from './links';
import { leftOutText } from './LeftOut';
import { logName } from './LogsPanel';
import { logUnit } from './resultSources';
import { ChoiceField, Facts, NumField } from './SettingFields';
import { Row } from '../Plotter/inspector/Field';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlSettings.module.css';

type FactRow = [string, string, string];

/** BL825: the choice of no reference for a log while one holds for every log. */
const NONE = '-';

const secondsOf = (text: string): number | null => {
  const v = Number(text.trim().replace(',', '.').replace('−', '-').replace(/s\s*$/, ''));
  return Number.isFinite(v) ? v : null;
};
/** An offset in seconds to its uncertainty's second figure (3 decimals at most). */
function offsetText(ms: number, seMs: number): string {
  const d = seMs > 0 ? Math.min(3, Math.max(0, 1 - Math.floor(Math.log10(seMs / 1000)))) : 3;
  return `${signed(ms / 1000, d, true)} s${seMs > 0 ? ` ± ${(seMs / 1000).toFixed(d)} s` : ''}`;
}

/** The fitted clock as a fact, or the reason there is none as a sentence. */
function clockWords(t: TFunc, c: LinkClockReport): { fact: FactRow | null; note: string | null } {
  if (c.method === 'typed') return { fact: null, note: t(`inl.link.noFit.${c.why === 'repeats' || c.why === 'steady' || c.why === 'short' ? c.why : 'nothing'}`) };
  const at = offsetText(c.clock!.offsetMs, c.method === 'pc-clock' ? 0 : c.seMs);
  const rate = c.clock!.ratePpm ? `, ${signed(c.clock!.ratePpm, 0, true)} ppm` : '';
  return { fact: [t('inl.link.fitted'), `${at}${rate}`, 'clock'], note: t(`inl.link.by.${c.method}`, { n: countText(c.matched ?? 0) }) };
}

function ClockFields({ id, clock, report, onSet }: { id: 'reference' | 'codeLog' | 'auxiliary'; clock: LinkClock; report: LinkClockReport | undefined; onSet(next: LinkClock, what: string, to: string): void }) {
  const { t } = useI18n();
  // The reference's offset keeps the id it had before the other two got one.
  const field = id === 'reference' ? 'link-offset' : `link-${id}-offset`;
  const w = clock.fit && report ? clockWords(t, report) : null;
  return (
    <>
      <ChoiceField id={`link-${id}-clock`} label={t('inl.link.clock')} hint={t('inl.link.clockHint')} value={clock.fit ? 'fit' : 'typed'} def="typed"
        choices={(['typed', 'fit'] as const).map((v) => ({ value: v, label: t(`inl.link.clock.${v}`) }))}
        onSet={(v) => onSet({ offsetMs: clock.offsetMs, ...(v === 'fit' ? { fit: true } : {}) }, t('inl.link.clock'), t(`inl.link.clock.${v}`))} />
      <NumField id={field} label={t('inl.link.offset')} hint={t(clock.fit ? 'inl.link.offsetFit' : 'inl.link.offsetHint')} value={clock.offsetMs ? clock.offsetMs / 1000 : undefined} auto="0 s"
        parse={secondsOf} onSet={(v) => onSet({ ...clock, offsetMs: v === undefined ? 0 : Math.round(v * 1000) }, t('inl.link.offset'), `${v ?? 0} s`)} />
      {w?.fact && <Facts testid={`inl-link-${id}-clock-facts`} rows={[w.fact]} />}
      {w?.note && <p className={s.note} data-testid={`inl-link-${id}-clock-note`} data-method={report!.method}>{w.note}</p>}
    </>
  );
}

const refFacts = (t: TFunc, r: ReferenceReport): FactRow[] => [
  [t('inl.link.matched'), countText(r.matched), 'matched'],
  [t('inl.link.refValue'), `${volts(r.medianV, 5)} (${volts(r.minV, 4)} … ${volts(r.maxV, 4)})`, 'refv'],
];

function codeLogFacts(t: TFunc, lv: LevelsResult | null): FactRow[] {
  const c = lv?.codeLog;
  if (!c) return [];
  return [
    [t('inl.link.assigned'), `${countText(c.assigned)} · ${t('inl.link.changed', { n: c.changed })}`, 'assigned'],
    [t('inl.link.conflicts'), String(c.conflicts.length + c.duplicates.length + c.changing.length), 'conflicts'],
    [t('inl.link.uncovered'), String(c.uncovered), 'uncovered'],
  ];
}

const auxFacts = (t: TFunc, a: AuxResult, unit?: LevelUnit): FactRow[] => [
  [t('inl.link.shared'), Number.isFinite(a.slope) ? inUnitOf(unit, `${volts(a.slope, 3)} ± ${volts(a.slopeU, 2)} ${t('inl.link.perUnit', { u: auxUnitText(t, a.unit) })}`) : '–', 'slope'],
  [t('inl.link.uncovered'), String(a.uncovered), 'uncovered'],
];

export function LinksSection({ x, log, levels, reference, aux }: { x: InlSession; log: LogInfo | null; levels: LevelsResult | null; reference: ReferenceReport | null; aux: AuxResult | null }) {
  const { t } = useI18n();
  const e = x.edit;
  const logs = x.logs?.logs ?? [];
  if (!log) return <p className={s.note}>{t('inl.link.noLog')}</p>;
  const ids = new Set(logs.map((l) => l.id));
  const used = linkedLogs(e.links, ids);
  const name = logName(e, log);
  const nameOf = (id: string) => {
    const l = logs.find((q) => q.id === id);
    return l ? logName(e, l) : id;
  };
  const commitTo = (id: string, label: string, next: LogLinks) => x.commit(label, { ...e, links: { ...e.links, [id]: next } });
  const commit = (label: string, next: LogLinks) => commitTo(log.id, label, next);
  const mine = used.get(log.id);
  // BL825: the reference that holds for every log, and its way back (each log keeps the links it has of its own).
  const all = e.links?.[EVERY]?.reference ?? null;
  const dropAll = () => {
    const links = Object.fromEntries(Object.entries(e.links ?? {}).flatMap(([id, { noRef: _n, ...l }]) => (id === EVERY ? [] : [[id, l]])));
    x.commit(t('inl.link.allRemoved'), { ...e, links });
  };
  if (mine?.by === EVERY) {
    return (
      <div className={s.stack} data-testid="inl-insp-links" data-used="reference">
        <p className={s.note}>{t('inl.link.usedAs.all')}</p>
        <Row>
          <button type="button" className={s.back} data-testid="inl-link-unuse" onClick={dropAll}>{t('inl.link.remove')}</button>
        </Row>
      </div>
    );
  }
  if (mine) {
    const byName = nameOf(mine.by);
    const cur = ownLinks(e.links, mine.by);
    return (
      <div className={s.stack} data-testid="inl-insp-links" data-used={mine.kind}>
        <p className={s.note}>{t(`inl.link.usedAs.${mine.kind}`, { name: byName })}</p>
        <Row>
          <button type="button" className={s.back} data-testid="inl-link-unuse"
            onClick={() => commitTo(mine.by, t('inl.link.undoRemove', { what: t(`inl.link.${mine.kind}`), name: byName }), mine.kind === 'reference' ? { ...cur, reference: null } : withLink(cur, mine.kind, null))}>
            {t('inl.link.remove')}
          </button>
        </Row>
      </div>
    );
  }
  const cur = ownLinks(e.links, log.id);
  const others = logs.filter((l) => l.id !== log.id);
  const analysed = (id: string) => x.result?.logs.find((a) => a.log === id) ?? null;
  // K24b (BL296): what each log's readings say as it is opened, and the steps of the log it would be linked to.
  const kindFor = (l: LogInfo, of: LogInfo) => (used.has(l.id) ? null : codeKind(l, of, analysed(of.id)?.steps.value?.edges.length)) ?? (!used.has(l.id) && looksLikeCodeLog(analysed(l.id)?.levels.value) ? 'either' : null);
  const kinds = new Map(others.map((l) => [l.id, kindFor(l, log)]));
  const sure = others.filter((l) => kinds.get(l.id) === 'code-log');
  // This log's own codes: the log they fit.
  const fits = log.codes ? others.filter((l) => !l.codes && !ownLinks(e.links, l.id).codeLog && kindFor(log, l) === 'code-log') : [];
  const mark: Record<'code-log' | 'either', string> = { 'code-log': t('inl.link.codeLike'), either: t('inl.link.codeEither') };
  const choices = (none: string) => [{ value: '', label: none }, ...others.map((l) => {
    const k = kinds.get(l.id);
    return { value: l.id, label: logName(e, l) + (k ? ` ${mark[k]}` : '') };
  })];
  const setLink = (k: Exclude<LinkKind, 'reference'>, v: string) => commit(
    v ? t('inl.undo.setTo', { what: t(`inl.link.${k}`), to: nameOf(v) }) : t('inl.link.undoRemove', { what: t(`inl.link.${k}`), name }),
    withLink(cur, k, v || null));
  const setClock = (k: 'codeClock' | 'auxClock') => (next: LinkClock, what: string, to: string) => {
    const { [k]: _, ...rest } = cur;
    commit(t('inl.undo.setTo', { what, to }), next.fit || next.offsetMs ? { ...rest, [k]: next } : rest);
  };
  // BL825: the reference this log would follow, whether it does, and the logs that have a choice of their own.
  const shared = all && all.log !== log.id && ids.has(all.log) ? all : null;
  const ref = cur.reference ?? (cur.noRef ? null : shared);
  const follows = !!shared && ref === shared;
  const { noRef: _n, ...curRef } = cur;
  const setOwn = (next: RefLink | null, what: string, to: string) => commit(t('inl.undo.setTo', { what, to }), { ...curRef, reference: next });
  const setRef = (next: RefLink, what: string, to: string) => (follows
    ? commitTo(EVERY, t('inl.undo.setTo', { what: what === t('inl.link.reference') ? t('inl.link.all') : what, to }), { ...NO_LINKS, reference: next })
    : setOwn(next, what, to));
  const apart = all ? logs.filter((l) => l.id !== all.log && !used.has(l.id) && linksOf(e.links, l.id).reference !== all) : [];
  const setAll = (v: string) => {
    if (!v) return dropAll();
    // It starts from this log's own settings for the same log; logs with just those follow it from now on.
    const next: RefLink = { ...(cur.reference?.log === v ? cur.reference : all ?? { mode: 'ratio' as const, offsetMs: 0 }), log: v };
    const same = JSON.stringify(next);
    const links = Object.fromEntries(Object.entries(e.links ?? {}).map(([id, l]) => [id, JSON.stringify(l.reference) === same ? { ...l, reference: null } : l]));
    x.commit(t('inl.undo.setTo', { what: t('inl.link.all'), to: nameOf(v) }), { ...e, links: { ...links, [EVERY]: { ...NO_LINKS, reference: next } } });
  };
  const out = x.result?.leftOut?.find((q) => q.log === log.id);
  const { match: _m, ...noMatch } = ref ?? ({} as RefLink);
  const { maxGapS: _g, ...noGap } = ref ?? ({} as RefLink);
  return (
    <div className={s.stack} data-testid="inl-insp-links">
      {fits.map((l) => (
        <div key={l.id}>
          <p className={s.note} data-testid="inl-link-codes-of">{t('inl.link.codesOf', { name: logName(e, l) })}</p>
          <Row>
            <button type="button" className={s.back} data-testid="inl-link-use-for"
              onClick={() => commitTo(l.id, t('inl.undo.setTo', { what: t('inl.link.codeLog'), to: name }), withLink(ownLinks(e.links, l.id), 'codeLog', log.id))}>
              {t('inl.link.useFor', { name: logName(e, l) })}
            </button>
          </Row>
        </div>
      ))}
      {(all || others.length > 1) && (
        <ChoiceField id="link-reference-all" label={t('inl.link.all')} hint={t('inl.link.allHint')} value={all?.log ?? ''} def=""
          choices={[{ value: '', label: t('inl.link.none') }, ...(all && !ids.has(all.log) ? [{ value: all.log, label: t('inl.link.notOpen', { name: all.log.replace(/^log:/, '') }) }] : []), ...logs.map((l) => ({ value: l.id, label: logName(e, l) }))]} onSet={setAll} />
      )}
      {all && apart.length > 0 && <p className={s.note} data-testid="inl-link-apart">{t('inl.link.apart', { names: apart.map((l) => logName(e, l)).join(', ') })}</p>}
      <ChoiceField id="link-reference" label={t('inl.link.reference')} hint={t('inl.link.referenceHint')} value={shared ? cur.reference?.log ?? (cur.noRef ? NONE : '') : ref?.log ?? ''} def=""
        choices={shared ? [{ value: '', label: t('inl.link.asAll', { name: nameOf(shared.log) }) }, { value: NONE, label: t('inl.link.none') }, ...choices('').slice(1)] : choices(t('inl.link.none'))}
        onSet={(v) => {
          const what = t('inl.link.reference');
          if (v === NONE) commit(t('inl.undo.setTo', { what, to: t('inl.link.none') }), { ...cur, reference: null, noRef: true });
          else if (v) setOwn({ ...(ref ?? { mode: 'ratio' as const, offsetMs: 0 }), log: v }, what, refChip(name, nameOf(v), ref?.mode ?? 'ratio'));
          else if (shared) setOwn(null, what, t('inl.link.asAll', { name: nameOf(shared.log) }));
          else commit(t('inl.link.undoRemove', { what, name }), { ...curRef, reference: null });
        }} />
      {ref && (
        <>
          {follows && <p className={s.note} data-testid="inl-link-follows">{t('inl.link.follows')}</p>}
          <ChoiceField id="link-mode" label={t('inl.link.mode')} value={ref.mode} def="ratio"
            choices={[{ value: 'ratio', label: t('inl.link.ratio') }, { value: 'difference', label: t('inl.link.difference') }]}
            onSet={(v) => setRef({ ...ref, mode: v }, t('inl.link.reference'), refChip(name, nameOf(ref.log), v))} />
          <ClockFields id="reference" clock={ref} report={reference?.clock}
            onSet={(c, what, to) => { const { fit: _f, ...rest } = ref; setRef({ ...rest, ...c }, what, to); }} />
          <ChoiceField id="link-match" label={t('inl.link.match')} hint={t('inl.link.matchHint')} value={ref.match ?? 'interpolate'} def="interpolate"
            choices={(['interpolate', 'nearest'] as const).map((v) => ({ value: v, label: t(`inl.link.match.${v}`) }))}
            onSet={(v) => setRef(v === 'nearest' ? { ...ref, match: v } : noMatch, t('inl.link.match'), t(`inl.link.match.${v}`))} />
          <NumField id="link-gap" label={t('inl.link.gap')} hint={t('inl.link.gapHint')} value={ref.maxGapS} auto={reference && ref.maxGapS === undefined ? durationText(reference.maxGapMs) : ''}
            parse={secondsOf} valid={(v) => v > 0}
            onSet={(v) => setRef(v === undefined ? noGap : { ...ref, maxGapS: v }, t('inl.link.gap'), v === undefined ? t('inl.link.gapAuto') : `${v} s`)} />
          <p className={s.note} data-testid="inl-link-chip">{refChip(name, nameOf(ref.log), ref.mode)}</p>
          {reference && <Facts testid="inl-link-ref-facts" rows={refFacts(t, reference)} />}
          {(out || x.error) && <p className={s.note} role="alert" data-testid="inl-link-error">{out ? leftOutText(x, t, out) : x.error}</p>}
        </>
      )}
      <ChoiceField id="link-codeLog" label={t('inl.link.codeLog')} hint={t('inl.link.codeLogHint')} value={cur.codeLog ?? ''} def="" choices={choices(t('inl.link.inferred'))} onSet={(v) => setLink('codeLog', v)} />
      {!cur.codeLog && sure.length > 0 && (
        <Row>
          <button type="button" className={s.back} data-testid="inl-link-codelike" onClick={() => setLink('codeLog', sure[0].id)}>
            {t('inl.link.useCodeLog', { name: logName(e, sure[0]) })}
          </button>
        </Row>
      )}
      {cur.codeLog && <ClockFields id="codeLog" clock={cur.codeClock ?? { offsetMs: 0 }} report={levels?.codeLog?.clock ?? x.adc.logs[log.id]?.payload?.codeClock} onSet={setClock('codeClock')} />}
      {cur.codeLog && <Facts testid="inl-link-code-facts" rows={codeLogFacts(t, levels)} />}
      <ChoiceField id="link-auxiliary" label={t('inl.link.auxiliary')} hint={t('inl.link.auxiliaryHint')} value={cur.auxiliary ?? ''} def="" choices={choices(t('inl.link.none'))} onSet={(v) => setLink('auxiliary', v)} />
      {cur.auxiliary && <ClockFields id="auxiliary" clock={cur.auxClock ?? { offsetMs: 0 }} report={aux?.clock} onSet={setClock('auxClock')} />}
      {cur.auxiliary && aux && <Facts testid="inl-link-aux-facts" rows={auxFacts(t, aux, logUnit(x, log.id))} />}
    </div>
  );
}
