// U3c (ux.md §5): the dock's Markers tab, the one home of the markers' actions besides the plot's keys. U8b: this part
// stays on the first load for the re-bin note only (after a new fs or N a marker keeps its frequency; one beyond the
// new spectrum is listed as hidden and the status line says so once for that grid, as ./CursorReadout does for the
// cursors); the tab's table is ./MarkersTable, loaded on first use (./lazy) and fetched when the page is idle. Mounted
// by FftTool beside CursorReadout.
import { useEffect, useRef, useState } from 'react';
import type { AnalysisResult } from '../../lib/fft/types';
import { marksOn } from '../../lib/fft/state/marks';
import type { FftState, FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { useI18n } from '../../lib/ui/i18n';
import type { DockHost } from './dock';
import { gridOf } from './usePlotCursors';
import { markerName } from './usePlotScene';
import { pageMarks, useSignal } from './pageMarks';
import { into } from './portal';
import { MarkersTable, preloadMarkersTable } from './lazy';
import styles from '../../styles/Fft.module.css';

const selectMarkers = (s: FftState) => s.history.present.markers;
const selectGrid = (s: FftState) => s.history.present.binGrid;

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
  const grid = gridOf(result);
  const on = marksOn({ markers: docMarkers, binGrid, cursors: { active: 'a' } }, grid);
  const marks = pageMarks(store);
  const selected = useSignal(marks.selected);
  // The table's chunk is fetched when the page is idle, so the tab rarely waits for it.
  useEffect(() => preloadMarkersTable(), []);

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
  return (
    <>
      {into(readout, statusNote)}
      {tabShown && into(dock!.el, (
        <MarkersTable store={store} result={result} on={on} binGrid={binGrid} full={docMarkers.length >= 64} marks={marks} selected={selected} markerName={markerName} />
      ))}
    </>
  );
}
