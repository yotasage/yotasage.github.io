// U8b (moved out of ./MarkersTab, which keeps the re-bin note on the status line): the dock's Markers tab's table, loaded
// with `next/dynamic` the first time the tab is shown (./lazy `MarkersTable`, "Loading…" after 150 ms) and fetched when
// the page is idle before that, so the first load does not carry it (B-JS). The automatic markers the figure draws (f₀,
// f₁, H2–H8, the largest spur) are listed read-only first, then the visitor's pinned markers, each with its name (edited
// in place: one undo entry when it is kept with Enter or by leaving the field, Escape puts it back), frequency, level in
// the plotted unit and scale, its level re f₀ in dBc (per bin, as drawn; a two-tone record's re the stronger tone, which
// the head names, U7g) and a remove button (one undo entry). A row's click selects that marker (the plot rings it,
// Delete removes it; ./pageMarks). A marker beyond the spectrum after a new fs or N is listed as hidden. The page's own
// modules (the markers on the grid, the selection, the names) come as props from ./MarkersTab: an import of them here
// would make them modules shared with this chunk, out of the page's hoisted first-load module (B-JS +0.3 kB measured).
// U8d-2b (D43): under the table, the Notes list (./notes/NotesList, a chunk of its own; "Loading…" after 150 ms), given
// this file's FftPanels styles: its own import of them split a first-load chunk in two (B-JS +0.9 kB measured).
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { AnalysisResult } from '../../lib/fft/types';
import type { MarksOnGrid } from '../../lib/fft/state/marks';
import type { BinGrid, Marker } from '../../lib/fft/state/doc';
import { selectPlot, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { plotLevel } from '../../lib/fft/dsp/spectrum';
import { fmtDb, fmtFreqAt } from '../../lib/fft/format';
import { spectrumYMeta, type AxisWords } from '../../lib/fft/plot/spectrumY';
import { useI18n } from '../../lib/ui/i18n';
import { loadScene } from './useScene';
import type { PageMarks } from './pageMarks';
import type NotesListComponent from './notes/NotesList';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

type NotesListType = typeof NotesListComponent;
let notesList: NotesListType | null = null;
let notesListLoad: Promise<NotesListType> | null = null;
/** The list's chunk (once; a failed fetch is tried again on the next mount). */
const loadNotesList = () =>
  // @ts-expect-error TS2835 (see ./lazy).
  (notesListLoad ??= (import('./notes/NotesList') as Promise<{ default: NotesListType }>).then((m) => (notesList = m.default), (e) => {
    notesListLoad = null;
    throw e;
  }));
// Fetched with this chunk (which comes when the page is idle), so the tab rarely waits for the list.
if (typeof window !== 'undefined') void loadNotesList().catch(() => {});

/** The Notes list once its chunk is here, "Loading…" after 150 ms until then. */
function NotesList(props: Parameters<NotesListType>[0]) {
  const [List, setList] = useState<NotesListType | null>(() => notesList);
  useEffect(() => {
    if (List) return;
    let live = true;
    loadNotesList().then((c) => live && setList(() => c), () => {});
    return () => {
      live = false;
    };
  }, [List]);
  return List ? <List {...props} /> : <ListWait />;
}

/** ./lazy's FftLazyLoading written out (an import of ./lazy would share a first-load module with this chunk). */
function ListWait() {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), 150);
    return () => window.clearTimeout(id);
  }, []);
  return shown ? (
    <div className={styles.lazyInline} role="status" data-testid="fft-lazy-loading">
      <span className={styles.lazySpin} aria-hidden="true" />
      {t('fft.lazy.loading')}
    </div>
  ) : null;
}

const NO_NOTES: never[] = [];

const fText = fmtFreqAt;
const dB = (x: number, d = 2) => fmtDb(x, d, '');

interface Row {
  id: string;
  name: string;
  bin: number;
  f: number;
  level: number;
  dbc: number;
}

export interface MarkersTableProps {
  store: FftStore;
  result: AnalysisResult;
  /** The pinned markers on this spectrum's grid and those left out (lib/fft/state/marks `marksOn`). */
  on: MarksOnGrid;
  binGrid: BinGrid | null;
  /** The document holds the most markers it keeps (64). */
  full: boolean;
  marks: PageMarks;
  selected: string | null;
  markerName: (m: Marker) => string;
}

