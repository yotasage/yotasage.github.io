import React from 'react';
import bench from '../../styles/Bench.module.css';
import Icon, { type IconName } from './frame/icons';

/** A button that may stand in the slot: its class, words and icon, as the real one draws them. */
export interface SlotGhost {
  className: string;
  label: string;
  icon?: IconName;
  iconSize?: number;
  /** The label folds away on a narrow card (`data-fold`), as the real button's does. */
  fold?: boolean;
}

/**
 * BL550 (step C7e): one place for two buttons that take turns, Connect and Disconnect, or Pause reading and Resume
 * reading, so the pointer need not move between them. The slot is a one-cell grid holding the button shown and an
 * invisible copy of each button that may stand there (its words drawn by CSS, so they are in no text of the page and
 * no harness or screen reader finds them): the slot is as wide as the widest in every look, size and language, and
 * the button shown is stretched to it. A question in its place (Confirm.tsx) takes the row as before.
 */
export default function ActionSlot({ slot, ghosts, children }: { slot: 'link' | 'read'; ghosts: readonly SlotGhost[]; children: React.ReactNode }) {
  return (
    <span className={bench.slot} data-slot={slot}>
      {children}
      {ghosts.map((g) => (
        <span key={g.label} className={`${g.className} ${bench.ghost}`} data-fold={g.fold ? '' : undefined} aria-hidden="true">
          {g.icon !== undefined && <Icon name={g.icon} size={g.iconSize ?? 14} />}
          <span data-lbl="" data-text={g.label} />
        </span>
      ))}
    </span>
  );
}
