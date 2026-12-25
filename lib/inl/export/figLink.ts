/**
 * K19b (BL494): the Export tab's figures in a link, beside the settings link's `#inl=` as `&inlx=` (D82 keeps the
 * figures out of the settings link itself, whose 4 kB cap stays). The link names no log and no file: a source is its
 * kind and `logKey` of its name (as the settings link's ADC tests and log traces), a trace named by a log
 * (`log:<id>`) is written `log:#<logKey(id)>`, and the SHA-256 is left out; the figures are put back on the sources
 * opened (`resolveFigLink`) once the session is ready, those whose source is not open are counted and left out.
 *
 * The form, smallest first: what equals its default is left out (a figure's name when it is the automatic
 * "<source> · <chart>", options at the catalogue's defaults, the fitted view, empty looks, notes, title and labels,
 * the look's and the files' fields as `emptyDoc()` has them), keys are one letter, and the JSON is compressed with the
 * browser's own `CompressionStream('deflate-raw')` (prefix `z`), or written plain (prefix `j`) where there is none.
 * Reading is lenient: the result goes through forms.ts' `readExport`, which checks every field; the decompressed
 * text is capped at `FIG_LINK_MAX_TEXT`, the link at `FIG_LINK_MAX_CHARS`.
 */
import { defaultOptions } from '../exportTab/catalog';
import { DEFAULT_FILES, emptyDoc, FIT_VIEW, isObj, type ExportDoc, type ExportFigure, type SourceKind, type SourceRef } from '../exportTab/doc';
import { isPairId } from '../pairLane';
import { logKey } from '../plot/plotForms';

export const FIG_LINK_KEY = 'inlx';
/** The longest figures part of a link (characters after `inlx=`); past it the tab offers the session file. */
export const FIG_LINK_MAX_CHARS = 16_384;
/** The longest text a link's figures decompress to (a bomb stops here). */
export const FIG_LINK_MAX_TEXT = 256 * 1024;

const KIND_CHAR: Readonly<Record<SourceKind, string>> = { dac: 'd', adc: 'a', sweep: 's', settling: 't', theory: 'h' };
const CHAR_KIND: Readonly<Record<string, SourceKind>> = { d: 'dac', a: 'adc', s: 'sweep', t: 'settling', h: 'theory' };

/** The automatic name of a figure (ExportView.tsx `autoName`), passed in with the page's words. */
export type AutoName = (ref: SourceRef, kind: string) => string;

/** A source as the link holds it: its kind and `logKey` of its name. */
export interface KeyedSource {
  kind: SourceKind;
  key: string;
}

/** A link's figures read back but not yet on the sources opened. */
export interface FigLink {
  /** forms.ts' version 1 form, each figure's source named by its key (`#<key>`), names still left out where automatic. */
  raw: Record<string, unknown>;
  /** Each figure's source, by figure index. */
  sources: KeyedSource[];
  /** Which figures had the automatic name (left out of the link). */
  autoNamed: boolean[];
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The fields of `o` that differ from `base` (deep, by JSON); `undefined` when none do. */
function diff(o: Readonly<Record<string, unknown>>, base: Readonly<Record<string, unknown>>): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || sameJson(v, base[k])) continue;
    out[k] = isObj(v) && isObj(base[k]) ? (diff(v, base[k] as Record<string, unknown>) ?? {}) : v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** `base` with `d`'s fields over it (deep for objects). */
function undiff(base: Readonly<Record<string, unknown>>, d: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  if (!isObj(d)) return out;
  for (const [k, v] of Object.entries(d)) out[k] = isObj(v) && isObj(base[k]) ? undiff(base[k] as Record<string, unknown>, v) : v;
  return out;
}

const isPair = (ref: SourceRef): boolean => ref.kind === 'dac' && isPairId(ref.id);

/** A log's trace, in a combined figure (K27b) after its chart's id. */
const LOG_TRACE = /^((?:[ab]:)?log:)(.+)$/;

/** A trace's look keys with log ids hashed (`log:<id>` → `log:#<logKey(id)>`). */
function hashLooks(looks: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(looks).map(([id, l]) => {
    const m = LOG_TRACE.exec(id);
    return [m ? `${m[1]}#${logKey(m[2])}` : id, l];
  }));
}

/** One figure in the link's short form. */
function packFigure(f: ExportFigure, autoName: AutoName): Record<string, unknown> {
  const o: Record<string, unknown> = { k: f.kind, s: `${KIND_CHAR[f.source.kind]}${logKey(f.source.name)}` };
  if (f.name !== autoName(f.source, f.kind)) o.n = f.name;
  // K27b (BL893): a combined figure's two charts, each its kind, source, options and code.
  if (f.parts) o.p = f.parts.map((p) => ({ k: p.kind, s: `${KIND_CHAR[p.source.kind]}${logKey(p.source.name)}`, o: diff(p.options, defaultOptions(p.kind, isPair(p.source))), ...(p.code !== null ? { c: p.code } : {}) }));
  const opt = diff(f.options, defaultOptions(f.kind, isPair(f.source)));
  if (opt) o.o = opt;
  if (f.code !== null) o.c = f.code;
  if (!sameJson(f.view, FIT_VIEW)) o.v = f.view;
  if (Object.keys(f.looks).length) o.l = hashLooks(f.looks);
  if (f.notes.length) o.t = f.notes;
  if (f.title) o.h = f.title;
  if (Object.keys(f.labels).length) o.a = f.labels;
  if (f.legend) o.g = f.legend;
  if (f.size) o.z = f.size;
  if (!f.inBatch) o.b = 0;
  return o;
}

