/**
 * L8a: the summary tiles (design.md: the summary strip; tiles state facts, never a judgement), in place of L6a's
 * readout. Per source (the pair's differential first, then each log): LSB on the chosen line, the line at code 0, the
 * offset and gain errors against a typed ideal line, max |DNL| and max |INL| with their code and bar (95 % interval
 * or u by L7a's setting, k and the degrees of freedom in the tooltip), RMS DNL, monotonic, runs used, readings used,
 * levels, the common mode for a pair, and the picked code's row. While an analysis runs, the tiles from before are
 * dimmed with a note. Each tile is a `dt`/`dd` pair with `data-k` (and `data-value`, `data-code` for the extremes).
 */
import type { Extreme, LinearityTable } from '../../lib/inl/linearityTypes';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { reasonText, tableAssumed } from './assumedWords';
import { countText, signed, voltText } from './format';
import { resultSources, type ResultSource } from './resultSources';
import { dfOfK, limitsOf } from './stageEdit';
import { checkLimits, type Limits } from '../../lib/inl/noise';
import type { InlSession } from './useInlSession';
import TermLink from './TermLink';
import { tileTopic, type TheoryTopic } from './theoryTopics';
import s from '../../styles/InlPanels.module.css';
import rs from '../../styles/InlResults.module.css';

type Tile = { k: string; label: string; value: string; sub?: string; title?: string; data?: Record<string, string> };

/** The value with its bar: the 95 % interval k·u (default) or the standard uncertainty u. */
function extremeText(e: Extreme, interval: '95' | 'u'): string {
  return `${signed(e.value, 3)} ± ${(interval === '95' ? e.k * e.u : e.u).toFixed(3)} LSB`;
}

/** The bar's tooltip: what it is, its coverage factor and degrees of freedom (notes-CPE.md: another run narrows it). */
export function barTitle(t: TFunc, k: number, u: number, interval: '95' | 'u'): string {
  const df = dfOfK(k);
  const dfText = Number.isFinite(df) ? df.toFixed(df < 10 ? 1 : 0) : '∞';
  return t(interval === '95' ? 'inl.sum.bar95' : 'inl.sum.barU', { k: k.toFixed(2), df: dfText, u: u.toFixed(4) });
}

export function summaryTiles(t: TFunc, src: ResultSource, interval: '95' | 'u', pick: number | null, limits: Limits): Tile[] {
  const table: LinearityTable = src.table;
  const line = table.chosen;
  const out: Tile[] = [{ k: 'lsb', label: t('inl.sum.lsb', { line: line ? t(`inl.line.${line.kind}`) : '' }), value: line ? voltText(line.lsb) : '–' }];
  if (line) out.push({ k: 'zero', label: t('inl.res.zero'), value: voltText(line.offsetV) });
  const ie = table.idealErrors;
  if (ie) {
    // L13c (D25): against a line assumed from the data the tiles say so, with the reason in the tooltip.
    const assumed = tableAssumed(table);
    const used = src.pairLin && src.id === 'pair' ? src.pairLin.diffIdealUsed : src.lin?.idealUsed;
    const tag = assumed ? ` ${t('inl.fs.tag')}` : '';
    const title = assumed && used?.guess ? reasonText(t, used.guess) : undefined;
    const data = assumed ? { assumed: 'true' } : undefined;
    out.push({ k: 'offset', label: `${t('inl.sum.offset', { c: ie.atCode })}${tag}`, value: `${signed(ie.offsetLsb, 3)} LSB`, sub: `${signed(ie.offsetPctFs, 3)} % FS`, title, data });
    out.push({ k: 'gain', label: `${t('inl.sum.gain')}${tag}`, value: `${signed(ie.gainLsb, 3)} LSB`, sub: `${signed(ie.gainPctFs, 3)} % FS`, title, data: data && { ...data, value: String(ie.gainLsb) } });
  }
  for (const [k, e, dnl] of [['dnl', line?.maxDnl ?? null, true], ['inl', line?.maxInl ?? null, false]] as const) {
    out.push(e
      ? { k, label: t(dnl ? 'inl.sum.maxDnl' : 'inl.sum.maxInl'), value: extremeText(e, interval), sub: dnl ? t('inl.sum.atStep', { a: e.prevCode, b: e.code }) : t('inl.sum.atCode', { c: e.code }), title: barTitle(t, e.k, e.u, interval), data: { value: String(e.value), code: String(e.code), prev: String(e.prevCode) } }
      : { k, label: t(dnl ? 'inl.sum.maxDnl' : 'inl.sum.maxInl'), value: '–' });
  }
  if (line) out.push({ k: 'rms', label: t('inl.res.rms'), value: `${line.rmsDnl.toFixed(4)} LSB` });
  // L13b: effective and noise-free resolution from one reading's σ over the measured span (lib/inl/arch.ts).
  const res = src.arch?.resolution;
  if (res && Number.isFinite(res.bits)) {
    out.push({
      k: 'resolution', label: t('inl.arch.res'), value: t('inl.arch.resValue', { b: res.bits.toFixed(1) }), sub: t('inl.arch.resSub', { nf: res.noiseFreeBits.toFixed(1) }),
      title: t('inl.arch.resTitle', { span: voltText(res.spanV, 4), s: voltText(res.sigmaV, 3) }), data: { value: String(res.bits), 'noise-free': String(res.noiseFreeBits) },
    });
  }
  // L8c (F26): the typed limits, each code's whole 95 % interval inside them.
  const chk = checkLimits(table, limits);
  if (chk) {
    const what = [limits.inl !== null ? `INL ± ${limits.inl}` : '', limits.dnl !== null ? `DNL ± ${limits.dnl}` : ''].filter(Boolean).join(', ');
    const shown = chk.failCodes.slice(0, 6).join(', ') + (chk.failCodes.length > 6 ? ', …' : '');
    out.push({
      k: 'limits', label: t('inl.lim.tile', { what }), value: chk.failCodes.length ? t('inl.lim.fail', { n: chk.failCodes.length }) : t('inl.lim.pass'),
      sub: chk.failCodes.length ? t('inl.lim.failAt', { codes: shown, i: chk.inlFails, d: chk.dnlFails }) : t('inl.lim.allIn', { n: chk.checked }), title: t('inl.lim.title'),
      data: { state: chk.failCodes.length ? 'fail' : 'pass', fails: chk.failCodes.join(','), 'inl-fails': String(chk.inlFails), 'dnl-fails': String(chk.dnlFails) },
    });
  }
  const mono = table.monotonic === 'non-monotonic' ? t('inl.sum.nonMono', { codes: table.nonMonotonicAt.join(', ') }) : t(table.monotonic === 'monotonic' ? 'inl.sum.mono' : 'inl.sum.monoInv');
  out.push({ k: 'mono', label: t('inl.sum.monotonic'), value: mono, data: { state: table.monotonic } });
  if (src.runsUsed !== null) out.push({ k: 'runs', label: t('inl.res.runsUsed'), value: t('inl.res.ofAll', { n: src.runsUsed, all: src.runsAll ?? src.runsUsed }) });
  out.push({ k: 'readings', label: t('inl.res.readings'), value: countText(src.readings) });
  out.push({ k: 'levels', label: t('inl.sum.levels'), value: String(table.levels.length) });
  if (src.cm !== undefined) out.push({ k: 'cm', label: t('inl.sum.cm'), value: voltText(src.cm) });
  // L7b: the picked code's level, INL and the DNL of the step into it.
  const li = pick === null ? -1 : table.levels.findIndex((q) => q.code === pick);
  if (li >= 0 && line) {
    const si = table.steps.findIndex((q) => q.code === pick);
    const dnl = si >= 0 ? ` · DNL ${signed(line.dnl[si], 3)}` : '';
    out.push({ k: 'pick', label: t('inl.sum.pick', { c: pick! }), value: `${voltText(table.levels[li].value)} · INL ${signed(line.inl[li], 3)}${dnl} LSB` });
  }
  return out;
}

