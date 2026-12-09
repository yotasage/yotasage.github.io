// U8d-2b (D43): the Markers tab's Notes list, a chunk of its own loaded by ../MarkersTable (so the table's chunk does
// not grow, and the first load carries neither). Every note of the document, grouped by its plot
// tab (this tab first; the others named), each with its text in a field (kept with Enter or by leaving the field: one
// undo entry "Edit note"/"Edit arrow"; Shift+Enter is a new line, Escape puts it back; a text box is never emptied
// here, an arrow's label may be), a Show button for a note the plot does not show now (it switches the plot to the
// note's tab and unit, scale or view), and Delete (one entry). Delete all is one entry "Delete all notes". The line
// `fft-notes-hidden` counts the notes of this tab the unit rule hides (lib/fft/state/notes.ts `notesHidden`) and offers
// a switch to each place they are kept for. Everything the page has comes in as props (the store, `t`, the notes and
// the plot's choices, and the FftPanels styles object: notes-U8b's lesson, an import of the CSS module here split a
// first-load chunk, B-JS +0.9 kB); this chunk imports only the pure notes module and the figure's words (which the
// scene chunk registers too: the list may come first).
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { FftNote, PlotChoices } from '../../../lib/fft/state/doc';
import type { FftStore } from '../../../lib/fft/state/store';
import type { PlotTabId } from '../../../lib/fft/types';
import type { TFunc } from '../../../lib/ui/i18n';
import { NOTE_TEXT_MAX, noteDelete, noteEdit, notesDelete, notesHidden, noteShown } from '../../../lib/fft/state/notes';
import '../../../lib/ui/i18nRegister/fftFigure';

export interface NotesListProps {
  /** styles/FftPanels.module.css from MarkersTable (an import here would share its first-load module with this chunk). */
  r: Record<string, string>;
  store: FftStore;
  t: TFunc;
  notes: readonly FftNote[];
  plot: PlotChoices;
}

const TABS: readonly PlotTabId[] = ['spectrum', 'time', 'harmonics', 'window', 'intnoise'];
const TAB_WORD: Record<PlotTabId, string> = {
  spectrum: 'fft.plot.tabSpectrum',
  time: 'fft.plot.tabTime',
  harmonics: 'fft.plot.tabHarmonics',
  window: 'fft.plot.tabWindow',
  intnoise: 'fft.plot.tabIntNoise',
};
const DB_UNITS: readonly string[] = ['dBFS', 'dBV', 'dBm'];

type Place = Pick<FftNote, 'unit' | 'scale' | 'view'>;

/** A place's words without its tab: "dBV · Tone level", "NSD", "Response". */
function placeWords(p: Place, t: TFunc): string {
  if (p.view) return t(p.view === 'shape' ? 'fft.plot.winShape' : 'fft.plot.winResponse');
  if (!p.unit) return '';
  return DB_UNITS.includes(p.unit) ? `${p.unit} · ${t(p.scale === 'noise' ? 'fft.plot.scaleNoise' : 'fft.plot.scaleTone')}` : p.unit;
}

/** The plot choices that show a note (or a place of a tab): its tab and its unit and scale, or its view. */
function choicesOf(tab: PlotTabId, p: Place): Partial<PlotChoices> {
  if (tab === 'window' && p.view) return { tab, windowView: p.view };
  if (tab === 'spectrum' && p.unit) return { tab, yUnit: p.unit, ...(p.scale ? { scale: p.scale } : {}) };
  return { tab };
}

