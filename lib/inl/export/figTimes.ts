/**
 * K28 (BL711): markers kept by a time (the Drift, Drift model and Auxiliary charts, pyspec/marks.ts) in the Export tab's
 * figures follow a time correction typed after they were made, as the chart's own do (timeCorrection.ts `withTimes`).
 * Each such marker holds the correction its time is on (`MarkerNote.on`), so it moves by the difference whenever the
 * two are not the same: a correction typed, changed, undone or taken away while the tab was closed, a figure brought
 * back by the tab's own Undo, or one kept from another visit. A marker without one is taken as on the correction now.
 * Plain TypeScript, in the part `exportTab`.
 */
import type { InlEditState } from '../../../components/Inl/useInlSession';
import type { ExportFigure } from '../exportTab/doc';
import { PART_IDS } from '../exportTab/parts';
import type { MarkerNote } from '../plot/annotateForm';
import { correctTime, stampedTime, type TimeCorrection } from '../timeCorrection';
import type { LogInfo } from '../worker/protocol';

/** A source's clock: its log's correction and first reading (before it). */
interface SourceClock {
  on: TimeCorrection;
  t0: number;
}
const BY_TIME = new Set(['drift', 'model', 'aux']);

/** The clock of every source with one: each log's, and a pair's (P's). */
function clocksOf(edit: Pick<InlEditState, 'times' | 'pairs'>, logs: readonly LogInfo[]): Map<string, SourceClock> {
  const out = new Map<string, SourceClock>();
  for (const l of logs) {
    const c = edit.times?.[l.id];
    out.set(l.id, { on: { factor: c?.factor ?? 1, offsetMs: c?.offsetMs ?? 0 }, t0: l.time?.t0Ms ?? l.startMs ?? 0 });
  }
  for (const q of edit.pairs ?? []) {
    const c = out.get(q.p);
    if (c) out.set(q.as ?? 'pair', c);
  }
  return out;
}

/** The figures with their time markers on the corrections of `edit` (the same array when none moves). */
export function figuresOnTimes(figs: readonly ExportFigure[], edit: Pick<InlEditState, 'times' | 'pairs'>, logs: readonly LogInfo[]): readonly ExportFigure[] {
  let clocks: Map<string, SourceClock> | null = null;
  let any = false;
  const next = figs.map((f) => {
    let changed = false;
    const notes = f.notes.map((note) => {
      if (note.kind !== 'marker') return note;
      const n = note as unknown as MarkerNote;
      const part = f.parts?.[PART_IDS.findIndex((id) => n.trace.startsWith(`${id}:`))];
      const of = f.parts ? part : f;
      if (!of || !BY_TIME.has(of.kind)) return note;
      const c = (clocks ??= clocksOf(edit, logs)).get(of.source.id);
      if (!c || (n.on && n.on.factor === c.on.factor && n.on.offsetMs === c.on.offsetMs)) return note;
      changed = true;
      return { ...note, ...(n.on ? { code: Math.round(correctTime(stampedTime(n.code, n.on, c.t0), c.on, c.t0)) } : {}), on: c.on };
    });
    if (!changed) return f;
    any = true;
    return { ...f, notes };
  });
  return any ? next : figs;
}