export default function MarkersTable({ store, result, on, binGrid, full, marks, selected, markerName }: MarkersTableProps) {
  const { t } = useI18n();
  const plot = useFftStore(store, selectPlot);
  // U8c-2 (D42): ↺ on a row whose callout is moved (on Spectrum or Integrated noise) puts it back on both, one entry.
  const labels = useFftStore(store, (s) => s.history.present.labels);
  const notes = useFftStore(store, (s) => s.history.present.notes) ?? NO_NOTES;
  const labelReset = (row: string, id: string, name: string) =>
    labels?.spectrum?.[id] || labels?.intnoise?.[id] ? (
      <button
        type="button"
        className={r.markRemove}
        data-testid={`fft-marker-label-reset-${row}`}
        aria-label={t('fft.undo.labelReset', { name })}
        title={t('fft.undo.labelReset', { name })}
        onClick={() => void loadScene().then((m) => store.dispatch(m.labelEdit({ type: 'labels', ids: [id], label: { key: 'fft.undo.labelReset', params: { name } } })))}
      >
        ↺
      </button>
    ) : null;

  // The levels in the plotted unit and scale, per bin of the analysed spectrum (as the figure draws the markers).
  const sp = result.spectrum;
  const unit = plot.yUnit;
  const level = plotLevel(sp, unit, plot.scale);
  const axis: AxisWords = (k, p) => t(k, p);
  const levelUnit = spectrumYMeta({ ...result, cztView: undefined }, unit, plot.scale, axis).unit;
  const n = sp.power.length;
  const p0 = sp.power[Math.min(n - 1, Math.max(0, result.tone.bin))];
  const rowAt = (id: string, name: string, bin: number, f = bin * sp.df): Row => {
    const p = sp.power[Math.min(n - 1, Math.max(0, bin))];
    return { id, name, bin, f, level: level(p), dbc: 10 * Math.log10(p / p0) };
  };
  // U7d: a two-tone record's f₁ (lower) and f₂ (upper) and its IMD products, as the plot marks them (lib/fft/tonePair.ts,
  // written out here so the first load takes no shared module); else f₀ and H2–H8.
  const t2 = result.setup.twoToneMode ? result.secondTone : null;
  const auto: Row[] = t2
    ? [result.tone, t2].sort((a, b) => a.refinedFreqHz - b.refinedFreqHz).map((x, i) => rowAt(`f${i + 1}`, i ? 'f₂' : 'f₁', x.bin, x.freqHz))
    : [rowAt('f0', 'f₀', result.tone.bin, result.tone.freqHz)];
  if (t2) result.imTones.forEach((im, i) => auto.push(rowAt(`IM${i}`, im.label, im.bin, im.freqHz)));
  else for (const h of result.harmonics.slice(0, 7)) auto.push(rowAt(`H${h.order}`, `H${h.order}`, h.bin, h.foldedFreqHz));
  const spur = result.worstNonHarmonicSpur;
  if (spur) auto.push(rowAt('spur', t('fft.marker.spur'), spur.bin, spur.freqHz));
  const pinned = on.markers.map((m) => ({ ...rowAt(m.id, markerName(m), m.bin), named: m.name !== undefined }));

  const select = (id: string) => marks.selected.set(id);
  const remove = (id: string) => {
    if (marks.selected.get() === id) marks.selected.set(null);
    store.dispatch({ type: 'removeMarker', id });
  };
  const nums = (row: Row) => (
    <>
      <td className={styles.numCell} data-testid="fft-marker-f" data-value={String(row.f)}>{fText(row.f, sp.df)}</td>
      <td className={styles.numCell} data-testid="fft-marker-level" data-value={String(row.level)}>{dB(row.level)} {levelUnit}</td>
      <td className={styles.numCell} data-testid="fft-marker-dbc" data-value={String(row.dbc)}>{dB(row.dbc)}</td>
    </>
  );

  return (
        <div className={r.markersTab} data-testid="fft-markers-tab" data-count={on.markers.length} data-auto={auto.length} data-selected={selected ?? ''}>
          <div className={styles.tableScroll}>
            <table className={styles.table} aria-label={t('fft.marker.title')}>
              <thead>
                <tr>
                  <th>{t('fft.marker.name')}</th>
                  <th className={styles.numHead}>{t('fft.marker.f')}</th>
                  <th className={styles.numHead}>{t('fft.marker.level')}</th>
                  <th className={styles.numHead} data-testid="fft-marker-dbc-head">{t2 ? t('fft.marker.dbc').replace('f₀', t2.refinedFreqHz < result.tone.refinedFreqHz ? 'f₂' : 'f₁') : t('fft.marker.dbc')}</th>
                  {/* U8d-3: the remove column has no header (a td, so axe's empty-table-header does not apply). */}
                  <td />
                </tr>
              </thead>
              <tbody aria-label={t('fft.marker.auto')}>
                {auto.map((row) => (
                  <tr key={row.id} data-testid="fft-marker-row" data-kind="auto" data-id={row.id} data-bin={row.bin}>
                    <th scope="row">{row.name}</th>
                    {nums(row)}
                    <td>{labelReset(row.id, row.id, row.name)}</td>
                  </tr>
                ))}
              </tbody>
              <tbody aria-label={t('fft.marker.pinned')}>
                {pinned.map((row) => (
                  <tr
                    key={row.id}
                    data-testid="fft-marker-row"
                    data-kind="pinned"
                    data-pinned="1"
                    data-id={row.id}
                    data-bin={row.bin}
                    data-selected={selected === row.id ? '1' : '0'}
                    aria-selected={selected === row.id}
                    onClick={(e) => {
                      if (!(e.target instanceof HTMLElement && e.target.closest('input, button'))) select(row.id);
                    }}
                  >
                    <th scope="row">
                      <NameField id={row.id} name={row.named ? row.name : ''} placeholder={row.id.toUpperCase()} label={t('fft.marker.rename', { name: row.name })}
                        onFocus={() => select(row.id)}
                        onCommit={(name) => store.dispatch({ type: 'renameMarker', id: row.id, name })} />
                    </th>
                    {nums(row)}
                    <td>
                      {labelReset(row.id, `pin-${row.id}`, row.name)}
                      <button type="button" className={r.markRemove} data-testid={`fft-marker-remove-${row.id}`} aria-label={t('fft.marker.remove', { name: row.name })} title={t('fft.marker.remove', { name: row.name })} onClick={() => remove(row.id)}>
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
                {on.dropped.markers.map((m) => (
                  <tr key={m.id} data-testid="fft-marker-row" data-kind="pinned" data-dropped="1" data-id={m.id}>
                    <th scope="row">{markerName(m)}</th>
                    <td className={styles.numCell}>{binGrid ? fText(m.bin * binGrid.df, sp.df) : '—'}</td>
                    <td colSpan={2}>{t('fft.marker.hidden')}</td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {on.markers.length === 0 && on.dropped.markers.length === 0 && <p className={r.dockEmpty} data-testid="fft-markers-empty">{t('fft.marker.empty')}</p>}
          {full && <p className={r.dockEmpty}>{t('fft.marker.full')}</p>}
          <p className={r.cursorsKeys}>{t('fft.marker.keys')}</p>
          <NotesList r={r} store={store} t={t} notes={notes} plot={plot} />
        </div>
        );
}

/** A marker's name, edited in place: kept with Enter or by leaving the field (one undo entry), Escape puts it back. */
function NameField({ id, name, placeholder, label, onCommit, onFocus }: {
  id: string;
  name: string;
  placeholder: string;
  label: string;
  onCommit: (name: string | null) => void;
  onFocus: () => void;
}) {
  const [draft, setDraft] = useState(name);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(name);
  }, [name]);
  const commit = () => {
    editing.current = false;
    const next = draft.trim();
    if (next !== name) onCommit(next ? next : null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      editing.current = false;
      setDraft(name);
      requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
    }
  };
  return (
    <input
      type="text"
      className={r.markName}
      data-testid={`fft-marker-name-${id}`}
      value={draft}
      placeholder={placeholder}
      maxLength={48}
      aria-label={label}
      spellCheck={false}
      onFocus={onFocus}
      onChange={(e) => {
        editing.current = true;
        setDraft(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}
