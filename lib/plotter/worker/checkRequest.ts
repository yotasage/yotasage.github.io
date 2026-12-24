/**
 * `checkRequest`: the worker's check of every page → worker message (M1, M2 in docs/plotter/security.md), with the
 * figure and trace checks of validateFigure.ts for the document it carries. Apart from protocol.ts since P5 so the
 * page, which only runs `checkReply`, does not load them.
 */

import { checkSpecParams } from '../spectrogram';
import { checkHarmonicParams } from '../harmonics';
import { PACKET_LIMITS, PACKET_PROTOCOLS } from '../packetView';
import { EDGE_TIMES_CAP, type EdgeThreshold } from '../edges';
import type { AlignEdgeParams } from '../alignEdge';
import type { CsvMappingConfig } from '../csvMapper';
import type { PlotDataset } from '../data/dataset';
import { PRECISION_SETTINGS } from '../data/precision';
import type { FigureView } from '../figureView';
import type { CursorSnapMode, ProtocolKind, TraceConfig } from '../types';
import { Checker, WORKSPACE_LIMITS, checkDataset, isPlainObject, own, type Obj } from '../validate';
import { checkCursors, checkFigure, checkTrace, checkView } from '../validateFigure';
import { RECENT_LIMITS } from '../storage/recent';
import { PUB_FONT_IDS } from '../fonts/registry';
import { RAW_SAMPLE_TYPES, type BadLinePolicy, type ByteOrder, type Delimiter, type RawSampleOptions } from '../../waveforms/stream';
import { MAX_HANDOFF_COLUMNS, MAX_HANDOFF_SAMPLES } from '../../waveforms/handoff';
import { SWEEP_LIMITS } from '../../waveforms/spiceSweep';
import { MIN_REDUCE_TO } from '../../waveforms/decimate';
import {
  ANALYSIS_KINDS,
  EXPORT_FORMATS,
  PROTOCOL_LIMITS,
  PROTOCOL_VERSION,
  Strict,
  done,
  head,
  type AnalysisKey,
  type Checked,
  type ExportOpts,
  type Request,
  type RequestType,
} from './protocol';

const DELIMITERS: readonly Delimiter[] = [',', ';', '\t', 'ws'];
const BAD_LINES: readonly BadLinePolicy[] = ['skip', 'error'];
const BYTE_ORDERS: readonly ByteOrder[] = ['le', 'be'];
const SNAP_MODES: readonly CursorSnapMode[] = ['free', 'selected', 'closest'];
const REQUEST_TYPES: readonly RequestType[] = [
  'hello', 'doc', 'frame', 'hover', 'cursors', 'analyse', 'cancel', 'slice', 'load', 'formula', 'dataset', 'remove', 'idle', 'series', 'fftHandoff', 'store.save', 'store.restore', 'recent.list', 'recent.add', 'recent.open', 'recent.remove', 'datasetShell', 'sliceDigital', 'joinRuns', 'minimap', 'export', 'packets', 'slow',
];
const L = PROTOCOL_LIMITS;

/** A run index of a family (BL758). */
const isRun = (v: unknown): boolean => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) < SWEEP_LIMITS.maxRuns;

/** An edge counter's threshold mode ({ kind: 'auto' | 'single' | 'schmitt', levels }), or null when it is not one. */
function thresholdOf(th: unknown): EdgeThreshold | null {
  const tv = isPlainObject(th) ? (th as Obj) : null;
  if (!tv) return null;
  const fin = (k: string) => own(tv, k);
  const isNum = (q: unknown) => typeof q === 'number' && Number.isFinite(q);
  const kind = own(tv, 'kind');
  if (kind === 'auto') return { kind };
  if (kind === 'single' && isNum(fin('level')) && isNum(fin('margin')) && (fin('margin') as number) >= 0) return { kind, level: fin('level') as number, margin: fin('margin') as number };
  if (kind === 'schmitt' && isNum(fin('high')) && isNum(fin('low'))) return { kind, high: fin('high') as number, low: fin('low') as number };
  return null;
}