/** The doc's short form (before compression): figures, the look's and files' changes, the selected figure's index. */
export function packFigures(doc: ExportDoc, autoName: AutoName): Record<string, unknown> {
  const base = emptyDoc();
  const out: Record<string, unknown> = { v: 1, f: doc.figures.map((f) => packFigure(f, autoName)) };
  const look = diff(doc.look as unknown as Record<string, unknown>, base.look as unknown as Record<string, unknown>);
  if (look) out.L = look;
  const files = diff(doc.files as unknown as Record<string, unknown>, DEFAULT_FILES as unknown as Record<string, unknown>);
  if (files) out.F = files;
  const sel = doc.figures.findIndex((f) => f.id === doc.selected);
  if (sel > 0) out.s = sel;
  return out;
}

const refOf = (r: SourceRef): Record<string, unknown> => ({ kind: r.kind, id: r.id, name: r.name, ...(r.sha256 ? { sha256: r.sha256 } : {}) });

/** The short form read back into forms.ts' version 1 form, sources by key (null when it is not one). */
export function unpackFigures(v: unknown): FigLink | null {
  if (!isObj(v) || v.v !== 1 || !Array.isArray(v.f)) return null;
  const base = emptyDoc();
  const sources: KeyedSource[] = [];
  const autoNamed: boolean[] = [];
  const figures: Record<string, unknown>[] = [];
  for (const p of v.f) {
    if (!isObj(p) || typeof p.k !== 'string' || typeof p.s !== 'string' || !CHAR_KIND[p.s[0]] || !/^k[0-9a-z]{1,8}$/.test(p.s.slice(1))) continue;
    const kind = CHAR_KIND[p.s[0]];
    const key = p.s.slice(1);
    const parts = Array.isArray(p.p)
      ? p.p.filter((q): q is Record<string, unknown> => isObj(q) && typeof q.k === 'string' && typeof q.s === 'string' && !!CHAR_KIND[q.s[0]]).map((q) => {
          const id = `#${(q.s as string).slice(1)}`;
          return { kind: q.k, source: { kind: CHAR_KIND[(q.s as string)[0]], id, name: id }, options: undiff({}, q.o), code: q.c ?? null };
        })
      : null;
    const named = typeof p.n === 'string' && p.n.trim().length > 0;
    const id = `f${figures.length + 1}`;
    sources.push({ kind, key });
    autoNamed.push(!named);
    figures.push({
      id,
      name: named ? p.n : `#${key}`,
      kind: p.k,
      source: { kind, id: `#${key}`, name: `#${key}` },
      ...(parts ? { parts } : {}),
      options: undiff({}, p.o),
      code: p.c ?? null,
      view: p.v ?? FIT_VIEW,
      looks: isObj(p.l) ? p.l : {},
      notes: Array.isArray(p.t) ? p.t : [],
      title: typeof p.h === 'string' ? p.h : '',
      labels: isObj(p.a) ? p.a : {},
      legend: p.g ?? null,
      size: p.z ?? null,
      inBatch: p.b !== 0,
    });
  }
  const look = undiff(base.look as unknown as Record<string, unknown>, v.L);
  const files = undiff(DEFAULT_FILES as unknown as Record<string, unknown>, v.F);
  const sel = typeof v.s === 'number' && Number.isInteger(v.s) && v.s >= 0 && v.s < figures.length ? v.s : 0;
  return { raw: { v: 1, figures, look, files, presets: [], selected: figures[sel]?.id ?? null }, sources, autoNamed };
}

/**
 * A link's figures put on the sources opened: each figure's source is the open source of its kind whose name has its
 * key, its options the catalogue's defaults under its own, an automatic name made again, log traces' keys back to the
 * log ids open. Figures whose source is not open are left out, counted in `missed` and kept in `rest` (null when
 * none), to be put on their source when it opens (a pair once accepted). The result is forms.ts' version 1 form for
 * `readExport`.
 */
