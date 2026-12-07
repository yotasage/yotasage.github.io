import * as inl from '../i18n/inl';
import * as inlPage from '../i18n/inlPage';
import { registerI18nModules } from '../i18nCore';

// The INL & DNL analyser's words: its waits (L5) and its page (L6a), English and Norwegian together;
// pages/inl-dnl/main.tsx imports this file.
registerI18nModules([inl, inlPage]);
