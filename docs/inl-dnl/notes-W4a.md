# Notes from W4a: the shared seam (D63)

Step W4a of [milestones-5.md](milestones-5.md), done 2026-12-10 on `inl-dnl-2`. Plotter files only; no INL file changed.
The plotter's module map has the details in [modules-page-inspector.md](../plotter/modules-page-inspector.md).

## What W4b can use

`components/Plotter/inspector/Frame.tsx` exports `InspectorFrame` and the types `InspectorFrameProps`, `InspectorHead`
and `InspectorFrameTestIds`. It imports only `styles/PlotterInspector.module.css`: no PlotterIcons, no plotter words.

| Prop | Type | What it does |
|---|---|---|
| `collapsed` | `boolean` | true: the rail (chevron button and vertical label); false: the panel with head and body |
| `onToggle` | `() => void` | the head's hide button, and the rail's chevron and label (the plotter collapses or opens) |
| `label` | `string` | both asides' `aria-label`, the rail chevron's title and name, the rail's label text |
| `hideLabel` | `string` | the hide button's `title` and `aria-label` |
| `head` | `InspectorHead \| null` (optional) | `{ kind: string; name: string; colour: string \| null }`: "kind · name" (the kind alone when `name` is ''), the dot when `colour` is set |
| `openIcon` | `ReactNode` | the rail's chevron (the plotter passes `<IconChevronLeft size={15} />`) |
| `hideIcon` | `ReactNode` | the head button's icon (the plotter: `<IconChevronRight size={14} />`; INL's "×" back to Analysis goes here) |
| `testIds` | `InspectorFrameTestIds` (optional) | `{ frame?, dot?, title?, hide? }`: the open aside, the dot, the title, the head button; each left out of the DOM when not given |
| `target` | `string` (optional) | `data-target` on the open aside |
| `children` | `ReactNode` (optional) | the body, inside the scrolling `.body`; not drawn while collapsed |

The rail has no test ids (the plotter's has none); add one to `InspectorFrameTestIds` if W4b needs it, and check the
plotter's DOM with `seam-dom.mjs` (below).

`Section` in `components/Plotter/inspector/Field.tsx`: `id` is now any `string`; optional `title` (the heading text;
default `t('plotter.inspector.section.<id>')`) and `testId` (the test ids' **prefix**, default `plotter-inspector`: the
section is `<testId>-section-<id>`, its head button `<testId>-toggle-<id>`). `Field`, `Hint` and `Row` are unchanged and
take INL's words as they are.

How INL passes its parts, for example: `<InspectorFrame collapsed={false} onToggle={backToAnalysis}
label={t('inl.shell.inspector')} hideLabel={t('inl.shell.backToAnalysis')} head={{ kind: 'Log', name: 'A', colour }}
openIcon={…} hideIcon={<span aria-hidden="true">×</span>} testIds={{ frame: 'inl-inspector', title:
'inl-inspector-title', dot: 'inl-inspector-dot', hide: 'inl-inspector-back' }} target="log">` and sections as
`<Section id="data" title={t('inl.insp.data')} testId="inl-inspector" open={…} onToggle={…}>`. The words and ids above
are examples; W4b chooses its own (EN and NB).

CSS classes of `PlotterInspector.module.css` W4b can use through these components (or import the module for its own
rows): `.inspector`, `.head`, `.dot`, `.title`, `.titleKind`, `.body`, `.section`, `.sectionHead`, `.chev`,
`.sectionBody`, `.field`, `.fieldTall`, `.label`, `.ctrl`, `.unit`, `.mixed`, `.row`, `.hint`, `.readout`, and the
rail's copies `.studioDrawerCollapsed`, `.verticalRailLabel`, `.iconBtn` (with their below-768 rules; the originals stay
in PlotterStudio.module.css and Plotter.module.css, keep them alike). They read the studio tokens (`--pl-*`), which INL's
styles already use.

## Checks

- `scripts/harness/plotter/seam-dom.mjs` (new): `before` at 028512f8, `after` on the change. On the first example the
  right pane's outerHTML (classes reduced to local names) and the computed style of the frame's own elements, in five
  states: nothing selected (Figure), a trace, a marker (placed with the Marker tool), collapsed, open again: all equal
  (the DOM to the character, every computed property of 4 to 6 elements). Run twice at HEAD first: stable once the
  pointer is moved away and transitions have ended.
- Plotter harness areas shell, shellnb, inspector (with inspectornb), phone, phonenb, a11y, axe and the session: 98
  checks, 96 PASS, 2 NOTE, 0 FAIL. Shots `npm run shots W4a`: 108 of 108; `inspector-1440-dark` looked at.
- Repo root: `npm run typecheck` passes, `npm run check:repo` passes, `npm test` 1075 pass (one earlier run had 2
  failures that did not come back on the rerun; no lib file changed).

## B-JS: +0.18 kB, over the ±0.1 kB bar

`/plotter/main` (gzip 9 of the page's scripts, `firstLoadJs`): 277.77 kB at HEAD, 277.95 kB now (budget ≤ 282 kB).
Measured per chunk: the Inspector's code grows about 0.14 kB gzip for 0.23 kB raw (new prop names and the test-id
object compress as literals; inlining the test ids again would give back about 0.05 kB, dropping them from the frame
0.07 kB), PlotterInspector's class map +0.02 kB for the three copied classes, and a module moved between two chunks
+0.01 kB. Tried: props read as `p.x` instead of destructured (−0.01 kB, kept), `head` as one object instead of kind,
name and colour (kept). Left for the coordinator: accept +0.18 kB for the shared frame, or trade the test-id object
for separate string props (about −0.02 kB) or the API's clarity.
