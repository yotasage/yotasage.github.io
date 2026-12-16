// V3a (R24, R25; D520's order, D586): the capture builder's steps as a vertical list of cards: each a menu of the step
// kinds that fit at its place, its one or two fields, "ignore upper/lower case" where it applies, move up and down,
// remove, a `?` to the Guide, and what the step leaves of the sample (runSteps' trace, the kept part marked); a step a
// check refuses says why under its fields. "+ Add a step" offers only the kinds that fit. Loaded with the builder.
import type { ReactNode } from 'react';
import { addable, kindsAt, moveStep, newStep, phaseOf, type StepRun } from '../../lib/serial/page/captureBuild';
import { MAX_COUNT, MAX_DIGITS, MAX_STEP_TEXT, READS, SEPARATORS, type ReadAs, type Separator, type Step, type StepKind } from '../../lib/serial/logger/steps';
import type { TFunc } from '../../lib/ui/i18n';
import c from '../../styles/SerialCapture.module.css';

const SEP_WORD: Record<Separator, string> = { ',': 'comma', ';': 'semicolon', '\t': 'tab', ' ': 'space', '|': 'bar' };
const GROUPS = ['lines', 'narrow', 'read'] as const;
const CONTEXT = 18;

/** A part of a line with [start, end) marked (`cls`), cut to some characters around it. */
export function Marked({ text, start, end, cls, cut = true }: { text: string; start: number; end: number; cls: string; cut?: boolean }) {
  const a = cut ? Math.max(0, start - CONTEXT) : 0;
  const b = cut ? Math.min(text.length, end + CONTEXT) : text.length;
  return (
    <span className={c.mono}>
      {a > 0 && '…'}
      {text.slice(a, start)}
      <mark className={cls}>{text.slice(start, end)}</mark>
      {text.slice(end, b)}
      {b < text.length && '…'}
    </span>
  );
}

const num = (v: string, max: number): number => Math.max(1, Math.min(max, Math.round(Number(v) || 1)));

function KindMenu({ t, kinds, value, onChange, label, testId }: { t: TFunc; kinds: readonly StepKind[]; value: StepKind | ''; onChange: (k: StepKind) => void; label: string; testId: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as StepKind)} aria-label={label} data-testid={testId}>
      {value === '' && <option value="">{label}</option>}
      {GROUPS.map((g, gi) => {
        const ks = kinds.filter((k) => (gi === 2 ? phaseOf(k) === 2 : phaseOf(k) === gi));
        return ks.length === 0 ? null : (
          <optgroup key={g} label={t(`serialCapture.b.g.${g}`)}>
            {ks.map((k) => <option key={k} value={k}>{t(`serialCapture.b.k.${k}`)}</option>)}
          </optgroup>
        );
      })}
    </select>
  );
}

function StepFields({ t, s, set, i }: { t: TFunc; s: Step; set: (s: Step) => void; i: number }) {
  const n = i + 1;
  const text = (v: string, label: string, key: 'text' | 'until', testId: string) => (
    <input key={key} type="text" value={v} maxLength={MAX_STEP_TEXT} spellCheck={false} aria-label={`${label} (${t('serialCapture.b.stepN', { n })})`} placeholder={label}
      onChange={(e) => set({ ...s, [key]: e.target.value } as Step)} data-testid={testId} />
  );
  const out: ReactNode[] = [];
  switch (s.kind) {
    case 'between':
      out.push(text(s.text, t('serialCapture.b.text'), 'text', 'serial-cb-text'));
      out.push(<span key="a" className={c.small}>{t('serialCapture.b.until')}</span>);
      out.push(text(s.until, t('serialCapture.b.untilText'), 'until', 'serial-cb-until'));
      break;
    case 'field':
      out.push(<input key="n" type="number" min={1} max={MAX_COUNT} value={s.n} aria-label={t('serialCapture.b.field')} onChange={(e) => set({ ...s, n: num(e.target.value, MAX_COUNT) })} data-testid="serial-cb-n" />);
      out.push(<span key="b" className={c.small}>{t('serialCapture.b.sep')}</span>);
      out.push(
        <select key="s" value={s.sep} aria-label={t('serialCapture.b.sep')} onChange={(e) => set({ ...s, sep: e.target.value as Separator })} data-testid="serial-cb-sep">
          {SEPARATORS.map((x) => <option key={x} value={x}>{t(`serialCapture.sep.${SEP_WORD[x]}`)}</option>)}
        </select>,
      );
      break;
    case 'word':
    case 'number':
      out.push(<input key="n" type="number" min={1} max={MAX_COUNT} value={s.n} aria-label={t(`serialCapture.b.${s.kind}N`)} onChange={(e) => set({ ...s, n: num(e.target.value, MAX_COUNT) })} data-testid="serial-cb-n" />);
      break;
    case 'read':
      out.push(
        <select key="as" value={s.as} aria-label={t('serialCapture.b.readAs')} onChange={(e) => set({ kind: 'read', as: e.target.value as ReadAs, ...(e.target.value === 'digits' ? { digits: s.digits ?? 4 } : {}) })} data-testid="serial-cb-as">
          {READS.map((r) => <option key={r} value={r}>{t(`serialCapture.b.as.${r}`)}</option>)}
        </select>,
      );
      if (s.as === 'digits') out.push(<input key="d" type="number" min={1} max={MAX_DIGITS} value={s.digits ?? 1} aria-label={t('serialCapture.b.digits')} onChange={(e) => set({ ...s, digits: num(e.target.value, MAX_DIGITS) })} data-testid="serial-cb-digits" />);
      if (s.as === 'number') {
        out.push(
          <label key="e" className={c.check}>
            <input type="checkbox" checked={!!s.exponent} onChange={(e) => set(e.target.checked ? { ...s, exponent: true } : { kind: 'read', as: 'number' })} />
            {t('serialCapture.b.exponent')}
          </label>,
        );
      }
      break;
    default:
      out.push(text(s.text, t('serialCapture.b.text'), 'text', 'serial-cb-text'));
  }
  if ('text' in s) {
    const ic = 'ignoreCase' in s && !!s.ignoreCase;
    out.push(
      <label key="ic" className={c.check}>
        <input type="checkbox" checked={ic} onChange={(e) => {
          const { ignoreCase: _drop, ...rest } = s as Step & { ignoreCase?: boolean };
          set((e.target.checked ? { ...rest, ignoreCase: true } : rest) as Step);
        }} data-testid="serial-cb-case" />
        {t('serialCapture.b.anyCase')}
      </label>,
    );
  }
  return <div className={c.fields}>{out}</div>;
}

