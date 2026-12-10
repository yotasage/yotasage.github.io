// V6d (B-JS): the Inspector's stage sections (Links, Steps, Levels and codes, Pair, Linearity, Drift, Advanced) in one
// part, loaded when one of them is first opened or while the first files are read (lazyPart.tsx); the Data section
// stays in InlInspector.tsx's own chunk. W4b-1 (B-JS): the Test section (InspectorAdc.tsx) joined them, since it shows
// only with a log opened.
import '../../lib/ui/i18nRegister/inlLater';

export { default as StepsSection, SettlingFigure } from './InspectorSteps';
export { AdvancedSection, CodesSection, LinearitySection, PairSection } from './InspectorStages';
export { DriftSection, LinksSection } from './InspectorDrift';
export { default as TestSection } from './InspectorAdc';
