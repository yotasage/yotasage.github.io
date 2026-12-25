/**
 * E2b (D83): the comparison charts' inputs from the session (CompareBox.tsx and compareMore.ts before): `compareData`
 * (Runs, Up/down, Drift, Logs, Pair, Noise) for the code chosen by the caller (the Analyser's pick, or the Export tab's
 * own), `compareWords` and `compareInput` (the chart at any theme and size, without pick and hover). L8c's Noise and
 * Up/down data (`noiseOf`, `noiseNote`, `updownOf`) moved here from compareMore.ts.
 */
import { inUnitOf } from '../../../../lib/inl/unitWords';
import { compareInUnit, lineOfSeries, pooledRunsSource, runsData, updownData, type CompareUnit, type CodeLine, type CompareInput, type CompareKind, type DriftData, type RunsData, type UpDownData } from '../../../../lib/inl/chart/compare';
import { resultsSeries, type Guides } from '../../../../lib/inl/chart/results';
import type { NoiseData } from '../../../../lib/inl/chart/noise';
import { OKABE_ITO, type ChartTheme } from '../../../../lib/inl/chart/theme';
import { noiseFit, noisePoints, pairNoise } from '../../../../lib/inl/noise';
import { upDown } from '../../../../lib/inl/updown';
import { refTime } from '../../../../lib/inl/overview';
import { studentT975 } from '../../../../lib/inl/robust';
import type { LinearityTable, PooledLevel } from '../../../../lib/inl/linearityTypes';
import type { ChartStyle, ChartView } from '../../../../lib/inl/plot/frame';
import type { TFunc } from '../../../../lib/ui/i18n';
import { signed, voltText } from '../../format';
import { pairTraceId } from '../../../../lib/inl/pairLane';
import { shownPair } from '../../logLook';
import type { LaneMeta } from '../../overviewLanes';
import { pairSource, type ResultSource } from '../../resultSources';
import type { InlSession } from '../../useInlSession';
import { codeChoice, type CodeChoice } from './choice';

const levelsOf = (x: InlSession, log: string) => x.result?.logs.find((l) => l.log === log)?.levels.value ?? null;

/** The noise chart's series: the source's log, or P and N for the pair; K7p (BL272): with `cmName`, the pair's
 *  differential and common mode against the differential's level (lib/inl/noise.ts `pairNoise`, trace ids `diff`, `cm`). */
export function noiseOf(x: InlSession, source: ResultSource, cmName?: string): NoiseData {
  const sp = source.pnLogs ? shownPair(x, source.id) : null;
  const pr = sp?.pa.pair.value;
  if (cmName && pr && source.pn) {
    const pz = pairNoise(pr);
    return { series: [
      { id: 'diff', name: `${source.pn[0]} − ${source.pn[1]}`, colour: source.colour, pts: pz.diff, fit: pz.diffFit },
      { id: 'cm', name: cmName, colour: OKABE_ITO[5], pts: pz.cm, fit: pz.cmFit },
    ] };
  }
  // V4b-2: trace ids `p` and `n` for the pair, `log:<id>` for one log.
  const logs: Array<[string, string, string, string]> = sp && source.pn && source.pnColours
    ? [[sp.p.id, source.pn[0], source.pnColours[0], 'p'], [sp.n.id, source.pn[1], source.pnColours[1], 'n']]
    : [[source.log, source.name, source.colour, `log:${source.log}`]];
  const series: NoiseData['series'] = [];
  for (const [log, name, colour, id] of logs) {
    const la = x.result?.logs.find((l) => l.log === log);
    const steps = la?.steps.value;
    const levels = la?.levels.value;
    if (!steps || !levels) continue;
    const pts = noisePoints(steps, levels);
    series.push({ id, name, colour, pts, fit: noiseFit(pts.codeX, pts.codeSigma) });
  }
  return { series };
}

/** "A: σ = 41.2 µV + 79.6 ppm · |V| (R² 0.97, 64 codes)" per series. */
export function noiseNote(t: TFunc, d: NoiseData): string {
  if (!d.series.length) return t('inl.noise.none');
  return d.series
    .map((s) => (s.fit
      ? t('inl.noise.fit', { name: s.name, a: voltText(s.fit.a, 3), b: signed(s.fit.ppm, 1), sb: (s.fit.seB * 1e6).toFixed(1), r2: s.fit.r2.toFixed(2), n: s.fit.n })
      : t('inl.noise.noFit', { name: s.name })))
    .join(' · ');
}

