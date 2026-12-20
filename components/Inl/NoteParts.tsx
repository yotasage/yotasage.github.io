/**
 * V5b: the parts of a chart's notes outside its canvas (ChartNotes.tsx renders them beside the chart box, outside its
 * `role=img`): the inline editor over the chart (`inl-ann-input`: Enter keeps, Escape cancels, the focus leaving keeps;
 * K14: a textarea, Shift+Enter a new line in a text box or an arrow's label, its title the rich-text hint),
 * the selected note's popover (`inl-ann-pop`: colour `inl-ann-colour` with the plotter's ColorSwatchPicker, text size
 * `inl-ann-size`, `inl-ann-edit`, `inl-ann-delete`) and the line naming the orphaned markers (`inl-ann-orphans`, with
 * `inl-ann-orphans-delete`).
 */
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { NOTE_KIND_KEYS, type InlNote } from '../../lib/inl/plot/annotate';
import ColorSwatchPicker from './SwatchPart';
import { selectedNote, useOrphans } from './plotNotes';
import { deleteNote, deleteNotes } from './noteOps';
import PlSelect from '../Plotter/PlSelect';
import rs from '../../styles/InlResults.module.css';

/** A note being written: new (not yet in the state) or one already there, and where the editor sits (viewport px). */
export interface Editing {
  note: InlNote;
  isNew: boolean;
  x: number;
  y: number;
}

type Key = Parameters<ReturnType<typeof useI18n>['t']>[0];

const clampX = (x: number, w: number) => Math.max(4, Math.min(x, (typeof window === 'undefined' ? 1000 : window.innerWidth) - w - 4));

export function NoteEditor({ editing, onDone }: { editing: Editing; onDone(text: string | null): void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const done = useRef(false);
  const [text, setText] = useState(editing.note.text ?? '');
  // K14 (BL434): a text box's and an arrow's text take several lines (Shift+Enter), as the plotter's editor; a marker's one.
  const multi = editing.note.kind !== 'marker';
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const end = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  const what = t(NOTE_KIND_KEYS[editing.note.kind] as Key);
  const rows = Math.min(8, text.split('\n').length);
  return (
    <textarea
      ref={ref}
      className={rs.noteEditor}
      style={{ left: clampX(editing.x, 224), top: Math.max(4, editing.y) }}
      value={text}
      rows={rows}
      maxLength={1000}
      aria-label={t('inl.ann.editor', { what })}
      aria-multiline={multi}
      placeholder={t(multi ? 'inl.ann.editorHintLines' : 'inl.ann.editorHint')}
      title={t('inl.ann.richHint')}
      data-testid="inl-ann-input"
      data-note={editing.note.id}
      onChange={(e) => setText(multi ? e.target.value : e.target.value.replace(/\r?\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !(e.shiftKey && multi)) {
          e.preventDefault();
          end(text);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          end(null);
        }
      }}
      onBlur={() => end(text)}
    />
  );
}

const SIZES = [9, 10, 11, 12, 14, 16, 20, 24];

export function NotePopover({ note, ink, x, y, onColour, onSize, onEdit }: {
  note: InlNote;
  ink: string;
  x: number;
  y: number;
  onColour(hex: string): void;
  onSize(size: number | null): void;
  onEdit(): void;
}) {
  const { t } = useI18n();
  const what = t(NOTE_KIND_KEYS[note.kind] as Key);
  const size = note.fontSize;
  return (
    <div className={rs.notePop} style={{ left: clampX(x, 300), top: y }} role="group" aria-label={t('inl.ann.pop', { what })} data-testid="inl-ann-pop" data-note={note.id} data-kind={note.kind}>
      <span className={rs.notePopName}>{t('inl.ann.pop', { what })}</span>
      <ColorSwatchPicker value={note.color || ink} ariaLabel={t('inl.ann.colour', { what })} testId="inl-ann-colour" onChange={onColour} />
      <span className={rs.sizePick} title={t('inl.ann.size')}>
        <PlSelect<string> ariaLabel={t('inl.ann.size')} value={size ? String(size) : ''} testId="inl-ann-size" onChange={(v) => onSize(v ? Number(v) : null)}
          options={[['', t('inl.ann.sizeAuto')], ...SIZES.map((s): readonly [string, string] => [String(s), `${s} px`]), ...(size && !SIZES.includes(size) ? [[String(size), `${size} px`] as const] : [])]} />
      </span>
      <button type="button" className={rs.looksBtn} onClick={onEdit} data-testid="inl-ann-edit">{t('inl.ann.edit')}</button>
      <button
        type="button"
        className={rs.looksBtn}
        onClick={() => {
          const s = selectedNote();
          if (s) deleteNote(s.key, s.id);
        }}
        data-testid="inl-ann-delete"
      >
        {t('inl.ann.delete')}
      </button>
    </div>
  );
}

export function NoteOrphans({ chartKey }: { chartKey: string }) {
  const { t } = useI18n();
  const ids = useOrphans(chartKey);
  if (!ids.length) return null;
  return (
    <div className={rs.noteOrphans} role="status" data-testid="inl-ann-orphans" data-ids={ids.join(' ')}>
      <span>{t('inl.ann.orphans', { n: ids.length })}</span>
      <button type="button" className={rs.looksBtn} onClick={() => deleteNotes(chartKey, ids)} data-testid="inl-ann-orphans-delete">{t('inl.ann.orphansDelete')}</button>
    </div>
  );
}
