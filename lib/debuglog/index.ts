// The opt-in debug log's shared core (docs/debug-log/plan.md, module map in docs/debug-log/modules.md): one import
// for a tool. Nothing here runs on import; a DebugLog or DebugRelay does nothing until `start`.

export { CATEGORIES, CATEGORY_IDS, DEFAULT_CATEGORIES, SELF, isCategory, type CategoryId, type CategoryInfo, type LineCategory } from './categories';
export { realDebugClock, type DebugClock } from './clock';
export { detailsText, type DetailValue, type Details } from './format';
export { unavailable, type DebugProbe, type DebugRecorder } from './host';
export { DEFAULT_TRACE_MODE, isTraceMode, TRACE_MODES, TraceBus, traceRolls, type TraceListener, type TraceMode } from './bus';
export { DebugLog, type DebugFileStats, type DebugLogOptions, type DebugMeta, type DebugStats, type DebugTraceOptions } from './record';
export { DebugRelay, type DebugRelayOptions, type RelayBatch, type RelayOp } from './relay';
export { CAPTURES_CAP_BYTES, DEFAULT_CAP_BYTES, EVENTS_CAP_BYTES, PartsSink, RingSink, storedSize, TRACE_CAP_BYTES, type DebugSink, type LineSpan, type PartDir, type PartFile, type PartInfo, type PartsOptions } from './sink';
export { summaryLines, type DebugSummary, type LagStats, type PeakStats, type TraceSummary } from './summary';
export { CMD_MAX, TEXT_MAX, Trace2Writer, expand, type Trace2Options } from './trace2';
export { CaptureEngine, reasonsText, type CaptureFile, type CaptureInfo, type CaptureSink, type CaptureStats } from './capture';
export { CAPTURE_CATEGORIES, captureWatch, capturesOn, observationOf, type DebugCaptureOptions } from './captureLog';
export { readTriggerSettings, TRIGGER_IDS, TRIGGERS, TriggerTable, type TriggerDef, type TriggerId, type TriggerSetting, type TriggerSettings } from './captureTriggers';
export { EPISODE_DEFAULTS, EpisodeKeeper, episodeSettings, readEpisodeSettings, type EpisodeSettings, type EpisodeStats } from './episode';
export { CAP_MAX, CAP_MIN, captureConfig, DEBUG_SETTINGS_VERSION, debugSettings, DEFAULT_CAPS, readDebugSettings, RING_MAX_MS, settingsDetails, WINDOW_DEFAULTS, writeDebugSettings, type CaptureConfig, type DebugCaps, type DebugSettings, type DebugWindows } from './settings';
export { holdsMs, RateMeter, type RateOptions } from './rates';
export type { TraceKind, TraceTuple } from './tuple';
export * from './probes/index';