/** L14a: a tile's term as a link to its theory topic, or plain when it has none. */
const withTopic = (label: string, topic: TheoryTopic | null) => (topic ? <TermLink topic={topic}>{label}</TermLink> : label);

/** V1b (D31): `shown` is the toolbar's source; its group comes first and is marked (`data-shown`), the others follow. */
export default function ResultTiles({ x, pick, shown = null }: { x: InlSession; pick: number | null; shown?: string | null }) {
  const { t } = useI18n();
  const r = x.result;
  const interval = x.edit.stages.interval;
  const all = resultSources(x);
  const sources = shown && all.some((q) => q.id === shown) ? [...all.filter((q) => q.id === shown), ...all.filter((q) => q.id !== shown)] : all;
  return (
    <div className={rs.summary} data-testid="inl-summary" data-busy={x.busy ? 'true' : 'false'} aria-busy={x.busy}>
      {x.error && <p className={s.failed} role="alert" data-testid="inl-error">{x.error}</p>}
      {x.cancelled && <p className={s.muted}>{t('inl.wait.cancelled')}</p>}
      {!r && !x.error && <p className={s.muted}>{t('inl.sum.working')}</p>}
      <div className={rs.groups} data-stale={x.busy ? 'true' : undefined}>
        {sources.map((src) => (
          <section key={src.id} className={rs.group} data-testid={src.id === 'pair' ? 'inl-summary-pair' : 'inl-summary-log'} data-name={src.name} data-source={src.id} data-shown={src.id === shown ? '' : undefined} aria-current={src.id === shown ? 'true' : undefined}>
            <h3 className={rs.groupHead}>
              <span className={rs.dot} style={{ background: src.colour }} aria-hidden="true" />
              {src.pn ? t('inl.sum.pairHead', { p: src.pn[0], n: src.pn[1] }) : src.name}
              {src.matched !== undefined && <span className={rs.groupNote}>{t(src.matched ? 'inl.sum.matched' : 'inl.sum.pooled')}</span>}
              {src.chip && <span className={rs.groupNote} data-testid="inl-summary-chip">{src.chip}</span>}
              {src.driftShown && <span className={rs.groupNote} data-testid="inl-summary-drift">{t('inl.drift.chip')}</span>}
            </h3>
            <dl className={rs.tiles}>
              {summaryTiles(t, src, interval, pick, limitsOf(x.edit.stages)).map((q) => (
                <div key={q.k} className={rs.tile} data-k={q.k} {...Object.fromEntries(Object.entries(q.data ?? {}).map(([a, b]) => [`data-${a}`, b]))}>
                  <dt>{withTopic(q.label, tileTopic(q.k, q.data?.assumed === 'true'))}</dt>
                  <dd className={rs.tileValue} title={q.title}>{q.value}</dd>
                  {q.sub && <dd className={rs.tileSub}>{q.sub}</dd>}
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className={rs.summaryNote}>{t(interval === '95' ? 'inl.sum.shows95' : 'inl.sum.showsU')}</p>
      {x.busy && r && <p className={s.muted} data-testid="inl-summary-busy">{t('inl.sum.updating')}</p>}
    </div>
  );
}