/** N4a: the edge alignment's rule (alignEdge.ts `AlignEdgeParams`), or null when it is not one. */
function alignOf(v: unknown): AlignEdgeParams | null {
  const a = isPlainObject(v) ? (v as Obj) : null;
  if (!a) return null;
  const edge = own(a, 'edge');
  const threshold = thresholdOf(own(a, 'threshold'));
  const to = own(a, 'thresholdOther');
  const thresholdOther = to === undefined ? undefined : thresholdOf(to);
  const nth = own(a, 'nth');
  const after = own(a, 'after');
  const match = own(a, 'match');
  const all = own(a, 'all');
  const pairing = own(a, 'pairing');
  if (all !== undefined && typeof all !== 'boolean') return null;
  if (pairing !== undefined && pairing !== 'same' && pairing !== 'opposite' && pairing !== 'auto') return null;
  if ((edge !== 'rising' && edge !== 'falling') || !threshold || thresholdOther === null) return null;
  if (nth !== undefined && !(Number.isSafeInteger(nth) && (nth as number) >= 0 && (nth as number) < EDGE_TIMES_CAP)) return null;
  if (after !== undefined && !(typeof after === 'number' && Number.isFinite(after))) return null;
  if (match !== undefined && match !== 'same' && match !== 'nearest') return null;
  const out: AlignEdgeParams = { edge, threshold };
  if (thresholdOther) out.thresholdOther = thresholdOther;
  if (nth !== undefined) out.nth = nth as number;
  if (after !== undefined) out.after = after as number;
  if (match !== undefined) out.match = match as 'same' | 'nearest';
  if (all !== undefined) out.all = all as boolean;
  if (pairing !== undefined) out.pairing = pairing as 'same' | 'opposite' | 'auto';
  return out;
}