export function resolveFigLink(link: FigLink, refs: readonly SourceRef[], autoName: AutoName): { raw: Record<string, unknown>; missed: number; rest: FigLink | null } {
  const byKey = new Map<string, SourceRef>();
  for (const r of refs) {
    const k = `${r.kind}:${logKey(r.name)}`;
    if (!byKey.has(k)) byKey.set(k, r);
  }
  const logIds = new Map<string, string>();
  for (const r of refs) if (r.kind !== 'sweep' && !isPairId(r.id)) logIds.set(`#${logKey(r.id)}`, r.id);
  const figs = (link.raw.figures as Record<string, unknown>[]) ?? [];
  const out: Record<string, unknown>[] = [];
  const rest: FigLink = { raw: { ...link.raw, figures: [] }, sources: [], autoNamed: [] };
  let selected: string | null = null;
  figs.forEach((f, i) => {
    const src = link.sources[i];
    const ref = src && byKey.get(`${src.kind}:${src.key}`);
    const parts = f.parts as { kind: string; source: SourceRef; options: Record<string, unknown> }[] | undefined;
    const at = parts?.map((p) => byKey.get(`${p.source.kind}:${p.source.id.slice(1)}`));
    if (!ref || at?.some((r) => !r)) {
      (rest.raw.figures as unknown[]).push(f);
      rest.sources.push(src);
      rest.autoNamed.push(link.autoNamed[i]);
      return;
    }
    const source = refOf(ref);
    const kind = String(f.kind);
    const looks = Object.fromEntries(Object.entries((f.looks as Record<string, unknown>) ?? {}).map(([id, l]) => {
      const m = LOG_TRACE.exec(id);
      const log = m && m[2][0] === '#' ? logIds.get(m[2]) : undefined;
      return [log ? `${m![1]}${log}` : id, l];
    }));
    const g = { ...f, id: `f${out.length + 1}`, source, looks, ...(parts ? { parts: parts.map((p, k) => ({ ...p, source: refOf(at![k]!), options: { ...defaultOptions(p.kind, isPair(at![k]!)), ...p.options } })) } : {}), options: { ...defaultOptions(kind, isPair(ref)), ...(f.options as Record<string, unknown>) }, name: link.autoNamed[i] ? autoName(ref, kind) : f.name };
    if (f.id === link.raw.selected) selected = g.id;
    out.push(g);
  });
  const missed = rest.sources.length;
  return { raw: { ...link.raw, figures: out, selected: selected ?? out[0]?.id ?? null }, missed, rest: missed ? rest : null };
}

// ── Text: compression and base64url ─────────────────────────────────────────────────────────────────────────────

function b64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

const canCompress = (): boolean => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function streamBytes(stream: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > max) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      parts.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return (await streamBytes(s, Number.MAX_SAFE_INTEGER))!;
}
async function inflate(bytes: Uint8Array, max: number): Promise<Uint8Array | null> {
  const s = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return streamBytes(s as ReadableStream<Uint8Array>, max);
}

/** The figures part of a link (the text after `inlx=`): `z` + base64url of the deflated short form, or `j` + base64url
 *  of its JSON where the browser cannot compress (`compress` false forces that, for tests). */
export async function figLinkText(doc: ExportDoc, autoName: AutoName, compress = canCompress()): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(packFigures(doc, autoName)));
  return compress ? `z${b64url(await deflate(json))}` : `j${b64url(json)}`;
}

/** The figures part of a page hash (`#…&inlx=…` or `#inlx=…`), or null when it has none. */
export function figLinkPart(hash: string): string | null {
  const m = new RegExp(`(?:^#|&)${FIG_LINK_KEY}=([^&]*)`).exec(hash);
  return m ? m[1] : null;
}

/** A link's figures read back: the figures, or why they are refused. */
export async function readFigLink(text: string): Promise<{ ok: true; value: FigLink } | { ok: false; why: string }> {
  if (text.length > FIG_LINK_MAX_CHARS) return { ok: false, why: `longer than ${FIG_LINK_MAX_CHARS} characters` };
  const bytes = unb64url(text.slice(1));
  if (!bytes) return { ok: false, why: 'not base64url' };
  let json: Uint8Array | null = bytes;
  if (text[0] === 'z') {
    if (!canCompress()) return { ok: false, why: 'this browser cannot decompress it' };
    json = await inflate(bytes, FIG_LINK_MAX_TEXT);
    if (!json) return { ok: false, why: 'not deflate data, or too large' };
  } else if (text[0] !== 'j' || bytes.length > FIG_LINK_MAX_TEXT) return { ok: false, why: 'not a figures link' };
  let v: unknown;
  try {
    v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  } catch {
    return { ok: false, why: 'not JSON' };
  }
  const r = unpackFigures(v);
  return r ? { ok: true, value: r } : { ok: false, why: 'not version 1' };
}

/** For tests and the notes: the sizes of a doc's figures part, compressed and not. */
export async function figLinkSizes(doc: ExportDoc, autoName: AutoName): Promise<{ json: number; plain: number; deflated: number }> {
  const json = JSON.stringify({ v: 1, figures: doc.figures, look: doc.look, files: doc.files });
  return { json: `j${b64url(new TextEncoder().encode(json))}`.length, plain: (await figLinkText(doc, autoName, false)).length, deflated: (await figLinkText(doc, autoName, true)).length };
}

