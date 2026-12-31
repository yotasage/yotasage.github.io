// The serial monitor's reading of a logger's picked values, headers and template (step L9b): the shared checks
// (lib/logging/page/loggerValues.ts) with the one name it keeps for itself refused, that of the hidden watches that
// feed the tiles (D550). Only that name: another one that starts with a control character (pasted into a name, or in a
// link) is a logger's, as before (the Log hub's D125). Framework-free.

import type { LoggerSpec } from '../../logging/logger';
import type { Checked } from '../../logging/page/loggerCheck';
import type { LoggerEntry } from '../../logging/page/loggers';
import { checkEntryParts, readEntries, type LoggerValues } from '../../logging/page/loggerValues';
import { isWatchName } from './tiles';

/** Why a logger must not have this name, or null (a `Refuse`). */
export const refuseName = (name: string): string | null => (isWatchName(name) ? 'The name is kept for the page’s own watches.' : null);

/** A logger's picked values and the rest from outside, checked (`checkEntryParts`). */
export const checkLoggerValues = (x: unknown, spec: LoggerSpec, names?: ReadonlySet<string>): Checked<LoggerValues> => checkEntryParts(x, spec, names, refuseName);

/** The kept list `serial.loggers` (`readEntries`; `writeLoggerEntries` writes it). */
export const readLoggerEntries = (raw: string | null | undefined, names?: ReadonlySet<string>): LoggerEntry[] => readEntries(raw, names, refuseName);
