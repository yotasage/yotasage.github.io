import React from 'react';
import styles from '../../styles/BenchDeck.module.css';

// The terminal strips of the bench view's front panels (step U4): drawings, `aria-hidden` (the panel says them in
// words beside). Places, names and limits from the manuals' figures (HMC8012 v06 fig. 2.1, HMC804x v05 fig. 2.3).
// The fine print (`data-fine`) is drawn only where the panel is wide enough to read it.

function Socket({ x, tone, hot }: { x: number; tone: 'dark' | 'red' | 'blue'; hot?: boolean }) {
  return (
    <g className={styles.socket} data-tone={tone} data-hot={hot ? '' : undefined}>
      <circle className={styles.socketHalo} cx={x} cy="54" r="21" />
      <circle className={styles.socketRing} cx={x} cy="54" r="16" />
      <circle className={styles.socketHole} cx={x} cy="54" r="7.5" />
    </g>
  );
}

export function MeterTerminals() {
  return (
    <svg className={styles.termSvg} viewBox="0 0 540 100" aria-hidden="true" focusable="false">
      <rect className={styles.termBox} x="1" y="1" width="78" height="98" rx="7" />
      <rect className={styles.termBox} x="87" y="1" width="170" height="98" rx="7" />
      <rect className={styles.termBox} x="265" y="1" width="274" height="98" rx="7" />
      <text className={styles.termName} x="40" y="20">FUSE</text>
      <circle className={styles.socketRing} data-tone="dark" cx="40" cy="54" r="16" />
      <path className={styles.fuseSlot} d="M30 54h20" />
      <text className={styles.termFine} data-fine="" x="40" y="91">F10H250V</text>

      <text className={styles.termName} x="130" y="20">LO</text>
      <text className={styles.termName} x="214" y="20">HI</text>
      <Socket x={130} tone="dark" />
      <Socket x={214} tone="red" />
      <text className={styles.termFine} data-fine="" x="172" y="48">SENSE</text>
      <text className={styles.termFine} data-fine="" x="172" y="62">4W Ω</text>
      <path className={styles.termRule} data-fine="" d="M130 76v6h84v-6" />
      <text className={styles.termFine} data-fine="" x="172" y="94">max. 200 Vpk</text>

      <text className={styles.termName} x="316" y="20">A</text>
      <text className={styles.termName} x="402" y="20">COM</text>
      <text className={styles.termName} x="488" y="20">V Ω</text>
      <Socket x={316} tone="blue" />
      <Socket x={402} tone="dark" />
      <Socket x={488} tone="red" />
      <text className={styles.termFine} data-fine="" x="445" y="48">CAT II</text>
      <text className={styles.termFine} data-fine="" x="445" y="62">600 V</text>
      <text className={styles.termFine} data-fine="" x="316" y="91">Fused max. 10 A</text>
      <path className={styles.termRule} data-fine="" d="M402 76v6h86v-6" />
      <text className={styles.termFine} data-fine="" x="445" y="94">max. 1000 Vpk</text>
    </svg>
  );
}

export function SupplyTerminals({ hot1, hot2 }: { hot1: boolean; hot2: boolean }) {
  return (
    <svg className={styles.termSvg} viewBox="0 0 540 100" aria-hidden="true" focusable="false">
      <rect className={styles.termBox} x="1" y="1" width="118" height="98" rx="7" />
      <rect className={styles.termBox} x="127" y="1" width="202" height="98" rx="7" />
      <rect className={styles.termBox} x="337" y="1" width="202" height="98" rx="7" />
      <text className={styles.termName} x="60" y="20">DERATING</text>
      {/* The power limit: 5 A up to 10 V, then along 50 W down to 1.5 A at 32 V. */}
      <path className={styles.termRule} d="M24 30v52h82" />
      <path className={styles.derate} d="M24 40h26C62 58 82 68 102 70v12" />
      <text className={styles.termFine} data-fine="" x="16" y="43">5</text>
      <text className={styles.termFine} data-fine="" x="50" y="94">10</text>
      <text className={styles.termFine} data-fine="" x="102" y="94">32 V</text>
      {[0, 1].map((n) => {
        const x = 127 + n * 210;
        return (
          <g key={n} data-ch={n + 1}>
            <text className={styles.termName} x={x + 47} y="20">−</text>
            <text className={styles.termName} x={x + 101} y="20">CH{n + 1}</text>
            <text className={styles.termName} x={x + 155} y="20">+</text>
            <Socket x={x + 47} tone="dark" hot={n === 0 ? hot1 : hot2} />
            <Socket x={x + 155} tone="red" hot={n === 0 ? hot1 : hot2} />
            <text className={styles.termFine} data-fine="" x={x + 101} y="49">max.</text>
            <text className={styles.termFine} data-fine="" x={x + 101} y="63">250 V⎓</text>
            <text className={styles.termFine} data-fine="" x={x + 101} y="93">0–32 V / 0–5 A / 50 W max.</text>
          </g>
        );
      })}
    </svg>
  );
}
