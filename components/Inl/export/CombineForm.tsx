/**
 * K27b (BL893): "Combine these figures" under the Figures list: two figures of the list, one over the other, made one
 * new figure (combine.ts). The upper one starts as the chosen figure, the lower one as the next that can be combined;
 * a figure that cannot is listed with why. The two stay in the list, and Undo takes the new one away again.
 */
import { useState } from 'react';
import type { ExportDoc, ExportFigure } from '../../../lib/inl/exportTab/doc';
import { useI18n } from '../../../lib/ui/i18n';
import s from '../../../styles/InlSettings.module.css';
import css from '../../../styles/InlExportTab.module.css';
import { combineNo } from './combine';
import { Buttons, ChoiceField } from './fields';

export default function CombineForm({ doc, onCombine }: { doc: ExportDoc; onCombine(a: ExportFigure, b: ExportFigure): void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [upper, setUpper] = useState<string | null>(null);
  const [lower, setLower] = useState<string | null>(null);
  const good = doc.figures.filter((f) => !combineNo(f));
  const has = (id: string | null) => good.find((f) => f.id === id);
  const a = has(upper) ?? has(doc.selected) ?? good[0];
  const b = has(lower) && lower !== a?.id ? has(lower) : (good.find((f) => f !== a && good.indexOf(f) > good.indexOf(a)) ?? good.find((f) => f !== a));
  const refused = doc.figures.filter((f) => combineNo(f));
  if (doc.figures.length < 2) return null;
  if (!open) {
    return (
      <Buttons>
        <button type="button" className={s.back} title={t('inl.xt.cb.tip')} onClick={() => setOpen(true)} data-testid="inl-xt-combine">
          {t('inl.xt.cb.open')}
        </button>
      </Buttons>
    );
  }
  const close = () => {
    setOpen(false);
    setUpper(null);
    setLower(null);
  };
  return (
    <div className={css.combine} role="group" aria-label={t('inl.xt.cb.open')} data-testid="inl-xt-combine-form" onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && close()}>
      {a && b ? (
        <>
          <ChoiceField label={t('inl.xt.cb.upper')} value={a.id} options={good.map((f) => [f.id, f.name] as const)} onChange={setUpper} testId="inl-xt-combine-a" />
          <ChoiceField label={t('inl.xt.cb.lower')} value={b.id} options={good.filter((f) => f !== a).map((f) => [f.id, f.name] as const)} onChange={setLower} testId="inl-xt-combine-b" />
          <p className={s.note}>{t('inl.xt.cb.keeps')}</p>
        </>
      ) : (
        <p className={s.note} data-testid="inl-xt-combine-none">{t('inl.xt.cb.none')}</p>
      )}
      {refused.map((f) => (
        <p key={f.id} className={s.note} data-testid="inl-xt-combine-no">
          {t(`inl.xt.cb.no.${combineNo(f)}`, { name: f.name })}
        </p>
      ))}
      <Buttons>
        <button
          type="button"
          className={s.back}
          disabled={!a || !b}
          onClick={() => {
            if (!a || !b) return;
            onCombine(a, b);
            close();
          }}
          data-testid="inl-xt-combine-go"
        >
          {t('inl.xt.cb.go')}
        </button>
        <button type="button" className={s.back} onClick={close} data-testid="inl-xt-combine-cancel">
          {t('inl.xt.cb.cancel')}
        </button>
      </Buttons>
    </div>
  );
}
