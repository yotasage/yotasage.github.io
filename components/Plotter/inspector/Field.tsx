/**
 * The Inspector's building blocks (U2a, design.md §6): a collapsible section and a field with its label on the left and
 * its control on the right. A unit the field cannot parse as SI (px, %) is shown after the control: `SiNumberInput`
 * would read "3 px" as 3 pico-x and print 0.75 px as "750 mpx".
 */

import type { ReactNode } from 'react';
import { useI18n } from '../../../lib/ui/i18n';
import s from '../../../styles/PlotterInspector.module.css';

/**
 * A collapsible section. `title` defaults to the plotter's word for `id` (`plotter.inspector.section.<id>`); `testId` is
 * the test ids' prefix (default `plotter-inspector`): the section is `<testId>-section-<id>`, its head
 * `<testId>-toggle-<id>`. Another studio tool (INL, D63) passes its own words and prefix.
 */
export function Section({ id, open, onToggle, children, title, testId = 'plotter-inspector' }: { id: string; open: boolean; onToggle: () => void; children: ReactNode; title?: string; testId?: string }) {
  const { t } = useI18n();
  return (
    <section className={s.section} data-testid={`${testId}-section-${id}`}>
      <button type="button" className={s.sectionHead} aria-expanded={open} data-testid={`${testId}-toggle-${id}`} onClick={onToggle}>
        <span className={s.chev} aria-hidden="true">›</span>
        {title ?? t(`plotter.inspector.section.${id}`)}
      </button>
      {open && <div className={s.sectionBody}>{children}</div>}
    </section>
  );
}

/**
 * One field. `group` (a div with role=group) for controls that are not a single form element (the swatch picker,
 * button rows), whose clicks a wrapping label would forward to its first button.
 */
export function Field({ label, children, group = false, tall = false, unit, testId }: { label: string; children: ReactNode; group?: boolean; tall?: boolean; unit?: string; testId?: string }) {
  const cls = `${s.field} ${tall ? s.fieldTall : ''}`;
  if (group) {
    return (
      <div className={cls} role="group" aria-label={label} data-testid={testId}>
        <span className={s.label}>{label}</span>
        <span className={s.ctrl}>{children}{unit && <span className={s.unit}>{unit}</span>}</span>
      </div>
    );
  }
  return (
    <label className={cls} data-testid={testId}>
      <span className={s.label}>{label}</span>
      <span className={s.ctrl}>{children}{unit && <span className={s.unit}>{unit}</span>}</span>
    </label>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className={s.hint}>{children}</p>;
}

export function Row({ children }: { children: ReactNode }) {
  return <div className={s.row}>{children}</div>;
}