function checkKey(s: Strict, k: string): AnalysisKey | null {
  const o = s.sub(k);
  if (!o) return null;
  const key: AnalysisKey = {
    kind: o.pick('kind', ANALYSIS_KINDS),
    traceId: o.id('traceId') ?? '',
    dataRev: o.count('dataRev'),
    range: null,
  };
  const ref = own(o.o, 'refTraceId');
  if (ref !== undefined) key.refTraceId = o.id('refTraceId') ?? undefined;
  const range = own(o.o, 'range');
  if (range !== null && range !== undefined) {
    const ok = Array.isArray(range) && range.length === 2 && range.every((x) => x === null || (typeof x === 'number' && Number.isFinite(x)));
    if (!ok) o.c.fix('range', 'not [number | null, number | null]');
    else key.range = [range[0] as number | null, range[1] as number | null];
  }
  const params = own(o.o, 'params');
  if (params !== undefined) {
    let json = '';
    try {
      json = JSON.stringify(params) ?? '';
    } catch {
      json = '';
    }
    if (!isPlainObject(params) || json.length > L.maxParamsJson) o.c.fix('params', 'not a small object');
    else {
      // Cleaned as a figure's parts are (a repair here is fine: the page sends its own figure's parts).
      const f = checkFigure(new Checker(), 'params', { eye: own(params, 'eye'), regression: own(params, 'regression') });
      key.params = {};
      if (own(params, 'eye') !== undefined) key.params.eye = f.eye;
      if (own(params, 'regression') !== undefined) key.params.regression = f.regression;
      const send = own(params, 'send');
      if (send !== undefined) {
        // O1d-2: the Send to FFT options of a `sendPlan` (as the `fftHandoff` request checks them).
        const sv = isPlainObject(send) ? (send as Obj) : null;
        const rt = sv ? own(sv, 'reduceTo') : undefined;
        const rate = sv ? own(sv, 'rate') : undefined;
        // O1e: further traces sent as columns (ids).
        const others = sv ? own(sv, 'others') : undefined;
        const othersOk = others === undefined || (Array.isArray(others) && others.length < MAX_HANDOFF_COLUMNS && others.every((x) => typeof x === 'string' && x.length > 0 && x.length <= L.maxId));
        // BL758: the run of a family.
        const run = sv ? own(sv, 'run') : undefined;
        const ok =
          !!sv &&
          othersOk &&
          (run === undefined || isRun(run)) &&
          (rt === null || (typeof rt === 'number' && rt >= MIN_REDUCE_TO && rt <= MAX_HANDOFF_SAMPLES)) &&
          (rate === null || (typeof rate === 'number' && rate > 0 && Number.isFinite(rate)));
        if (!ok) o.c.fix('params', 'send: not { reduceTo, rate, others, run }');
        else key.params.send = { reduceTo: rt as number | null, rate: rate as number | null, ...(others === undefined ? {} : { others: (others as string[]).slice() }), ...(run === undefined ? {} : { run: run as number }) };
      }
      const edges = own(params, 'edges');
      if (edges !== undefined) {
        // O2a: the edge counter's threshold mode ({ kind: 'auto' | 'single' | 'schmitt', levels }) and cap.
        const ev = isPlainObject(edges) ? (edges as Obj) : null;
        const threshold = ev ? thresholdOf(own(ev, 'threshold')) : null;
        const cap = ev ? own(ev, 'cap') : undefined;
        const capOk = cap === undefined || (Number.isSafeInteger(cap) && (cap as number) >= 0 && (cap as number) <= EDGE_TIMES_CAP);
        if (!ev || !threshold || !capOk) o.c.fix('params', 'edges: not { threshold: auto | single { level, margin } | schmitt { high, low }, cap? }');
        else key.params.edges = cap === undefined ? { threshold } : { threshold, cap: cap as number };
      }
      const align = own(params, 'align');
      if (align !== undefined) {
        const a = alignOf(align);
        if (!a) o.c.fix('params', 'align: not { edge, threshold, thresholdOther?, nth?, after?, match? }');
        else key.params.align = a;
      }
      const xcorr = own(params, 'xcorr');
      if (xcorr !== undefined) {
        const xv = isPlainObject(xcorr) ? (xcorr as Obj) : null;
        const ml = xv ? own(xv, 'maxLag') : undefined;
        if (!xv || !(ml === null || ml === undefined || (typeof ml === 'number' && Number.isFinite(ml) && ml > 0))) o.c.fix('params', 'xcorr: not { maxLag: positive number | null }');
        else key.params.xcorr = { maxLag: (ml as number | null | undefined) ?? null };
      }
      const spec = own(params, 'spectrogram');
      if (spec !== undefined) {
        const sp = checkSpecParams(spec);
        if (!sp) o.c.fix('params', 'spectrogram: not { window, segment, overlap, scale, fullScale, reduce, detrend, yLog, fMin, fMax, cols, rows, perColumn }');
        else key.params.spectrogram = sp;
      }
      const harm = own(params, 'harmonics');
      if (harm !== undefined) {
        const hp = checkHarmonicParams(harm);
        if (!hp) o.c.fix('params', 'harmonics: not { window, maxPoints, harmonics, f0, fullScale }');
        else key.params.harmonics = hp;
      }
      const sw = own(params, 'sweep');
      if (sw !== undefined) {
        // N2a: the runs of a stepped trace an envelope or run table reads (indices; absent: every run).
        const so = isPlainObject(sw) ? (sw as Obj) : null;
        const runs = so ? own(so, 'runs') : undefined;
        const ok = !!so && (runs === undefined || (Array.isArray(runs) && runs.length <= SWEEP_LIMITS.maxRuns && runs.every((i) => Number.isSafeInteger(i) && (i as number) >= 0)));
        if (!ok) o.c.fix('params', 'sweep: not { runs?: run indices }');
        else key.params.sweep = runs === undefined ? {} : { runs: (runs as number[]).slice() };
      }
      const at = own(params, 'at');
      if (at !== undefined) {
        const a = isPlainObject(at) ? (at as Obj) : null;
        const x = a ? own(a, 'x') : undefined;
        const edge = a ? own(a, 'edge') : undefined;
        const dir = a ? own(a, 'dir') : undefined;
        const ext = a ? own(a, 'extremum') : undefined;
        const y = a ? own(a, 'y') : undefined;
        const ok =
          !!a &&
          typeof x === 'number' &&
          Number.isFinite(x) &&
          (edge === undefined || edge === 'rising' || edge === 'falling') &&
          (dir === undefined || dir === 'left' || dir === 'right') &&
          (ext === undefined || ext === 'peak' || ext === 'pit') &&
          (y === undefined || (typeof y === 'number' && Number.isFinite(y)));
        if (!ok) o.c.fix('params', 'at: not { x, edge?, dir?, extremum?, y? }');
        else {
          key.params.at = { x: x as number };
          if (edge !== undefined) key.params.at.edge = edge as 'rising' | 'falling';
          if (dir !== undefined) key.params.at.dir = dir as 'left' | 'right';
          if (ext !== undefined) key.params.at.extremum = ext as 'peak' | 'pit';
          if (y !== undefined) key.params.at.y = y as number;
        }
      }
    }
  }
  s.join(o, k);
  return key;
}

