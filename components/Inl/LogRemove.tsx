/**
 * W5a (D59): removing a log or one of its files. Each remove is one undo entry, the grouping edit `{ kind: 'remove',
 * parts }` added after the others (useInlSession `commit`), so Undo brings the log back with its pair, links, selection
 * and headline reference (they are left out only in the view, lib/inl/removed.ts). The parts stay in the worker until
 * Close all, so Undo is instant. No dialog, as the plotter. The status line says what went and which key brings it back
 * (`RemoveNote`), while that remove is the last undo entry.
 */
import { useSyncExternalStore } from 'react';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import type { InlSession } from './useInlSession';
import { logName } from './logLook';
import s from '../../styles/InlShell.module.css';

interface Said {
  /** The undo entry's label: the note shows while it is the last entry. */
  label: string;
  kind: 'log' | 'file';
  name: string;
  file: string;
}

let said: Said | null = null;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
function say(next: Said): void {
  said = next;
  for (const f of listeners) f();
}

function commitRemove(x: InlSession, label: string, parts: readonly string[]): void {
  // W5d (D65): the other parts held now, so files opened later group as if these were not open.
  const open = (x.logs?.parts ?? []).map((q) => q.id).filter((id) => !parts.includes(id));
  x.commitWith(label, (e) => ({ ...e, edits: [...e.edits, { kind: 'remove', parts: [...parts], open }] }));
}

/** Removes the whole log (all its parts): one undo entry "remove log A". */
export function removeLog(x: InlSession, t: TFunc, log: LogInfo): void {
  const name = logName(x.edit, log);
  const label = t('inl.undo.removeLog', { name });
  commitRemove(x, label, log.parts);
  say({ label, kind: 'log', name, file: '' });
}

/** Removes one file of a log: one undo entry "remove file A1.CSV" (the whole log when it is its only file). */
export function removeFile(x: InlSession, t: TFunc, log: LogInfo, part: string): void {
  if (log.parts.length <= 1) return removeLog(x, t, log);
  const name = logName(x.edit, log);
  const file = x.logs?.parts.find((q) => q.id === part)?.fileName ?? part;
  const label = t('inl.undo.removeFile', { file });
  commitRemove(x, label, [part]);
  say({ label, kind: 'file', name, file });
}

/** Undo's key as this device writes it. */
const undoKey = (): string => (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z');

/** The status line's words after a remove, while it is the last undo entry (gone after Undo, back after Redo). */
export function RemoveNote({ x }: { x: InlSession }) {
  const { t } = useI18n();
  const n = useSyncExternalStore(subscribe, () => said, () => null);
  const on = !!n && x.undoLabel === n.label;
  const text = !n || !on ? '' : n.kind === 'log' ? t('inl.remove.saidLog', { name: n.name, key: undoKey() }) : t('inl.remove.saidFile', { file: n.file, name: n.name, key: undoKey() });
  // Always there (empty when nothing was just removed), so a screen reader hears the words when they come.
  return (
    <span className={s.removeNote} role="status" data-testid="inl-remove-note" data-kind={on ? n?.kind : undefined} title={text || undefined}>
      {text}
    </span>
  );
}
