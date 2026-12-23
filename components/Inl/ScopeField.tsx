/**
 * K24c (BL256): whom the Inspector's Steps or Levels settings are for: every log (the default) or the selected log alone.
 * Choosing the log starts from a copy of the shared settings, so nothing is measured anew until one is changed, and "Use
 * the shared settings" takes the log's own away again; each is one undo entry. The note names the other logs with
 * settings of their own, which a change of the shared ones does not reach. With one log there is nothing to choose.
 */
import { useI18n } from '../../lib/ui/i18n';
import { logName } from './logLook';
import { Line, Pick } from './SettingFields';
import { withOwn, type OwnKey } from './stageOps';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlSettings.module.css';

/** The log's name as shown ('' when it is not open). */
export function nameOf(x: InlSession, id: string): string {
  const log = x.logs?.logs.find((l) => l.id === id);
  return log ? logName(x.edit, log) : '';
}

export default function ScopeField({ x, log, stage }: { x: InlSession; log: string; stage: OwnKey }) {
  const { t } = useI18n();
  const logs = x.logs?.logs ?? [];
  const mine = !!x.edit.own?.[log]?.[stage];
  if (!log || (logs.length < 2 && !mine)) return <p className={s.note}>{t('inl.set.everyLog')}</p>;
  const name = nameOf(x, log);
  const others = logs.filter((l) => l.id !== log && x.edit.own?.[l.id]?.[stage]).map((l) => logName(x.edit, l));
  const what = t(`inl.own.${stage}`);
  const share = () => x.commit(t('inl.own.undoShared', { log: name, what }), withOwn(x.edit, log, stage, null));
  const id = `inl-set-scope-${stage}`;
  return (
    <>
      <Line label={t('inl.own.for')} htmlFor={id} title={t('inl.own.hint')} data={{ 'data-setting': `scope-${stage}`, 'data-own': mine ? '' : undefined }}>
        <Pick<'all' | 'own'> id={id} label={t('inl.own.for')} value={mine ? 'own' : 'all'} options={[['all', t('inl.own.all')], ['own', t('inl.own.only', { log: name })]]}
          onChange={(v) => (v === 'all' ? share() : x.commit(t('inl.own.undoOwn', { log: name, what }), withOwn(x.edit, log, stage, { ...x.edit.stages[stage] })))} />
      </Line>
      {mine && (
        <div>
          <button type="button" className={s.back} data-testid={`${id}-reset`} onClick={share}>{t('inl.own.shared')}</button>
        </div>
      )}
      <p className={s.note} data-testid={`${id}-note`}>
        {mine ? t('inl.own.noteOwn', { log: name }) : `${t('inl.set.everyLog')}${others.length ? ` ${t('inl.own.noteOthers', { logs: others.join(', ') })}` : ''}`}
      </p>
    </>
  );
}
