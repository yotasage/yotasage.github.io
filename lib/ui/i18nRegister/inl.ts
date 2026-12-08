import * as inl from '../i18n/inl';
import * as inlCompare from '../i18n/inlCompare';
import * as inlPage from '../i18n/inlPage';
import * as inlSettings from '../i18n/inlSettings';
import * as inlTables from '../i18n/inlTables';
import { registerI18nModules } from '../i18nCore';

// The INL & DNL analyser's words: its waits (L5) and its page (L6a) its stage settings (L7a) and its tables and warnings (L7b) and its comparison charts (L8b), English and Norwegian together;
// pages/inl-dnl/main.tsx imports this file.
registerI18nModules([inl, inlPage, inlSettings, inlTables, inlCompare]);
