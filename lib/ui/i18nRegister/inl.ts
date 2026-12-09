import * as inl from '../i18n/inl';
import * as inlCompare from '../i18n/inlCompare';
import * as inlExport from '../i18n/inlExport';
import * as inlMemory from '../i18n/inlMemory';
import * as inlAdc from '../i18n/inlAdc';
import * as inlArch from '../i18n/inlArch';
import * as inlDrift from '../i18n/inlDrift';
import * as inlNoise from '../i18n/inlNoise';
import * as inlPage from '../i18n/inlPage';
import * as inlSettings from '../i18n/inlSettings';
import * as inlTables from '../i18n/inlTables';
import * as inlTheory from '../i18n/inlTheory';
import * as inlTheory2 from '../i18n/inlTheory2';
import * as inlKeys from '../i18n/inlKeys';
import * as inlRail from '../i18n/inlRail';
import * as inlView from '../i18n/inlView';
import * as inlLooks from '../i18n/inlLooks';
import { registerI18nModules } from '../i18nCore';

// The INL & DNL analyser's words: its waits (L5) and its page (L6a) its stage settings (L7a) and its tables and warnings (L7b) and its comparison charts (L8b) and its noise, up/down and limits (L8c) and its exports (L9a) and what it keeps between visits (L10) and its architecture view (L13b) and its drift model and linked logs (L12b) and its ADC tests (L11b) and its theory (L14a) and its key map (L14b) and its Results rail (V1c) and its chart views (V4b-1), English and Norwegian together;
// pages/inl-dnl/main.tsx imports this file.
registerI18nModules([inl, inlPage, inlSettings, inlTables, inlCompare, inlNoise, inlExport, inlMemory, inlArch, inlDrift, inlAdc, inlTheory, inlTheory2, inlKeys, inlRail, inlView, inlLooks]);
