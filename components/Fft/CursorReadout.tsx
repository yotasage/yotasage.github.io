// U3b (ux.md §5): the numbers of cursors A and B, on the status line (one line) and in the dock's Cursors tab (every
// number of U3a): at A and B the frequency, the level in the plotted unit and the density; between them Δf, ΔdB, the
// band power, the integrated noise as the analysis counts it (its claimed bins filled or left out, said in a note), the
// mean density and the SNR over the band. The worker reads them (lib/fft/cursors.ts through `cursorsAsync`): the newest
// request wins, an answer for other cursors, another unit or another result is never shown (the rows show "…"), and
// "Reading the cursors…" shows once a request has waited 150 ms. This component and its rows are the only React tree a
// cursor's drag renders (the lines are ./usePlotCursors'). When fs or N changes and a cursor lies beyond the new
// spectrum, the status line says so once. Under a zoom FFT (CZT) view the cursors stay on the analysed spectrum's bins
// and the tab says so (reading them on the zoom's grid is BL304).
import { useEffect, useRef, useState } from 'react';
import type { AnalysisResult, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import type { CursorData, CursorPoint } from '../../lib/fft/cursors';
import { cursorsAsync } from '../../lib/fft/worker/client';
import { marksOn, type CursorId } from '../../lib/fft/state/marks';
import { selectPlot, type FftState, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { pageMarks } from './pageMarks';
import { formatSi } from '../../lib/fft/metrics/report';
import { spectrumYMeta, type AxisWords } from '../../lib/fft/plot/spectrumY';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import type { DockHost } from './dock';
import { gridOf } from './usePlotCursors';
import { into } from './portal';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

const selectDocMarks = (s: FftState) => s.history.present.cursors;
const selectGrid = (s: FftState) => s.history.present.binGrid;
const NAME: Record<CursorId, string> = { a: 'A', b: 'B' };
const WAIT_MS = 150;

interface Asked {
  result: AnalysisResult;
  a: number | null;
  b: number | null;
  unit: YAxisUnit;
  scale: SpectrumScale;
}
const same = (x: Asked, y: Asked) => x.result === y.result && x.a === y.a && x.b === y.b && x.unit === y.unit && x.scale === y.scale;

/** The worker's numbers for `ask`, newest wins; null while the answer for exactly these cursors is not here. */
function useCursorNumbers(ask: Asked): { data: CursorData | null; waiting: boolean } {
  const [got, setGot] = useState<{ ask: Asked; data: CursorData } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const { result, a, b, unit, scale } = ask;
  useEffect(() => {
    if (a === null && b === null) {
      setWaiting(false);
      return;
    }
    let live = true;
    const asked: Asked = { result, a, b, unit, scale };
    const timer = window.setTimeout(() => live && setWaiting(true), WAIT_MS);
    cursorsAsync('main', a, b, unit, scale)
      .then((data) => {
        if (live) setGot({ ask: asked, data });
      })
      .catch(() => {
        /* no result on the panel yet, or a newer analysis replaced it: the rows wait */
      })
      .finally(() => {
        window.clearTimeout(timer);
        if (live) setWaiting(false);
      });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [result, a, b, unit, scale]);
  return { data: got && same(got.ask, ask) ? got.data : null, waiting };
}

/** Enough significant figures to tell neighbouring bins apart (at least five, as the hover). */
function fText(f: number, df: number): string {
  const digits = Math.max(5, Math.min(9, Math.ceil(Math.log10(Math.max(Math.abs(f), df) / df)) + 1));
  return formatSi(f, 'Hz', digits);
}

interface Words {
  level: string;
  nsd: string;
  u: string;
  fs: boolean;
}

function wordsOf(result: AnalysisResult, unit: YAxisUnit, scale: SpectrumScale, t: TFunc): Words {
  const axis: AxisWords = (k, p) => t(k, p);
  const sp = result.spectrum;
  return {
    level: spectrumYMeta(result, unit, scale, axis).unit,
    nsd: spectrumYMeta(result, 'nsd', 'noise', axis).unit,
    u: result.unit === 'none' ? 'unit' : result.unit,
    fs: sp.pfs !== null,
  };
}

const dB = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');

/** Band power in dB: re full scale with one, else re 1 unit² (dBV for volts). */
function powerDb(result: AnalysisResult, power: number, w: Words): string {
  const pfs = result.spectrum.pfs;
  if (pfs !== null) return `${dB(10 * Math.log10(power / pfs))} dBFS`;
  return `${dB(10 * Math.log10(power))} ${result.unit === 'V' ? 'dBV' : `dB re 1 ${w.u}²`}`;
}

/** The one-line summary for the status line. */
function summary(d: CursorData, result: AnalysisResult, w: Words, t: TFunc): string {
  const df = result.spectrum.df;
  const parts: string[] = [];
  for (const p of [d.a, d.b]) if (p) parts.push(`${p === d.a ? 'A' : 'B'} ${fText(p.f, df)} ${dB(p.level)} ${w.level}`);
  const band = d.band;
  if (band) {
    parts.push(`Δf ${fText(band.df, df)}`, `ΔdB ${dB(band.dLevel)} dB`, `${t('fft.cursor.sBand')} ${powerDb(result, band.power, w)}`);
    const n = band.noise;
    if (n) parts.push(`${t('fft.cursor.sNoise')} ${formatSi(n.rms, `${w.u} rms`, 4)}`, `${formatSi(n.meanAsd, `${w.u}/√Hz`, 4)}`, `SNR ${dB(n.snrDb)} dB`);
  }
  return parts.join(' · ');
}

interface Props {
  store: FftStore;
  result: AnalysisResult;
  readout: HTMLElement | null;
  dock: DockHost | undefined;
}

export default function CursorReadout({ store, result, readout, dock }: Props) {
  const { t } = useI18n();
  const cursors = useFftStore(store, selectDocMarks);
  const binGrid = useFftStore(store, selectGrid);
  const plot = useFftStore(store, selectPlot);
  const grid = gridOf(result);
  const on = marksOn({ cursors, binGrid, markers: [] }, grid);
  const a = on.cursors.a ?? null;
  const b = on.cursors.b ?? null;
  const { data, waiting } = useCursorNumbers({ result, a, b, unit: plot.yUnit, scale: plot.scale });
  const w = wordsOf(result, plot.yUnit, plot.scale, t);

  // The re-bin note: once per new grid that leaves a cursor out; gone with the next change of the cursors.
  const [note, setNote] = useState<string | null>(null);
  const said = useRef(new Set<string>());
  const gridKey = `${grid.df}:${grid.bins}`;
  const dropped = on.dropped.cursors.join('');
  useEffect(() => {
    if (!dropped) {
      setNote(null);
      return;
    }
    const key = `${gridKey}:${dropped}`;
    if (said.current.has(key)) return;
    said.current.add(key);
    setNote(dropped.length > 1 ? t('fft.cursor.droppedBoth') : t('fft.cursor.dropped', { name: NAME[dropped as CursorId] }));
  }, [gridKey, dropped, t]);
  const firstCursors = useRef(cursors);
  useEffect(() => {
    if (firstCursors.current === cursors) return;
    firstCursors.current = cursors;
    setNote(null);
  }, [cursors]);

  // The harness's hook (only when it set `window.__fft`): the worker's numbers for any cursors.
  useEffect(() => {
    const h = (window as { __fft?: Record<string, unknown> }).__fft;
    if (h) h.cursors = (ca: number | null, cb: number | null, unit: YAxisUnit, scale: SpectrumScale) => cursorsAsync('main', ca, cb, unit, scale);
  }, []);

  // U3c: the band's chips (./PlotChips) read the tab's own words for its power and SNR; while a new answer is on its way
  // the last ones stay, and they go when A or B is removed.
  const marks = pageMarks(store);
  const bandPower = a !== null && b !== null && data?.band ? powerDb(result, data.band.power, w) : null;
  const bandSnr = a !== null && b !== null && data?.band?.noise ? `${dB(data.band.noise.snrDb)} dB` : null;
  const both = a !== null && b !== null;
  useEffect(() => {
    const cur = marks.band.get();
    if (!both) {
      marks.band.set(null);
      return;
    }
    if (bandPower === null) return;
    if (cur && cur.power === bandPower && cur.snr === bandSnr) return;
    marks.band.set({ power: bandPower, snr: bandSnr });
  }, [marks, both, bandPower, bandSnr]);
  useEffect(() => () => marks.band.set(null), [marks]);

  const placed = a !== null || b !== null;
  const line = placed && data ? summary(data, result, w, t) : placed ? '…' : '';
  const status = (
    <div className={styles.cursorStatus} data-testid="fft-status-cursors" data-fresh={data ? '1' : '0'} title={note ?? line} hidden={!note && !placed}>
      {note ? <span role="status" data-testid="fft-cursor-note">{note}</span> : waiting ? t('fft.cursor.reading') : line}
    </div>
  );
  const tabShown = !!dock?.el && dock.shown && dock.tab === 'cursors';
  return (
    <>
      {into(readout, status)}
      {tabShown && into(dock!.el, <CursorsTab result={result} data={data} waiting={waiting} a={a} b={b} active={on.cursors.active} w={w} />)}
    </>
  );
}

interface TabProps {
  result: AnalysisResult;
  data: CursorData | null;
  waiting: boolean;
  a: number | null;
  b: number | null;
  active: CursorId;
  w: Words;
}

/** A number cell with its raw value for the harness (`data-value`). */
function Cell({ id, value, text }: { id: string; value: number | undefined; text: string }) {
  return (
    <td className={styles.numCell} data-testid={`fft-cursor-${id}`} data-value={value === undefined ? '' : String(value)}>
      {text}
    </td>
  );
}

function CursorsTab({ result, data, waiting, a, b, active, w }: TabProps) {
  const { t } = useI18n();
  const df = result.spectrum.df;
  const czt = result.setup.estimator === 'czt' && !!result.cztView;
  const placed = a !== null || b !== null;
  const wait = '…';
  const point = (p: CursorPoint | null | undefined, k: number | null, which: CursorId) => {
    const at = (v: number | undefined, text: (v: number) => string) => (k === null ? '—' : v === undefined ? wait : text(v));
    return {
      f: <Cell id={`${which}-f`} value={p?.f} text={at(p?.f, (v) => fText(v, df))} />,
      level: <Cell id={`${which}-level`} value={p?.level} text={at(p?.level, (v) => `${dB(v)} ${w.level}`)} />,
      asd: <Cell id={`${which}-asd`} value={p?.asd} text={at(p?.asd, (v) => formatSi(v, `${w.u}/√Hz`, 4))} />,
      nsd: <Cell id={`${which}-nsd`} value={p?.nsdDb} text={at(p?.nsdDb, (v) => `${dB(v, 1)} ${w.nsd}`)} />,
    };
  };
  const pa = point(data?.a, a, 'a');
  const pb = point(data?.b, b, 'b');
  const band = data?.band ?? null;
  const n = band?.noise ?? null;
  const both = a !== null && b !== null;
  const bandCell = (id: string, value: number | undefined, text: (v: number) => string) => (
    <Cell id={id} value={value} text={!both ? '—' : value === undefined ? (data && band && !n ? '—' : wait) : text(value)} />
  );
  const noteText = n
    ? [
        n.excludedBins
          ? t(n.filled ? 'fft.cursor.filled' : 'fft.cursor.leftOut', { count: n.excludedBins, list: n.excluded.join(', ') })
          : t('fft.cursor.noClaimed'),
        n.clipped ? t('fft.cursor.clipped') : '',
        n.harmonicsIncluded ? t('fft.cursor.snrHarmonics') : '',
      ].filter(Boolean).join(' ')
    : both && data && band ? t('fft.cursor.outsideBand') : '';
  return (
    <div className={r.cursorsTab} data-testid="fft-cursors-tab" data-a={a ?? ''} data-b={b ?? ''} data-fresh={data ? '1' : '0'} data-waiting={waiting ? '1' : '0'}>
      {czt && <p className={r.dockEmpty} data-testid="fft-cursors-czt">{t('fft.cursor.czt', { df: formatSi(df, 'Hz', 4) })}</p>}
      {!placed && <p className={r.dockEmpty} data-testid="fft-cursors-empty">{t('fft.cursor.empty')}</p>}
      {waiting && <p className={r.dockEmpty} role="status" data-testid="fft-cursors-wait">{t('fft.cursor.reading')}</p>}
      {placed && (
        <div className={r.cursorsGrid}>
          <div className={styles.tableScroll}>
            <table className={styles.table} aria-label={t('fft.cursor.atTitle')}>
              <caption className={r.caption}>{t('fft.cursor.atTitle')}</caption>
              <thead>
                <tr>
                  <th />
                  <th style={{ textAlign: 'right' }} data-active={active === 'a' ? '1' : '0'}>A{active === 'a' ? ` (${t('fft.cursor.active')})` : ''}</th>
                  <th style={{ textAlign: 'right' }} data-active={active === 'b' ? '1' : '0'}>B{active === 'b' ? ` (${t('fft.cursor.active')})` : ''}</th>
                </tr>
              </thead>
              <tbody>
                <tr><th scope="row">{t('fft.cursor.f')}</th>{pa.f}{pb.f}</tr>
                <tr><th scope="row">{t('fft.cursor.level')}</th>{pa.level}{pb.level}</tr>
                <tr><th scope="row">{t('fft.cursor.asd')}</th>{pa.asd}{pb.asd}</tr>
                <tr><th scope="row">{t('fft.cursor.nsd')}</th>{pa.nsd}{pb.nsd}</tr>
              </tbody>
            </table>
          </div>
          <div className={styles.tableScroll}>
            <table className={styles.table} aria-label={t('fft.cursor.bandTitle')}>
              <caption className={r.caption}>{t('fft.cursor.bandTitle')}</caption>
              <tbody>
                <tr><th scope="row">Δf</th>{bandCell('df', band?.df, (v) => fText(v, df))}</tr>
                <tr><th scope="row">ΔdB</th>{bandCell('dlevel', band?.dLevel, (v) => `${dB(v)} dB`)}</tr>
                <tr><th scope="row">{t('fft.cursor.power')}</th>{bandCell('power', band?.power, (v) => `${powerDb(result, v, w)} (${formatSi(band!.rms, `${w.u} rms`, 4)})`)}</tr>
                <tr><th scope="row">{t('fft.cursor.noise')}</th>{bandCell('noise-rms', n?.rms, (v) => formatSi(v, `${w.u} rms`, 4))}</tr>
                <tr><th scope="row">{t('fft.cursor.meanAsd')}</th>{bandCell('mean-asd', n?.meanAsd, (v) => formatSi(v, `${w.u}/√Hz`, 4))}</tr>
                <tr><th scope="row">{t('fft.cursor.meanNsd')}</th>{bandCell('mean-nsd', n?.meanNsdDb, (v) => `${dB(v, 1)} ${w.nsd}`)}</tr>
                <tr><th scope="row">{t('fft.cursor.snr')}</th>{bandCell('snr', n?.snrDb, (v) => `${dB(v)} dB`)}</tr>
              </tbody>
            </table>
            {noteText && <p className={r.cursorsNote} data-testid="fft-cursors-note">{noteText}</p>}
          </div>
        </div>
      )}
      <p className={r.cursorsKeys}>{t('fft.cursor.keys')}</p>
    </div>
  );
}
