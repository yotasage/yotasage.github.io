import React from 'react';

import { useI18n } from '../../lib/ui/i18n';
import { useExperienceMode } from '../../lib/ui/mode';

export interface TeachingCalloutProps {
  title: string;
  children: React.ReactNode;
  formula?: React.ReactNode;
  theoryLabel?: string;
  onTheoryClick?: () => void;
  theoryHref?: string;
  forceShow?: boolean;
  className?: string;
}

function BookIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

export default function TeachingCallout({
  title,
  children,
  formula,
  theoryLabel,
  onTheoryClick,
  theoryHref,
  forceShow = false,
  className,
}: TeachingCalloutProps) {
  const { mode } = useExperienceMode();
  const { t } = useI18n();

  if (!forceShow && mode !== 'teaching') return null;

  const actionText = theoryLabel ?? t('teaching.readTheory');

  return (
    <aside className={['ds-ui-callout', className ?? ''].filter(Boolean).join(' ')} aria-label={title}>
      <div className="ds-ui-calloutHeader">
        <span className="ds-ui-calloutIcon">
          <BookIcon />
        </span>
        <div className="ds-ui-calloutTitleWrap">
          <span className="ds-ui-calloutBadge">{t('teaching.badge')}</span>
          <h3 className="ds-ui-calloutTitle">{title}</h3>
        </div>
      </div>

      <div className="ds-ui-calloutBody">{children}</div>

      {formula && <div className="ds-ui-calloutFormula">{formula}</div>}

      {(onTheoryClick || theoryHref) && (
        <div className="ds-ui-calloutFooter">
          {onTheoryClick ? (
            <button type="button" className="ds-ui-calloutAction" onClick={onTheoryClick}>
              {actionText}
            </button>
          ) : (
            <a href={theoryHref} className="ds-ui-calloutAction">
              {actionText}
            </a>
          )}
        </div>
      )}
    </aside>
  );
}