/** What step i leaves of the sample. */
function Leaves({ t, s, run, i, sample }: { t: TFunc; s: Step; run: StepRun | null; i: number; sample: string | null }) {
  if (sample === null || !run) return <p className={c.leaves}>{t('serialCapture.b.noSample')}</p>;
  const tr = run.steps[i];
  if (!tr) return <p className={c.leaves} data-ok="no" data-testid="serial-cb-leaves">{t('serialCapture.b.notReached')}</p>;
  if (!tr.ok) return <p className={c.leaves} data-ok="no" data-testid="serial-cb-leaves">{t(phaseOf(s.kind) === 0 ? 'serialCapture.b.fails' : 'serialCapture.b.nothing')}</p>;
  if (phaseOf(s.kind) === 0) {
    return (
      <p className={c.leaves} data-ok="yes" data-testid="serial-cb-leaves" data-kept="">
        <span>{t('serialCapture.b.passes')}</span>
        {s.kind !== 'notContains' && tr.end > tr.start && <span className={c.leavesText}><Marked text={sample} start={tr.start} end={tr.end} cls={c.kept} /></span>}
      </p>
    );
  }
  return (
    <p className={c.leaves} data-ok="yes" data-testid="serial-cb-leaves" data-kept={sample.slice(tr.start, tr.end)}>
      <span>{t('serialCapture.b.leaves')}</span>
      <span className={c.leavesText}><Marked text={sample} start={tr.start} end={tr.end} cls={c.kept} /></span>
    </p>
  );
}

export function StepCards({ t, steps, setSteps, run, sample, problem, onGuide }: {
  t: TFunc;
  steps: readonly Step[];
  setSteps: (s: Step[]) => void;
  run: StepRun | null;
  sample: string | null;
  /** The check's message and the step it is about (−1: none of them). */
  problem: { at: number; text: string } | null;
  onGuide?: () => void;
}) {
  const add = addable(steps);
  const put = (i: number, s: Step) => setSteps(steps.map((x, k) => (k === i ? s : x)));
  return (
    <>
      {steps.length === 0 && <p className={c.small} data-testid="serial-cb-nosteps">{t('serialCapture.b.noSteps')}</p>}
      <ol className={c.cards} data-testid="serial-cb-steps">
        {steps.map((s, i) => {
          const bad = problem && problem.at === i ? problem.text : null;
          const n = i + 1;
          return (
            <li key={i} className={c.card} data-kind={s.kind} data-bad={bad ? '' : undefined} data-testid="serial-cb-step">
              <div className={c.cardHead}>
                <span className={c.cardNo} aria-hidden="true">{n}</span>
                <KindMenu t={t} kinds={kindsAt(steps, i)} value={s.kind} onChange={(k) => put(i, newStep(k, s))} label={t('serialCapture.b.stepN', { n })} testId="serial-cb-kind" />
                {onGuide && <button type="button" className={c.iconBtn} onClick={onGuide} title={t('serialCapture.b.help')} aria-label={t('serialCapture.b.help')} data-testid="serial-cb-help">?</button>}
                <button type="button" className={c.iconBtn} disabled={!moveStep(steps, i, -1)} onClick={() => setSteps(moveStep(steps, i, -1) ?? [...steps])} aria-label={t('serialCapture.b.up', { n })} title={t('serialCapture.b.up', { n })}>↑</button>
                <button type="button" className={c.iconBtn} disabled={!moveStep(steps, i, 1)} onClick={() => setSteps(moveStep(steps, i, 1) ?? [...steps])} aria-label={t('serialCapture.b.down', { n })} title={t('serialCapture.b.down', { n })}>↓</button>
                <button type="button" className={c.iconBtn} onClick={() => setSteps(steps.filter((_, k) => k !== i))} aria-label={t('serialCapture.b.remove', { n })} title={t('serialCapture.b.remove', { n })} data-testid="serial-cb-remove">×</button>
              </div>
              <StepFields t={t} s={s} set={(x) => put(i, x)} i={i} />
              {bad && <p className={c.err} role="alert" data-testid="serial-cb-step-err">{bad}</p>}
              <Leaves t={t} s={s} run={run} i={i} sample={sample} />
            </li>
          );
        })}
      </ol>
      {add.length > 0 && (
        <KindMenu
          t={t}
          kinds={add.map((a) => a.kind)}
          value=""
          label={t('serialCapture.b.addStep')}
          testId="serial-cb-add"
          onChange={(k) => {
            const at = add.find((a) => a.kind === k)?.at ?? steps.length;
            setSteps([...steps.slice(0, at), newStep(k), ...steps.slice(at)]);
          }}
        />
      )}
    </>
  );
}