export interface UpDownView {
  data: UpDownData;
  note: string;
}

/** K7p (BL272): per series its median batch-means ratio over the codes and the largest with its code. */
export function ratioNote(t: TFunc, d: NoiseData): string {
  return d.series.map((q) => {
    const r = q.pts.codeRatio;
    const ok: number[] = [];
    let best = -1;
    for (let i = 0; i < (r?.length ?? 0); i++) {
      if (!Number.isFinite(r[i])) continue;
      ok.push(r[i]);
      if (best < 0 || r[i] > r[best]) best = i;
    }
    if (!ok.length) return '';
    ok.sort((a, b) => a - b);
    const m = ok.length % 2 ? ok[(ok.length - 1) / 2] : (ok[ok.length / 2 - 1] + ok[ok.length / 2]) / 2;
    return t('inl.noise.ratioNote', { name: q.name, m: m.toFixed(2), r: r[best].toFixed(2), c: q.pts.codes[best] });
  }).filter(Boolean).join(' · ');
}

/** Up against down for the source's counted runs, with the note (one way only: says so; the pair: not P against N).
 *  K7p (BL271): `udBars` puts the bars of lib/inl/updown.ts on up − down (95 %: k·u with Welch's degrees of freedom, or
 *  u); `keepOffset` draws its means with each run's offset between the directions kept, and the note gives that offset. */
export function updownOf(t: TFunc, x: InlSession, source: ResultSource, runs: RunsData | null, interval: '95' | 'u' = '95', o: DriftOptions = {}): UpDownView | null {
  if (!runs) return null;
  const levels = levelsOf(x, source.log);
  const dir = (run: number) => levels?.runs[run]?.codeDirection ?? 0;
  const data = updownData(runs, dir, { up: t('inl.ud.up'), down: t('inl.ud.down'), diff: t('inl.ud.diff') }, [OKABE_ITO[0], OKABE_ITO[1], OKABE_ITO[2]]);
  // K27a (BL800): the pair pooled separately from its per-run results (each P run less the N run paired with it).
  const lin = source.lin ?? (source.pairLin ? pooledRunsSource(source.pairLin) : null);
  const r = (o.udBars || o.keepOffset) && lin && data.upRuns && data.downRuns ? upDown(lin, dir, { keepOffset: !!o.keepOffset }) : null;
  let offset = '';
  if (r) {
    const at = new Map<number, number>();
    r.codes.forEach((c, i) => at.set(c, i));
    const codes = runs.pooled.codes;
    const on = (a: ArrayLike<number>) => Float64Array.from(codes, (c) => { const i = at.get(c); return i === undefined ? NaN : a[i]; });
    for (const l of data.lines) {
      if (o.keepOffset) l.values = on(l.id === 'up' ? r.up.mean : l.id === 'down' ? r.down.mean : r.diff);
      if (o.udBars && l.id === 'diff') l.bars = on(Float64Array.from(r.diffU, (u, i) => (interval === '95' ? r.diffK[i] * u : u)));
    }
    if (o.keepOffset) {
      const d = data.lines.find((l) => l.id === 'diff');
      data.maxAbs = 0;
      if (d) for (let i = 0; i < d.values.length; i++) if (Number.isFinite(d.values[i]) && Math.abs(d.values[i]) > data.maxAbs) [data.maxAbs, data.maxCode] = [Math.abs(d.values[i]), codes[i]];
      const f = r.offset;
      const fu = (interval === '95' ? f.k : 1) * f.u;
      offset = ` · ${Number.isFinite(fu) ? t('inl.ud.offset', { v: voltText(f.diffV, 3), u: voltText(fu, 2) }) : t('inl.ud.offsetOne', { v: voltText(f.diffV, 3) })}`;
    }
  }
  const pair = source.pnLogs ? ` ${t('inl.ud.pairNote')}` : '';
  let note: string;
  if (!runs.runs.length) note = t('inl.cmp.noRuns');
  else if (data.upRuns && data.downRuns) note = t('inl.ud.both', { up: data.upRuns, down: data.downRuns, v: signed(data.maxAbs, 4), c: data.maxCode }) + offset + pair;
  else note = t('inl.ud.oneWay', { dir: t(data.upRuns ? 'inl.ud.upWord' : 'inl.ud.downWord'), n: data.upRuns + data.downRuns }) + pair;
  return { data, note };
}

