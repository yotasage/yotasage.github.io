// V3b (R31, D503, D590–D594): the title bar's Captures view, a part loaded on first use (lazy.tsx `CapturesView`, as the
// Logs view, D355) lying over the Monitor (D347). The capture list on the left (V2b's CaptureRows, the open capture
// marked, its "Used by" links going to the Monitor first), the builder in the middle and right (CaptureBuilder wide and
// without the Inspector's frame: its sections side by side, several sample lines, the value with "Used by", the
// examples), over the same draft as Inspector › Capture (useCaptureEdit), so an edit in one place shows in the other. A
// tablet (768–1279 px) has two columns, the builder's sections stacked; a phone (< 768 px) one pane at a time, the list
// first and the builder after a choice, with a way back (as the Logs view, U3b).
import { cloneElement, useEffect, useRef, useState, type ReactElement } from 'react';
import { captureValues } from '../../lib/logging/page/captureList';
import type { SerialView } from '../../lib/serial/page/layoutExtras';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialCapture';
import s from '../../styles/Serial.module.css';
import v from '../../styles/SerialCapView.module.css';
import lg from '../../styles/Loggers.module.css';
import { model } from './modelLoad';
import type { CaptureEdit } from '../Logging/useCaptureEdit';

const phoneNow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;

export interface CapturesViewProps {
  t: TFunc;
  ed: CaptureEdit;
  /** How many captures the list has. */
  count: number;
  /** The list's rows (CaptureRows); the view adds the open capture, its own id and the way to the Monitor. */
  rows: ReactElement<{ selected?: string | null; toMonitor?: () => void; bodyId?: string }>;
  /** The builder (CaptureBuilder, `layout="wide"`, `frame={false}`); the view sends its "Used by" links to the Monitor. */
  builder: ReactElement<{ onTile?: (id: string) => void; onLogger?: (id: string) => void }>;
  onView: (view: SerialView) => void;
}

export default function CapturesView({ t, ed, count, rows, builder, onView }: CapturesViewProps) {
  const [pane, setPane] = useState<'list' | 'detail'>('list');
  const head = useRef<HTMLHeadingElement | null>(null);
  const n = ed.ask?.n;
  const seen = useRef(n);
  /** Where the focus goes once the pane shown has changed (a phone). */
  const want = useRef<'head' | 'list' | null>(null);
  // an opening (a row, "+", an example's Use) shows the builder; on a phone the focus goes to its heading
  useEffect(() => {
    if (n === seen.current) return;
    seen.current = n;
    if (n === undefined) {
      setPane('list');
      return;
    }
    setPane('detail');
    if (phoneNow()) want.current = 'head';
  }, [n]);
  useEffect(() => {
    const w = want.current;
    want.current = null;
    if (w === 'head') head.current?.focus();
    else if (w === 'list') document.querySelector<HTMLElement>('#serial-capview-body [aria-current=true], [data-testid=serial-capview-new]')?.focus();
  }, [pane]);
  const back = () => {
    want.current = 'list';
    setPane('list');
  };
  // D347: a link to a tile or a logger goes back to the Monitor first, as the status line's chips do
  const toMonitor = () => onView('monitor');
  const bp = builder.props;
  const d = ed.draft;
  const title = !d ? t('serialCapture.v.none') : d.isNew ? t('serialCapture.b.new') : captureValues(d.capture).map((x) => x.name).join(', ') || t('serialCapture.b.new');

  return (
    <section id="serial-ws-panel-captures" className={`${s.wsView} ${v.view}`} role="tabpanel" aria-labelledby="serial-ws-tab-captures" tabIndex={-1} data-testid="serial-view-captures" data-pane={pane}>
      <div className={v.list} data-testid="serial-capview-list">
        <div className={v.head}>
          <h2 className={v.title}>{t('serial.caps.title')}</h2>
          <span className={v.count} data-testid="serial-capview-count">{count === 1 ? t('serial.fold.captures1') : t('serial.fold.captures', { n: count })}</span>
          <button type="button" className={lg.headBtn} onClick={() => ed.openCapture(null)} title={t('serial.caps.newTitle')} aria-label={t('serial.caps.new')} data-testid="serial-capview-new">
            +
          </button>
        </div>
        {/* until the model part has read the kept list (D560) the list is not known: no "No captures yet" flash */}
        {count === 0 ? (model() ? <p className={s.empty}>{t('serial.caps.none')}</p> : null)
          : cloneElement(rows, { selected: d && !d.isNew ? d.capture.id : null, toMonitor, bodyId: 'serial-capview-body' })}
      </div>
      <div className={v.main} data-testid="serial-capview-main">
        <div className={v.mainHead}>
          <button type="button" className={`${lg.act} ${v.back}`} onClick={back} title={t('serialCapture.v.backTitle')} data-testid="serial-capview-back">
            ‹ {t('serialCapture.v.back')}
          </button>
          <h2 ref={head} className={v.mainTitle} tabIndex={-1} data-testid="serial-capview-title">{title}</h2>
        </div>
        {cloneElement(builder, {
          onTile: (id: string) => { toMonitor(); bp.onTile?.(id); },
          onLogger: (id: string) => { toMonitor(); bp.onLogger?.(id); },
        })}
      </div>
    </section>
  );
}