/**
 * A `PlotDataset` in the form `checkDataset` reads (a workspace's: a uniform `time` or the times as `x`, the format
 * at the top), so a dataset the page hands over is checked by the same rules as one in a file.
 */
function workspaceForm(v: unknown): unknown {
  if (!isPlainObject(v)) return v;
  const time = own(v, 'time') as { kind?: unknown; values?: unknown } | undefined;
  const source = own(v, 'source') as { format?: unknown } | undefined;
  const out: Obj = { ...v, format: source?.format };
  if (time && time.kind === 'samples') {
    out.x = time.values;
    delete out.time;
  } else if (!time || time.kind !== 'uniform') delete out.time;
  return out;
}

/** Checks a page → worker message (M1, M2). Unknown types come back with `unknown: true` and are ignored. */
export function checkRequest(raw: unknown): Checked<Request> {
  const h = head(raw, REQUEST_TYPES);
  if (!h.ok) return h as Checked<never>;
  const o = h.msg as Obj;
  const s = new Strict(o);
  const v = PROTOCOL_VERSION;
  const type = own(o, 'type') as RequestType;
  switch (type) {
    case 'hello':
      return done(s, { v, type, offscreen: own(o, 'offscreen') === true });
    case 'idle':
      return done(s, { v, type, seq: s.count('seq') });
    case 'datasetShell':
      return done(s, { v, type, job: s.count('job'), datasetId: s.id('datasetId') ?? '' });
    case 'recent.list':
      return done(s, { v, type, job: s.count('job') });
    case 'recent.add':
      return done(s, {
        v,
        type,
        job: s.count('job'),
        datasetId: s.id('datasetId') ?? '',
        name: s.str('name', RECENT_LIMITS.maxName),
        size: s.count('size'),
        format: s.str('format', RECENT_LIMITS.maxFormat),
      });
    case 'recent.open':
      return done(s, { v, type, job: s.count('job'), id: s.id('id') ?? '' });
    case 'recent.remove':
      return done(s, { v, type, job: s.count('job'), id: s.id('id', true) });
    case 'export': {
      const job = s.count('job');
      const format = s.pick('format', EXPORT_FORMATS);
      if (!isPlainObject(own(o, 'figure'))) s.c.fix('figure', 'not an object');
      const oo = s.sub('opts');
      if (s.bad || !oo) return done(s, null as never);
      const c = new Checker();
      const figure = checkFigure(c, 'figure', own(o, 'figure'));
      const view = checkView(c, 'view', own(o, 'view'));
      const cursors = checkCursors(c, 'cursors', own(o, 'cursors'));
      if (!view || c.count > 0) s.c.fix('figure', 'not a figure, view and cursors');
      const opts: ExportOpts = { isSiteDark: oo.bool('isSiteDark'), transparentBg: oo.bool('transparentBg') };
      const optNum = (k: 'dpi' | 'widthPx' | 'widthPt' | 'limit' | 'dpr' | 'heightPx' | 'ptPerUnit' | 'textSize' | 'lineWidth', min: number, max: number) => {
        if (own(oo.o, k) !== undefined) opts[k] = oo.num(k, min, max);
      };
      optNum('dpi', 72, 1200);
      optNum('widthPx', 1, L.maxSide);
      optNum('heightPx', 1, L.maxSide);
      optNum('ptPerUnit', 0.05, 20);
      optNum('textSize', 1, 200);
      optNum('lineWidth', 0.01, 100);
      optNum('widthPt', 1, 14400);
      optNum('limit', 0, WORKSPACE_LIMITS.maxText);
      optNum('dpr', L.minDpr, L.maxDpr);
      if (own(oo.o, 'name') !== undefined) opts.name = oo.str('name', WORKSPACE_LIMITS.maxLabel);
      if (own(oo.o, 'xUnit') !== undefined) opts.xUnit = oo.str('xUnit', WORKSPACE_LIMITS.maxLabel);
      // E3a: a publication font's id, else refused.
      if (own(oo.o, 'pubFont') !== undefined) opts.pubFont = oo.pick('pubFont', PUB_FONT_IDS);
      s.join(oo, 'opts');
      return done(s, { v, type, job, format, figure, view: view as FigureView, cursors, opts });
    }
    case 'doc': {
      const rev = s.count('rev');
      const tracesRaw = own(o, 'traces');
      if (!Array.isArray(tracesRaw) || tracesRaw.length > WORKSPACE_LIMITS.maxTraces) s.c.fix('traces', 'not a list of traces');
      if (!isPlainObject(own(o, 'figure'))) s.c.fix('figure', 'not an object');
      if (s.bad) return done(s, null as never);
      const c = new Checker();
      const figure = checkFigure(c, 'figure', own(o, 'figure'), { hold: true });
      const traces: TraceConfig[] = [];
      (tracesRaw as unknown[]).forEach((t, i) => {
        const tr = checkTrace(c, `traces[${i}]`, t);
        if (tr) traces.push(tr);
      });
      const wf = own(o, 'waterfallOffset');
      // The site's shade: true (Dark), 'hc' (High Contrast, its own canvas theme, U6b) or false.
      const shade = own(o, 'isSiteDark');
      const msg: Request = { v, type, rev, figure, traces, isSiteDark: shade === 'hc' ? 'hc' : shade === true };
      if (wf !== undefined) msg.waterfallOffset = s.num('waterfallOffset', -Number.MAX_VALUE, Number.MAX_VALUE);
      if (own(o, 'lang') === 'nb') msg.lang = 'nb';
      return done(s, msg);
    }
    case 'frame': {
      const seq = s.count('seq');
      const docRev = s.count('docRev');
      const size = s.sub('size');
      const w = size ? size.num('w', 1, L.maxSide) : NaN;
      const hh = size ? size.num('h', 1, L.maxSide) : NaN;
      s.join(size, 'size');
      const dpr = s.num('dpr', L.minDpr, L.maxDpr);
      if (!s.bad && Math.round(w * dpr) * Math.round(hh * dpr) > L.maxDevicePixels) s.c.fix('size', 'more than 32 M device pixels');
      const vc = new Checker();
      const view = checkView(vc, 'view', own(o, 'view'));
      if (!view || vc.count > 0) s.c.fix('view', 'not a view');
      const msg: Request = { v, type, seq, docRev, view: view as FigureView, size: { w, h: hh }, dpr, hoveredTraceId: s.id('hoveredTraceId', true) };
      if (own(o, 'cursors') !== undefined) {
        const cc = new Checker();
        msg.cursors = checkCursors(cc, 'cursors', own(o, 'cursors'));
        if (cc.count > 0) s.c.fix('cursors', 'not cursors');
      }
      return done(s, msg);
    }
    case 'hover': {
      const want = s.sub('want');
      const msg: Request = {
        v,
        type,
        seq: s.count('seq'),
        px: s.num('px', -L.maxSide, 2 * L.maxSide),
        py: s.num('py', -L.maxSide, 2 * L.maxSide),
        snapMode: s.pick('snapMode', SNAP_MODES),
        selectedTraceId: s.id('selectedTraceId', true),
        want: { samples: want?.bool('samples') ?? false, snap: want?.bool('snap') ?? false, hit: want?.bool('hit') ?? false },
      };
      s.join(want, 'want');
      return done(s, msg);
    }
    case 'cursors':
      return done(s, {
        v,
        type,
        seq: s.count('seq'),
        a: s.num('a', -Number.MAX_VALUE, Number.MAX_VALUE),
        b: s.num('b', -Number.MAX_VALUE, Number.MAX_VALUE),
        aTraceId: s.id('aTraceId', true),
        bTraceId: s.id('bTraceId', true),
        ...(own(o, 'aRun') === undefined ? {} : { aRun: s.count('aRun') }),
        ...(own(o, 'bRun') === undefined ? {} : { bRun: s.count('bRun') }),
        snapMode: s.pick('snapMode', SNAP_MODES),
        activeTraceId: s.id('activeTraceId', true),
        rows: own(o, 'rows') === true,
      });
    case 'analyse': {
      const job = s.count('job');
      const key = checkKey(s, 'key');
      return done(s, { v, type, job, key: key as AnalysisKey });
    }
    case 'cancel':
      return done(s, { v, type, job: s.count('job') });
    case 'slow':
      return done(s, { v, type, ms: s.num('ms', 0, 50) });
    case 'slice': {
      const msg: Request = {
        v,
        type,
        job: s.count('job'),
        datasetId: s.id('datasetId') ?? '',
        channelId: s.id('channelId', true),
        i0: s.count('i0'),
        i1: s.count('i1'),
      };
      if (!s.bad && !(msg.i1 >= msg.i0 && msg.i1 - msg.i0 <= L.maxSlice)) s.c.fix('i1', 'not in i0..i0 + 2^24');
      return done(s, msg);
    }
    case 'load': {
      const data = own(o, 'data');
      const isBlob = typeof Blob !== 'undefined' && data instanceof Blob;
      if (!(data instanceof ArrayBuffer) && typeof data !== 'string' && !isBlob) s.c.fix('data', 'not bytes, a file or text');
      const msg: Request = {
        v,
        type,
        job: s.count('job'),
        name: s.str('name', WORKSPACE_LIMITS.maxLabel),
        data: data as ArrayBuffer,
        precision: s.pick('precision', PRECISION_SETTINGS),
      };
      if (own(o, 'runLabel') !== undefined) msg.runLabel = s.str('runLabel', WORKSPACE_LIMITS.maxLabel);
      if (own(o, 'csvMapping') !== undefined) {
        if (!isPlainObject(own(o, 'csvMapping'))) s.c.fix('csvMapping', 'not an object');
        else msg.csvMapping = own(o, 'csvMapping') as CsvMappingConfig;
      }
      if (msg.type === 'load') {
        if (own(o, 'progress') !== undefined) msg.progress = s.bool('progress');
        if (own(o, 'decimalComma') !== undefined) msg.decimalComma = s.bool('decimalComma');
        if (own(o, 'delimiter') !== undefined) msg.delimiter = s.pick('delimiter', DELIMITERS);
        if (own(o, 'badLines') !== undefined) msg.badLines = s.pick('badLines', BAD_LINES);
        if (own(o, 'replaceId') !== undefined) msg.replaceId = s.id('replaceId') ?? undefined;
        if (own(o, 'maxArrayBytes') !== undefined) msg.maxArrayBytes = s.count('maxArrayBytes');
        const comp = own(o, 'companion');
        if (comp !== undefined) {
          const cd = isPlainObject(comp) ? own(comp, 'data') : undefined;
          const cn = isPlainObject(comp) ? own(comp, 'name') : undefined;
          const blob = typeof Blob !== 'undefined' && cd instanceof Blob;
          if (!isPlainObject(comp)) s.c.fix('companion', 'not an object');
          else if (!(cd instanceof ArrayBuffer) && !blob) s.c.fix('companion', 'data not bytes or a file');
          else if (typeof cn !== 'string' || cn.length === 0 || cn.length > WORKSPACE_LIMITS.maxLabel) s.c.fix('companion', 'name not a short string');
          else msg.companion = { name: cn, data: cd as ArrayBuffer | Blob };
        }
        if (own(o, 'raw') !== undefined) {
          // N1b-1: the import error card's raw-sample settings; the reader checks them against the file's size.
          const r = s.sub('raw');
          if (r) {
            const raw: RawSampleOptions = {
              sampleType: r.pick('sampleType', RAW_SAMPLE_TYPES),
              byteOrder: r.pick('byteOrder', BYTE_ORDERS),
              offset: r.count('offset'),
              channels: r.count('channels'),
              interval: r.num('interval', Number.MIN_VALUE, Number.MAX_VALUE),
              scale: r.num('scale', -Number.MAX_VALUE, Number.MAX_VALUE),
            };
            if (own(r.o, 'offsetValue') !== undefined) raw.offsetValue = r.num('offsetValue', -Number.MAX_VALUE, Number.MAX_VALUE);
            if (!r.bad && (raw.channels < 1 || raw.channels > 4096)) r.c.fix('channels', 'not in 1..4096');
            s.join(r, 'raw');
            msg.raw = raw;
          }
        }
      }
      return done(s, msg);
    }
    case 'formula': {
      const msg: Request = {
        v,
        type,
        job: s.count('job'),
        expression: s.str('expression', L.maxExpression),
        datasetId: s.id('datasetId') ?? '',
        datasetIds: s.ids('datasetIds', WORKSPACE_LIMITS.maxDatasets),
      };
      if (own(o, 'store') !== undefined) {
        const st = s.sub('store');
        if (st) {
          msg.store = { channelId: st.id('channelId') ?? '', name: st.str('name', WORKSPACE_LIMITS.maxLabel), unit: st.str('unit', WORKSPACE_LIMITS.maxLabel) };
          if (own(st.o, 'axisDatasetId') !== undefined) {
            const id = st.id('axisDatasetId');
            if (id) msg.store.axisDatasetId = id;
          }
        }
        s.join(st, 'store');
      }
      const go = own(o, 'gridOffset');
      if (go !== undefined) {
        if (typeof go === 'number' && Number.isFinite(go)) msg.gridOffset = go;
        else s.c.fix('gridOffset', 'not a finite number');
      }
      return done(s, msg);
    }
    case 'packets': {
      const job = s.count('job');
      const offset = s.num('offset', 0, 1e9);
      const limit = s.num('limit', 1, PACKET_LIMITS.maxRows);
      const text = s.str('text', PACKET_LIMITS.maxText);
      const raw = own(o, 'protocols');
      const protocols: ProtocolKind[] = [];
      if (!Array.isArray(raw) || raw.length > PACKET_PROTOCOLS.length) s.c.fix('protocols', 'not a list of protocols');
      else for (const p of raw) {
        if (typeof p === 'string' && (PACKET_PROTOCOLS as readonly string[]).includes(p)) protocols.push(p as ProtocolKind);
        else s.c.fix('protocols', 'not a protocol');
      }
      const msg: Extract<Request, { type: 'packets' }> = { v, type, job, offset, limit, text, protocols };
      const f = own(o, 'find') !== undefined && own(o, 'find') !== null ? s.sub('find') : null;
      if (f) msg.find = { decoderId: f.id('decoderId') ?? '', t: f.num('t', -Number.MAX_VALUE, Number.MAX_VALUE), tol: f.num('tol', 0, Number.MAX_VALUE) };
      s.join(f, 'find');
      if (own(o, 'row') !== undefined) msg.row = s.num('row', -1, 1e9);
      return done(s, msg);
    }
    case 'sliceDigital':
      return done(s, { v, type, job: s.count('job'), traceId: s.id('traceId') ?? '', datasetId: s.id('datasetId') ?? '', channelId: s.id('channelId') ?? '' });
    case 'joinRuns':
      return done(s, { v, type, job: s.count('job'), datasetIds: s.ids('datasetIds', WORKSPACE_LIMITS.maxDatasets), datasetId: s.id('datasetId') ?? '', name: s.str('name', WORKSPACE_LIMITS.maxLabel) });
    case 'minimap': {
      const size = s.sub('size');
      const w = size ? size.num('w', 1, L.maxSide) : NaN;
      const hh = size ? size.num('h', 1, L.maxSide) : NaN;
      s.join(size, 'size');
      return done(s, { v, type, seq: s.count('seq'), size: { w, h: hh }, dpr: s.num('dpr', L.minDpr, L.maxDpr) });
    }
    case 'dataset': {
      const c = new Checker();
      let ds: PlotDataset | null = null;
      try {
        ds = checkDataset(c, 'dataset', workspaceForm(own(o, 'dataset')));
      } catch (err) {
        s.c.fix('dataset', err instanceof Error ? err.message : 'too large');
      }
      if (!ds || c.count > 0) s.c.fix('dataset', `not a dataset${c.notes.length ? `: ${c.notes.slice(0, 3).join('; ')}` : ''}`);
      return done(s, { v, type, dataset: ds as PlotDataset });
    }
    case 'remove':
      return done(s, { v, type, datasetId: s.id('datasetId') ?? '' });
    case 'series': {
      const traceIds = s.ids('traceIds', L.maxSeriesTraces);
      const xMin = s.num('xMin', -Number.MAX_VALUE, Number.MAX_VALUE);
      const xMax = s.num('xMax', -Number.MAX_VALUE, Number.MAX_VALUE);
      const columns = s.num('columns', 1, L.maxColumns);
      return done(s, { v, type, job: s.count('job'), traceIds, xMin, xMax, columns });
    }
    case 'fftHandoff': {
      const range = own(o, 'range');
      const ok = Array.isArray(range) && range.length === 2 && range.every((x) => x === null || (typeof x === 'number' && Number.isFinite(x)));
      if (!ok) s.c.fix('range', 'not [number | null, number | null]');
      const msg: Request & { type: 'fftHandoff' } = {
        v,
        type,
        job: s.count('job'),
        traceId: s.id('traceId') ?? '',
        range: ok ? [range[0] as number | null, range[1] as number | null] : [null, null],
        xUnit: s.str('xUnit', WORKSPACE_LIMITS.maxLabel),
        reduceTo: own(o, 'reduceTo') === null || own(o, 'reduceTo') === undefined ? null : s.num('reduceTo', MIN_REDUCE_TO, MAX_HANDOFF_SAMPLES),
        resampleRate: own(o, 'resampleRate') === null || own(o, 'resampleRate') === undefined ? null : s.num('resampleRate', Number.MIN_VALUE, Number.MAX_VALUE),
        // O1e: further traces as columns, and whether the first two are a differential pair.
        others: own(o, 'others') === undefined ? [] : s.ids('others', MAX_HANDOFF_COLUMNS - 1),
        pair: own(o, 'pair') === true,
      };
      const run = own(o, 'run');
      if (run !== undefined) {
        if (isRun(run)) msg.run = run as number;
        else s.c.fix('run', 'not a run index');
      }
      return done(s, msg);
    }
    case 'store.save':
      return done(s, { v, type, job: s.count('job'), json: s.str('json', L.maxStoreJson), datasetIds: s.ids('datasetIds', WORKSPACE_LIMITS.maxDatasets) });
    case 'store.restore': {
      const list = own(o, 'legacy');
      const legacy: string[] = [];
      if (list !== undefined) {
        if (!Array.isArray(list) || list.length > L.maxLegacyTexts || !list.every((t) => typeof t === 'string' && t.length <= L.maxStoreJson)) s.c.fix('legacy', 'not a short list of texts');
        else legacy.push(...(list as string[]));
      }
      return done(s, { v, type, job: s.count('job'), legacy });
    }
  }
}