export default function NotesList({ r, store, t, notes, plot }: NotesListProps) {
  const here = { tab: plot.tab, yUnit: plot.yUnit, scale: plot.scale, windowView: plot.windowView };
  const hidden = notesHidden(notes, here);
  const nameOf = (n: FftNote) => t(n.kind === 'arrow' ? 'fft.notes.kindArrow' : 'fft.notes.kindText', { n: n.id.slice(1) });
  const show = (choices: Partial<PlotChoices>) => store.dispatch({ type: 'plot', patch: choices });
  // This tab first, then the others in the tabs' order.
  const order = [plot.tab, ...TABS.filter((x) => x !== plot.tab)];
  const groups = order.map((tab) => ({ tab, list: notes.filter((n) => n.tab === tab) })).filter((g) => g.list.length);

  return (
    <section className={r.notesList} data-testid="fft-notes-list" data-count={notes.length} aria-labelledby="fft-notes-title">
      <div className={r.notesHead}>
        <h3 id="fft-notes-title" className={r.notesTitle}>
          {t('fft.notes.title')} <span className={r.notesCount}>({notes.length})</span>
        </h3>
        {notes.length > 0 && (
          <button type="button" className={r.notesBtn} data-testid="fft-notes-remove-all" onClick={() => store.dispatch(notesDelete(undefined, notes))}>
            {t('fft.notes.removeAll')}
          </button>
        )}
      </div>
      {hidden.count > 0 && (
        <p className={r.notesHidden} data-testid="fft-notes-hidden" data-count={hidden.count}>
          <span>{hidden.count === 1 ? t('fft.notes.hiddenOne') : t('fft.notes.hiddenMany', { count: hidden.count })}</span>{' '}
          {hidden.places.map((p, i) => (
            <button key={i} type="button" className={r.notesBtn} data-testid="fft-notes-hidden-show" onClick={() => show(choicesOf(plot.tab, p))}>
              {t('fft.notes.showIn', { place: placeWords(p, t) })}
            </button>
          ))}
        </p>
      )}
      {notes.length === 0 && (
        <p className={r.dockEmpty} data-testid="fft-notes-empty">
          {t('fft.notes.empty')}
        </p>
      )}
      {groups.map(({ tab, list }) => (
        <div key={tab} role="group" aria-label={t(TAB_WORD[tab])} className={r.notesGroup} data-testid="fft-notes-group" data-tab={tab}>
          <h4 className={r.notesTab}>{t(TAB_WORD[tab])}</h4>
          <ul className={r.notesRows}>
            {list.map((n) => {
              const name = nameOf(n);
              const shown = noteShown(n, here);
              const where = placeWords(n, t);
              const place = where ? `${t(TAB_WORD[n.tab])} · ${where}` : t(TAB_WORD[n.tab]);
              return (
                <li key={n.id} className={r.noteRow} data-testid="fft-note-row" data-id={n.id} data-tab={n.tab} data-kind={n.kind} data-shown={shown ? '1' : '0'}>
                  <span className={r.noteName}>
                    {name}
                    <span className={r.notePlace}>{shown ? t('fft.notes.here') : place}</span>
                  </span>
                  <NoteText
                    r={r}
                    id={n.id}
                    text={n.text}
                    label={t('fft.notes.textOf', { name })}
                    keepEmpty={n.kind === 'arrow'}
                    onCommit={(text) => store.dispatch(noteEdit(n.id, text, n.kind))}
                  />
                  <span className={r.noteActions}>
                    {!shown && (
                      <button
                        type="button"
                        className={r.notesBtn}
                        data-testid={`fft-note-show-${n.id}`}
                        title={t('fft.notes.showTip', { name, place })}
                        aria-label={t('fft.notes.showTip', { name, place })}
                        onClick={() => show(choicesOf(n.tab, n))}
                      >
                        {t('fft.notes.show')}
                      </button>
                    )}
                    <button
                      type="button"
                      className={r.markRemove}
                      data-testid={`fft-note-remove-${n.id}`}
                      aria-label={t('fft.notes.remove', { name })}
                      title={t('fft.notes.remove', { name })}
                      onClick={() => store.dispatch(noteDelete(n.id, n.kind))}
                    >
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {notes.length > 0 && <p className={r.cursorsKeys}>{t('fft.notes.keys')}</p>}
    </section>
  );
}

/** A note's text, edited in place: kept with Enter or by leaving the field (one entry), Shift+Enter a new line, Escape puts it back. */
function NoteText({ r, id, text, label, keepEmpty, onCommit }: { r: Record<string, string>; id: string; text: string; label: string; keepEmpty: boolean; onCommit: (text: string) => void }) {
  const [draft, setDraft] = useState(text);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(text);
  }, [text]);
  const commit = () => {
    if (!editing.current) return;
    editing.current = false;
    // A text box keeps its text when emptied here (Delete removes the note); an arrow's label may be empty.
    if (!draft.trim() && !keepEmpty) return setDraft(text);
    if (draft !== text) onCommit(draft);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      editing.current = false;
      setDraft(text);
    }
  };
  return (
    <textarea
      className={r.noteText}
      data-testid={`fft-note-text-${id}`}
      value={draft}
      rows={Math.min(4, Math.max(1, draft.split('\n').length))}
      maxLength={NOTE_TEXT_MAX}
      aria-label={label}
      spellCheck={false}
      onChange={(e) => {
        editing.current = true;
        setDraft(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}
