// V6d (B-JS): the Inspector's stage sections (Links, Steps, Levels and codes, Pair, Linearity, Drift, Advanced) in one
// part, loaded when one of them is first opened or while the first files are read (lazyPart.tsx); the Data and Test
// sections stay in InlInspector.tsx's own chunk.
import '../../lib/ui/i18nRegister/inlLater';

export { default as StepsSection } from './InspectorSteps';
export { AdvancedSection, CodesSection, LinearitySection, PairSection } from './InspectorStages';
export { DriftSection, LinksSection } from './InspectorDrift';
