// The opt-in debug log's shared core (docs/debug-log/plan.md, module map in docs/debug-log/modules.md): one import
// for a tool. Nothing here runs on import; a DebugLog or DebugRelay does nothing until `start`.

export { CATEGORIES, CATEGORY_IDS, DEFAULT_CATEGORIES, SELF, isCategory, type CategoryId, type CategoryInfo, type LineCategory } from './categories';
export { realDebugClock, type DebugClock } from './clock';
export { detailsText, type DetailValue, type Details } from './format';
export { unavailable, type DebugProbe, type DebugRecorder } from './host';
export { DebugLog, type DebugLogOptions, type DebugMeta, type DebugStats } from './record';
export { DebugRelay, type DebugRelayOptions, type RelayBatch, type RelayOp } from './relay';
export { CAPTURES_CAP_BYTES, DEFAULT_CAP_BYTES, EVENTS_CAP_BYTES, PartsSink, RingSink, storedSize, TRACE_CAP_BYTES, type DebugSink, type LineSpan, type PartDir, type PartFile, type PartInfo, type PartsOptions } from './sink';
export { summaryLines, type DebugSummary, type LagStats, type PeakStats } from './summary';
export * from './probes/index';