export interface CompareData {
  runs: RunsData | null;
  lines: CodeLine[];
  cm: CompareInput['cm'];
  drift: DriftData | null;
  /** Drift: the code shown and whether it is the suggestion (no code picked). */
  driftCode: number | null;
  suggested: boolean;
  /** V6c: Drift's code, the codes with data and the suggestion, for the code selector and the title. */
  choice: CodeChoice | null;
  /** The codes ←/→ step through. */
  codes: number[];
  note: string;
  /** Drift: the log whose visits are shown. */
  log: string | null;
  /** L8c: Noise's series and Up/down's lines and counts. */
  noise: NoiseData | null;
  updown: UpDownView | null;
  /** K7p (BL272): the batch-means ratio asked for (the hover gives it per code). */
  noiseRatio?: boolean;
  /** K26a (BL895): Runs, Up/down, Logs and Pair in V or % FS (absent: LSB), with each line's factor. */
  unit?: (CompareUnit & { lineK: number[] }) | null;
}

export const vText = (v: number) => (Math.abs(v) < 1e-3 ? `${(v * 1e6).toFixed(1)} µV` : `${(v * 1e3).toFixed(3)} mV`);

/** The code with the largest spread over the runs (null with fewer than two runs). */
function suggestedCode(source: ResultSource): number | null {
  let best: number | null = null;
  let sd = 0;
  for (const q of source.spread.values()) {
    if (q.runs >= 2 && Number.isFinite(q.sd) && q.sd > sd) {
      sd = q.sd;
      best = q.code;
    }
  }
  return best;
}

/** K11 (BL268, BL266): what the Drift chart shows beside its code: more codes (as level − pooled) and, for the pair, P − N. */
export interface DriftOptions {
  /** Codes shown with the code (typed in Show ▾); none: the code alone on its level. */
  codes?: readonly number[];
  /** The pair's differential per paired visit (default), or P's visits. */
  diff?: boolean;
  /** K11b (BL267): the Runs difference view after each run's normalised fit (`runsData` `afterFit`). */
  runsFit?: boolean;
  /** K9 (BL269): the Runs map on the fixed scale `MAP_FIXED` (±0.01 LSB) instead of its own largest difference. */
  mapFixed?: boolean;
  /** K7p (BL271): Up/down's bars on up − down and each run keeping its offset between directions (lib/inl/updown.ts). */
  udBars?: boolean;
  keepOffset?: boolean;
  /** K7p (BL272): the pair's Noise as its differential and common mode; the batch-means ratio in the note. */
  pairNoise?: boolean;
  ratio?: boolean;
}

/** K9 (BL269): the Runs map's fixed scale (LSB), the same on every source so two maps compare. */
export const MAP_FIXED = 0.01;

function driftOf(x: InlSession, metas: readonly LaneMeta[], log: string, code: number, pooled: PooledLevel | null, interval: '95' | 'u', runName: (n: number) => string, pair: string | null): DriftData | null {
  const la = x.result?.logs.find((l) => l.log === log);
  const steps = la?.steps.value;
  const levels = la?.levels.value;
  const m = metas.find((q) => q.id === log);
  if (!steps || !levels || !m) return null;
  const at = (ms: number) => refTime(ms, m.clock, m.first);
  const vs = steps.visits;
  const points: DriftData['points'] = [];
  const seen = new Set<number>();
  // K11 (BL266): the pair's differential, one point per paired visit (P − N over its paired readings).
  const pp = pair ? shownPair(x, pair)?.pa.pair.value?.pairs ?? null : null;
  if (pp) {
    for (const q of pp) {
      if (q.code !== code || q.pLevel < 0) continue;
      const v = vs[q.p];
      const k = interval === '95' ? studentT975(Math.max(1, q.count - 1)) : 1;
      points.push({ ms: at((q.startMs + q.endMs) / 2), startMs: at(q.startMs), endMs: at(q.endMs), mean: q.diff, bar: k * q.diffSe, run: q.pRun, used: q.dominant && q.consistent, keyMs: v ? (v.startMs + v.endMs) / 2 : undefined, ownFromMs: v?.startMs, ownToMs: v?.endMs });
      if (q.pRun >= 0) seen.add(q.pRun);
    }
  } else {
    for (let i = 0; i < vs.length; i++) {
      const a = levels.visits[i];
      if (!a || a.level < 0 || levels.levels[a.level]?.code !== code) continue;
      const v = vs[i];
      const k = interval === '95' ? studentT975(Math.max(1, v.nEff - 1)) : 1;
      points.push({ ms: at((v.startMs + v.endMs) / 2), startMs: at(v.startMs), endMs: at(v.endMs), mean: v.mean, bar: k * v.se, run: a.run, used: a.role === 'run', keyMs: (v.startMs + v.endMs) / 2, ownFromMs: v.startMs, ownToMs: v.endMs });
      if (a.run >= 0) seen.add(a.run);
    }
  }
  const runs = levels.runs.map((r, k) => ({ run: k, name: runName(k + 1), fromMs: at(vs[r.members[0]].startMs), toMs: at(vs[r.members[r.members.length - 1]].endMs) })).filter((r) => seen.has(r.run));
  const pooledBar = pooled ? (interval === '95' ? studentT975(pooled.df) : 1) * pooled.u : NaN;
  return { code, points, runs, pooled, pooledBar, timed: m.timed, diff: !!pp };
}

