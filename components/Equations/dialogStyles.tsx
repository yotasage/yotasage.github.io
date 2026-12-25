// The looks of the derivation dialog shared by the Smith chart and the EM simulation (DerivationDialog.tsx; Smith step
// M5.3, shared by EM step M4.3a): a modal dialog on the right of the screen (the page stays visible on the left, so what
// it lights shows) and the whole screen on phones. Theme tokens are the base names both pages define on their .root
// (Smith.module.css, EmSim.module.css), which the dialog sits in.
//
// Not a CSS module on purpose: the two tools' parts that load it would be tied together by it, and each page's first
// load would carry the other's styles (BL755, docs/hygiene/notes-first-load-css.md). Written this way the rules come
// with the code of the part that shows them.
//
// An equation (.eqn) is a row of its sides ("= …" from the second on) that wraps between sides on a narrow screen; a
// side (.line) wider than the dialog on a line of its own scrolls sideways inside itself (wide.ts gives it a Tab stop),
// the dialog never does. [data-mt] and [data-lit] are M5.2's links: lit by hover, a tap or the arrow keys.

export const css = {
  dialog: 'eq-dlg-dialog',
  head: 'eq-dlg-head',
  title: 'eq-dlg-title',
  body: 'eq-dlg-body',
  eqn: 'eq-dlg-eqn',
  line: 'eq-dlg-line',
  goal: 'eq-dlg-goal',
  math: 'eq-dlg-math',
  meta: 'eq-dlg-meta',
  steps: 'eq-dlg-steps',
  step: 'eq-dlg-step',
  no: 'eq-dlg-no',
  why: 'eq-dlg-why',
  nums: 'eq-dlg-nums',
  numsLabel: 'eq-dlg-numsLabel',
  controls: 'eq-dlg-controls',
  count: 'eq-dlg-count',
  close: 'eq-dlg-close',
  primary: 'eq-dlg-primary',
} as const;

/** The rules, once on the page however many parts show it. */
export function EquationStyles() {
  return (
    <>
      <style jsx global>{`
        .eq-dlg-dialog {
          width: min(620px, calc(100vw - 32px));
          max-width: none;
          height: calc(100dvh - 32px);
          max-height: none;
          margin: 16px 16px 16px auto;
          padding: 0;
          border: 1px solid var(--rule-strong);
          border-radius: 10px;
          background: var(--field);
          color: var(--ink);
          box-shadow: 0 12px 40px rgba(0, 0, 0, 0.28);
          overflow: hidden;
        }
        .eq-dlg-dialog[open] { display: flex; flex-direction: column; }
        .eq-dlg-dialog::backdrop { background: rgba(0, 0, 0, 0.16); }

        @media (max-width: 599px) {
          .eq-dlg-dialog { width: 100vw; height: 100dvh; margin: 0; border: 0; border-radius: 0; }
        }

        .eq-dlg-head {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 16px;
          border-bottom: 1px solid var(--rule);
        }
        .eq-dlg-title { flex: 1; min-width: 0; margin: 0; font-size: 0.96875rem; font-weight: 650; line-height: 1.3; }

        .eq-dlg-body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 8px 16px 16px; }

        .eq-dlg-eqn { display: flex; flex-wrap: wrap; align-items: baseline; min-width: 0; line-height: 1.5; }
        .eq-dlg-line { min-width: 0; max-width: 100%; overflow-x: auto; overflow-y: hidden; padding-bottom: 1px; }
        .eq-dlg-line:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 2px; }
        .eq-dlg-goal { padding: 6px 0; font-size: 1rem; }
        .eq-dlg-goal math, .eq-dlg-math math { math-style: normal; }
        .eq-dlg-meta { margin: 4px 0 0; font-size: 0.78125rem; line-height: 1.45; color: var(--ink-3); }

        .eq-dlg-steps { margin: 10px 0 0; padding: 0; list-style: none; }
        .eq-dlg-step {
          display: grid;
          grid-template-columns: 24px minmax(0, 1fr);
          column-gap: 8px;
          padding: 10px 0;
          border-top: 1px solid var(--rule);
        }
        .eq-dlg-step > :not(.eq-dlg-no) { grid-column: 2; }
        .eq-dlg-step:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
        .eq-dlg-no { grid-row: 1 / span 3; padding-top: 2px; font-size: 0.8125rem; font-variant-numeric: tabular-nums; color: var(--ink-3); }
        .eq-dlg-step .eq-dlg-math { font-size: 0.9375rem; }
        .eq-dlg-why { margin: 4px 0 0; font-size: 0.84375rem; line-height: 1.45; color: var(--ink-2); }
        .eq-dlg-nums { margin-top: 6px; padding-left: 8px; border-left: 2px solid var(--rule-strong); color: var(--ink-2); }
        .eq-dlg-nums .eq-dlg-math { font-size: 0.875rem; }
        .eq-dlg-numsLabel { display: block; font-size: 0.71875rem; color: var(--ink-3); }

        .eq-dlg-body [data-mt] { cursor: pointer; }
        .eq-dlg-body [data-lit] {
          border-radius: 3px;
          background: color-mix(in srgb, currentColor 18%, transparent);
          box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 18%, transparent);
        }

        .eq-dlg-controls {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          padding: 10px 16px;
          border-top: 1px solid var(--rule);
        }
        .eq-dlg-count { margin-left: auto; font-size: 0.78125rem; color: var(--ink-3); font-variant-numeric: tabular-nums; }

        .eq-dlg-controls button, .eq-dlg-close {
          min-height: 36px;
          padding: 6px 12px;
          border: 1px solid var(--rule-strong);
          border-radius: 7px;
          background: var(--raise);
          color: var(--ink);
          font: inherit;
          font-size: 0.84375rem;
          font-weight: 600;
          cursor: pointer;
        }
        .eq-dlg-controls .eq-dlg-primary { border-color: var(--accent); background: var(--accent); color: var(--field); }
        .eq-dlg-controls button[aria-disabled='true'] { opacity: 0.45; cursor: default; }
        .eq-dlg-controls button:focus-visible, .eq-dlg-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      `}</style>
    </>
  );
}
