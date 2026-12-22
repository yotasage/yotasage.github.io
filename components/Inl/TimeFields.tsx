/**
 * K27a (BL581): the selected log's typed time correction in the Inspector's Data section: a rate factor and an offset
 * (lib/inl/timeCorrection.ts), empty while the times are as stamped. Each change is one undo entry, which also moves
 * the log's range, left-out stretches and visit edits along; clearing a field takes that part back.
 */
import { useI18n } from '../../lib/ui/i18n';
import { FACTOR_RANGE, OFFSET_MAX_MS, timeChanges, withTime, type TimeCorrection } from '../../lib/inl/timeCorrection';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import { offsetFieldText, parseOffset, timeText } from './format';
import { logName } from './logLook';
import { NumField } from './SettingFields';
import { parseNumber } from './stageOps';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlPanels.module.css';

export default function TimeFields({ x, log }: { x: InlSession; log: LogInfo }) {
  const { t } = useI18n();
  const cur: TimeCorrection = x.edit.times?.[log.id] ?? { factor: 1, offsetMs: 0 };
  const name = logName(x.edit, log);
  const set = (next: TimeCorrection) => {
    const on = timeChanges(next);
    x.commit(on ? t('inl.undo.time', { log: name, c: timeText(next) }) : t('inl.undo.timeOff', { log: name }), withTime(x.edit, x.logs?.logs ?? [], log.id, on ? next : null));
  };
  return (
    <div data-testid="inl-time-fields" data-on={timeChanges(cur) ? '' : undefined}>
      <NumField id="timeFactor" noAuto label={t('inl.time.factor')} hint={t('inl.time.factorHint')} value={cur.factor === 1 ? undefined : cur.factor} auto="" parse={parseNumber}
        valid={(v) => v >= FACTOR_RANGE[0] && v <= FACTOR_RANGE[1]} onSet={(v) => set({ ...cur, factor: v ?? 1 })} />
      <NumField id="timeOffset" noAuto label={t('inl.time.offset')} hint={t('inl.time.offsetHint')} value={cur.offsetMs === 0 ? undefined : cur.offsetMs} auto="" show={offsetFieldText} parse={parseOffset}
        valid={(v) => Math.abs(v) <= OFFSET_MAX_MS} onSet={(v) => set({ ...cur, offsetMs: v ?? 0 })} />
      {timeChanges(cur) && <p className={s.muted} data-testid="inl-time-note">{t('inl.time.note')}</p>}
    </div>
  );
}