/** K11 (BL268): the code with others beside it, every code's visits as level − its pooled level. */
function relativeDrift(d: DriftData, others: Array<{ code: number; d: DriftData | null }>): DriftData {
  const shift = (ps: DriftData['points'], by: number) => ps.map((p) => ({ ...p, mean: p.mean - by }));
  const base = d.pooled?.value ?? NaN;
  const of = (q: DriftData) => q.pooled?.value ?? (q.points.length ? q.points.reduce((s, p) => s + p.mean, 0) / q.points.length : 0);
  const more = others.filter((o) => o.d && o.d.points.length).map((o, i) => ({ code: o.code, points: shift(o.d!.points, of(o.d!)), colour: OKABE_ITO[[1, 3, 4, 5, 6][i % 5]] }));
  const seen = new Set(d.runs.map((r) => r.run));
  const runs = [...d.runs];
  for (const o of others) for (const r of o.d?.runs ?? []) if (!seen.has(r.run)) (seen.add(r.run), runs.push(r));
  runs.sort((a, b) => a.fromMs - b.fromMs);
  return { ...d, points: shift(d.points, Number.isFinite(base) ? base : of(d)), pooled: d.pooled ? { ...d.pooled, value: 0 } : null, runs, more, relative: true };
}

export function compareData(kind: CompareKind | null, sources: readonly ResultSource[], source: ResultSource | null, x: InlSession, metas: readonly LaneMeta[], interval: '95' | 'u', pick: number | null, t: TFunc, dopt: DriftOptions = {}): CompareData | null {
    if (!kind || !source) return null;
    const runName = (n: number) => t('inl.cmp.run', { n });
    const out: CompareData = { runs: null, lines: [], cm: null, drift: null, driftCode: null, suggested: false, choice: null, codes: [], note: '', log: null, noise: null, updown: null };
    const codesOf = (s: { codes: ArrayLike<number> } | null) => (s ? Array.from(new Set(Array.from(s.codes))).sort((a, b) => a - b) : []);
    // K26a (BL895): each line's table, for the unit (Logs, Pair), and the pooled table of Runs and Up/down.
    const tabs: LinearityTable[] = [];
    let runsTab: LinearityTable | null = null;
    if (kind === 'runs') {
      // K26a (BL885): the pair pooled separately overlays its per-run results (each P run against its paired N run).
      const pr = !source.lin && source.pairLin ? pooledRunsSource(source.pairLin) : null;
      const lin = source.lin ?? pr;
      const name = (r: number) => (pr ? t('inl.cmp.pooledRun', { n: r + 1, m: (pr.nRun.get(r) ?? -1) + 1 }) : runName(r + 1));
      out.runs = lin ? runsData(lin, interval, name, !!dopt.runsFit) : null;
      runsTab = lin?.table ?? null;
      if (out.runs && dopt.mapFixed) out.runs.mapScale = MAP_FIXED;
      out.codes = codesOf(out.runs?.pooled ?? null);
      out.note = !lin ? t('inl.cmp.noLin') : out.runs && out.runs.runs.length >= 2 ? t('inl.cmp.spread', { v: vText(out.runs.spreadV), c: out.runs.spreadCode }) : t('inl.cmp.oneRun');
      if (pr) out.note = `${t('inl.cmp.pooledRuns', { p: source.pn?.[0] ?? 'P', n: source.pn?.[1] ?? 'N' })} · ${out.note}`;
    } else if (kind === 'noise') {
      out.noise = noiseOf(x, source, dopt.pairNoise ? t('inl.noise.cm') : undefined);
      out.noiseRatio = !!dopt.ratio;
      out.codes = codesOf({ codes: out.noise.series.flatMap((q) => Array.from(q.pts.codes)) });
      out.note = noiseNote(t, out.noise) + (dopt.ratio && out.noise.series.length ? ` · ${ratioNote(t, out.noise)}` : '');
    } else if (kind === 'updown') {
      // K27a (BL800): the pair pooled separately has its per-run results, as Runs.
      const pr = !source.lin && source.pairLin ? pooledRunsSource(source.pairLin) : null;
      const lin = source.lin ?? pr;
      out.runs = lin ? runsData(lin, interval, (r) => runName(r + 1)) : null;
      out.updown = updownOf(t, x, source, out.runs, interval, dopt);
      out.lines = out.updown?.data.lines ?? [];
      runsTab = lin?.table ?? null;
      for (let i = 0; i < out.lines.length; i++) tabs.push(runsTab!);
      out.codes = codesOf(out.runs?.pooled ?? null);
      out.note = !lin ? t('inl.cmp.noLin') : out.updown?.note ?? '';
      if (pr) out.note = `${t('inl.cmp.pooledRuns', { p: source.pn?.[0] ?? 'P', n: source.pn?.[1] ?? 'N' })} · ${out.note}`;
    } else if (kind === 'logs') {
      let pairs = 0;
      for (const q of sources) {
        // K24c (BL251): `diff`, and a further pair's `diff:2`.
        const id = q.pnLogs ? pairTraceId('diff', pairs++) : `log:${q.id}`;
        const s = resultsSeries(q.table, interval);
        if (s) out.lines.push(lineOfSeries(s, q.pn ? `${q.pn[0]} − ${q.pn[1]}` : q.name, q.colour, !!q.pnLogs, false, id));
        if (s) tabs.push(q.table);
      }
      out.codes = codesOf({ codes: out.lines.flatMap((l) => Array.from(l.codes)) });
      out.note = t('inl.cmp.logsNote');
    } else if (kind === 'pair') {
      const ps = pairSource(sources, source);
      const pl = ps?.pairLin;
      if (ps && pl && ps.pn && ps.pnColours) {
        const p = resultsSeries(pl.p.table, interval);
        const n = resultsSeries(pl.nOnP, interval);
        const d = resultsSeries(pl.differential!, interval);
        if (p) out.lines.push(lineOfSeries(p, ps.pn[0], ps.pnColours[0], false, false, 'p')), tabs.push(pl.p.table);
        if (n) out.lines.push(lineOfSeries(n, t('inl.cmp.nOnP', { n: ps.pn[1], p: ps.pn[0] }), ps.pnColours[1], false, false, 'n')), tabs.push(pl.nOnP);
        if (d) out.lines.push(lineOfSeries(d, `${ps.pn[0]} − ${ps.pn[1]}`, ps.colour, true, true, 'diff')), tabs.push(pl.differential!);
        const cm = pl.commonMode;
        if (cm) out.cm = { levels: cm.levels, median: cm.median, min: cm.min, max: cm.max, colour: '#CC79A7' };
        out.codes = codesOf(p);
        out.note = cm ? t('inl.cmp.pairNote', { m: voltText(cm.median, 6), r: vText(cm.max - cm.min) }) : '';
      } else out.note = t('inl.cmp.noPair');
    } else {
      const own = sources.find((q) => q.id === source.log) ?? source;
      out.log = source.log;
      out.codes = own.table.levels.map((lv) => lv.code).sort((a, b) => a - b);
      const sug = suggestedCode(own) ?? suggestedCode(source);
      const code = pick !== null && out.codes.includes(pick) ? pick : sug ?? out.codes[0] ?? null;
      out.driftCode = code;
      out.suggested = code !== null && code !== pick;
      if (code !== null) {
        out.choice = codeChoice(code, out.codes, pick, sug ?? out.codes[0], sug !== null ? 'spread' : 'first');
        // K11 (BL266): the pair's Drift shows P − N per paired visit on the differential's level (Show ▾ goes back to P's).
        const pair = source.pnLogs && dopt.diff !== false && shownPair(x, source.id)?.pa.pair.value ? source.id : null;
        const tab = pair ? source.table : own.table;
        const lvOf = (c: number) => tab.levels.find((lv) => lv.code === c) ?? null;
        out.drift = driftOf(x, metas, source.log, code, lvOf(code), interval, runName, pair);
        const extra = (dopt.codes ?? []).filter((c) => c !== code && out.codes.includes(c)).slice(0, 5);
        if (out.drift && extra.length) out.drift = relativeDrift(out.drift, extra.map((c) => ({ code: c, d: driftOf(x, metas, source.log, c, lvOf(c), interval, runName, pair) })));
        const n = out.drift?.points.length ?? 0;
        out.note = [
          out.suggested ? t('inl.cmp.driftSuggested', { c: code }) : t('inl.cmp.driftPicked', { c: code }),
          source.pnLogs ? t(pair ? 'inl.cmp.driftDiff' : 'inl.cmp.driftPair', { p: source.pn?.[0] ?? '', n: source.pn?.[1] ?? '' }) : '',
          extra.length ? t('inl.cmp.driftMore', { codes: extra.join(', ') }) : '',
          n ? '' : t('inl.cmp.driftNone', { c: code }),
        ].filter(Boolean).join(' · ');
      }
    }
    // K26a (BL895): Runs, Up/down, Logs and Pair in the Analyser's unit (V or % FS), each line by its own LSB.
    if (kind === 'runs' || kind === 'updown' || kind === 'logs' || kind === 'pair') compareInUnit(out, x.edit?.stages?.unit ?? 'lsb', source.table, tabs, runsTab);
    // K24b (BL297): a ratio to a reference has no volts.
    out.note = inUnitOf(source.unit, out.note);
    if (out.updown && source.unit) out.updown = { ...out.updown, note: inUnitOf(source.unit, out.updown.note) };
    return out;
}

