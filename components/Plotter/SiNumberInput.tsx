import { useEffect, useRef, useState } from 'react';
import { formatEng, parseEngNumber } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';

interface SiNumberInputProps {
  value: number | null;
  unit?: string;
  placeholder?: string;
  ariaLabel?: string;
  testId?: string;
  className?: string;
  wrapClassName?: string;
  allowEmpty?: boolean;
  step?: number;
  min?: number;
  max?: number;
  title?: string;
  onCommit: (val: number | null) => void;
}

function computeAdaptiveStep(val: number, explicitStep?: number): number {
  if (explicitStep && Number.isFinite(explicitStep) && explicitStep > 0) return explicitStep;
  const mag = Math.abs(val);
  if (mag === 0) return 0.1;
  const exp = Math.floor(Math.log10(mag));
  return Math.pow(10, exp - 1);
}

function clampVal(v: number, min?: number, max?: number): number {
  let out = v;
  if (typeof min === 'number' && Number.isFinite(min)) out = Math.max(min, out);
  if (typeof max === 'number' && Number.isFinite(max)) out = Math.min(max, out);
  return out;
}

/**
 * Adobe-style scrubbable Engineering SI-aware number input:
 * - Displays clean formatted values like "4.9 µs" when idle and parses "4.9u", "10kHz", "1.2meg".
 * - Drag horizontally to scrub continuously (Shift = 10× coarse, Alt = 0.1× fine); click to type.
 * - ArrowUp / ArrowDown step by adaptive engineering increment (Shift = 10×, Alt = 0.1×).
 * - Modifier-gated wheel scrolling: hold Alt + Scroll to increment/decrement (Alt+Shift+Scroll = 10×);
 *   scrolling without Alt leaves the value untouched so page scrolling is never hijacked.
 */
export default function SiNumberInput({
  value,
  unit = '',
  placeholder = 'auto',
  ariaLabel,
  testId,
  className = '',
  wrapClassName = '',
  allowEmpty = false,
  step,
  min,
  max,
  title,
  onCommit,
}: SiNumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const latestRef = useRef({ value, step, min, max, onCommit, draft });
  latestRef.current = { value, step, min, max, onCommit, draft };

  const scrubStateRef = useRef<{
    pointerId: number;
    startX: number;
    startVal: number;
    moved: boolean;
  } | null>(null);

  const formatted =
    value != null && Number.isFinite(value)
      ? unit
        ? formatEng(value, unit)
        : formatEng(value)
      : '';

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (allowEmpty) onCommit(null);
      setDraft(null);
      return;
    }
    const parsed = parseEngNumber(trimmed);
    if (parsed !== null && Number.isFinite(parsed)) {
      onCommit(clampVal(parsed, min, max));
    }
    setDraft(null);
  };

  // Native non-passive wheel listener gated by Alt so normal page scroll is completely preserved
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      if (!ev.altKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      const { value: curVal, step: st, min: mn, max: mx, onCommit: cb, draft: d } = latestRef.current;
      const base =
        d !== null
          ? (parseEngNumber(d) ?? curVal ?? 0)
          : (curVal != null && Number.isFinite(curVal) ? curVal : 0);
      const dir = ev.deltaY < 0 ? 1 : -1;
      const mult = ev.shiftKey ? 10 : 1;
      const delta = computeAdaptiveStep(base, st) * mult * dir;
      const next = clampVal(Number((base + delta).toPrecision(12)), mn, mx);
      setDraft(null);
      cb(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const isEditing = draft !== null;

  return (
    <span className={`${studio.scrubWrap} ${wrapClassName}`}>
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        data-testid={testId}
        data-scrubbable="true"
        title={title ?? 'Click to edit, drag horizontally to scrub, or hold Alt + Scroll (Shift = 10×)'}
        className={`${styles.input} ${styles.inputMono} ${studio.scrubInput} ${
          isEditing ? studio.scrubInputEditing : ''
        } ${scrubbing ? studio.scrubInputActive : ''} ${className}`}
        placeholder={placeholder}
        value={isEditing ? draft : formatted}
        onMouseDown={(e) => {
          if (e.button === 0 && !isEditing) {
            e.preventDefault();
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || isEditing) return;
          const startVal = value != null && Number.isFinite(value) ? value : 0;
          scrubStateRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startVal,
            moved: false,
          };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors in synthetic test environments
          }
        }}
        onPointerMove={(e) => {
          const st = scrubStateRef.current;
          if (!st || st.pointerId !== e.pointerId) return;
          const dx = e.clientX - st.startX;
          if (!st.moved && Math.abs(dx) < 4) return;
          if (!st.moved) {
            st.moved = true;
            setScrubbing(true);
            setDraft(null);
          }
          const baseStep = computeAdaptiveStep(st.startVal, step);
          const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
          const steps = Math.round(dx / 6);
          const next = clampVal(Number((st.startVal + steps * baseStep * mult).toPrecision(12)), min, max);
          setDraft(null);
          onCommit(next);
        }}
        onPointerUp={(e) => {
          const st = scrubStateRef.current;
          if (!st || st.pointerId !== e.pointerId) return;
          scrubStateRef.current = null;
          setScrubbing(false);
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
          if (st.moved) {
            e.preventDefault();
            e.currentTarget.blur();
          } else {
            const el = e.currentTarget;
            setDraft(formatted);
            el.focus();
            setTimeout(() => {
              if (document.activeElement === el) el.select();
            }, 0);
          }
        }}
        onPointerCancel={() => {
          scrubStateRef.current = null;
          setScrubbing(false);
        }}
        onFocus={(e) => {
          if (scrubStateRef.current) return;
          setDraft(formatted);
          setTimeout(() => {
            if (document.activeElement === e.target) e.target.select();
          }, 0);
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null) commit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const base =
              draft !== null
                ? (parseEngNumber(draft) ?? value ?? 0)
                : (value != null && Number.isFinite(value) ? value : 0);
            const dir = e.key === 'ArrowUp' ? 1 : -1;
            const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
            const next = clampVal(
              Number((base + computeAdaptiveStep(base, step) * mult * dir).toPrecision(12)),
              min,
              max
            );
            setDraft(null);
            onCommit(next);
          } else if (e.key === 'Enter') {
            if (draft !== null) commit(draft);
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            setDraft(null);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {!isEditing && (
        <span className={studio.scrubGrip} aria-hidden="true">
          ↔
        </span>
      )}
    </span>
  );
}
