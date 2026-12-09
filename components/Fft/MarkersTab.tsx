// U3c (ux.md §5): the dock's Markers tab, the one home of the markers' actions besides the plot's keys. The automatic
// markers the figure draws (f₀, f₁, H2–H8, the largest spur) are listed read-only first, then the visitor's pinned
// markers, each with its name (edited in place: one undo entry when it is kept with Enter or by leaving the field,
// Escape puts it back), frequency, level in the plotted unit and scale, its level re f₀ in dBc (per bin, as drawn; a two-tone record's re the stronger tone, which the head names, U7g) and a
// remove button (one undo entry). A row's click selects that marker (the plot rings it, Delete removes it; ./pageMarks).
// After a new fs or N a marker keeps its frequency; one beyond the new spectrum is listed as hidden and the status line
// says so once for that grid (as ./CursorReadout does for the cursors). Mounted by FftTool beside CursorReadout.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { AnalysisResult } from '../../lib/fft/types';
import { marksOn } from '../../lib/fft/state/marks';
import { selectPlot, type FftState, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { plotLevel } from '../../lib/fft/dsp/spectrum';
import { fmtDb, fmtFreqAt } from '../../lib/fft/format';
import { spectrumYMeta, type AxisWords } from '../../lib/fft/plot/spectrumY';
import { useI18n } from '../../lib/ui/i18n';
import type { DockHost } from './dock';
import { gridOf } from './usePlotCursors';
import { markerName } from './usePlotScene';
import { pageMarks, useSignal } from './pageMarks';
import { into } from './portal';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

const selectMarkers = (s: FftState) => s.history.present.markers;
const selectGrid = (s: FftState) => s.history.present.binGrid;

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

interface Props {
  store: FftStore;
  result: AnalysisResult;
  readout: HTMLElement | null;
  dock: DockHost | undefined;
}

export default function MarkersTab({ store, result, readout, dock }: Props) {
  const { t } = useI18n();
  const docMarkers = useFftStore(store, selectMarkers);
  const binGrid = useFftStore(store, selectGrid);
  const plot = useFftStore(store, selectPlot);
  const marks = pageMarks(store);
  const selected = useSignal(marks.selected);
  const grid = gridOf(result);
  const on = marksOn({ markers: docMarkers, binGrid, cursors: { active: 'a' } }, grid);

  // The re-bin note: once per new grid that leaves markers out; gone with the next change of the markers.
  const [note, setNote] = useState<string | null>(null);
  const said = useRef(new Set<string>());
  const droppedIds = on.dropped.markers.map((m) => m.id).join(',');
  const gridKey = `${grid.df}:${grid.bins}`;
  useEffect(() => {
    if (!droppedIds) {
      setNote(null);
      return;
    }
    const key = `${gridKey}:${droppedIds}`;
    if (said.current.has(key)) return;
    said.current.add(key);
    const ids = droppedIds.split(',');
    const one = docMarkers.find((m) => m.id === ids[0]);
    setNote(ids.length > 1 ? t('fft.marker.droppedMany', { count: ids.length }) : t('fft.marker.dropped', { name: one ? markerName(one) : ids[0] }));
    // docMarkers is read for the name only; the note follows the grid and the dropped ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridKey, droppedIds, t]);
  const firstMarkers = useRef(docMarkers);
  useEffect(() => {
    if (firstMarkers.current === docMarkers) return;
    firstMarkers.current = docMarkers;
    setNote(null);
  }, [docMarkers]);

  const statusNote = note ? (
    <span className={styles.cursorStatus} role="status" data-testid="fft-marker-note">
      {note}
    </span>
  ) : null;
  const tabShown = !!dock?.el && dock.shown && dock.tab === 'markers';
  if (!tabShown) return <>{into(readout, statusNote)}</>;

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
    <>
      {into(readout, statusNote)}
      {into(dock!.el, (
        <div className={r.markersTab} data-testid="fft-markers-tab" data-count={on.markers.length} data-auto={auto.length} data-selected={selected ?? ''}>
          <div className={styles.tableScroll}>
            <table className={styles.table} aria-label={t('fft.marker.title')}>
              <thead>
                <tr>
                  <th>{t('fft.marker.name')}</th>
                  <th className={styles.numHead}>{t('fft.marker.f')}</th>
                  <th className={styles.numHead}>{t('fft.marker.level')}</th>
                  <th className={styles.numHead} data-testid="fft-marker-dbc-head">{t2 ? t('fft.marker.dbc').replace('f₀', t2.refinedFreqHz < result.tone.refinedFreqHz ? 'f₂' : 'f₁') : t('fft.marker.dbc')}</th>
                  <th />
                </tr>
              </thead>
              <tbody aria-label={t('fft.marker.auto')}>
                {auto.map((row) => (
                  <tr key={row.id} data-testid="fft-marker-row" data-kind="auto" data-id={row.id} data-bin={row.bin}>
                    <th scope="row">{row.name}</th>
                    {nums(row)}
                    <td />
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
          {docMarkers.length >= 64 && <p className={r.dockEmpty}>{t('fft.marker.full')}</p>}
          <p className={r.cursorsKeys}>{t('fft.marker.keys')}</p>
        </div>
      ))}
    </>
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