export function compareWords(t: TFunc, data: CompareData, source: ResultSource, diffView: boolean): CompareInput['words'] {
  const log = data.log ? (source.pnLogs ? source.pn?.[0] ?? source.name : source.name) : '';
  return {
    code: t('inl.res.code'), inl: 'INL', diff: t(data.runs?.afterFit ? 'inl.cmp.diffAxisFit' : 'inl.cmp.diffAxis'), pooled: t('inl.cmp.pooled'), level: t('inl.res.level'), time: t('inl.cmp.time'), clock: t('inl.cmp.clock'),
    cm: t('inl.cmp.cm'), cmNote: data.cm ? t('inl.cmp.cmNote', { m: voltText(data.cm.median, 6), r: vText(data.cm.max - data.cm.min) }) : '',
    driftTitle: data.driftCode === null ? '' : t('inl.cmp.driftTitle', { c: data.driftCode, n: data.drift?.points.length ?? 0, log: data.drift?.diff && source.pn ? `${source.pn[0]} − ${source.pn[1]}` : log }),
    codeOf: (c: number) => t('inl.pick.code', { c }), visit: t('inl.cmp.visitTrace'), visitAxis: t('inl.cmp.visitAxis'),
    // K11 (BL268): the axis of several codes.
    ...(data.drift?.relative ? { level: t('inl.cmp.driftRel') } : {}), map: diffView ? '' : t('inl.cmp.map'), noRuns: t('inl.cmp.noRuns'),
    sigma: t('inl.noise.sigma'), levelV: t('inl.noise.level'), fit: t('inl.noise.fitName'),
  };
}


export interface CompareOptions {
  guides: Guides;
  diffView: boolean;
  side: boolean;
  view?: ChartView;
  style?: ChartStyle;
  names?: Record<string, string>;
}

export type CompareBuild = (theme: ChartTheme, width: number, height: number) => CompareInput;

/** The chart's input at a theme and size, without pick and hover (CompareBox spreads its own over it). */
export function compareInput(kind: CompareKind, data: CompareData, source: ResultSource, o: CompareOptions, t: TFunc): CompareBuild {
  const words = compareWords(t, data, source, o.diffView);
  const { guides, diffView, side, view } = o;
  const style = o.style ?? { traces: {} };
  const names = o.names ?? {};
  return (theme, width, height) => ({
    width, height, kind, theme, guides, pick: null, hover: null, words,
    runs: kind === 'runs' ? data.runs : null, diffView, lines: data.lines, side, cm: data.cm, drift: data.drift, noise: data.noise, view,
    unit: data.unit ? { label: data.unit.label, k: data.unit.k, ...(kind === 'pair' && side ? { panelK: data.unit.lineK } : {}) } : null,
    style, names, ownLegend: false, ...(source.unit && { ratio: true }),
  });
}
