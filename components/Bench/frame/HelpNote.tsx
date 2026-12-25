import React from 'react';
import { useI18n } from '../../../lib/ui/i18n';
import frame from '../../../styles/BenchFrame.module.css';
import Icon from './icons';

/**
 * A sentence of explanation that stays off the surface until asked for: an `i` at the end of its part's title line,
 * and the text under the title once pressed (a native disclosure, so it works by keyboard and is read as one). The
 * text stays in the page while closed, so a field it describes (`aria-describedby`) still has it.
 */
export default function HelpNote({ children, id, about }: { children: React.ReactNode; id?: string; about?: string }) {
  const { t } = useI18n();
  const label = about !== undefined ? t('bench.help.about', { what: about }) : t('bench.help.label');
  return (
    <details className={frame.help}>
      <summary aria-label={label} title={label}><Icon name="info" size={14} /></summary>
      <p className={frame.helpText} id={id}>{children}</p>
    </details>
  );
}
